import { createServer } from 'node:http';
import { randomBytes, createHash, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { mkdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { exercises } from './public/exercises.js';
import { validProfile } from './public/plan.js';
import { gymService, fees } from './gym.js';
import { gymBilling } from './billing.js';

const folder = resolve(process.env.DATA_DIR || 'data');
mkdirSync(folder, { recursive: true });
const db = new DatabaseSync(resolve(folder, 'fitcoach.sqlite'));
db.exec(`PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON;
 CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY, name TEXT UNIQUE, salt TEXT, hash TEXT);
 CREATE TABLE IF NOT EXISTS training_profiles(owner INTEGER PRIMARY KEY REFERENCES users(id), details TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS recovery_moves(
   owner INTEGER NOT NULL REFERENCES users(id), id TEXT NOT NULL, area TEXT NOT NULL,
   injury TEXT NOT NULL, movement TEXT NOT NULL, notes TEXT NOT NULL, unit TEXT NOT NULL,
   target INTEGER NOT NULL, PRIMARY KEY(owner,id));
 CREATE TABLE IF NOT EXISTS recovery_sessions(
   owner INTEGER NOT NULL, move TEXT NOT NULL, id TEXT NOT NULL, completed TEXT NOT NULL,
   PRIMARY KEY(owner,id), FOREIGN KEY(owner,move) REFERENCES recovery_moves(owner,id) ON DELETE CASCADE);
 CREATE INDEX IF NOT EXISTS recovery_log ON recovery_sessions(owner,move,completed);
 CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY, owner INTEGER REFERENCES users(id), expires INTEGER);
 CREATE TABLE IF NOT EXISTS workouts(owner INTEGER REFERENCES users(id), id TEXT, exercise TEXT,
 reps INTEGER, sets INTEGER, seconds INTEGER, date TEXT, PRIMARY KEY(owner,id));
 CREATE INDEX IF NOT EXISTS history ON workouts(owner,date DESC);`);
const columns = db.prepare('PRAGMA table_info(workouts)').all();
for (const column of ['reviewed','steady']) {
  if (!columns.some(info => info.name === column)) db.exec('ALTER TABLE workouts ADD COLUMN ' + column + ' INTEGER NOT NULL DEFAULT 0');
}
import { extras } from './extras.js';
if (!columns.some(c=>c.name==='details')) db.exec('ALTER TABLE workouts ADD COLUMN details TEXT');
const files = new Map([['/', ['index.html','text/html']], ['/app.js',['app.js','text/javascript']],
 ['/guide',['guide.html','text/html']],
 ['/recovery',['recovery.html','text/html']], ['/recovery.js',['recovery.js','text/javascript']],
 ['/recovery-coach.js',['recovery-coach.js','text/javascript']],
 ['/exercises.js',['exercises.js','text/javascript']],
 ['/demo.js',['demo.js','text/javascript']],
 ['/install.js',['install.js','text/javascript']], ['/sw.js',['sw.js','text/javascript']],
 ['/offline.html',['offline.html','text/html']],
 ['/club.js',['club.js','text/javascript']], ['/manifest.webmanifest',['manifest.webmanifest','application/manifest+json']],
 ['/icon.svg',['icon.svg','image/svg+xml']],
 ['/icon-192.png',['icon-192.png','image/png']], ['/icon-512.png',['icon-512.png','image/png']],
 ['/setup.js',['setup.js','text/javascript']], ['/plan.js',['plan.js','text/javascript']],
 ['/pose.js',['pose.js','text/javascript']], ['/style.css',['style.css','text/css']]].map(([url,[name,type]]) =>
 [url, { type, body: readFileSync(new URL('./public/' + name, import.meta.url)) }]));
for(const name of ['plus.js','plus.css','body.js','desk.js','journal.js','three.module.js','three.core.js','passkey.js']){
  const path=name.startsWith('three.') ? './node_modules/three/build/'+name :
    name==='passkey.js' ? './node_modules/@simplewebauthn/browser/dist/bundle/index.umd.min.js' : './public/'+name;
  files.set('/'+name,{type:name.endsWith('.css')?'text/css':'text/javascript',body:readFileSync(new URL(path,import.meta.url))});
}
const derive = promisify(scrypt);
const digest = value => createHash('sha256').update(value).digest('hex');
const fail = (status, message) => { throw Object.assign(new Error(message), { status }); };
const clubs = gymService(db,fail);
const extra=extras(db,fail,clubs);
const billing = gymBilling(db,fail);
function workspace(result) {
  if (result.role === 'owner' && result.gym) result.gym.invoice = billing.status(result.gym);
  return result;
}
const ttl = 60 * 60 * 24 * 90;
const throttles = new Map();
function limit(key, attempts) {
  let entry = throttles.get(key);
  if (!entry || entry.until < Date.now()) throttles.set(key, entry = { count: 0, until: Date.now() + 60000 });
  if (++entry.count > attempts) fail(429, 'Too many requests. Try again in a minute.');
}
setInterval(() => {
  for (const [key, entry] of throttles) if (entry.until < Date.now()) throttles.delete(key);
  db.prepare('DELETE FROM sessions WHERE expires < ?').run(Date.now());
}, 60000).unref();
function mergeGuest(user,owner){
  if (user && !user.name) {
    db.exec('BEGIN IMMEDIATE');
    try {
      db.prepare('INSERT OR IGNORE INTO recovery_moves SELECT ?,id,area,injury,movement,notes,unit,target FROM recovery_moves WHERE owner=?').run(owner,user.id);
      db.prepare('INSERT OR IGNORE INTO recovery_sessions SELECT ?,move,id,completed FROM recovery_sessions WHERE owner=?').run(owner,user.id);
      db.prepare('INSERT OR IGNORE INTO diary SELECT ?,day,pain,comfort FROM diary WHERE person=?').run(owner,user.id);
      db.prepare('DELETE FROM recovery_moves WHERE owner=?').run(user.id);
      db.exec('COMMIT');
    } catch (error) { db.exec('ROLLBACK'); throw error; }
    db.prepare('INSERT OR IGNORE INTO training_profiles SELECT ?,details FROM training_profiles WHERE owner=?').run(owner,user.id);
    db.prepare('INSERT OR IGNORE INTO workouts(owner,id,exercise,reps,sets,seconds,date,reviewed,steady,details) SELECT ?,id,exercise,reps,sets,seconds,date,reviewed,steady,details FROM workouts WHERE owner=?')
      .run(owner,user.id);
  }
}
function issue(res, owner) {
  const token = randomBytes(32).toString('hex');
  db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(digest(token), owner, Date.now() + ttl * 1000);
  res.setHeader('Set-Cookie', 'fitcoach=' + token + '; Path=/; HttpOnly; SameSite=Lax; Max-Age=' + ttl +
    (process.env.NODE_ENV === 'production' ? '; Secure' : ''));
}
async function input(req,maxSize) {
  if (req.headers['content-type']?.split(';')[0] !== 'application/json') fail(415,'Send JSON.');
  let size = 0;
  const parts = [];
  for await (const chunk of req) {
    if ((size += chunk.length) > maxSize) fail(413,'Request too large.');
    parts.push(chunk);
  }
  try {
    const value = JSON.parse(Buffer.concat(parts).toString());
    if (value && typeof value === 'object' && !Array.isArray(value)) return value;
  } catch {}
  fail(400,'Invalid JSON object.');
}
function recoveryPlan(owner) {
  if (!owner) return [];
  return db.prepare(`SELECT m.id,m.area,m.injury,m.movement,m.notes,m.unit,m.target,
    count(s.id) AS sessions,max(s.completed) AS latest
    FROM recovery_moves m LEFT JOIN recovery_sessions s ON s.owner=m.owner AND s.move=m.id
    WHERE m.owner=? GROUP BY m.id ORDER BY m.rowid DESC`).all(owner);
}
function updateRecovery(user,res,data) {
  const {action,id,area,injury,movement,notes,unit,target,session} = data;
  const validId = value => typeof value === 'string' && /^[a-f0-9-]{36}$/.test(value);
  const field = (value,max) => typeof value === 'string' && value.length <= max;
  if (!validId(id)) fail(400,'Invalid exercise ID.');
  let owner = user?.id;
  if (action === 'add') {
    if (!['Knee','Shoulder','Ankle & foot','Hip','Back','Other'].includes(area) ||
        !field(injury,80) || !field(movement,80) || !movement.trim() || !field(notes,300) ||
        !['reps','seconds'].includes(unit) || !Number.isSafeInteger(target) || target < 1 || target > 3600)
      fail(400,'Check your exercise and target.');
    if (!owner) {
      owner = db.prepare('INSERT INTO users DEFAULT VALUES').run().lastInsertRowid;
      issue(res,owner);
    }
    db.prepare('INSERT INTO recovery_moves VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(owner,id) DO NOTHING')
      .run(owner,id,area,injury.trim(),movement.trim(),notes.trim(),unit,target);
  } else {
    if (!owner || !db.prepare('SELECT 1 FROM recovery_moves WHERE owner=? AND id=?').get(owner,id))
      fail(404,'Exercise unavailable. Reload your plan.');
    if (action === 'complete' && validId(session)) {
      db.prepare('INSERT INTO recovery_sessions VALUES(?,?,?,?) ON CONFLICT(owner,id) DO NOTHING')
        .run(owner,id,session,new Date().toISOString());
    } else if (action === 'remove') {
      db.prepare('DELETE FROM recovery_moves WHERE owner=? AND id=?').run(owner,id);
    } else fail(400,'Invalid recovery action.');
  }
  return recoveryPlan(owner);
}
async function api(req,res,path) {
  const session = /(?:^|;\s*)fitcoach=([a-f0-9]{64})(?:;|$)/.exec(req.headers.cookie || '');
  const key = session && digest(session[1]);
  const user = key && db.prepare('SELECT users.* FROM sessions JOIN users ON users.id=owner WHERE token=? AND expires>?').get(key, Date.now());
  const ip = req.socket.remoteAddress;
  if (req.method === 'GET' && path === '/api/recovery') return recoveryPlan(user?.id);
  if (req.method === 'GET' && path === '/api/gym') return workspace(clubs.read(user));
  if (req.method === 'GET' && /^\/api\/gym\/photo\/\d+$/.test(path)) {
    const photo = clubs.photo(user,Number(path.split('/').pop()));
    res.setHeader('Content-Type','image/jpeg');
    return photo;
  }
  if (req.method === 'GET' && path === '/api/history') {
    const profile = user && db.prepare('SELECT details FROM training_profiles WHERE owner=?').get(user.id);
    const activeDays=user?db.prepare("SELECT DISTINCT date(date,'+330 minutes') day FROM workouts WHERE owner=?").all(user.id).map(r=>r.day):[];
    const record=user?db.prepare('SELECT max(reps) best FROM workouts WHERE owner=?').get(user.id).best:0;
    return { activeDays,record,profile:profile ? JSON.parse(profile.details) : null, name: user?.name || null, week: user ? db.prepare(
      "SELECT date, reps FROM workouts WHERE owner=? AND date>=? ORDER BY date"
    ).all(user.id, new Date(Date.now()-7*86400000).toISOString()) : [], workouts: user ? db.prepare(
      'SELECT id,exercise,reps,sets,seconds,date,reviewed,steady,details FROM workouts WHERE owner=? ORDER BY date DESC LIMIT 100'
    ).all(user.id) : [] };
  }
  if (req.method !== 'POST') fail(404,'Route unavailable.');
  const data = await input(req,path === '/api/workouts' || path === '/api/plus' ? 64000 : path === '/api/gym/machine' && user?.role === 'owner' ? 360000 : 4096);
  if(path==='/api/plus'){
    limit('plus'+(user?.id||ip),100);
    if(data.action==='key'){
      limit('auth'+ip,30);
      if(data.register && (!user?.name || typeof data.password!=='string' || data.password.length>128 ||
         !timingSafeEqual(await derive(data.password,user.salt,64),Buffer.from(user.hash,'hex')))) fail(401,'Confirm your current password.');
    }
    let account=user;
    if(!user && data.action==='diary'){
      if(!data.day) return {days:[],sessions:[]};
      account={id:db.prepare('INSERT INTO users DEFAULT VALUES').run().lastInsertRowid};
      issue(res,account.id);
    }
    const result=await extra(account,data,req.headers.origin);
    if(result.login){
      mergeGuest(user,result.login);
      if(key) db.prepare('DELETE FROM sessions WHERE token=?').run(key);
      issue(res,result.login);
      return {};
    }
    return result;
  }
  if (path === '/api/recovery') {
    limit('recovery'+(user?.id || ip),90);
    return updateRecovery(user,res,data);
  }
  if (path === '/api/gym/checkout') {
    if (user?.role !== 'owner') fail(403,'Sign in as the gym owner.');
    limit('billing'+user.id,15);
    return billing.checkout(clubs.read(user));
  }
  if (path.startsWith('/api/gym/')) {
    limit('club' + ip,120);
    return workspace(clubs.change(path,user,data));
  }
  if (path === '/api/profile') {
    limit('profile' + ip,60);
    if (!validProfile(data)) fail(400,'Check your measurements and training preferences.');
    const owner = user?.id ?? db.prepare('INSERT INTO users DEFAULT VALUES').run().lastInsertRowid;
    if (!user) issue(res,owner);
    db.prepare('INSERT INTO training_profiles(owner,details) VALUES(?,?) ON CONFLICT(owner) DO UPDATE SET details=excluded.details')
      .run(owner,JSON.stringify(data));
    return {profile:data};
  }
  if (path === '/api/logout') {
    if (user?.name) db.prepare('DELETE FROM sessions WHERE token=?').run(key);
    if (user?.name) res.setHeader('Set-Cookie','fitcoach=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0');
    return {};
  }
  if (path === '/api/login' || path === '/api/register') {
    limit('auth' + ip, 30);
    const name = typeof data.name === 'string' && data.name.trim().toLowerCase();
    if (!name || !/^[a-z0-9_-]{3,32}$/.test(name) || typeof data.password !== 'string' ||
        data.password.length < 10 || data.password.length > 128) fail(400,'Use a 3–32 character username and a 10–128 character password.');
    const existing = db.prepare('SELECT * FROM users WHERE name=?').get(name);
    const role = data.role ?? 'member';
    if (typeof role !== 'string' || !Object.hasOwn(fees,role)) fail(400,'Choose a valid account type.');
    if (path === '/api/register' && (existing || user?.name)) fail(409,'Username unavailable or already signed in.');
    const salt = existing?.salt || randomBytes(16).toString('hex');
    const hash = await derive(data.password, salt, 64);
    let owner;
    if (path === '/api/login') {
      if (!existing || !timingSafeEqual(hash,Buffer.from(existing.hash,'hex'))) fail(401,'Incorrect username or password.');
      if (existing.role !== role) fail(403,'Choose the role used when you created this account.');
      owner = existing.id;
      mergeGuest(user,owner);
    } else {
      if (db.prepare('SELECT id FROM users WHERE name=?').get(name)) fail(409,'Username unavailable.');
      if (user) {
        const update = db.prepare('UPDATE users SET name=?,salt=?,hash=?,role=? WHERE id=? AND name IS NULL').run(name,salt,hash.toString('hex'),role,user.id);
        if (!update.changes) fail(409,'Account already registered.');
        owner = user.id;
      } else owner = db.prepare('INSERT INTO users(name,salt,hash,role) VALUES(?,?,?,?)').run(name,salt,hash.toString('hex'),role).lastInsertRowid;
    }
    if (key) db.prepare('DELETE FROM sessions WHERE token=?').run(key);
    issue(res,owner);
    return { name };
  }
  if (path === '/api/workouts') {
    limit('save' + ip,120);
    const { id, exercise, reps, sets, seconds, reviewed = 0, steady = 0 } = data;
    if (![reviewed,steady].every(Number.isSafeInteger) || steady < 0 || reviewed < steady ||
        reviewed > reps) fail(400,'Invalid form summary.');
    if (typeof id !== 'string' || !/^[a-f0-9-]{36}$/.test(id) || typeof exercise !== 'string' || !Object.hasOwn(exercises,exercise) ||
        ![reps,sets,seconds].every(Number.isSafeInteger) || reps < 1 || reps > 10000 || sets < 1 || sets > reps ||
        seconds < 0 || seconds > 604800) fail(400,'Invalid workout.');
    let owner = user?.id;
    if (!owner) {
      owner = db.prepare('INSERT INTO users DEFAULT VALUES').run().lastInsertRowid;
      issue(res,owner);
    }
    const details=data.details;
    if(details!==undefined && (!Array.isArray(details)||details.length!==reviewed ||
      details.some(r=>!Array.isArray(r)||r.length!==2||!Number.isInteger(r[0])||r[0]<0||r[0]>180||![0,1,2].includes(r[1])) ||
      details.filter(r=>!r[1]).length!==steady)) fail(400,'Invalid rep data.');
    db.prepare('INSERT INTO workouts(owner,id,exercise,reps,sets,seconds,date,reviewed,steady,details) VALUES(?,?,?,?,?,?,?,?,?,?) ON CONFLICT(owner,id) DO NOTHING')
      .run(owner,id,exercise,reps,sets,seconds,new Date().toISOString(),reviewed,steady,details?JSON.stringify(details):null);
    return {};
  }
  fail(404,'Route unavailable.');
}
const server = createServer(async (req,res) => {
  res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('Referrer-Policy','same-origin');
  res.setHeader('Permissions-Policy','camera=(self), microphone=()');
  res.setHeader('X-Frame-Options','DENY');
  try {
    const path = req.url.split('?')[0];
    const asset = files.get(path === '/frontend.html' || path === '/frontend1.html' ? '/' : path);
    if (asset && req.method === 'GET') {
      if (path === '/sw.js') res.setHeader('Cache-Control','no-cache');
      res.setHeader('Content-Type',asset.type + '; charset=utf-8');
      return res.end(asset.body);
    }
    res.setHeader('Cache-Control','no-store');
    res.setHeader('Content-Type','application/json');
    if (path === '/health' && req.method === 'GET') return res.end(JSON.stringify(db.prepare('SELECT 1 AS ok').get()));
    const result = await api(req,res,path);
    res.end(Buffer.isBuffer(result) ? result : JSON.stringify(result));
  } catch (error) {
    res.statusCode = error.status || 500;
    if (!error.status) console.error(error.message);
    res.end(JSON.stringify({ error: error.status ? error.message : 'Server error. Please retry.' }));
  }
});
server.listen(Number(process.env.PORT ?? 3000),process.env.HOST || '0.0.0.0',() =>
  console.log('FitCoach AI at http://localhost:' + server.address().port));
