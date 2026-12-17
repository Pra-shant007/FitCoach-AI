import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { counter } from '../public/pose.js';
import { exercises } from '../public/exercises.js';
import { createDemo, demoPose } from '../public/demo.js';
import { goals, validProfile, weeklyPlan } from '../public/plan.js';
import { photoFeedback } from '../public/setup.js';

const baseline = {height:172,weight:68,level:'beginner',gear:'body',days:3,minutes:25,goal:'form'};
test('every exercise renders distinct animated front and side views at the same rep progress', t => {
  let path = [], scheduled;
  const noop = () => {};
  const ctx = {scale:noop,save:noop,restore:noop,translate:noop,rotate:noop,fill:noop,stroke:noop,beginPath:noop,
    clearRect:() => {path = [];},moveTo:(...p) => path.push(p),lineTo:(...p) => path.push(p),arc:(...p) => path.push(p)};
  const fields = {'canvas':{width:640,height:428,getContext:() => ctx},'.demo-controls button':{},
    input:{setAttribute:noop},h2:{},output:{}};
  const buttons = ['front','side'].map(view => ({dataset:{view},setAttribute:noop}));
  for (const [key,value] of Object.entries({matchMedia:() => ({matches:true}),document:{hidden:false,addEventListener:noop},
    requestAnimationFrame:cb => {scheduled=cb;return 1;},cancelAnimationFrame:() => {scheduled=null;}})) {
    const original = Object.getOwnPropertyDescriptor(globalThis,key);
    Object.defineProperty(globalThis,key,{value,configurable:true});
    t.after(() => { if (original) Object.defineProperty(globalThis,key,original); else delete globalThis[key]; });
  }
  const panel = {querySelector:key => fields[key],querySelectorAll:() => buttons};
  const show = createDemo(panel);
  for (const [id,exercise] of Object.entries(exercises)) {
    show(id,exercise.name,true);
    fields.input.value=0; fields.input.oninput();
    buttons[0].onclick(); const frontStart=path;
    fields.input.value=45; fields.input.oninput();
    const frontPeak=path;
    assert.notDeepEqual(frontPeak,frontStart,id+' front movement');
    buttons[1].onclick(); const sidePeak=path;
    assert.notDeepEqual(frontPeak,sidePeak,id+' angle');
    assert.equal(fields.input.value,45);
    assert.ok(path.flat().every(Number.isFinite));
    fields['.demo-controls button'].onclick(); scheduled(0); scheduled(240);
    assert.ok(fields.input.value>45);
    show(id,exercise.name,false); assert.equal(scheduled,null);
  }
});
test('plans respect available days, equipment, session length and training goal', () => {
  for (const goal of Object.keys(goals)) for (const gear of ['body','weights']) {
    for (const minutes of [15,25,40]) for (const days of [2,3,4]) {
      const profile = {...baseline,goal,gear,minutes,days};
      assert.ok(validProfile(profile));
      const plan = weeklyPlan(profile);
      assert.equal(plan.length,days);
      for (const session of plan) {
        assert.equal(session.exercises.length,({15:2,25:3,40:4})[minutes]);
        for (const id of session.exercises) {
          assert.ok(exercises[id]);
          if (gear === 'body') assert.ok(['squat','chair','pushup','incline','hinge','kneePushup','kneeExtension'].includes(id));
        }
      }
    }
  }
  assert.notDeepEqual(weeklyPlan(baseline),weeklyPlan({...baseline,goal:'strength'}));
  assert.equal(validProfile({...baseline,weight:-1}),false);
});
test('photo feedback requires visible body landmarks for a stance measurement', () => {
  const points = [];
  for (const i of [11,12,23,24,25,26,27,28]) {
    points[i] = {x:i%2 ? .4 : .6,y:i<13 ? .3 : i<25 ? .6 : .9,visibility:1};
  }
  assert.match(photoFeedback(points,640,480),/1.0×/);
  points[11].visibility = .1;
  assert.match(photoFeedback(points,640,480),/unclear/);
});

