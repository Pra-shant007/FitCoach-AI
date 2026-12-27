import {exercises} from './exercises.js';

export function gymDesk({plus,open,node,button,muscle}){
  const desk=document.getElementById('desk'), hint=document.getElementById('linkHint');
  if(location.search.includes('gym=')){
    sessionStorage.gymLink=location.search;
    history.replaceState(null,'','/');
  }
  const query=new URLSearchParams(sessionStorage.gymLink);
  if(query.has('gym')) hint.textContent='Sign in with your approved gym account to open the QR link.';
  let current;
  addEventListener('gymchange',async({detail:{role,gym,openCoach}})=>{
    current=gym; desk.replaceChildren();
    if(!gym) return;
    const owner=role==='owner';
    function field(parent,text,type='text',value=''){
      const el=node(type==='select'?'select':'input','',node('label',text,parent));
      if(type!=='select') el.type=type;
      el.value=value;
      return el;
    }
    async function qr(m,unit=1){
      const {image}=await plus({action:'qr',machine:m?.id,unit});
      const box=open(m?m.name+' · '+unit:'Attendance · 5 min');
      const img=node('img','',box);img.src=image;img.alt='Scan with phone camera';
      const a=node('a','Download QR',box);a.href=image;a.download=(m?m.name+'-'+unit:'attendance')+'.png';
    }
    function machine(m){
      const box=open(m.name+' · '+(Number(query.get('unit'))||1));
      if(m.revision) node('img','',box).src='/api/gym/photo/'+m.id+'?v='+m.revision;
      const ex=exercises[m.exercise];
      if(ex){
        node('p',muscle(m.exercise)+' / '+ex.name,box);
        node('p',ex.check.focus+' · '+ex.check.correction,box);
        button('View demo & start coaching',()=>{box.closest('dialog').close();openCoach(m,gym.name)},box);
      }else node('p','No matched movement. Ask the owner to link a coach.',box);
    }
    function preview(data){
      desk.replaceChildren();
      if(owner) for(const s of data.service.filter(s=>s.due<=data.today)) node('p','Service due · '+gym.machines.find(m=>m.id===s.machine)?.name,desk);
      if(data.message) node('p',gym.name+' · '+data.message,desk);
      for(const p of data.people) if(p.expiry && Date.parse(p.expiry)-Date.parse(data.today)<=7*86400000)
        node('p',p.name+(p.expiry<data.today?' · Expired ':' · Renewal due ')+p.expiry,desk);
      button(owner?'Manage gym':'My membership',async()=>show(await plus({action:'desk'})),desk);
      if(owner) button('Attendance QR',()=>qr(),desk);
    }
    function show(data){
      preview(data);
      const box=open(gym.name);
      async function save(update){show(await plus(update));node('p','Saved',box)}
      const month=data.receipts.filter(r=>r.day.startsWith(data.today.slice(0,7))).reduce((n,r)=>n+r.amount,0);
      node('p',data.today.slice(0,7)+' · '+data.visits.length+' visits · ₹'+month+' received',box);
      function section(label){
        const area=node('details','',box); node('summary',label,area);return area;
      }
      if(owner){
        const msg=field(box,'Announcement','text',data.message||'');
        msg.maxLength=400;
        button('Publish',()=>save({action:'notice',message:msg.value}),box);
        for(const m of gym.machines){
          const due=data.service.find(s=>s.machine===m.id)?.due;
          const area=section(m.name+' · '+(due&&due<=data.today?'Service due':due||'Equipment'));
          const unit=field(area,'Equipment unit','number',1);
          unit.min=1; unit.max=m.quantity;
          button('Machine QR',()=>qr(m,+unit.value),area);
          const when=field(area,'Next service','date',due);
          button('Save service',()=>save({action:'service',machine:m.id,due:when.value}),area);
        }
      }
      for(const p of data.people.filter(p=>p.role==='member')){
        const area=section(p.name+' · '+(p.expiry||'No expiry set')+' · '+(p.coach||'No trainer'));
        if(!owner) continue;
        const date=field(area,'Membership expiry','date',p.expiry);
        const trainer=field(area,'Trainer','select');
        trainer.add(new Option('Unassigned','0'));
        for(const a of data.people.filter(p=>p.role==='trainer')) trainer.add(new Option(a.name,a.person,false,p.trainer===a.person));
        button('Save membership',()=>save({action:'assign',person:p.person,expiry:date.value,trainer:+trainer.value}),area);
        const amount=field(area,'Payment received · ₹','number');
        const id=crypto.randomUUID();
        button('Log payment',()=>save({action:'payment',person:p.person,id,amount:+amount.value}),area);
      }
      for(const [title,items] of [['Attendance this month',data.visits],['Payment history',data.receipts]]){
        const area=section(title+' · '+items.length);
        for(const r of items) node('p',r.day+' · '+r.name+(r.amount?' · ₹'+r.amount:''),area);
      }
    }
    try{
      const match=Number(query.get('gym'))===gym.id;
      const visit=match && query.get('visit');
      const data=await plus(visit?{action:'visit',code:visit}:{action:'desk'});
      if(current!==gym) return;
      preview(data);
      if(match){
        const m=gym.machines.find(m=>m.id===Number(query.get('machine')) && Number(query.get('unit')||1)<=m.quantity);
        hint.textContent=visit?'Attendance saved · '+data.today:m?'':'Equipment unavailable';
        delete sessionStorage.gymLink; query.delete('gym');
        if(m) machine(m);
      }
    }catch(e){hint.textContent=e.message+' Open a fresh QR.';delete sessionStorage.gymLink;query.delete('gym');
      try{preview(await plus({action:'desk'}))}catch{}}
  });
  return ()=>current;
}
