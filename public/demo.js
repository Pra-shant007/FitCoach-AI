import { exercises } from './exercises.js';
// Screen-space angles are measured clockwise from the right. Limb lengths stay fixed.
const radians = degrees => degrees*Math.PI/180;
const along = ([x,y],length,angle) => [x+length*Math.cos(radians(angle)),y+length*Math.sin(radians(angle))];
const mix = (a,b,t) => a+(b-a)*t;
const floor = 201;

const curl = { upper:[87,87], fore:[82,-53], weight:true, action:'Curl up' };
const squat = { shin:[-90,-67], thigh:[-94,-171], trunk:[-87,-65], upper:[78,33], fore:[65,-28], action:'Lower' };
const hinge = { shin:[-85,-96], thigh:[-103,-119], trunk:[-84,-28], upper:[80,85], fore:[79,82], action:'Hinge back' };
const plank = { plank:true, action:'Lower' };
const moves = {
  chestPress:{seated:true,upper:[69,8],fore:[-20,0],action:'Press forward'},
  legPress:{seated:true,sled:true,trunk:[-108,-108],upper:[83,83],fore:[42,42],action:'Press platform'},
  legExtension:{seated:true,extendLeg:true,bilateral:true,upper:[83,83],fore:[42,42],action:'Lift roller'},
  curl, hammer:{...curl,grip:'neutral'}, seatedCurl:{...curl,seated:true},
  extension:{upper:[-102,-102],fore:[-88,-224],weight:true,action:'Bend elbows'},
  kickback:{trunk:[-35,-35],upper:[155,155],fore:[65,159],weight:true,action:'Extend arm'},
  press:{upper:[12,-82],fore:[-92,-87],weight:true,action:'Press up'},
  frontRaise:{upper:[84,-3],fore:[72,-15],weight:true,action:'Raise forward'},
  lateralRaise:{front:true,upper:[85,1],fore:[78,-6],weight:true,action:'Raise outward'},
  row:{trunk:[-34,-34],upper:[86,166],fore:[84,68],weight:true,action:'Row back'},
  squat, goblet:{...squat,goblet:true,upper:[65,64],fore:[-88,-90]},
  chair:{...squat,chair:true,reverse:true,action:'Stand up'},
  kneeExtension:{seated:true,extendLeg:true,upper:[83,83],fore:[42,42],action:'Extend knee'},
  hinge, rdl:{...hinge,weight:true}, pushup:plank, incline:{...plank,incline:true}, kneePushup:{...plank,kneeling:true}
};

function pushPose(move,t) {
  const pivot = move.kneeling ? [121,floor-4] : [88,floor-5];
  const angle = move.incline ? mix(-52,-28,t) : move.kneeling ? mix(-37.5,-12,t) : mix(-24.4,-8,t);
  const knee = move.kneeling ? pivot : along(pivot,35,angle);
  const ankle = move.kneeling ? along(knee,34,-158) : pivot;
  const hip = along(knee,36,angle), shoulder = along(hip,43,angle);
  const surface = move.incline ? floor-43 : floor;
  const hand = [move.incline ? 158 : move.kneeling ? 184 : 192,surface-3];
  // The hand stays planted while the elbow bends behind it.
  const dx = hand[0]-shoulder[0], dy = hand[1]-shoulder[1];
  const distance = Math.hypot(dx,dy);
  const offset = Math.sqrt(Math.max(0,25**2-(distance/2)**2));
  const elbow = [(hand[0]+shoulder[0])/2-dy/distance*offset,(hand[1]+shoulder[1])/2+dx/distance*offset];
  return {ankle,knee,hip,shoulder,elbow,hand,head:along(shoulder,16,angle-12),surface};
}

export function demoPose(id,t) {
  const move = moves[id];
  if (move.plank) return pushPose(move,t);
  const phase = move.reverse ? 1-t : t;
  const angle = (pair,fallback) => pair ? mix(pair[0],pair[1],phase) : fallback;
  let ankle = [166, floor-5], knee = along(ankle,33,angle(move.shin,-89));
  let hip = along(knee,37,angle(move.thigh,-94));
  if (move.seated) {
    hip = [136,159]; knee = along(hip,37,move.sled ? mix(-46,-8,t) : 0);
    ankle = along(knee,37,move.sled ? mix(57,2,t) : move.extendLeg ? mix(90,4,t) : 90);
  }
  const trunk = angle(move.trunk,-88), shoulder = along(hip,43,trunk);
  if (move.front) shoulder[0] += 11;
  const elbow = along(shoulder,24,angle(move.upper,84));
  const hand = along(elbow,24,angle(move.fore,80));
  return {ankle,knee,hip,shoulder,elbow,hand,head:along(move.front ? [hip[0],shoulder[1]] : shoulder,17,trunk)};
}