test('each animated demonstration completes one on-target rep for its own coach', () => {
  for (const id of Object.keys(exercises)) {
    const count = counter(id);
    const reviews = [];
    let now = 0;
    function sample(t) {
      const pose = demoPose(id,t);
      const points = [];
      const joints = {11:pose.shoulder,13:pose.elbow,15:pose.hand,23:pose.hip,25:pose.knee,
        27:pose.ankle,29:pose.ankle,31:[pose.ankle[0]+8,pose.ankle[1]+2]};
      for (const [index,[x,y]] of Object.entries(joints)) points[index] = {x:x/320,y:y/214,visibility:1};
      const result = count(points,320,214,now += 40);
      if (result.rep) reviews.push(result.review);
    }
    for (let i=0; i<16; i++) sample(0);
    for (let i=0; i<=120; i++) sample((1-Math.cos(i*Math.PI/60))/2);
    assert.deepEqual(reviews,[{steady:true,improved:false,drifted:false}],id);
  }
});

// Build a visible skeleton with independently specified rep and form angles.
function poseFrame(profile, bend, deviation, side = 0) {
  const points = [];
  const at = (x,y) => ({x,y,visibility:1});
  const step = (origin, degrees) => at(origin.x + .12*Math.cos(degrees*Math.PI/180),
                                       origin.y + .12*Math.sin(degrees*Math.PI/180));
  const direction = (a,b) => Math.atan2(b.y-a.y,b.x-a.x)*180/Math.PI;
  const [u,v,w] = profile.check.points;
  points[v] = at(.5,.5);
  if (w === undefined) {
    points[u] = step(points[v],90 + deviation);
  } else {
    points[u] = step(points[v],0);
    points[w] = step(points[v],(profile.check.target ?? 100) - deviation);
  }
  const [a,b,c] = profile.motion;
  points[b] ??= at(.45,.4);
  if (points[c]) points[a] = step(points[b],direction(points[b],points[c]) + bend);
  else {
    points[a] ??= step(points[b],0);
    points[c] = step(points[b],direction(points[b],points[a]) + bend);
  }
  const landmarks = [];
  points.forEach((p,i) => { landmarks[i+side] = p; });
  return landmarks;
}
for (const [id,profile] of Object.entries(exercises)) {
  test(profile.name + ' calibrates, corrects, praises improvement and resets on occlusion', () => {
    const count = counter(id);
    let time = 0;
    const [start,end] = profile.limits;
    const frame = (bend, drift = 0) => count(poseFrame(profile,bend,drift,1),500,500,time += 150);
    // Move just past the thresholds to avoid rounding at their boundaries.
    const sign = Math.sign(start-end);
    const home = start+sign*2, peak = end-sign*2;
    assert.ok(frame(peak).calibrating);
    for (let i=0; i<5; i++) frame(home);
    assert.equal(frame(peak,35).warning,false);
    frame(peak,35);
    assert.equal(frame(peak,35).cue,profile.check.correction);
    assert.equal(frame(peak,35).warning,false);
    const corrected = frame(home);
    assert.ok(corrected.rep);
    assert.ok(corrected.review.drifted);
    frame(peak);
    const improved = frame(home);
    assert.ok(improved.review.improved);
    assert.ok(improved.review.steady);
    frame(peak);
    assert.ok(frame(home).cue.includes(profile.check.praise));
    frame(peak);
    const incomplete = poseFrame(profile,peak,0,1);
    incomplete[profile.check.points[0]+1].visibility = .2;
    assert.ok(count(incomplete,500,500,time += 150).trackingLost);
    assert.ok(frame(home).calibrating);
  });
}
test('curl coach calibrates, corrects sustained movement once and recognizes improvement', () => {
  const count = counter('curl');
  let now = 0;
  function frame(bend, tilt = 0) {
    const points = [];
    const rad = degrees => degrees * Math.PI / 180;
    const point = (x,y) => ({ x,y,visibility:1 });
    const elbow = point(.5,.5);
    points[11] = point(.5-.15*Math.sin(rad(tilt)),.5-.15*Math.cos(rad(tilt)));
    points[13] = elbow;
    points[15] = point(.5-.15*Math.sin(rad(tilt+bend)),.5-.15*Math.cos(rad(tilt+bend)));
    return count(points,500,500,now += 150);
  }
  assert.ok(frame(175).calibrating);
  for (let i=0; i<4; i++) frame(175);
  assert.equal(frame(45,30).warning,false);
  assert.equal(frame(45,30).warning,false);
  assert.equal(frame(45,30).warning,true);
  assert.equal(frame(45,30).warning,false);
  assert.deepEqual(frame(175).review,{steady:false,improved:false,drifted:true});
  frame(45,2);
  assert.deepEqual(frame(175).review,{steady:true,improved:true,drifted:false});
  frame(45,30); // A single noisy frame does not earn a correction.
  assert.deepEqual(frame(175).review,{steady:true,improved:false,drifted:false});
  frame(45);
  assert.ok(count(null,500,500,now += 150).trackingLost);
  assert.ok(frame(175).calibrating);
  assert.equal(frame(45).review,undefined);
});
test('private history survives signup, logout, login, retries and server restart', async () => {
  const dir = await mkdtemp(join(tmpdir(),'fitcoach-test-'));
  let child, origin;
  async function start() {
    child = spawn(process.execPath,['server.js'],{env:{...process.env,DATA_DIR:dir,PORT:'0',HOST:'127.0.0.1'}});
    const [out] = await once(child.stdout,'data');
    origin = String(out).trim().split(' ').pop().replace('localhost','127.0.0.1');
  }
  async function stop() { const done = once(child,'exit'); child.kill(); await done; }
  async function call(path, body, cookie = '') {
    return fetch(origin+'/api/'+path,{method:body ? 'POST':'GET',headers:{cookie,'Content-Type':'application/json'},body:body && JSON.stringify(body)});
  }
  try {
    await start();
    const record = {id:crypto.randomUUID(),exercise:'curl',reps:4,sets:1,seconds:15,reviewed:4,steady:3};
    const saved = await call('workouts',record);
    assert.equal(saved.status,200);
    const cookie = res => res.headers.get('set-cookie').split(';')[0];
    const guest = cookie(saved);
    const exercise = {action:'add',id:crypto.randomUUID(),area:'Knee',injury:'Left',
      movement:'Extension',notes:'Follow prescribed range',unit:'reps',target:3};
    const complete = {action:'complete',id:exercise.id,session:crypto.randomUUID()};
    assert.equal((await call('recovery',{...exercise,target:0},guest)).status,400);
    for (const action of [exercise,exercise,complete,complete]) {
      assert.equal((await call('recovery',action,guest)).status,200);
    }
    assert.deepEqual(await (await call('recovery')).json(),[]);
    assert.equal((await call('recovery',complete)).status,404);
    assert.equal((await call('profile',{...baseline,photo:'extra'},guest)).status,400);
    assert.equal((await call('profile',baseline,guest)).status,200);
    assert.deepEqual((await (await call('history',null,guest)).json()).profile,baseline);
    assert.equal((await (await call('history')).json()).profile,null);
    await call('workouts',record,guest);
    assert.equal((await (await call('history',null,guest)).json()).workouts.length,1);
    assert.equal((await (await call('history')).json()).workouts.length,0);
    assert.equal((await call('workouts',{...record,reps:-1},guest)).status,400);
    assert.equal((await call('workouts',{...record,steady:5},guest)).status,400);
    const account = {name:'tester',password:'sample-password-42'};
    const signed = cookie(await call('register',account,guest));
    await call('logout',{},signed);
    assert.equal((await (await call('history',null,signed)).json()).workouts.length,0);
    await stop(); await start();
    assert.equal((await call('login',{...account,password:'wrong-password'})).status,401);
    const again = cookie(await call('login',account));
    const plan = await (await call('recovery',null,again)).json();
    assert.equal(plan.length,1);
    assert.equal(plan[0].sessions,1);
    assert.equal(plan[0].injury,'Left');
    assert.deepEqual(await (await call('recovery',{action:'remove',id:exercise.id},again)).json(),[]);
    const history = await (await call('history',null,again)).json();
    assert.equal(history.name,'tester'); assert.equal(history.workouts[0].id,record.id);
    assert.deepEqual(history.profile,baseline);
    assert.equal(history.workouts[0].steady,3);
    for (const exercise of Object.keys(exercises)) {
      const saved = await call('workouts',{...record,id:crypto.randomUUID(),exercise},again);
      assert.equal(saved.status,200,exercise);
    }
    const all = await (await call('history',null,again)).json();
    assert.deepEqual(new Set(all.workouts.map(item => item.exercise)), new Set(Object.keys(exercises)));
    assert.equal((await call('workouts',{...record,exercise:'unknown'},again)).status,400);
  } finally { if (child && child.exitCode === null && !child.killed) await stop(); await rm(dir,{recursive:true,force:true}); }
});
