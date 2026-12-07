import test from 'node:test';
import assert from 'node:assert/strict';
import { setImmediate } from 'node:timers/promises';
import { createPoseModel, track } from '../public/pose.js';

test('a stalled script can be retried, and a frozen inference releases the camera', async t => {
  const window = {};
  let script, removed = false, stopped = false, frame, feedback;
  const media = {getTracks:() => [{stop(){stopped=true;}}], getVideoTracks:() => [{}]};
  const globals = {
    window,
    document:{createElement:() => ({remove(){removed=true;}}), head:{append(node){script=node;}}},
    navigator:{mediaDevices:{getUserMedia:async () => media}},
    requestAnimationFrame:callback => {frame=callback;return 1;},
    cancelAnimationFrame:() => {}
  };
  for (const [key,value] of Object.entries(globals)) {
    const previous = Object.getOwnPropertyDescriptor(globalThis,key);
    Object.defineProperty(globalThis,key,{value,configurable:true});
    t.after(() => previous ? Object.defineProperty(globalThis,key,previous) : delete globalThis[key]);
  }
  t.mock.timers.enable({apis:['setTimeout']});
  const failed = assert.rejects(createPoseModel(),/unavailable/);
  t.mock.timers.tick(30000);
  await failed;
  assert.ok(removed);
  const oldScript = script, retry = createPoseModel();
  assert.notEqual(script,oldScript);
  let complete, closed = false;
  window.Pose = class {
    setOptions() {}
    onResults() {}
    send() { return new Promise(resolve => { complete=resolve; }); }
    async close() { closed=true; }
  };
  script.onload();
  await retry;
  const video = {play:async () => {}};
  track(video,{getContext:() => ({})},'curl',assert.fail,message => {feedback=message;});
  await setImmediate();
  const pending = frame();
  t.mock.timers.tick(45000);
  assert.match(feedback,/manual counting/);
  assert.ok(stopped);
  assert.equal(video.srcObject,null);
  complete();
  await pending;
  assert.ok(closed);
});
