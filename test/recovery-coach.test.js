import test from 'node:test';
import assert from 'node:assert/strict';
import { recoveryMoves, drawRecovery } from '../public/recovery-coach.js';
import { stabilityCheck } from '../public/pose.js';

function frame({points,vertical},drift = false,side = 0) {
  const landmarks = [];
  const positions = vertical ? [[200,300],[drift ? 270 : 200,180]] :
    [[200,200],[320,drift && points.length===2 ? 260 : 200],[440,drift ? 260 : 200]];
  points.forEach((id,i) => {
    const [x,y] = positions[i];
    landmarks[id+side] = {x:x/640,y:y/480,visibility:.99};
  });
  return landmarks;
}

test('all recovery demos animate and their checks distinguish drift, recovery and missing landmarks', () => {
  const paths = new Set();
  for (const [name,profile] of Object.entries(recoveryMoves)) {
    function draw(t) {
      const path = [];
      const record = (...numbers) => path.push(...numbers);
      const noop = () => {};
      drawRecovery({clearRect:noop,beginPath:noop,fill:noop,stroke:noop,moveTo:record,lineTo:record,arc:record},name,t);
      assert.ok(path.every(Number.isFinite),name);
      return path;
    }
    const peak = draw(1);
    assert.notDeepEqual(draw(0),peak,name);
    assert.notDeepEqual(draw(.4),peak,name);
    paths.add(JSON.stringify(peak));
    const check = stabilityCheck(profile,profile.side);
    const read = (time,drift) => check(frame(profile,drift),640,480,time);
    assert.ok(read(0).calibrating,name);
    assert.equal(read(600).adjusting,false,name);
    assert.equal(read(700,true).adjusting,false,name);
    assert.equal(read(1000,true).cue,profile.correction,name);
    assert.equal(read(1100).adjusting,false,name);
    assert.ok(check([],640,480,1200).trackingLost,name);
    assert.ok(read(1300).calibrating,name);
    assert.ok(read(2300).calibrating,name);
  }
  assert.equal(paths.size,11);
});

test('a poor view cannot substitute the other leg or calibrate against hidden landmarks', () => {
  const profile = recoveryMoves['Straight-leg raise'];
  const check = stabilityCheck(profile,1);
  assert.ok(check(frame(profile),640,480,0).trackingLost);
  const right = frame(profile,false,1);
  assert.ok(check(right,640,480,10).calibrating);
  right[26].visibility = .4;
  assert.ok(check(right,640,480,620).trackingLost);
  right[26].visibility = 1;
  right[28].y = -1;
  assert.ok(check(right,640,480,720).trackingLost);
});
