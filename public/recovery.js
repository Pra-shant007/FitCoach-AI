import { createDemo } from './demo.js';
import { stabilityCheck, track } from './pose.js';
import { drawRecovery, recoveryMoves } from './recovery-coach.js';

const $ = id => document.getElementById(id);
const areas = {
  Knee: ['knee','Seated leg extension','Straight-leg raise','Supine hamstring stretch'],
  Shoulder: ['rotator-cuff-and-shoulder','Pendulum','Crossover arm stretch'],
  'Ankle & foot': ['foot-and-ankle','Ankle alphabet','Towel curls','Heel cord stretch'],
  Hip: ['hip','Seated rotation stretch','Knee to chest'],
  Back: ['spine','Knee to chest','Bird dog'],
  Other: []
};
const form = $('moveForm'), area = $('area'), movement = $('movement'), dialog = $('session');
for (const name of Object.keys(areas)) area.add(new Option(name,name));
const demo = createDemo($('recoveryDemo'),recoveryMoves,drawRecovery);
for (const name of Object.keys(recoveryMoves)) $('matchMove').add(new Option(name,name));

function showCustom() {
  const custom = movement.value === 'custom';
  $('customLabel').hidden = !custom;
  $('customMove').required = custom;
}
area.onchange = () => {
  $('moveFields').hidden = !area.value;
  if (!area.value) return;
  const [source,...names] = areas[area.value];
  movement.replaceChildren(...names.map(name => new Option(name,name)),new Option('Custom exercise','custom'));
  if (source) {
    movement.add(new Option('Choose a cleared exercise',''),0);
    movement.value = '';
    $('source').href = 'https://orthoinfo.aaos.org/en/recovery/' + source + '-conditioning-program/';
  }
  $('sourceLine').hidden = !source;
  for (const field of ['injury','customMove','amount','notes']) $(field).value = '';
  showCustom();
};
movement.onchange = () => {
  showCustom();
  $('notes').value = $('amount').value = '';
};
$('unit').onchange = () => { $('amount').value = ''; };

async function request(data) {
  const response = await fetch('/api/recovery',data ? {
    method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)
  } : {});
  const result = await response.json();
  if (!response.ok) throw new Error(result.error);
  return result;
}
const label = move => [move.area,move.injury].filter(Boolean).join(' · ');
import { journal } from './journal.js';
function render(plan) {
  journal.refresh();
  $('planStatus').textContent = plan.length ? '' : 'Choose an injury area to add your first exercise.';
  $('moves').replaceChildren(...plan.map(move => {
    const card = document.createElement('article');
    card.className = 'panel';
    const tag = document.createElement('p'), title = document.createElement('h3');
    tag.className = 'kicker'; tag.textContent = label(move);
    title.textContent = move.movement + ' · ' + move.target + ' ' + move.unit;
    card.append(tag,title);
    if (move.notes) {
      const notes = document.createElement('p');
      notes.textContent = move.notes; card.append(notes);
    }
    if (move.latest) {
      const log = document.createElement('p');
      log.textContent = 'Completed ' + move.sessions + ' · Last session ' + new Date(move.latest).toLocaleString();
      card.append(log);
    }
    const start = document.createElement('button'), remove = document.createElement('button');
    start.className = 'primary'; start.textContent = 'Start'; start.onclick = () => startSession(move);
    remove.textContent = 'Remove';
    remove.onclick = () => {
      if (confirm('Remove ' + move.movement + ' and its session history?')) save({action:'remove',id:move.id});
    };
    card.append(start,remove);
    return card;
  }));
}
let draftId = crypto.randomUUID();
form.oninput = () => { draftId = crypto.randomUUID(); };
async function save(data) {
  $('addMove').disabled = $('stopSession').disabled = $('advance').disabled = true;
  $('moves').inert = form.inert = true;
  try {
    render(await request(data));
    if (data.action === 'add') {
      draftId = crypto.randomUUID();
      form.reset(); $('moveFields').hidden = true;
      $('planHeading').scrollIntoView({block:'nearest'});
    }
    if (dialog.open) dialog.close();
  } catch (error) {
    $(dialog.open ? 'sessionStatus' : 'planStatus').textContent = error.message + ' Please retry.';
  } finally {
    $('addMove').disabled = $('stopSession').disabled = $('advance').disabled = false;
    $('moves').inert = form.inert = false;
  }
}
form.onsubmit = event => {
  event.preventDefault();
  const name = movement.value === 'custom' ? $('customMove').value.trim() : movement.value;
  if (!area.value || !name) return $('planStatus').textContent = 'Choose an area and enter an exercise name.';
  save({action:'add',id:draftId,area:area.value,injury:$('injury').value,
    movement:name,unit:$('unit').value,target:Number($('amount').value),notes:$('notes').value});
};