function render(ctx,id,t,view) {
  const move = moves[id], p = demoPose(id,t);
  const {ankle,knee,hip,shoulder,elbow,hand,head} = p;
  const ink = '#233e38', teal = '#77ceba', lime = '#c5f76a', skin = '#d8a782';
  function line(points,color,width) {
    ctx.strokeStyle=color; ctx.lineWidth=width; ctx.beginPath();
    points.forEach(([x,y],i) => i ? ctx.lineTo(x,y) : ctx.moveTo(x,y)); ctx.stroke();
  }
  function dot([x,y],radius,color) {
    ctx.fillStyle=color; ctx.beginPath(); ctx.arc(x,y,radius,0,2*Math.PI); ctx.fill();
  }
  function weight(at,vertical) {
    ctx.save(); ctx.translate(...at); if (vertical) ctx.rotate(Math.PI/2);
    line([[-8,0],[8,0]],'#cad9d5',3);
    for (const x of [-7,7]) line([[x,-4],[x,4]],'#8babb0',5);
    ctx.restore();
  }
  ctx.clearRect(0,0,320,214);
  ctx.lineCap='round'; ctx.lineJoin='round';
  line([[44,floor+2],[279,floor+2]],'#4c6052',1);
  if (move.seated || move.chair || move.incline) {
    const y = move.incline ? p.surface : move.chair ? demoPose('chair',0).hip[1]+6 : 165;
    const x = view === 'front' ? 160 : move.incline ? 157 : move.chair ? 131 : 136;
    line([[x-15,floor],[x-15,y],[x+19,y],[x+19,floor]],'#63857a',3);
    line([[x-22,y],[x+27,y]],'#91a69d',5);
  }
  function leg(h,k,a,far) {
    line([h,k,a],far ? '#345550' : '#668e88',9);
    line([h,k],far ? ink : '#44615e',13);
    line([a,[a[0]+(move.front && far ? -7 : move.plank ? -4 : 8),a[1]+2]],far ? '#496862' : '#d5e5de',6);
  }
  if (view === 'side' && move.sled) {
    line([[166,191],[239,164]],'#63857a',4);
    line([[ankle[0]+1,ankle[1]-12],[ankle[0]+10,ankle[1]+10]],'#91a69d',6);
  }
  if (view === 'side' && move.bilateral) dot([ankle[0]+3,ankle[1]-4],6,'#91a69d');
  if (view === 'side' && id === 'chestPress') line([[175,192],hand],'#63857a',4);
  function arm(s,e,h,far) {
    line([s,e,h],far ? '#986f5b' : skin,7);
    line([s,along(s,9,Math.atan2(e[1]-s[1],e[0]-s[0])*180/Math.PI)],far ? ink : teal,10);
    if (move.weight || move.goblet) weight(h,move.grip==='neutral' || move.goblet);
    dot(h,3.3,far ? '#986f5b' : skin);
  }
  if (view === 'front') {
    // Preserve the side-view joint heights; spread left and right limbs across the frontal plane.
    const center = 160, stance = move.seated ? 14 : move.plank ? 9 : 18;
    const depth = move.reverse ? 1-t : t;
    const wide = id === 'squat' || id === 'goblet' || id === 'chair';
    for (const side of [-1,1]) {
      const at = (spread,y) => [center+side*spread,y];
      const k = at(wide ? 12+5*depth : 12,knee[1]);
      const a = at(stance,move.extendLeg && !move.bilateral && side < 0 ? floor-5 : ankle[1]);
      leg(at(8,hip[1]),k,a,side < 0);
      line([a,at(stance+3,a[1]+3)],'#d5e5de',6);
      if (wide || move.extendLeg) dot(k,2.5,lime);
    }
    line([[center,hip[1]],[center,shoulder[1]]],teal,23);
    const headY = move.plank ? shoulder[1]-5 : head[1];
    dot([center,headY],9,skin); line([[center-5,headY-6],[center+5,headY-6]],ink,5);
    for (const side of [-1,1]) dot([center+side*3,headY-1],1,ink);
    for (const side of [-1,1]) {
      const spread = move.front ? Math.abs(elbow[0]-shoulder[0])+14 :
        id==='press' ? mix(31,15,t) : move.plank ? mix(20,33,t) : 16;
      const grip = move.front ? Math.abs(hand[0]-shoulder[0])+14 :
        move.goblet || id==='extension' ? 4 : move.plank ? 19 : id==='press' ? mix(30,15,t) : 15;
      arm([center+side*13,shoulder[1]],[center+side*spread,elbow[1]],[center+side*grip,hand[1]],side < 0);
    }
    return;
  }
  {
    ctx.save(); ctx.translate(-5,-1);
    const farAnkle = move.extendLeg && !move.bilateral ? [knee[0],floor-5] : ankle;
    leg(hip,knee,farAnkle,true); ctx.restore();
  }
  const nearKnee = move.front ? [hip[0]+9,knee[1]] : knee;
  const nearAnkle = move.front ? [hip[0]+14,ankle[1]] : ankle;
  leg(hip,nearKnee,nearAnkle,false);
  const neck = move.front ? [hip[0],shoulder[1]] : shoulder;
  line([hip,neck],teal,move.front ? 21 : 16);
  line([neck,head],skin,7); dot(head,9,skin);
  dot([head[0]-1,head[1]-4],7,'#40544c');
  if (!move.front) dot([head[0]+8,head[1]],2.4,skin);
  if (move.front) arm(neck,[neck[0]+2,elbow[1]],[neck[0]+4,hand[1]],false);
  else arm(shoulder,elbow,hand,false);
  const pivot = {11:shoulder,13:elbow,23:hip,25:nearKnee}[exercises[id].motion[1]];
  dot(pivot,2.7,lime);
}

