import { exercises } from './exercises.js';
const $ = id => document.getElementById(id);
export const roles = {member:'Member',trainer:'Trainer',owner:'Gym owner / Admin'};
const monthly = value => '₹' + value.toLocaleString('en-IN') + ' / month';
function button(text,action) {
  const b = document.createElement('button');
  b.type = 'button'; b.textContent = text; b.onclick = action; return b;
}
function item(text) {
  const li = document.createElement('li'); li.textContent = text; return li;
}
function directoryOptions(picker,directory,selected) {
  picker.replaceChildren(new Option(directory.length ? 'Choose a gym' : 'No gyms registered yet',''),
    ...directory.map(g => new Option(g.name + ' · ' + g.area,g.id)));
  if (selected && directory.some(g=>String(g.id)===String(selected))) picker.value = selected;
}
async function compressPhoto(file) {
  if (file.size > 12*1024*1024) throw new Error('Choose a photo smaller than 12 MB.');
  const picture = await createImageBitmap(file).catch(()=>{throw new Error('Choose a readable JPEG, PNG or WebP photo.');});
  try {
    const scale = Math.min(1,640/Math.max(picture.width,picture.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1,Math.round(picture.width*scale)); canvas.height = Math.max(1,Math.round(picture.height*scale));
    canvas.getContext('2d').drawImage(picture,0,0,canvas.width,canvas.height);
    return canvas.toDataURL('image/jpeg',0.76).split(',')[1];
  } finally { picture.close(); }
}
export function gymWorkspace(api,openAuth,onVisibility,openCoach) {
  const join = $('joinGym'), machine = $('machineForm'), publicForm = $('publicGym');
  const byName = new Map(Object.entries(exercises).map(([id,p])=>[p.name.toLowerCase(),id]));
  for (const [alias,id] of [['leg press','legPress'],['leg press machine','legPress'],['chest press','chestPress'],['chest press machine','chestPress'],['leg extension','legExtension']]) byName.set(alias,id);
  machine.elements.exercise.add(new Option('Inventory only · no matching coach',''));
  for (const [id,profile] of Object.entries(exercises)) machine.elements.exercise.add(new Option(profile.name,id));
  let info, busy = false, visiting = false, revision = 0, fetching = false;
  function enter(active) {
    $('workspace').hidden = $('mainNav').hidden = !active; $('welcome').hidden = active;
    $('gymNav').hidden = $('club').hidden = !info?.role; onVisibility();
  }
  const price = role => role === 'owner' ? '₹2,000–₹5,000 / month' : monthly(info.fees[role]);
  function joinState() {
    const selected = Number(join.elements.gym.value);
    const pending = info.application?.state === 'pending' && info.application.gym === selected;
    const joined = info.gym?.id === selected;
    join.querySelector('button').disabled = !selected || joined || pending;
    join.querySelector('button').textContent = joined ? 'Current gym' : pending ? 'Awaiting approval' :
      info.role === 'trainer' ? 'Join with invite' : 'Request membership';
    $('applicantDetails').hidden = info.role !== 'member' || joined || pending;
    join.elements.fullName.required = !$('applicantDetails').hidden;
  }
  function draw(result) {
    const first = !info;
    info = result;
    window.dispatchEvent(new CustomEvent('gymchange',{detail:{...result,openCoach}}));
    for (const card of document.querySelectorAll('[data-role]')) card.querySelector('small').textContent = price(card.dataset.role);
    const {role,gym,directory,application} = info, owner = role === 'owner';
    $('club').classList.toggle('ownerWorkspace',owner && !!gym);
    directoryOptions(publicForm.elements.gym,directory,publicForm.elements.gym.value);
    publicForm.querySelector('button').disabled = !directory.length;
    enter(Boolean(role || visiting));
    if (!role) return;
    $('clubRole').textContent = roles[role] + ' workspace';
    $('clubTitle').textContent = gym?.name || (owner ? 'Register your gym' : 'Find your gym');
    $('clubInfo').textContent = [gym?.area,owner && gym ? monthly(gym.monthly)+' for '+gym.capacity+' member capacity' : price(role)].filter(Boolean).join(' · ');
    $('createGym').hidden = !owner || !!gym; join.hidden = owner;
    $('trainerInvite').hidden = role !== 'trainer'; join.elements.code.required = role === 'trainer';
    const choice = first && role === 'member' && sessionStorage.getItem('selectedGym');
    directoryOptions(join.elements.gym,directory,choice || join.elements.gym.value || application?.gym || gym?.id);
    if (first) sessionStorage.removeItem('selectedGym');
    if (!owner) joinState();
    const applied = directory.find(g=>g.id===application?.gym);
    $('applicationStatus').textContent = applied ? ({pending:'Waiting for approval from ',approved:'Membership approved by ',declined:'Request declined by '})[application.state]+applied.name+'.' : '';
    $('gymDetails').hidden = !gym; $('inbox').hidden = !owner || !gym;
    $('ownerDetails').hidden = machine.hidden = !owner;
    if (!gym) return;
    const inventory = gym.machines.map(m => {
      const li = item('');
      if (m.revision) {
        const img = document.createElement('img'); img.alt=m.name; img.loading='lazy';
        img.src='/api/gym/photo/'+m.id+'?v='+m.revision; li.append(img);
      }
      const title=document.createElement('strong'); title.textContent=m.name+' × '+m.quantity; li.append(title);
      if (m.exercise) {
        const b = button(exercises[m.exercise].name+' · View demo & coach',()=>openCoach(m,gym.name));
        b.className='machineCoach'; li.append(b);
      } else li.append('Movement guide unavailable');
      if (owner) li.append(button('Edit',()=>{
        machine.elements.name.value=m.name; machine.elements.quantity.value=m.quantity;
        machine.elements.exercise.value=m.exercise || ''; machine.elements.photo.value=''; machine.elements.name.focus();
      }));
      return li;
    });
    $('inventory').replaceChildren(...(inventory.length ? inventory : [item('No machines added yet.')]));
    onVisibility();
    if (!owner) return;
    $('inviteCode').textContent=gym.trainerCode;
    $('gymPeople').replaceChildren(...(gym.people.length ? gym.people.map(p=>item(p.name+' · '+roles[p.role])) : [item('Nobody has joined yet.')]));
    $('inboxTitle').textContent='Membership requests ('+gym.requests.length+')';
    $('requests').replaceChildren(...(gym.requests.length ? gym.requests.map(r=>{
      const li=item([r.fullName,r.contact].filter(Boolean).join(' · '));
      for (const [state,label] of [['approved','Approve'],['declined','Decline']]) li.append(button(label,()=>
        submit('gym/review',{gym:gym.id,id:r.id,state},'Request '+state+'.')));
      return li;
    }) : [item('No pending requests.')]));
    const bill = gym.invoice;
    $('bill').textContent=bill.month+' · ₹'+bill.amount.toLocaleString('en-IN')+' · '+(bill.paid ? 'Paid' : bill.enabled ? 'Payable online' : 'Online checkout is awaiting merchant setup');
    $('checkout').hidden=!bill.enabled || !!bill.paid;
    if (bill.paid || $('payLink').dataset.month!==bill.month) $('payLink').hidden=true;
  }
  async function refresh(silent=false) {
    if (busy || fetching) return;
    fetching=true; const version=revision;
    try {
      const result=await api('gym');
      if (version===revision && JSON.stringify(info)!==JSON.stringify(result)) draw(result);
    } catch (e) { if (!silent) $(info?.role?'clubStatus':'entryStatus').textContent=e.message; }
    finally { fetching=false; }
  }
  async function submit(path,data,message,after) {
    if (busy) return;
    busy=true; revision++;
    try { draw(await api(path,data)); $('clubStatus').textContent=message; after?.(); }
    catch (e) { $('clubStatus').textContent=e.message; }
    finally { busy=false; }
  }
  for (const card of document.querySelectorAll('[data-role]')) card.onclick=async ()=>{
    if (!info) await refresh();
    if (info && !info.role) {
      if (card.dataset.role==='member' && publicForm.elements.gym.value) sessionStorage.setItem('selectedGym',publicForm.elements.gym.value);
      else sessionStorage.removeItem('selectedGym');
      openAuth(card.dataset.role,price(card.dataset.role));
    }
  };
  publicForm.onsubmit=e=>{ e.preventDefault(); document.querySelector('[data-role="member"]').click(); };
  $('guestEntry').onclick=()=>{visit(true);};
  function visit(active) { visiting=active; enter(active); }
  function chooseRole() { visit(false); window.scrollTo(0,0); }
  $('refreshClub').onclick=()=>refresh();
  setInterval(()=>{if (!document.hidden) refresh(true);},8000);
  document.addEventListener('visibilitychange',()=>{if (!document.hidden) refresh(true);});
  $('createGym').onsubmit=e=>{
    e.preventDefault(); const data=Object.fromEntries(new FormData(e.currentTarget)); data.capacity=Number(data.capacity);
    submit('gym/create',data,'Gym registered. Members can now find it.');
  };
  join.elements.gym.onchange=joinState;
  join.onsubmit=e=>{
    e.preventDefault(); const data=Object.fromEntries(new FormData(join)); data.gym=Number(data.gym);
    submit('gym/join',data,info.role==='member'?'Request sent to the gym owner.':'Trainer membership saved.',()=>{
      join.elements.contact.value=join.elements.fullName.value=join.elements.code.value='';
    });
  };
  machine.elements.name.onchange=()=>{
    const key=machine.elements.name.value.trim().toLowerCase();
    const saved=info.gym.machines.find(m=>m.name.toLowerCase()===key);
    machine.elements.exercise.value=saved ? saved.exercise || '' : byName.get(key) || '';
    if (saved) machine.elements.quantity.value=saved.quantity;
  };
  machine.onsubmit=async e=>{
    e.preventDefault(); const save=machine.querySelector('button'); save.disabled=true;
    try {
      const data={gym:info.gym.id,name:machine.elements.name.value,quantity:Number(machine.elements.quantity.value),exercise:machine.elements.exercise.value};
      const file=machine.elements.photo.files[0]; if (file) data.photo=await compressPhoto(file);
      await submit('gym/machine',data,'Equipment saved.',()=>machine.reset());
    } catch (error) { $('clubStatus').textContent=error.message; }
    finally { save.disabled=false; }
  };
  $('checkout').onclick=async ()=>{
    const checkout=$('checkout'); checkout.disabled=true;
    try {
      const result=await api('gym/checkout',{});
      if (result.paid) { $('payLink').hidden=true; await refresh(); }
      else {
        $('payLink').href=result.url; $('payLink').dataset.month=info.gym.invoice.month; $('payLink').hidden=false;
        checkout.textContent='Check payment status'; $('payLink').focus(); await refresh();
      }
    } catch (e) { $('clubStatus').textContent=e.message; }
    finally { checkout.disabled=false; }
  };
  return {refresh,chooseRole,get role(){return info?.role;}};
}
