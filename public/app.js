import { dashboard, speech, capture, chime } from './plus.js';
import { track } from './pose.js';
import { exercises } from './exercises.js';
import { createDemo } from './demo.js';
import { trainingSetup } from './setup.js';
import { gymWorkspace, roles } from './club.js';
const $ = id => document.getElementById(id);
const showDemo = createDemo($('movementDemo'));
const showProfile = trainingSetup(api,(id,sets,reps) => {
  if (state !== 'idle') return;
  $('exercise').value = id; $('sets').value = sets; $('target').value = reps;
  setupCue(); $('studio').scrollIntoView(); $('start').focus({preventScroll:true});
});
for (const group of new Set(Object.values(exercises).map(item => item.group))) {
  const options = document.createElement('optgroup');
  options.label = group;
  for (const [id, profile] of Object.entries(exercises)) {
    if (profile.group === group) options.append(new Option(profile.name,id));
  }
  $('exercise').append(options);
}
function formSummary(id, steady, reviewed) {
  return exercises[id].check.focus + ' on target for ' + steady + ' of ' + quantity(reviewed,'tracked rep');
}
const clock = seconds => Math.floor(seconds/60).toString().padStart(2,'0') + ':' + (seconds%60).toString().padStart(2,'0');
let state = 'idle', workout, stopCamera, restUntil, voice = false, name = null, accountBusy = false;
let selectedRole = 'member';
const club = gymWorkspace(api,(role,price) => {
  selectedRole = role;
  accountDialog(roles[role] + ' · ' + price + ' platform plan.');
},draw,(machine,gymName) => {
  if (state !== 'idle') return;
  const reference = $('machineReference'), img = reference.querySelector('img');
  reference.dataset.exercise = machine.exercise;
  reference.querySelector('figcaption').textContent = gymName + ' · ' + machine.name;
  img.hidden = !machine.revision;
  if (machine.revision) { img.src = '/api/gym/photo/'+machine.id+'?v='+machine.revision; img.alt = machine.name; }
  else img.removeAttribute('src');
  reference.hidden = false;
  $('exercise').value = machine.exercise; $('mode').value = 'camera';
  setupCue(); $('studio').scrollIntoView(); $('start').focus({preventScroll:true});
});
let historyVersion = 0;
const quantity = (n, word) => n + ' ' + word + (n === 1 ? '' : 's');
function weeklyChart(records) {
  const days = new Map();
  for (let offset = 6; offset >= 0; offset--) {
    const day = new Date();
    day.setDate(day.getDate() - offset);
    days.set(day.toDateString(), 0);
  }
  for (const record of records) {
    const day = new Date(record.date).toDateString();
    if (days.has(day)) days.set(day, days.get(day) + record.reps);
  }
  const peak = Math.max(1, ...days.values());
  $('week').replaceChildren(...Array.from(days, ([day, total]) => {
    const column = document.createElement('div'), bar = document.createElement('i');
    bar.style.height = (3 + total / peak * 38) + 'px';
    const weekday = new Date(day).toLocaleDateString(undefined, {weekday:'short'});
    column.setAttribute('aria-label', day + ', ' + quantity(total,'rep'));
    column.append(String(total), bar, weekday);
    return column;
  }));
}
async function api(path,data) {
  const response = await fetch('/api/' + path, data === undefined ? {} : {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || 'Request failed.');
  return result;
}
async function history() {
  const version = ++historyVersion;
  try {
    const result = await api('history');
    if (version !== historyVersion) return;
    name = result.name;
    home(result);
    offerResume(result);
    showProfile(result.profile);
    weeklyChart(result.week);
    $('account').textContent = name || 'Account';
    $('logs').replaceChildren();
    for (const item of result.workouts) {
      const row = document.createElement('div'), label = document.createElement('strong'), date = document.createElement('small'), stats = document.createElement('span');
      row.className = 'row'; label.textContent = exercises[item.exercise].name; date.textContent = new Date(item.date).toLocaleString();
      stats.textContent = quantity(item.sets,'set') + ' · ' + quantity(item.reps,'rep') + ' · ' + clock(item.seconds);
      if (item.reviewed) {
        const form = document.createElement('small');
        form.textContent = formSummary(item.exercise,item.steady,item.reviewed);
        stats.append(form);
      }
      label.append(date); row.append(label,stats); $('logs').append(row);
    }
    $('historyInfo').textContent = result.workouts.length ? quantity(result.workouts.length,'saved session') : 'Your first saved workout will appear here.';
  } catch { if (version === historyVersion) $('historyInfo').textContent = 'History unavailable. Refresh to retry.'; }
}
function cue(message, label = 'Workout coach', tone = 'neutral') {
  if ($('cue').textContent !== message) $('cue').textContent = message;
  if ($('coachLabel').textContent !== label) $('coachLabel').textContent = label;
  if ($('coachCard').dataset.tone !== tone) $('coachCard').dataset.tone = tone;
}
function say(message) {
  if (voice && window.speechSynthesis) { speechSynthesis.cancel(); speechSynthesis.speak(speech(message,exercises[workout.exercise])); }
}
function routine() {
  const weighted = $('equipment').value === 'weights', quick = $('length').value === 'quick';
  const list = weighted ? (quick ? ['goblet','row'] : ['rdl','row','press','curl']) :
    (quick ? ['squat','pushup'] : ['chair','incline','hinge','kneeExtension']);
  $('routine').replaceChildren(...list.map(key => {
    const button = document.createElement('button');
    button.textContent = exercises[key].name + ' · ' + (quick ? '2 × 8' : '3 × 12');
    button.onclick = () => {
      $('exercise').value = key; $('sets').value = quick ? 2 : 3; $('target').value = quick ? 8 : 12;
      setupCue(); $('start').focus();
    };
    return button;
  }));
}
function elapsed() { return workout ? Math.floor((workout.ms + (state === 'active' ? performance.now()-workout.since : 0))/1000) : 0; }
function draw() {
  const idle = state === 'idle', active = state === 'active', live = active && workout.camera;
  const selected = $('exercise').value;
  showDemo(selected,exercises[selected].name,idle && !$('workspace').hidden);
  $('repProgress').max = Number($('target').value) || 1;
  $('repProgress').value = workout?.current || 0;
  $('settings').disabled = !idle;
  if(workout && ['paused','active','rest'].includes(state)){
    const entry={...workout,ms:elapsed()*1000,sets:+$('sets').value,target:+$('target').value,name};
    if(state==='rest'){entry.current=0;entry.set++;entry.setReviews=[]}
    sessionStorage.fitDraft=JSON.stringify(entry);
  }
  $('recoveryLink').hidden = !idle;
  for (const element of document.querySelectorAll('.machineCoach,#routine button,#planDays button,#openSetup,#equipment,#length,#account')) element.disabled = !idle;
  $('reps').textContent = workout?.current || 0;
  $('set').textContent = (workout?.set || 1) + ' / ' + $('sets').value;
  $('time').textContent = clock(elapsed());
  $('start').textContent = ({idle:'Start workout',active:'Pause',paused:'Resume',rest:'Start next set',saving:'Saving…',retry:'Retry save'})[state];
  $('start').disabled = state === 'saving';
  $('manual').hidden = !active || live;
  $('finish').hidden = idle || state === 'saving' || state === 'retry';
  $('cameraStatus').textContent = live ? 'Camera tracking' : 'Camera off';
  document.querySelector('video').hidden = $('poseOverlay').hidden = !live;
  document.querySelector('.standby').hidden = live || idle;
  $('previewTitle').textContent = ({idle:'Camera preview',active:'Manual counting',rest:'Rest between sets',paused:'Workout paused',saving:'Saving session',retry:'Save pending'})[state];
  $('previewHint').textContent = idle ? ($('mode').value === 'camera' ? 'Start a set to turn on pose tracking.' : 'Add each completed rep with the button.') :
    state === 'rest' ? 'Next set in ' + Math.max(0,Math.ceil((restUntil-Date.now())/1000)) + 's' : active ? 'Tap Add rep after each full movement.' : '';
}
function halt() {
  if (state === 'active') workout.ms += performance.now()-workout.since;
  capture(null); $('coachCard').removeAttribute('data-level');
  stopCamera?.(); stopCamera = null;
}
function activate() {
  state = 'active'; workout.since = performance.now();
  workout.holdCueUntil = 0;
  cue(workout.camera ? 'Allow camera access and move into position.' : 'Add a rep after each full movement.');
  if (workout.camera) stopCamera = track(document.querySelector('video'),$('poseOverlay'),workout.exercise,
    handlePose,
    message => { capture(null); stopCamera?.(); stopCamera = null; workout.camera = false; cue(message); draw(); });
  draw();
}
function handlePose(result) {
  if($('record').checked) capture(document.querySelector('.screen video').srcObject);
  $('coachCard').dataset.level=result.trackingLost||result.calibrating ? 'setup' :
    result.adjusting||result.review?.drifted?'red':result.mild||result.review?.steady===false?'yellow':'green';
  const now = performance.now();
  if(result.trackingLost && !workout.lost){
    say(result.cue); workout.lost=true;
  }else if(!result.trackingLost) workout.lost=false;
  if (result.review) {
    const { steady, improved } = result.review;
    workout.setReviews.push(result.review);
    workout.reviewed++;
    workout.details.push([result.peak,steady?0:result.review.drifted?2:1]);
    if (steady) workout.steady++;
    cue(result.cue, improved ? 'Improved rep' : steady ? 'Steady rep' : 'Next rep', steady || improved ? 'praise' : 'adjust');
    say(result.cue);
    workout.holdCueUntil = now + 2200;
  } else if (result.adjusting) {
    cue(result.cue,'Live correction','adjust');
    if (result.warning) say(result.cue);
    workout.holdCueUntil = now + 900;
  } else if (result.trackingLost || result.calibrating || now >= workout.holdCueUntil) {
    cue(result.cue,result.trackingLost || result.calibrating ? 'Camera setup' : 'Movement tracking');
  }
  if (result.rep) addRep(Boolean(result.review));
}
function summarizeSet() {
  const reviews = workout.setReviews;
  if (!reviews.length) return;
  const steady = reviews.filter(rep => rep.steady).length;
  const improved = reviews.filter(rep => rep.improved).length;
  $('setReview').hidden = false;
  $('setReview').textContent = 'Set ' + workout.set + ' · ' + formSummary(workout.exercise,steady,reviews.length) +
    '.' + (improved ? ' Improved after feedback on ' + quantity(improved,'rep') + '.' : '');
}
function nextSet() { chime(); workout.set++; workout.current = 0; workout.setReviews = []; activate(); }
function addRep(coached = false) {
  if (state !== 'active') return;
  workout.current++; workout.total++;
  if (workout.current === Number($('target').value)) {
    if (!coached) say('Set complete');
    if (workout.set === Number($('sets').value)) { finish(); return; }
    summarizeSet();
    halt(); state = 'rest'; restUntil = Date.now()+30000; cue('Rest for 30 seconds, or start the next set when ready.');
  } else if (!coached) {
    const halfway = workout.current === Math.ceil(Number($('target').value)/2);
    if (halfway) { cue('Halfway through this set. Keep going.','Set progress'); workout.holdCueUntil = performance.now()+1800; }
    say(halfway ? 'Halfway through this set. Keep going.' : String(workout.current));
  }
  draw();
}
async function finish() {
  if (state === 'saving' || !workout) return;
  summarizeSet();
  halt(); state = 'saving'; draw();
  if (workout.total) {
    try {
      await api('workouts',{id:workout.id,exercise:workout.exercise,reps:workout.total,
        sets:workout.set - Number(workout.current === 0),seconds:elapsed(),reviewed:workout.reviewed,steady:workout.steady,details:workout.details});
    } catch { state = 'retry'; cue('Could not save. Keep this tab open and retry.'); draw(); return; }
    cue('Saved ' + quantity(workout.total,'rep') + ' of ' + exercises[workout.exercise].name + ' in ' + clock(elapsed()) + '.');
  } else cue('Session ended with zero reps.');
  sessionStorage.removeItem('fitDraft'); $('record').checked=false;
  workout = null; state = 'idle'; draw(); await history();
}
$('start').onclick = () => {
  if (state === 'retry') return finish();
  if (state === 'rest') return nextSet();
  if (state === 'active') { halt(); state = 'paused'; cue('Resume when ready.'); draw(); return; }
  if (state === 'idle') {
    if (![$('sets'),$('target')].every(field => field.reportValidity())) return;
    $('setReview').hidden = true;
    workout = { id:crypto.randomUUID(),exercise:$('exercise').value,camera:$('mode').value === 'camera',set:1,current:0,total:0,ms:0,reviewed:0,steady:0,details:[],setReviews:[] };
  }
  activate();
};
$('manual').onclick = () => addRep(); $('finish').onclick = finish;
$('sets').oninput = $('target').oninput = draw;
function setupCue() {
  if ($('machineReference').dataset.exercise !== $('exercise').value) $('machineReference').hidden = true;
  const camera = $('mode').value === 'camera';
  const profile = exercises[$('exercise').value];
  $('tip').textContent = 'Form focus · '+profile.check.correction;
  cue(camera ? profile.setup : 'Tap Add rep after each completed movement.',
    camera ? profile.name + ' coach' : 'Workout coach');
  draw();
}
$('exercise').onchange = $('mode').onchange = setupCue;
$('sound').onclick = () => {
  voice = !voice; $('sound').textContent = voice ? 'Voice on' : 'Voice off'; $('sound').setAttribute('aria-pressed',String(voice));
  if (!voice) window.speechSynthesis?.cancel();
};
$('equipment').onchange = $('length').onchange = routine;
setInterval(() => {
  if (state === 'active') $('time').textContent = clock(elapsed());
  if (state === 'rest') { if (Date.now() >= restUntil && !document.hidden) nextSet(); else draw(); }
},250);
document.addEventListener('visibilitychange',() => { if (document.hidden && state === 'active') $('start').click(); });
function accountDialog(message) {
  const signedIn = !!club.role;
  $('fields').hidden = signedIn; $('logout').hidden = !signedIn;
  for (const b of document.querySelectorAll('#accountForm button[value]')) b.hidden = signedIn;
  $('profile').querySelector('h2').textContent = roles[club.role || selectedRole];
  $('accountInfo').textContent = message;
  $('authError').textContent = ''; $('profile').showModal();
}
$('account').onclick = () => {
  if (club.role) accountDialog('Signed in as ' + (name || roles[club.role]));
  else club.chooseRole();
};
$('close').onclick = () => { if (!accountBusy) $('profile').close(); };
$('profile').oncancel = e => { if (accountBusy) e.preventDefault(); };
async function authenticate(action) {
  if (accountBusy) return;
  accountBusy = true;
  try {
    await api(action,action === 'logout' ? {} : {name:$('username').value,password:$('password').value,role:selectedRole});
    sessionStorage.removeItem('fitDraft');
    $('accountForm').reset(); location.replace('/');
  } catch (e) { $('authError').textContent = e.message; }
  finally { accountBusy = false; }
}
$('accountForm').onsubmit = e => { e.preventDefault(); authenticate(e.submitter?.value || 'login'); };
$('logout').onclick = () => authenticate('logout');
function offerResume(result){
  const draft=JSON.parse(sessionStorage.fitDraft||'null');
  if(!draft || draft.name!==result.name || result.workouts.some(w=>w.id===draft.id)) return;
  const resume=document.createElement('button');
  resume.dataset.resume='';
  resume.textContent='Resume · '+exercises[draft.exercise].name+' · '+draft.total+' reps';
  resume.onclick=()=>{
    if(state!=='idle'||JSON.parse(sessionStorage.fitDraft||'null')?.id!==draft.id)return;
    $('sets').value=draft.sets; $('target').value=draft.target;
    $('exercise').value=draft.exercise; $('mode').value=draft.camera?'camera':'manual';
    workout=draft;state='paused';setupCue();$('studio').scrollIntoView();resume.remove();
  };
  $('quick').prepend(resume);
}
const home=dashboard(api,(id,plan,start)=>{
  if(state!=='idle') return $('studio').scrollIntoView();
  $('exercise').value=id;
  if(plan){ $('sets').value=plan.sets; $('target').value=plan.reps; }
  setupCue(); $('studio').scrollIntoView();
  if(start) $('start').click();
});
routine(); setupCue(); history(); club.refresh();
