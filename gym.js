import { randomUUID, randomBytes } from 'node:crypto';
import { exercises } from './public/exercises.js';

export const fees = {member:Number(process.env.FEE_MEMBER_INR ?? 199),trainer:Number(process.env.FEE_TRAINER_INR ?? 249),owner:2000};
if (!Object.values(fees).every(n => Number.isSafeInteger(n) && n >= 0)) throw new Error('Invalid platform fee.');
export function monthlyQuote(capacity,units) {
  return Math.min(5000,2000 + (capacity > 150 ? 1000 : capacity > 50 ? 500 : 0) + units * 100);
}
export function gymService(db,fail) {
  function column(table,name,type) {
    if (!db.prepare('PRAGMA table_info('+table+')').all().some(c => c.name === name))
      db.exec('ALTER TABLE '+table+' ADD COLUMN '+name+' '+type);
  }
  column('users','role',"TEXT NOT NULL DEFAULT 'member'");
  db.exec(`CREATE TABLE IF NOT EXISTS gyms(
    id INTEGER PRIMARY KEY, owner INTEGER NOT NULL UNIQUE REFERENCES users(id),
    name TEXT NOT NULL COLLATE NOCASE, area TEXT NOT NULL COLLATE NOCASE, trainerCode TEXT NOT NULL UNIQUE,
    UNIQUE(name,area));
    CREATE TABLE IF NOT EXISTS memberships(person INTEGER PRIMARY KEY REFERENCES users(id), gym INTEGER NOT NULL REFERENCES gyms(id));
    CREATE INDEX IF NOT EXISTS gym_members ON memberships(gym);
    CREATE TABLE IF NOT EXISTS machines(gym INTEGER NOT NULL REFERENCES gyms(id), name TEXT NOT NULL COLLATE NOCASE,
    quantity INTEGER NOT NULL CHECK(quantity BETWEEN 1 AND 999), PRIMARY KEY(gym,name));
    CREATE TABLE IF NOT EXISTS gym_requests(id TEXT PRIMARY KEY,person INTEGER NOT NULL UNIQUE REFERENCES users(id),
      gym INTEGER NOT NULL REFERENCES gyms(id),fullName TEXT NOT NULL,contact TEXT NOT NULL,state TEXT NOT NULL);
    CREATE INDEX IF NOT EXISTS gym_inbox ON gym_requests(gym,state);`);
  column('gyms','capacity','INTEGER NOT NULL DEFAULT 50');
  column('machines','exercise','TEXT');
  column('machines','photo','BLOB');
  column('machines','revision','INTEGER NOT NULL DEFAULT 0');
  function label(value,max) {
    if (typeof value !== 'string' || !value.trim() || value.trim().length > max) fail(400,'Check the form fields.');
    return value.trim();
  }
  function current(user) {
    if (!user?.name) return null;
    return user.role === 'owner' ? db.prepare('SELECT * FROM gyms WHERE owner=?').get(user.id) :
      db.prepare('SELECT gyms.* FROM gyms JOIN memberships ON gym=gyms.id WHERE person=?').get(user.id);
  }
  function read(user) {
    const gym = current(user);
    const directory = db.prepare('SELECT id,name,area FROM gyms ORDER BY name,area').all();
    const result = {fees,role:user?.name ? user.role : null,directory,gym:null};
    if (result.role === 'member') result.application = db.prepare('SELECT gym,state FROM gym_requests WHERE person=?').get(user.id);
    if (!gym) return result;
    const machines = db.prepare('SELECT rowid AS id,name,quantity,exercise,revision FROM machines WHERE gym=? ORDER BY name').all(gym.id);
    result.gym = {id:gym.id,name:gym.name,area:gym.area,machines};
    if (user.role === 'owner') {
      Object.assign(result.gym,{trainerCode:gym.trainerCode,capacity:gym.capacity,
        monthly:monthlyQuote(gym.capacity,machines.reduce((sum,m)=>sum+m.quantity,0)),
        requests:db.prepare("SELECT id,fullName,contact FROM gym_requests WHERE gym=? AND state='pending' ORDER BY rowid").all(gym.id),
        people:db.prepare('SELECT name,role FROM memberships JOIN users ON person=users.id WHERE gym=? ORDER BY role,name').all(gym.id)});
    }
    return result;
  }
  const link = db.prepare('INSERT INTO memberships(person,gym) VALUES(?,?) ON CONFLICT(person) DO UPDATE SET gym=excluded.gym');
  function change(path,user,data) {
    if (!user?.name) fail(401,'Sign in to manage your gym.');
    const gym = current(user);
    if (path === '/api/gym/join') {
      if (user.role === 'owner') fail(403,'Use your owner workspace to register your gym.');
      const target = Number.isSafeInteger(data.gym) && db.prepare('SELECT id,trainerCode FROM gyms WHERE id=?').get(data.gym);
      if (!target) fail(400,'Select a registered gym.');
      if (user.role === 'trainer') {
        if (data.code !== target.trainerCode) fail(403,'Ask the owner for the trainer invite code.');
        link.run(user.id,target.id);
      } else if (gym?.id !== target.id) {
        const fullName = label(data.fullName,80), contact = data.contact ? label(data.contact,100) : '';
        db.prepare(`INSERT INTO gym_requests VALUES(?,?,?,?,?,'pending')
          ON CONFLICT(person) DO UPDATE SET id=excluded.id,gym=excluded.gym,fullName=excluded.fullName,contact=excluded.contact,state='pending'
          WHERE gym!=excluded.gym OR state!='pending' OR fullName!=excluded.fullName OR contact!=excluded.contact`)
          .run(randomUUID(),user.id,target.id,fullName,contact);
      }
    } else {
      if (user.role !== 'owner') fail(403,'Only the gym owner can manage this workspace.');
      if (path === '/api/gym/create') {
        const name = label(data.name,80), area = label(data.area,100), capacity = data.capacity ?? 50;
        if (!Number.isSafeInteger(capacity) || capacity < 1 || capacity > 100000) fail(400,'Enter a valid gym capacity.');
        if (gym && gym.name === name && gym.area === area) return read(user);
        if (gym || db.prepare('SELECT id FROM gyms WHERE name=? AND area=?').get(name,area)) fail(409,'Gym already registered.');
        db.prepare('INSERT INTO gyms(owner,name,area,trainerCode,capacity) VALUES(?,?,?,?,?)').run(user.id,name,area,randomBytes(9).toString('hex'),capacity);
      } else if (!gym || data.gym !== gym.id) fail(403,'Select your own gym.');
      else if (path === '/api/gym/review') {
        if (!['approved','declined'].includes(data.state) || typeof data.id !== 'string') fail(400,'Choose an application and decision.');
        db.exec('BEGIN IMMEDIATE');
        try {
          const request = db.prepare('SELECT person,state FROM gym_requests WHERE id=? AND gym=?').get(data.id,gym.id);
          if (!request || (request.state !== 'pending' && request.state !== data.state)) fail(409,'Application has changed. Refresh the inbox.');
          if (request.state === 'pending') {
            if (data.state === 'approved') link.run(request.person,gym.id);
            db.prepare('UPDATE gym_requests SET state=? WHERE id=?').run(data.state,data.id);
          }
          db.exec('COMMIT');
        } catch (error) { db.exec('ROLLBACK'); throw error; }
      } else if (path === '/api/gym/machine') {
        const name = label(data.name,80);
        if (!Number.isSafeInteger(data.quantity) || data.quantity < 1 || data.quantity > 999) fail(400,'Enter a quantity from 1 to 999.');
        if (data.exercise && (typeof data.exercise !== 'string' || !Object.hasOwn(exercises,data.exercise))) fail(400,'Choose a supported movement.');
        let photo = null;
        if (data.photo !== undefined) {
          if (typeof data.photo !== 'string' || data.photo.length > 350000) fail(400,'Upload a smaller JPEG image.');
          photo = Buffer.from(data.photo,'base64');
          if (photo.length < 4 || photo.readUIntBE(0,3)!==0xffd8ff || photo.readUInt16BE(photo.length-2)!==0xffd9) fail(400,'Upload a JPEG image.');
        }
        db.prepare(`INSERT INTO machines(gym,name,quantity,exercise,photo,revision) VALUES(?,?,?,?,?,?)
          ON CONFLICT(gym,name) DO UPDATE SET quantity=excluded.quantity,
          exercise=CASE WHEN ? THEN excluded.exercise ELSE machines.exercise END,
          photo=COALESCE(excluded.photo,machines.photo),revision=machines.revision+excluded.revision`)
          .run(gym.id,name,data.quantity,data.exercise || null,photo,Number(!!photo),Number(data.exercise !== undefined));
      } else fail(404,'Route unavailable.');
    }
    return read(user);
  }
  function photo(user,id) {
    const gym = current(user);
    const file = gym && db.prepare('SELECT photo FROM machines WHERE gym=? AND rowid=?').get(gym.id,id);
    if (!file?.photo) fail(404,'Photo unavailable.');
    return Buffer.from(file.photo);
  }
  return {read,change,photo};
}
