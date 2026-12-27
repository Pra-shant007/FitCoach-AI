import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import QRCode from 'qrcode';
import { gymService } from '../gym.js';
import { extras } from '../extras.js';

function setup(t){
  const db=new DatabaseSync(':memory:');
  t.after(()=>db.close());
  db.exec("CREATE TABLE users(id INTEGER PRIMARY KEY,name TEXT); INSERT INTO users(name) VALUES('sam'),('trainer'),('owner'),('other'); CREATE TABLE workouts(owner INTEGER,date TEXT);");
  const fail=(status,message)=>{throw Object.assign(new Error(message),{status})};
  const clubs=gymService(db,fail);
  db.exec("UPDATE users SET role='owner' WHERE id IN(3,4); UPDATE users SET role='trainer' WHERE id=2");
  const [member,trainer,owner,other]=db.prepare('SELECT * FROM users ORDER BY id').all();
  const gym=clubs.change('/api/gym/create',owner,{name:'Test gym',area:'Delhi'}).gym;
  clubs.change('/api/gym/create',other,{name:'Other gym',area:'Pune'});
  clubs.change('/api/gym/join',trainer,{gym:gym.id,code:gym.trainerCode});
  clubs.change('/api/gym/join',member,{gym:gym.id,fullName:'Sam Test'});
  clubs.change('/api/gym/review',owner,{gym:gym.id,id:clubs.read(owner).gym.requests[0].id,state:'approved'});
  const extra=extras(db,fail,clubs);
  const call=(user,action,data={})=>extra(user,{action,...data},'https://example.com');
  return {call,member,trainer,owner,other};
}

test('membership, receipts and announcements stay within their gym',async t=>{
  const {call,owner,member,trainer,other}=setup(t);
  const assignment={person:member.id,trainer:trainer.id,expiry:'2027-02-01'};
  await assert.rejects(call(other,'assign',assignment),{status:400});
  await assert.rejects(call(member,'assign',assignment),{status:403});
  await call(owner,'assign',assignment);
  assert.equal((await call(member,'desk')).people[0].coach,trainer.name);
  const payment={person:member.id,id:crypto.randomUUID(),amount:1200};
  await call(owner,'payment',payment);
  await call(owner,'payment',payment);
  await call(owner,'notice',{message:'Open at 6'});
  assert.equal((await call(member,'desk')).receipts.length,1);
  assert.equal((await call(member,'desk')).message,'Open at 6');
  for(const person of [trainer,other])assert.equal((await call(person,'desk')).receipts.length,0);
});

test('attendance is single-day and rotating the QR invalidates the old code',async t=>{
  const {call,owner,member}=setup(t);
  t.mock.method(QRCode,'toDataURL',url=>new URL(url).searchParams.get('visit'));
  const {image:code}=await call(owner,'qr');
  await call(member,'visit',{code});
  assert.equal((await call(member,'visit',{code})).visits.length,1);
  await call(owner,'qr');
  await assert.rejects(call(member,'visit',{code}),{status:400});
  await assert.rejects(call(member,'qr'),{status:403});
});

test('challenge rankings require an invite and respect leaving',async t=>{
  const {call,member,other}=setup(t);
  const {code}=await call(member,'circle',{create:true});
  assert.equal((await call(other,'circle')).rank.length,0);
  assert.equal((await call(other,'circle',{code})).rank.length,2);
  await call(other,'circle',{leave:true});
  assert.equal((await call(member,'circle')).rank.length,1);
});