function sessionCoach(move) {
  const match = $('matchMove'), toggle = $('cameraToggle'), cue = $('liveCue');
  const video = $('recoveryVideo'), overlay = $('recoveryOverlay');
  const builtIn = areas[move.area].slice(1).includes(move.movement);
  $('matchLabel').hidden = builtIn;
  match.value = builtIn ? move.movement : '';
  let name, stop;
  $('leg').value = '';
  function message(text, warning = false) {
    if (cue.textContent !== text) cue.textContent = text;
    cue.dataset.warning = String(warning);
  }
  function reset(error = '') {
    stop?.();
    stop = null;
    if (name) demo(name,name,false);
    name = match.value;
    $('coach').hidden = !name;
    $('liveView').hidden = true;
    $('leg').disabled = match.disabled = false;
    toggle.textContent = 'Start live check';
    message(error,Boolean(error));
    if (!name) return;
    const profile = recoveryMoves[name];
    $('sideLabel').hidden = !profile.leg;
    $('demoTip').textContent = profile.tip;
    $('cameraSetup').textContent = profile.setup;
    demo(name,name,true);
  }
  match.onchange = () => reset();
  toggle.onclick = () => {
    if (stop) return reset();
    const profile = recoveryMoves[name];
    if (profile.leg && !$('leg').value) {
      message('Choose your working leg first.',true);
      return $('leg').focus();
    }
    const check = stabilityCheck(profile,profile.leg ? Number($('leg').value) : profile.side);
    demo(name,name,false);
    overlay.getContext('2d').clearRect(0,0,overlay.width,overlay.height);
    $('liveView').hidden = false;
    $('leg').disabled = match.disabled = true;
    toggle.textContent = 'Camera off · Show demo';
    message('Starting camera… Hold your prescribed start when ready.');
    stop = track(video,overlay,check,result => message(result.cue,result.adjusting || result.trackingLost),reset);
  };
  reset();
  function finish() {
    stop?.();
    stop = null;
    if (name) demo(name,name,false);
    $('coach').hidden = $('matchLabel').hidden = true;
  }
  return {finish, pause() { if (stop) reset(); }};
}

function startSession(move) {
  if(journal.alert && !confirm('Pain logged today. Stop if symptoms worsen. Continue only within your clinician’s instructions.')) return;
  const timed = move.unit === 'seconds', session = crypto.randomUUID();
  let value = 0, timer, started;
  $('sessionArea').textContent = label(move);
  $('sessionName').textContent = move.movement;
  $('sessionNotes').textContent = move.notes;
  $('sessionStatus').textContent = '';
  $('sessionProgress').max = move.target;
  const coach = sessionCoach(move);
  function pause() {
    clearInterval(timer);
    timer = null;
  }
  function paint() {
    $('count').textContent = value + ' / ' + move.target + ' ' + move.unit;
    $('sessionProgress').value = value;
    if (value === move.target) {
      pause();
      coach.finish();
      $('advance').textContent = 'Save session';
      $('sessionStatus').textContent = 'Target reached. Rest now.';
    } else {
      $('advance').textContent = !timed ? 'Add rep' : timer ? 'Pause' : value ? 'Resume' : 'Start timer';
    }
  }
  $('advance').onclick = () => {
    if (value === move.target) return save({action:'complete',id:move.id,session});
    if (!timed) value++;
    else if (timer) pause();
    else {
      started = performance.now() - value * 1000;
      timer = setInterval(() => {
        value = Math.min(move.target,Math.floor((performance.now()-started)/1000));
        paint();
      },100);
    }
    paint();
  };
  function suspend() {
    pause();
    coach.pause();
    paint();
  }
  function onVisibility() { if (document.hidden) suspend(); }
  document.addEventListener('visibilitychange',onVisibility);
  window.addEventListener('pagehide',suspend);
  dialog.onclose = () => {
    pause();
    coach.finish();
    window.removeEventListener('pagehide',suspend);
    document.removeEventListener('visibilitychange',onVisibility);
  };
  dialog.oncancel = event => { if ($('stopSession').disabled) event.preventDefault(); };
  $('stopSession').onclick = () => dialog.close();
  paint(); dialog.showModal(); dialog.scrollTop = 0;
}
form.inert = true;
request().then(render).catch(() => {
  $('planStatus').textContent = 'Could not load your recovery plan. Reload to retry.';
}).finally(() => { form.inert = false; });
