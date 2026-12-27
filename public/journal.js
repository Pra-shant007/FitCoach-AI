const $=id=>document.getElementById(id);
document.documentElement.classList.toggle('light',localStorage.theme==='light');
const today=new Date().toLocaleDateString('sv-SE',{timeZone:'Asia/Kolkata'});
$('logDay').value=$('logDay').max=today;
let days=[],report='';
function pick(){
  const day=$('logDay').value, saved=days.find(d=>d.day===day);
  $('pain').value=saved?.pain??''; $('comfort').value=saved?.comfort??'';
  if(!day)return;
  const [y,m]=day.split('-').map(Number), calendar=$('calendar');
  calendar.replaceChildren();
  for(const name of ['Su','Mo','Tu','We','Th','Fr','Sa']){
    const el=document.createElement('small');el.textContent=name;calendar.append(el);
  }
  for(let i=1;i<=new Date(y,m,0).getDate();i++){
    const date=day.slice(0,8)+String(i).padStart(2,'0');
    const b=document.createElement('button');b.textContent=i;b.disabled=date>today;
    if(i===1)b.style.gridColumnStart=new Date(y,m-1,1).getDay()+1;
    if(days.some(d=>d.day===date))b.className='primary';
    if(day===date)b.style.outline='2px solid currentColor';
    b.onclick=()=>{$('logDay').value=date;pick()};
    calendar.append(b);
  }
}
$('logDay').onchange=pick;
export const journal={async refresh(data){
  try{
    const response=await fetch('/api/plus',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'diary',...data})});
    const result=await response.json();
    if(!response.ok)throw Error(result.error);
    days=result.days; pick();
    journal.alert=days.some(d=>d.day===today&&d.pain>0);
    $('logStatus').textContent=(data?'Day saved. ':'')+(journal.alert?'Pain reported. Stop if symptoms worsen. Follow your clinician’s limits.':'');
    report=['FitCoach · Recovery journal',...days.map(d=>d.day+' · pain '+d.pain+'/10 · comfort '+d.comfort+'/10'),
      'Completed sessions',...result.sessions.map(s=>new Date(s.completed).toLocaleDateString()+' · '+s.movement+' · '+s.notes)].join('\n');
    $('diary').textContent=report;
  }catch(e){$('logStatus').textContent=e.message}
}};
$('checkin').onsubmit=e=>{e.preventDefault();journal.refresh({day:$('logDay').value,pain:+$('pain').value,comfort:+$('comfort').value})};
$('exportLog').onclick=async()=>{
  if(!report || !confirm('Share private scores and physio notes?'))return;
  try{
    if(navigator.share)await navigator.share({text:report});
    else{await navigator.clipboard.writeText(report);$('logStatus').textContent='Report copied.'}
  }catch(e){$('logStatus').textContent=e.message}
};
