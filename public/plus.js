import {weeklyPlan} from './plan.js';
import {exercises} from './exercises.js';
import {gymDesk} from './desk.js';

const $=id=>document.getElementById(id);
const hi=()=>localStorage.language==='hi';
const t=(en,hindi)=>hi()?hindi:en;
const groups={Chest:['pushup','incline','kneePushup','chestPress'],Back:['row','rdl'],Biceps:['curl','hammer','seatedCurl'],Triceps:['extension','kickback','pushup'],Shoulders:['press','frontRaise','lateralRaise'],Legs:['squat','chair','goblet','legPress','legExtension','kneeExtension','hinge','rdl'],Core:['pushup','hinge','squat']};
const muscle=id=>Object.keys(groups).filter(g=>groups[g].includes(id)).join(' · ');
const hints={'Upper-arm position':'ऊपरी बाजू स्थिर रखें','Torso position':'धड़ को स्थिर रखें','Foot angle':'पूरा पैर ज़मीन पर रखें','Body alignment':'कूल्हों को शरीर की सीध में रखें','Elbow bend':'कोहनी का मोड़ स्थिर रखें','Knee bend':'घुटने का मोड़ स्थिर रखें','Thigh position':'जांघ सीट पर रखें'};
export function speech(message,profile){
  const text=/camera|frame/i.test(message)?'कैमरा थोड़ा पीछे रखें और शरीर को फ्रेम में लाएँ':message.includes(profile.check.correction)?hints[profile.check.focus]:
    message.includes('improved')?'बहुत सुधार हुआ, ऐसे ही करते रहें':message.startsWith('Nice')?'शाबाश, बहुत अच्छा':
    message.startsWith('Halfway')?'आधा सेट हो गया':message==='Set complete'?'सेट पूरा हुआ':message;
  const utterance=new SpeechSynthesisUtterance(t(message,text));
  utterance.lang=t('en-IN','hi-IN');
  return utterance;
}
let recorder, audio;
export function capture(stream){
  if(!stream){ if(recorder?.state==='recording') recorder.stop(); recorder=null; return; }
  if(recorder || !window.MediaRecorder) return;
  try{
    recorder=new MediaRecorder(stream);
    recorder.ondataavailable=({data})=>{
      if(!data.size) return;
      const a=document.createElement('a');
      a.href=URL.createObjectURL(data);
      a.download='FitCoach-'+Date.now()+(data.type.includes('mp4')?'.mp4':'.webm');
      a.textContent='Save clip '+($('clips').childElementCount+1);
      $('clips').append(a);
    };
    recorder.start();
  }catch{ $('record').checked=false; $('clips').append('Recording unavailable.'); recorder=null; }
}
export function chime(){
  if(!audio || localStorage.silent==='yes') return;
  const osc=audio.createOscillator(), gain=audio.createGain();
  gain.gain.value=.06; osc.frequency.value=740; osc.connect(gain).connect(audio.destination);
  osc.start(); osc.stop(audio.currentTime+.25);
}
function node(tag,text,parent){
  const el=document.createElement(tag);
  el.textContent=text; parent.append(el); return el;
}
const content=$('contents');
function button(label,fn,parent=content){
  const b=node('button',label,parent);
  b.onclick=async()=>{
    b.disabled=true;
    try{ await fn(); }catch(e){ $( $('tool').open?'toolError':'notice').textContent=e.message; }
    finally{ b.disabled=false; }
  };
  return b;
}
function open(title){
  $('toolTitle').textContent=title; $('toolError').textContent='';
  content.replaceChildren(); $('tool').showModal();
  return content;
}
function score(rows){
  const count=rows.reduce((s,w)=>s+w.reviewed,0);
  return count?Math.round(100*rows.reduce((s,w)=>s+w.steady,0)/count)+'%':'—';
}
function report(rows){
  const panel=$('report');
  for(const video of panel.querySelectorAll('video')) URL.revokeObjectURL(video.src);
  panel.replaceChildren();
  const age=w=>(Date.now()-Date.parse(w.date))/86400000;
  node('h2',t('Form review','फॉर्म रिपोर्ट'),panel);
  node('p','On target · last 7 days '+score(rows.filter(w=>age(w)<7))+'  /  previous 7 days '+score(rows.filter(w=>age(w)>=7&&age(w)<14)),panel);
  const tracked=rows.filter(w=>w.reviewed);
  const select=node('select','',panel), summary=node('div','',panel);
  select.ariaLabel='Compare exercise';
  for(const id of new Set(tracked.map(w=>w.exercise))) select.add(new Option(exercises[id].name,id));
  select.hidden=!tracked.length;
  select.onchange=()=>{
    summary.replaceChildren();
    if(!tracked.length) return node('p','Complete a camera set to unlock rep insights.',summary);
    const list=tracked.filter(w=>w.exercise===select.value), profile=exercises[select.value];
    node('p',profile.check.focus+' · '+list.reduce((s,w)=>s+w.reviewed-w.steady,0)+' off target. '+profile.check.correction,summary);
    for(const [i,w] of list.slice(0,2).entries()){
      const reps=JSON.parse(w.details)||[];
      const angle=reps.length?Math.round(reps.reduce((s,r)=>s+r[0],0)/reps.length)+'°':'—';
      const joint=({13:'elbow',25:'knee',23:'hip',11:'shoulder'})[profile.motion[1]];
      node('strong',(i?'Previous':'Latest')+' · '+new Date(w.date).toLocaleDateString()+' · '+score([w])+' · avg end '+joint+' angle '+angle,summary);
      if(reps.length){
        const details=node('details','',summary);
        node('summary','Review '+reps.length+' reps',details);
        reps.forEach(([a,level],j)=>node('span','#'+(j+1)+' · '+a+'° · '+['Steady','Drift','Correction'][level],details).className='rep level'+level);
      }
    }
  };
  select.onchange();
  const compare=node('details','',panel);
  node('summary','Compare two clips · stays on this device',compare);
  const grid=node('div','',compare); grid.className='duo';
  for(const label of ['Before','After']){
    const field=node('label',label,grid), input=node('input','',field), video=node('video','',field);
    input.type='file'; input.accept='video/*'; video.controls=true; video.hidden=true;
    input.onchange=()=>{ if(input.files[0]){ URL.revokeObjectURL(video.src); video.src=URL.createObjectURL(input.files[0]); video.hidden=false; } };
  }
  button('Play together',()=>Promise.all([...grid.querySelectorAll('video')].map(v=>{v.currentTime=0;return v.play()})),compare);
}
export function dashboard(api,choose){
  const plus=data=>api('plus',data);
  const currentGym=gymDesk({plus,open,node,button,muscle});
  const pick=(id,plan,start)=>{ $('tool').close(); choose(id,plan,start); };
  $('chartSlot').append($('week'));
  $('dismiss').onclick=()=>$('tool').close();
  $('me').onclick=()=>$('account').click();
  $('record').disabled=!window.MediaRecorder;
  if(!window.MediaRecorder) $('clips').textContent='Recording unavailable in this browser.';
  $('start').addEventListener('click',()=>{if(window.AudioContext){audio??=new AudioContext();audio.resume();}});
  function theme(){
    document.documentElement.classList.toggle('light',localStorage.theme==='light');
    $('theme').textContent=localStorage.theme==='light'?t('Dark mode','डार्क मोड'):t('Light mode','लाइट मोड');
  }
  theme();
  $('theme').onclick=()=>{localStorage.theme=localStorage.theme==='light'?'dark':'light';theme()};
  async function passkey(register,password){
    if(!window.PublicKeyCredential || !window.SimpleWebAuthnBrowser) throw Error('Passkeys require a supported browser and HTTPS.');
    const optionsJSON=await plus({action:'key',register,password});
    const response=await SimpleWebAuthnBrowser[register?'startRegistration':'startAuthentication']({optionsJSON});
    await plus({action:'verify',register,response,challenge:optionsJSON.challenge});
    if(!register) location.replace('/');
    else $('toolError').textContent='Passkey saved.';
  }
  $('keyLogin').onclick=()=>passkey(false).catch(e=>$('entryStatus').textContent=e.message);
  setInterval(()=>{
    const now=new Date();
    if(localStorage.reminder===now.toTimeString().slice(0,5)&&localStorage.reminded!==now.toDateString()){
      localStorage.reminded=now.toDateString();
      $('notice').textContent=t('Time for your workout','वर्कआउट का समय');
      chime();
    }
  },10000);
  $('prefs').onclick=()=>{
    open('Preferences');
    const input=node('input','',node('label','Daily reminder · while app is open',content));
    input.type='time';input.value=localStorage.reminder||'';
    input.onchange=()=>localStorage.reminder=input.value;
    const sound=button('',()=>{localStorage.silent=localStorage.silent==='yes'?'no':'yes';sound.textContent=label()});
    const label=()=>localStorage.silent==='yes'?'Rest sound off':'Rest sound on';
    sound.textContent=label();
    const pw=node('input','',node('label','Add passkey · confirm account password',content));
    pw.type='password'; pw.autocomplete='current-password';
    button('Register device',async()=>{const value=pw.value;pw.value='';await passkey(true,value)});
  };
  function suggestions(ids,parent,plan){
    const gym=currentGym();
    parent.replaceChildren();
    for(const id of ids){
      const machines=gym?.machines.filter(m=>m.exercise===id)||[];
      if(gym && exercises[id].group==='Gym machines'&&!machines.length) continue;
      button(exercises[id].name+(machines.length?' · '+machines.map(m=>m.name).join(', '):''),()=>pick(id,plan),parent);
    }
    if(!parent.childElementCount) node('p','No matching equipment in this gym.',parent);
  }
  $('explore').onclick=async()=>{
    open('Muscle explorer');
    node('small','Drag to rotate · tap a muscle or choose below',content);
    const canvas=node('canvas','',content); canvas.id='bodyMap';
    const controls=node('div','',content), list=node('div','',content);
    let model;
    function select(g){
      suggestions(groups[g],list);
      for(const b of controls.children) b.classList.toggle('primary',b.textContent===g);
      model?.highlight(g);
    }
    for(const g in groups) button(g,()=>select(g),controls);
    select('Chest');
    try{
      const mod=await import('./body.js');
      if(!canvas.isConnected || !$('tool').open) return;
      model=mod.figure(canvas,select);select('Chest');
      $('tool').addEventListener('close',()=>model.dispose(),{once:true});
    }catch{ canvas.hidden=true; $('toolError').textContent='3D unavailable. Choose a muscle above.'; }
  };
  return function render(data){
    const {name,profile,workouts:rows}=data;
    const now=new Date(), day=now.toLocaleDateString('en-US',{weekday:'long'});
    const plan=profile && weeklyPlan(profile).find(p=>p.day===day);
    const ids=plan?.exercises || ['squat','incline'];
    const days=new Set(data.activeDays.map(d=>new Date(d+'T12:00:00').toDateString()));
    let streak=0, cursor=new Date();
    if(!days.has(cursor.toDateString())) cursor.setDate(cursor.getDate()-1);
    while(days.has(cursor.toDateString())){streak++;cursor.setDate(cursor.getDate()-1)}
    const month=[...days].filter(d=>new Date(d).getMonth()===now.getMonth() && new Date(d).getFullYear()===now.getFullYear()).length;
    const record=data.record||0;
    $('explore').textContent=t('Explore muscles · 3D','मांसपेशियाँ · 3D');
    $('ask').textContent=t('Ask coach','कोच से पूछें');
    $('friends').textContent=t('Challenges','चुनौतियाँ');
    $('prefs').textContent=t('Preferences','सेटिंग्स');
    $('hello').textContent=t('Welcome, ','नमस्ते, ')+(name||t('Athlete','खिलाड़ी'));
    $('language').textContent=t('हिन्दी','English');
    $('language').onclick=()=>{const resume=$('quick').querySelector('[data-resume]');localStorage.language=t('hi','en');theme();render(data);if(resume)$('quick').prepend(resume)};
    const labels=hi()?['होम','वर्कआउट','कोच','प्रगति','प्रोफ़ाइल']:['Home','Workout','AI Coach','Progress','Profile'];
    [...$('dock').children].forEach((el,i)=>el.textContent=labels[i]);
    $('todayLabel').textContent=t('Today’s workout','आज की कसरत')+' / '+day;
    $('todayTitle').textContent=plan?plan.sets+' × '+plan.reps+' · '+profile.minutes+' min':profile?t('Rest day','आराम का दिन'):t('Quick start','शुरू करें');
    $('schedule').textContent=profile&&!plan?t('No scheduled session.','आज आराम का दिन है।'):ids.map(id=>exercises[id].name).join('  /  ');
    $('quick').replaceChildren();
    button(plan?t('Start session','शुरू करें'):t('Quick start','शुरू करें'),()=>pick(ids[0],plan||{sets:2,reps:8},true),$('quick')).className='primary';
    if(rows.length) button(t('Repeat · ','फिर करें · ')+exercises[rows[0].exercise].name,()=>pick(rows[0].exercise,{sets:rows[0].sets,reps:Math.ceil(rows[0].reps/rows[0].sets)}),$('quick'));
    $('trend').textContent=t('7 days · ','७ दिन · ')+streak+t(' day streak · Form ',' दिन लगातार · फॉर्म ')+score(rows.filter(w=>w.reviewed).slice(0,1));
    const stats=t('Best session · ','सर्वश्रेष्ठ · ')+record+' reps  /  '+month+' of 12 days this month'+(streak>=3?'  ★ Momentum':rows.length?'  ★ First session':'')+(month>=12?'  ★ Consistency':'');
    $('achieve').textContent=stats;
    report(rows);
    $('friends').onclick=()=>{
      open('Consistency challenge');
      node('p',stats,content);
      button('Share summary',()=>navigator.share?navigator.share({text:'FitCoach · '+stats}):navigator.clipboard.writeText(stats));
      node('p','Invite-only group · shares username and active days in the last 7 days (IST). Joining replaces your group.',content);
      const box=node('div','',content);
      async function load(options){
        try{
          const {code,rank}=await plus({action:'circle',...options});
          box.replaceChildren();
          if(code){
            const invite=node('input','',node('label','Share this invite',box)); invite.value=code;invite.readOnly=true;invite.onclick=()=>invite.select();
            rank.forEach((r,i)=>node('p',(i+1)+'  /  '+r.name+' · '+r.days+' days',box));
            button('Leave group',()=>load({leave:true}),box);
          }else button('Create group',()=>load({create:true}),box);
          const input=node('input','',node('label','Friend’s invite',box));
          button('Join challenge',()=>load({code:input.value.trim()}),box);
        }catch(e){$('toolError').textContent=e.message}
      }
      load();
    };
    $('ask').onclick=()=>{
      open(t('Ask coach','कोच से पूछें'));
      node('p',t('Quick answers from your plan and journal','आपकी योजना और रिकॉर्ड से जवाब'),content);
      const input=node('input','',content);input.placeholder=t('Try “15 min” or “alternatives”','१५ मिनट या गलती');
      const answer=node('p','',content),list=node('div','',content);
      function ask(q){
        list.replaceChildren();
        const id=$('exercise').value;
        const mistake=rows.find(w=>w.reviewed>w.steady);
        if(/mistake|form|galti|गलती/i.test(q)) answer.textContent=mistake?exercises[mistake.exercise].name+' · '+t(exercises[mistake.exercise].check.correction,hints[exercises[mistake.exercise].check.focus]):t('No recorded drift','कोई गलती दर्ज नहीं है');
        else if(/machine|alt|replace|बदल|विकल्प/i.test(q)){
          answer.textContent=t('Alternatives for ','विकल्प · ')+exercises[id].name;
          suggestions([...new Set(Object.values(groups).filter(g=>g.includes(id)).flat())].filter(x=>x!==id),list);
        }else{
          const minutes=Number(q.replace(/[०-९]/g,c=>c.charCodeAt(0)-2406).match(/\d+/)?.[0]);
          const moves=minutes?[...new Set([...ids,'hinge','chair'])].slice(0,Math.max(1,Math.floor(minutes/5))):ids;
          answer.textContent=minutes?minutes+t(' min · suggested 2 × 8 each',' मिनट · हर एक २ × ८'):$('schedule').textContent;
          if(minutes||plan||!profile) suggestions(moves,list,minutes?{sets:2,reps:8}:plan);
        }
      }
      input.onkeydown=e=>{if(e.key==='Enter')ask(input.value)};
      button(t('Ask','पूछें'),()=>ask(input.value));
      for(const q of [t('Today','आज'),t('Mistakes','गलती'),t('Alternatives','विकल्प'),'10 min']) button(q,()=>ask(q));
      ask('');
    };
  };
}
