import QRCode from 'qrcode';
import {randomUUID} from 'node:crypto';
import * as auth from '@simplewebauthn/server';

export function extras(db,fail,clubs) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS keys(id TEXT PRIMARY KEY, person INTEGER, pub BLOB, counter INTEGER);
    CREATE TABLE IF NOT EXISTS diary(person INTEGER, day TEXT, pain INTEGER, comfort INTEGER, PRIMARY KEY(person,day));
    CREATE TABLE IF NOT EXISTS circles(person INTEGER PRIMARY KEY, code TEXT);
    CREATE TABLE IF NOT EXISTS visits(gym INTEGER,person INTEGER,day TEXT,PRIMARY KEY(gym,person,day));
    CREATE TABLE IF NOT EXISTS dues(gym INTEGER,person INTEGER,expiry TEXT,trainer INTEGER,PRIMARY KEY(gym,person));
    CREATE TABLE IF NOT EXISTS receipts(id TEXT PRIMARY KEY,gym INTEGER,person INTEGER,amount INTEGER,day TEXT);
    CREATE TABLE IF NOT EXISTS notices(gym INTEGER PRIMARY KEY,message TEXT);
    CREATE TABLE IF NOT EXISTS servicing(gym INTEGER,machine INTEGER,due TEXT,PRIMARY KEY(gym,machine));`);
  const pending = new Map(), passes = new Map();
  const run=(sql,...params)=>db.prepare(sql).run(...params);
  const all=(sql,...params)=>db.prepare(sql).all(...params);
  const one=(sql,...params)=>db.prepare(sql).get(...params);
  const valid = condition => { if(!condition) fail(400,'Check your details and try again.'); };
  const date = s => typeof s==='string' && /^\d{4}-\d\d-\d\d$/.test(s) && Number.isFinite(Date.parse(s)) && new Date(s).toISOString().startsWith(s);
  return async (user,d,origin)=>{
    const {action,person,trainer,expiry,amount,machine,due,message}=d;
    const id=user?.id, today=new Date(Date.now()+19800000).toISOString().slice(0,10);
    if(action==='key' || action==='verify'){
      valid(origin && (origin===(process.env.APP_ORIGIN || 'https://fitcoach-production-440fe1d2.up.railway.app') ||
        (process.env.NODE_ENV!=='production' && /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin))));
      const rpID=new URL(origin).hostname;
      const register=!!d.register;
      if(register && !user?.name) fail(401,'Sign in first.');
      if(action==='key'){
        for(const [key,item] of pending) if(item.until<Date.now()) pending.delete(key);
        const options=register ? await auth.generateRegistrationOptions({rpID,rpName:'FitCoach',userName:user.name,
          userID:Buffer.from(String(id)),authenticatorSelection:{residentKey:'required',userVerification:'required'},
          excludeCredentials:all('SELECT id FROM keys WHERE person=?',id)}) :
          await auth.generateAuthenticationOptions({rpID,userVerification:'required'});
        pending.set(options.challenge,{register,id,until:Date.now()+120000,origin});
        return options;
      }
      const saved=pending.get(d.challenge);
      pending.delete(d.challenge);
      valid(saved && saved.register===register && saved.origin===origin && saved.id===id && saved.until>Date.now());
      const args={response:d.response,expectedOrigin:origin,expectedRPID:rpID,expectedChallenge:d.challenge,requireUserVerification:true};
      try {
        if(register){
          const result=await auth.verifyRegistrationResponse(args);
          if(result.verified){
            const c=result.registrationInfo.credential;
            run('INSERT INTO keys VALUES(?,?,?,?)',c.id,id,c.publicKey,c.counter);
            return {};
          }
        } else {
          const c=one('SELECT * FROM keys WHERE id=?',d.response.id);
          const result=await auth.verifyAuthenticationResponse({...args,credential:{...c,publicKey:c.pub}});
          if(result.verified && run('UPDATE keys SET counter=? WHERE id=? AND counter=?',result.authenticationInfo.newCounter,c.id,c.counter).changes)
            return {login:c.person};
        }
      } catch {}
      fail(401,'Passkey not verified.');
    }
    if(!id) fail(401,'Sign in first.');
    if(action==='diary'){
      if(d.day){
        valid(date(d.day) && d.day<=today && [d.pain,d.comfort].every(n=>Number.isInteger(n)&&n>=0&&n<=10));
        run('INSERT OR REPLACE INTO diary VALUES(?,?,?,?)',id,d.day,d.pain,d.comfort);
      }
      return {days:all('SELECT day,pain,comfort FROM diary WHERE person=? ORDER BY day DESC',id),
        sessions:all('SELECT movement,notes,completed FROM recovery_sessions JOIN recovery_moves ON recovery_sessions.owner=recovery_moves.owner AND move=recovery_moves.id WHERE recovery_moves.owner=? ORDER BY completed DESC',id)};
    }
    if(!user.name) fail(401,'Create an account to use this feature.');
    if(action==='circle'){
      if(d.leave) run('DELETE FROM circles WHERE person=?',id);
      else if(d.create || d.code){
        const invite=d.create ? randomUUID() : d.code;
        valid(d.create || typeof invite==='string' && one('SELECT person FROM circles WHERE code=?',invite));
        run('INSERT OR REPLACE INTO circles VALUES(?,?)',id,invite);
      }
      const code=one('SELECT code FROM circles WHERE person=?',id)?.code;
      return {code,rank:code ? all(`SELECT name,count(DISTINCT date(w.date,'+330 minutes')) days
        FROM circles JOIN users ON users.id=person LEFT JOIN workouts w ON w.owner=person
        AND date(w.date,'+330 minutes')>=date(?,'-6 days') WHERE code=? GROUP BY person ORDER BY days DESC,name`,today,code):[]};
    }
    const {role,gym}=clubs.read(user);
    if(!gym) fail(403,'Join this gym first.');
    const g=gym.id, owner=role==='owner';
    if(action==='visit'){
      const pass=passes.get(g);
      valid(pass && pass.until>Date.now() && pass.code===d.code && !owner);
      run('INSERT OR IGNORE INTO visits VALUES(?,?,?)',g,id,today);
    } else if(action!=='desk'){
      if(!owner) fail(403,'Gym owner only.');
      if(action==='qr'){
        valid(typeof origin==='string' && /^https?:\/\//.test(origin));
        const link=new URL('/',origin);
        valid(['https:','http:'].includes(link.protocol));
        link.searchParams.set('gym',g);
        if(machine){
          valid(gym.machines.some(m=>m.id===machine && Number.isInteger(d.unit) && d.unit>=1 && d.unit<=m.quantity));
          link.searchParams.set('unit',d.unit);
          link.searchParams.set('machine',machine);
        } else {
          const code=randomUUID();
          passes.set(g,{code,until:Date.now()+300000});
          link.searchParams.set('visit',code);
        }
        return {image:await QRCode.toDataURL(link.href,{width:400})};
      }
      if(action==='notice'){
        valid(typeof message==='string' && message.length<=400);
        run('INSERT OR REPLACE INTO notices VALUES(?,?)',g,message);
      } else if(action==='service'){
        valid(gym.machines.some(m=>m.id===machine) && date(due));
        run('INSERT OR REPLACE INTO servicing VALUES(?,?,?)',g,machine,due);
      } else {
        const belongs=(p,r)=>Number.isInteger(p)&&one('SELECT person FROM memberships JOIN users ON users.id=person WHERE gym=? AND person=? AND role=?',g,p,r);
        valid(belongs(person,'member'));
        if(action==='payment'){
          valid(Number.isInteger(amount)&&amount>0&&amount<=1000000&&typeof d.id==='string'&&d.id.length===36);
          run('INSERT OR IGNORE INTO receipts VALUES(?,?,?,?,?)',d.id,g,person,amount,today);
        } else {
          valid(action==='assign' && date(expiry) && (!trainer || belongs(trainer,'trainer')));
          run('INSERT OR REPLACE INTO dues VALUES(?,?,?,?)',g,person,expiry,trainer||null);
        }
      }
    }
    const result={today,message:one('SELECT message FROM notices WHERE gym=?',g)?.message,
      people:all(`SELECT m.person,u.name,u.role,d.expiry,d.trainer,t.name coach FROM memberships m JOIN users u ON m.person=u.id
        LEFT JOIN dues d ON d.person=m.person AND d.gym=m.gym LEFT JOIN memberships a ON a.person=d.trainer AND a.gym=m.gym
        LEFT JOIN users t ON t.id=a.person WHERE m.gym=? AND (? OR m.person=? OR d.trainer=?) ORDER BY u.name`,g,+owner,id,role==='trainer'?id:-1),
      receipts:all('SELECT name,amount,day FROM receipts JOIN users ON person=users.id WHERE gym=? AND (? OR person=?) ORDER BY receipts.rowid DESC',g,+owner,id),
      visits:all("SELECT name,day FROM visits JOIN users ON person=users.id WHERE gym=? AND (? OR person=?) AND substr(day,1,7)=? ORDER BY day DESC",g,+owner,id,today.slice(0,7))};
    if(owner) result.service=all('SELECT machine,due FROM servicing WHERE gym=?',g);
    return result;
  };
}
