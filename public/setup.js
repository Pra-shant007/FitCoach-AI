import { createPoseModel } from './pose.js';
import { goals, weeklyPlan } from './plan.js';
import { exercises } from './exercises.js';

const $ = id => document.getElementById(id);
export function photoFeedback(points,width,height) {
  const visible = i => points?.[i]?.visibility >= .65 && points[i].x > 0 && points[i].x < 1 &&
    points[i].y > 0 && points[i].y < 1;
  if (![11,12,23,24,25,26,27,28].every(visible)) return 'Full body unclear. Face forward and include both shoulders, hips, knees and ankles, then retake.';
  const shoulderWidth = Math.abs(points[11].x-points[12].x)*width;
  const trunkHeight = Math.abs(points[11].y-points[23].y)*height;
  if (shoulderWidth < .35*trunkHeight || shoulderWidth < 10) return 'Try a straight-on photo so both shoulders are visible across the frame.';
  const ratio = Math.abs(points[27].x-points[28].x)*width/shoulderWidth;
  return 'Shoulders, hips, knees and ankles detected. In this front view your ankle spacing is about ' +
    ratio.toFixed(1) + '× your shoulder width.';
}
export function trainingSetup(api,selectWorkout) {
  const dialog = $('setupDialog'), video = $('snapshotVideo'), photo = $('snapshot');
  const details = $('detailsStep'), goal = $('goalStep');
  let saved = null, stream, version = 0, saving = false, analysisTimer;
  function release() {
    stream?.getTracks().forEach(track => track.stop());
    stream = null; video.srcObject = null; video.hidden = true;
    $('capturePhoto').hidden = true; $('enablePhoto').disabled = false;
  }
  function resetPhoto() {
    clearTimeout(analysisTimer);
    version++; release(); photo.width = 1; photo.height = 1; photo.hidden = true;
    $('photoFile').value = ''; $('photoNext').hidden = true; $('photoResult').textContent = '';
  }
  function step(next) {
    for (const section of [$('photoStep'),details,goal]) section.hidden = section !== next;
    $('setupTitle').textContent = next === details ? 'Your measurements & schedule' : next === goal ? 'Choose your training goal' : 'Body check-in';
  }
  $('openSetup').onclick = () => {
    details.reset(); goal.reset();
    for (const [key,value] of Object.entries(saved || {})) (details.elements[key] || goal.elements[key]).value = value;
    $('planError').textContent = ''; resetPhoto(); step($('photoStep')); dialog.showModal();
  };
  dialog.onclose = () => { resetPhoto(); details.reset(); goal.reset(); };
  dialog.oncancel = e => { if (saving) e.preventDefault(); };
  $('exitSetup').onclick = () => { if (!saving) dialog.close(); };
  $('enablePhoto').onclick = async () => {
    resetPhoto(); const attempt = version;
    $('enablePhoto').disabled = true;
    try {
      const media = await navigator.mediaDevices.getUserMedia({video:{facingMode:'user'},audio:false});
      if (attempt !== version || !dialog.open) { media.getTracks().forEach(t => t.stop()); return; }
      stream = media; video.srcObject = media; video.hidden = false; await video.play();
      if (attempt === version) $('capturePhoto').hidden = false;
    } catch {
      if (attempt === version) { release(); $('photoResult').textContent = 'Camera unavailable. Choose an existing photo or continue with measurements.'; }
    }
  };
  async function analyse(source,width,height) {
    if (!width || !height) return;
    const attempt = ++version;
    const scale = Math.min(1,800/Math.max(width,height));
    photo.width = Math.max(1,Math.round(width*scale)); photo.height = Math.max(1,Math.round(height*scale));
    const ctx = photo.getContext('2d'); ctx.drawImage(source,0,0,photo.width,photo.height);
    release(); photo.hidden = false;
    $('photoResult').textContent = 'Checking visible joints on this device…';
    $('photoNext').hidden = false; $('photoNext').disabled = true;
    analysisTimer = setTimeout(() => {
      if (attempt !== version) return;
      version++; // Ignore late model output after the user is offered the fallback.
      $('photoResult').textContent = 'Pose analysis timed out. Continue with your measurements or retake the photo.';
      $('photoNext').disabled = false;
    },45000);
    let model;
    try {
      model = await createPoseModel();
      if (attempt !== version) return;
      model.setOptions({modelComplexity:1,staticImageMode:true,smoothLandmarks:false});
      model.onResults(({poseLandmarks:points}) => {
        if (attempt !== version) return;
        $('photoResult').textContent = photoFeedback(points,photo.width,photo.height);
        ctx.fillStyle = '#c5f76a';
        for (const i of [11,12,23,24,25,26,27,28]) {
          if (points?.[i]?.visibility >= .65) {
            ctx.beginPath(); ctx.arc(points[i].x*photo.width,points[i].y*photo.height,3,0,Math.PI*2); ctx.fill();
          }
        }
      });
      await model.send({image:photo});
    } catch {
      if (attempt === version) $('photoResult').textContent = 'Photo ready. Pose analysis unavailable. You can continue with your measurements.';
    } finally {
      if (attempt === version) {
        clearTimeout(analysisTimer);
        $('photoNext').disabled = false;
      }
      if (model) await model.close().catch(() => {});
    }
  }
  $('capturePhoto').onclick = () => analyse(video,video.videoWidth,video.videoHeight);
  $('photoFile').onchange = async e => {
    const file = e.target.files[0]; if (!file) return;
    resetPhoto(); const attempt = version;
    const url = URL.createObjectURL(file);
    try {
      const image = new Image(); image.src = url; await image.decode();
      if (attempt === version) await analyse(image,image.naturalWidth,image.naturalHeight);
    } catch { if (attempt === version) $('photoResult').textContent = 'Could not open this image. Try a JPEG or PNG.'; }
    finally { URL.revokeObjectURL(url); }
  };
  $('skipPhoto').onclick = $('photoNext').onclick = () => { resetPhoto(); step(details); details.elements.height.focus(); };
  details.onsubmit = e => { e.preventDefault(); step(goal); goal.elements.goal.focus(); };
  $('backDetails').onclick = () => step(details);
  function display(profile) {
    saved = profile;
    $('personalPlan').hidden = !profile;
    $('baselineTitle').textContent = profile ? 'Your training profile' : 'Start with a body check-in';
    $('baselineText').textContent = profile ? profile.height + ' cm · ' + profile.weight + ' kg · ' + profile.days + ' sessions per week' :
      'Take a full-body photo, add your measurements and choose a goal to build your weekly plan.';
    $('openSetup').textContent = profile ? 'Update check-in' : 'Analyse my body';
    $('planDays').replaceChildren();
    if (!profile) return;
    $('planTitle').textContent = goals[profile.goal] + ' · ' + profile.minutes + '-minute sessions';
    for (const session of weeklyPlan(profile)) {
      const card = document.createElement('section'), title = document.createElement('h3');
      title.textContent = session.day; card.append(title);
      for (const id of session.exercises) {
        const button = document.createElement('button');
        button.textContent = exercises[id].name + ' · ' + session.sets + ' × ' + session.reps;
        button.onclick = () => selectWorkout(id,session.sets,session.reps);
        card.append(button);
      }
      $('planDays').append(card);
    }
  }
  goal.onsubmit = async e => {
    e.preventDefault(); if (saving) return;
    const profile = Object.fromEntries(new FormData(details));
    for (const key of ['height','weight','days','minutes']) profile[key] = Number(profile[key]);
    profile.goal = goal.elements.goal.value;
    saving = true; $('savePlan').disabled = $('backDetails').disabled = true;
    try {
      const result = await api('profile',profile); display(result.profile); dialog.close();
      $('personalPlan').scrollIntoView({block:'start'});
    } catch { $('planError').textContent = 'Could not save your profile. Check the entries and retry.'; }
    finally { saving = false; $('savePlan').disabled = $('backDetails').disabled = false; }
  };
  window.addEventListener('pagehide',resetPhoto);
  document.addEventListener('visibilitychange',() => {
    if (document.hidden && $('enablePhoto').disabled) { version++; release(); }
  });
  return display;
}
