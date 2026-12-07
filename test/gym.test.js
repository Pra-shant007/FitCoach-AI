import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { fees,gymService,monthlyQuote } from '../gym.js';
import { gymBilling } from '../billing.js';

test('existing accounts become members and gym data stays scoped to each role and gym', () => {
  const db = new DatabaseSync(':memory:');
  try {
    db.exec("CREATE TABLE users(id INTEGER PRIMARY KEY,name TEXT); INSERT INTO users(name) VALUES('member'),('trainer'),('owner'),('other');");
    const service = gymService(db,(status,message) => { throw Object.assign(new Error(message),{status}); });
    db.exec("UPDATE users SET role='owner' WHERE id IN(3,4); UPDATE users SET role='trainer' WHERE id=2");
    const [member,trainer,owner,other] = db.prepare('SELECT * FROM users ORDER BY id').all();
    assert.equal(member.role,'member');
    assert.ok(fees.owner > fees.member && fees.owner > fees.trainer);
    const gym = service.change('/api/gym/create',owner,{name:'East Gym',area:'Pune'}).gym;
    const west = service.change('/api/gym/create',other,{name:'West Gym',area:'Pune'}).gym;
    const machine = {gym:gym.id,name:'Chest press',quantity:2,exercise:'chestPress'};
    const jpeg = Buffer.from([255,216,255,224,255,217]);
    service.change('/api/gym/machine',owner,{...machine,photo:jpeg.toString('base64')});
    service.change('/api/gym/machine',owner,machine);
    service.change('/api/gym/machine',owner,{...machine,quantity:3});
    assert.throws(() => service.change('/api/gym/machine',other,machine),{status:403});
    assert.throws(() => service.change('/api/gym/machine',member,machine),{status:403});
    assert.throws(() => service.change('/api/gym/join',null,{gym:gym.id}),{status:401});
    const pending = service.change('/api/gym/join',member,{gym:gym.id,fullName:'A Member'});
    assert.equal(pending.gym,null);
    const machineId = service.read(owner).gym.machines[0].id;
    assert.throws(() => service.photo(member,machineId),{status:404});
    assert.throws(() => service.photo(other,machineId),{status:404});
    assert.equal(pending.application.state,'pending');
    assert.deepEqual(Object.keys(service.read(null).directory[0]),['id','name','area']);
    const review = {gym:gym.id,id:service.read(owner).gym.requests[0].id,state:'approved'};
    assert.throws(() => service.change('/api/gym/review',other,{...review,gym:west.id}),{status:409});
    service.change('/api/gym/review',owner,review);
    service.change('/api/gym/review',owner,review);
    const linked = service.read(member);
    assert.deepEqual(service.photo(member,machineId),jpeg);
    assert.equal(linked.gym.machines[0].exercise,'chestPress');
    assert.equal(linked.directory.length,2);
    assert.equal(linked.gym.machines.length,1);
    assert.equal(linked.gym.machines[0].quantity,3);
    assert.equal(linked.gym.trainerCode,undefined);
    assert.equal(linked.gym.people,undefined);
    assert.throws(() => service.change('/api/gym/join',trainer,{gym:gym.id,code:west.trainerCode}),{status:403});
    service.change('/api/gym/join',trainer,{gym:gym.id,code:gym.trainerCode});
    assert.equal(service.read(owner).gym.people.length,2);
    assert.equal(service.read(other).gym.people.length,0);
    const apply = {gym:west.id,fullName:'A Member',contact:'Example contact'};
    service.change('/api/gym/join',member,apply);
    assert.equal(service.read(member).gym.id,gym.id);
    const pendingWest = () => service.read(other).gym.requests[0].id;
    service.change('/api/gym/review',other,{gym:west.id,id:pendingWest(),state:'declined'});
    assert.equal(service.read(member).application.state,'declined');
    service.change('/api/gym/join',member,apply);
    service.change('/api/gym/review',other,{gym:west.id,id:pendingWest(),state:'approved'});
    assert.equal(service.read(owner).gym.people.length,1);
    assert.equal(service.read(other).gym.people[0].name,'member');
    assert.throws(() => service.photo(member,machineId),{status:404});
  } finally { db.close(); }
});

test('monthly checkout freezes the quote, reuses the payment link and confirms the provider amount',async () => {
  assert.deepEqual([[50,0],[51,2],[151,7],[200,80]].map(([c,q])=>monthlyQuote(c,q)),[2000,2700,3700,5000]);
  const db=new DatabaseSync(':memory:');
  try {
    db.exec('CREATE TABLE gyms(id INTEGER PRIMARY KEY); INSERT INTO gyms VALUES(1)');
    let link,creates=0;
    const provider=async (url,options)=>{
      if (options.method==='POST') {
        creates++;
        link={...JSON.parse(options.body),status:'created',amount_paid:0,short_url:'https://example.invalid/test'};
        return Response.json(link);
      }
      return Response.json({payment_links:link?[link]:[]});
    };
    const fail=(status,msg)=>{throw Object.assign(new Error(msg),{status});};
    const billing=gymBilling(db,fail,{RAZORPAY_KEY_ID:'test',RAZORPAY_KEY_SECRET:'test'},provider);
    const workspace={role:'owner',gym:{id:1,monthly:2400}};
    await assert.rejects(billing.checkout({...workspace,role:'member'}),{status:403});
    assert.equal((await billing.checkout(workspace)).url,link.short_url);
    workspace.gym.monthly=3200;
    assert.equal(billing.status(workspace.gym).amount,2400);
    assert.equal((await billing.checkout(workspace)).url,link.short_url);
    link.status='paid'; link.amount_paid=1;
    await assert.rejects(billing.checkout(workspace),{status:502});
    link.amount_paid=240000;
    assert.equal((await billing.checkout(workspace)).paid,true);
    assert.equal(billing.status(workspace.gym).paid,1);
    assert.equal(creates,1);
  } finally { db.close(); }
});
