import { exercises } from './exercises.js';
const base = 'https://cdn.jsdelivr.net/npm/@mediapipe/pose@0.5.1675469404/';
let loading;
function loadModel() {
  if (window.Pose) return Promise.resolve();
  if (!loading) loading = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = base + 'pose.js';
    function finish(ok) {
      clearTimeout(timer);
      script.onload = script.onerror = null;
      if (ok) resolve();
      else { loading = null; script.remove(); reject(new Error('Pose model unavailable.')); }
    }
    const timer = setTimeout(() => finish(false),30000);
    script.onload = () => finish(typeof window.Pose === 'function');
    script.onerror = () => finish(false);
    document.head.append(script);
  });
  return loading;
}
function difference(a,b) {
  const delta = Math.abs(a-b);
  return Math.min(delta,360-delta);
}
// Pairs measure segment tilt. Triples measure a joint angle, accounting for video aspect ratio.
function measure([a,b,c], width, height) {
  const x = (b.x-a.x)*width, y = (b.y-a.y)*height;
  if (Math.hypot(x,y) < 3) return NaN;
  if (!c) return Math.atan2(x,y)*180/Math.PI;
  const cx = (c.x-b.x)*width, cy = (c.y-b.y)*height;
  if (Math.hypot(cx,cy) < 3) return NaN;
  return difference(Math.atan2(-y,-x)*180/Math.PI, Math.atan2(cy,cx)*180/Math.PI);
}
function formCoach({check, setup}) {
  let reference, holdingSince, holdingTilt, driftSince, driftBand, sustained = 0, warned = false, previous;
  const limit = check.tolerance ?? 18;
  return (tilt, atStart, rep, now) => {
    if (holdingSince === undefined || (reference === undefined && difference(tilt, holdingTilt) > 6)) {
      holdingSince = now;
      holdingTilt = tilt;
    }
    if (reference === undefined) {
      if (!atStart) holdingSince = undefined;
      else if (now - holdingSince >= 550) reference = check.target ?? holdingTilt;
      if (reference === undefined) return { calibrating:true, cue:setup + ' Hold the start briefly.' };
    }
    const drift = difference(tilt, reference);
    const band = drift >= limit ? 2 : drift >= limit*0.55 ? 1 : 0;
    if (band !== driftBand) { driftBand = band; driftSince = now; }
    if (band) {
      driftSince ??= now;
      if (now - driftSince >= 250) sustained = Math.max(sustained, drift);
    } else driftSince = undefined;
    const warning = sustained >= limit && !warned;
    if (warning) warned = true;
    const result = { reference, warning, mild:band===1, adjusting: warned && drift >= limit*2/3 };
    if (rep) {
      const improved = previous >= limit && sustained <= previous - limit*0.4;
      const steady = sustained < limit*2/3;
      result.review = { steady, improved, drifted:warned };
      result.cue = improved ? check.focus + ' improved on that rep. Keep going!' :
        steady ? 'Nice rep! ' + check.praise : 'Next rep: ' + check.correction;
      previous = sustained;
      sustained = 0; warned = false; driftSince = undefined;
    } else if (result.adjusting) result.cue = check.correction;
    else if (!atStart) result.cue = 'Keep the movement smooth. Finish the full rep.';
    return result;
  };
}
export async function createPoseModel() {
  await loadModel();
  return new window.Pose({locateFile: file => base + file});
}
export function counter(exercise) {
  const profile = exercises[exercise];
  const required = [...new Set([...profile.motion,...profile.check.points])];
  let peak, phase = 0, lastSide = -1;
  let coach, lastFrame;
  return (points, width, height, now = performance.now()) => {
    const confidence = [0,1].map(side => Math.min(...required.map(i => {
      const p = points?.[i+side];
      return p && p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1 ? p.visibility ?? 0 : 0;
    })));
    const side = lastSide >= 0 && confidence[lastSide] >= .65 ? lastSide : Number(confidence[1] > confidence[0]);
    const joints = profile.motion.map(i => points?.[i+side]);
    const checked = profile.check.points.map(i => points?.[i+side]);
    const visible = confidence[side] >= .65;
    const angle = visible ? measure(joints,width,height) : NaN;
    const form = visible ? measure(checked,width,height) : NaN;
    if (!Number.isFinite(angle) || !Number.isFinite(form)) {
      phase = 0; lastSide = -1; return { trackingLost:true, cue:(joints.some(p=>p && (p.x<0||p.x>1||p.y<0||p.y>1))?'Step back into frame. ':'Adjust the camera. ') + profile.setup };
    }
    if (side !== lastSide || now - lastFrame > 800) {
      phase = 0;
      coach = formCoach(profile);
    }
    lastFrame = now;
    lastSide = side;
    const [start,end] = profile.limits;
    const atStart = start > end ? angle >= start : angle <= start;
    const atEnd = start > end ? angle <= end : angle >= end;
    const rep = phase === 2 && atStart;
    const coaching = coach(form, atStart, rep, now);
    if (coaching.calibrating) return { joints, ...coaching };
    if(!phase || (atStart && !rep)) peak=angle;
    else peak=start>end ? Math.min(peak,angle) : Math.max(peak,angle);
    const measured=Math.round(peak);
    if(rep) peak=angle;
    if (atStart) phase = 1;
    else if (phase === 1 && atEnd) phase = 2;
    return { joints, checked, peak:measured, rep, cue: phase === 2 ? 'Return to the starting position.' :
      phase === 1 ? 'Tracking your movement.' : 'Move to the starting position.', ...coaching };
  };
}
// Check a stable segment or joint against the user's own start, without a rep or range goal.
export function stabilityCheck({points, setup, correction, focus, tolerance, vertical}, side = 0) {
  let coach, lastFrame, previousSide;
  const lost = { trackingLost:true, cue:'Reframe and return to the start. ' + setup };
  return (landmarks, width, height, now = performance.now()) => {
    function visible(offset) {
      return points.every(i => {
        const p = landmarks?.[i+offset];
        return p && p.visibility >= .65 && p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1;
      });
    }
    // A chosen working leg must never silently switch to the resting leg.
    const offset = side === null ? [previousSide ?? 0, 1-(previousSide ?? 0)].find(visible) : side;
    if (offset === undefined || !visible(offset)) { coach = null; return lost; }
    const joints = points.map(i => landmarks[i+offset]);
    const angle = measure(joints,width,height);
    const [a,b] = joints;
    const dx = Math.abs(b.x-a.x)*width, dy = Math.abs(b.y-a.y)*height;
    if (!Number.isFinite(angle) || Math.hypot(dx,dy) < Math.min(width,height)*.055 ||
        (vertical !== undefined && vertical !== (dy > dx))) {
      coach = null;
      return lost;
    }
    if (!coach || previousSide !== offset || now-lastFrame > 800)
      coach = formCoach({check:{tolerance,correction},setup:'Hold your prescribed start position.'});
    previousSide = offset;
    lastFrame = now;
    const result = coach(angle,true,false,now);
    if (result.calibrating) return {joints, calibrating:true, cue:'Hold your prescribed start position briefly.'};
    const drift = difference(angle,result.reference);
    return {joints, checked:joints, reference:result.reference, adjusting:result.adjusting,
      cue:result.adjusting ? correction : drift >= tolerance*.55 ? 'Checking ' + focus + '…' : 'Steady ' + focus + '. Nice control.'};
  };
}
// Dispose immediately on pause, including when a permission prompt or model load is pending.
export function track(video, canvas, exercise, onPose, onError) {
  let active = true, stream, model, frame, sending = false, watchdog;
  const count = typeof exercise === 'function' ? exercise : counter(exercise);
  const ctx = canvas.getContext('2d');
  function stop() {
    active = false;
    clearTimeout(watchdog);
    cancelAnimationFrame(frame);
    stream?.getTracks().forEach(track => track.stop());
    if (video.srcObject === stream) video.srcObject = null;
    if (model && !sending) { model.close().catch(() => {}); model = null; }
  }
  function expectFrame(ms) {
    clearTimeout(watchdog);
    watchdog = setTimeout(() => {
      stop();
      onError('Camera tracking timed out. You can finish this set with manual counting.');
    },ms);
  }
  async function loop() {
    try {
      sending = true;
      await model.send({ image: video });
      if (active) frame = requestAnimationFrame(loop);
    } catch { if (active) onError('Tracking interrupted. Continue with manual counting.'); }
    finally { sending = false; if (!active) stop(); }
  }
  (async () => {
    expectFrame(45000);
    if (!navigator.mediaDevices?.getUserMedia) throw new Error('Camera needs HTTPS or localhost.');
    stream = await navigator.mediaDevices.getUserMedia({video:{facingMode:'user'},audio:false});
    if (!active) return stop();
    stream.getVideoTracks()[0].onended = () => { if (active) onError('Camera disconnected. Manual counting is ready.'); };
    video.srcObject = stream;
    await video.play();
    model = await createPoseModel();
    if (!active) return stop();
    model.setOptions({modelComplexity:1,smoothLandmarks:true});
    model.onResults(results => {
      if (!active) return;
      expectFrame(10000);
      if (canvas.width !== video.videoWidth || canvas.height !== video.videoHeight) {
        canvas.width = video.videoWidth; canvas.height = video.videoHeight;
      }
      ctx.clearRect(0,0,canvas.width,canvas.height);
      const result = count(results.poseLandmarks,canvas.width,canvas.height);
      if (result.joints) {
        ctx.beginPath();
        result.joints.forEach((p,i) => ctx[i ? 'lineTo' : 'moveTo'](p.x*canvas.width,p.y*canvas.height));
        ctx.strokeStyle = '#c5f76a'; ctx.lineWidth = 5; ctx.stroke();
        if (result.checked) {
          ctx.beginPath();
          result.checked.forEach((p,i) => ctx[i ? 'lineTo' : 'moveTo'](p.x*canvas.width,p.y*canvas.height));
          ctx.strokeStyle = result.adjusting ? '#ff706e' : result.mild ? '#ffcf63' : '#95ed87'; ctx.stroke();
        }
        if (result.checked?.length === 2) {
          const [origin, end] = result.checked;
          const x = origin.x*canvas.width, y = origin.y*canvas.height;
          const length = Math.hypot(end.x*canvas.width-x,end.y*canvas.height-y);
          const radians = result.reference*Math.PI/180;
          ctx.save(); ctx.beginPath(); ctx.setLineDash([6,6]); ctx.lineWidth = 2; ctx.strokeStyle = 'white';
          ctx.moveTo(x,y); ctx.lineTo(x+length*Math.sin(radians),y+length*Math.cos(radians));
          ctx.stroke(); ctx.restore();
        }
      }
      onPose(result);
    });
    frame = requestAnimationFrame(loop);
  })().catch(error => { if (active) onError(error.name === 'NotAllowedError' ? 'Camera permission denied. Manual counting is ready.' : 'Camera or pose model unavailable. Manual counting is ready.'); });
  return stop;
}