export function createDemo(panel, catalog = moves, draw = render) {
  const canvas = panel.querySelector('canvas'), ctx = canvas.getContext('2d');
  const toggle = panel.querySelector('.demo-controls button'), seek = panel.querySelector('input');
  const views = panel.querySelectorAll('[data-view]');
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  let id, view = 'side', enabled = false, playing = !motion.matches, frame, last, progress = 0;
  ctx.scale(canvas.width/320,canvas.height/214);
  function paint() {
    const fraction = progress/100;
    const t = (1-Math.cos(2*Math.PI*fraction))/2;
    draw(ctx,id,t,view);
    seek.value = Math.round(progress);
    const phase = fraction < .04 || fraction > .96 ? 'Start position' : fraction < .5 ? catalog[id].action : 'Return';
    panel.querySelector('output').textContent = phase;
    seek.setAttribute('aria-valuetext',phase + ', ' + seek.value + '%');
  }
  function tick(now) {
    if (last !== undefined) progress = (progress + (now-last)/48)%100;
    last = now; paint(); frame = requestAnimationFrame(tick);
  }
  function sync() {
    cancelAnimationFrame(frame); last = undefined;
    toggle.textContent = playing ? 'Pause demo' : 'Play demo';
    if (enabled) {
      paint();
      if (playing && !document.hidden) frame = requestAnimationFrame(tick);
    }
  }
  toggle.onclick = () => { playing = !playing; sync(); };
  function setView(next) {
    view = next;
    for (const button of views) button.setAttribute('aria-pressed',String(button.dataset.view === view));
  }
  for (const button of views) button.onclick = () => { setView(button.dataset.view); paint(); };
  seek.oninput = () => { progress = Number(seek.value); playing = false; sync(); };
  motion.onchange = event => { playing = !event.matches; sync(); };
  document.addEventListener('visibilitychange',sync);
  return (selected,name,visible) => {
    if (selected===id && enabled===visible) return;
    if (selected!==id) { progress = 0; id = selected; setView(catalog[id].front ? 'front' : 'side'); }
    enabled = visible; panel.hidden = !visible;
    const heading = panel.querySelector('h2');
    if (heading) heading.textContent = name + ' demo';
    sync();
  };
}
