'use strict';
// WebKit can allow pinch gestures despite the viewport scale limits.
document.addEventListener('gesturestart', event => event.preventDefault(), {passive:false});
document.addEventListener('touchmove', event => {
  if (event.touches.length > 1 && event.cancelable) event.preventDefault();
}, {passive:false});

document.addEventListener('focusin', ({target}) => {
  if (!target.matches('input:is([name="kg"], [name="weight"], [name="increment"])') || !target.value) return;
  // Let the browser finish positioning the caret from the initial tap.
  requestAnimationFrame(() => {
    if (document.activeElement !== target) return;
    const end = target.value.length;
    target.setSelectionRange(end, end);
  });
});

// All persisted records live in one versioned object. IDs are stable across renames.
const KEY='lockedin-v1';
const uid=()=>globalThis.crypto?.randomUUID?.()||Date.now().toString(36)+Math.random().toString(36).slice(2);
const day=(d=new Date())=>`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
const seed=[['Pull ups','Back',2,6,'bodyweight'],['Seated rows','Back',3,8],['Incline machine bench press','Chest',2,6],['Pec fly','Chest',3,8],['Lateral raises','Shoulders',3,10],['Single arm overhead DB tricep extension','Triceps',3,8],['Seated bicep curls','Biceps',3,8],['Machine leg press','Quads',3,8],['Leg extensions','Quads',3,8],['Seated leg curls','Hamstrings',3,8],['Hip abductors','Glutes',3,8],['Calf raises','Calves',3,8],['Abdominal crunch','Abs',3,8],['Barbell bench press','Chest',3,8],['Lat pulldown','Back',3,8],['Romanian deadlift','Hamstrings',3,8],['Squat','Quads',3,8],['Shoulder press','Shoulders',3,8],['Hammer curls','Biceps',3,10],['Triceps pushdown','Triceps',3,10]];
const initial=()=>({version:1,exercises:seed.map(([name,muscle,sets,reps,kind],i)=>({id:'e'+i,name,muscle,kind:kind||'weight',rest:120,min:reps,max:reps,increment:2.5,sets})),routines:[{id:'upper',name:'Upper body',ids:seed.slice(0,7).map((_,i)=>'e'+i)},{id:'lower',name:'Lower body',ids:seed.slice(7,13).map((_,i)=>'e'+(i+7))}],workouts:[],body:[],active:null,timer:null});
let db;try{db=JSON.parse(localStorage.getItem(KEY))||initial()}catch{db=initial()}
let tab='Workout', selected='e0', period='365', metric='strength', month=day().slice(0,7);
let editing=db.active?.editing ? db.active.id : null;
const app=document.querySelector('#app');
const dialog=document.querySelector('#editor');
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function save(){try{localStorage.setItem(KEY,JSON.stringify(db));window.lockedInCloud?.changed()}catch(e){showNotice('Could not save data','Export a backup immediately to keep your changes.')}}
const ex=id=>db.exercises.find(e=>e.id===id);
const setCount=(n,working=false)=>`${n} ${working?'working ':''}set${n===1?'':'s'}`;
const joinHTML=(list,fn)=>list.map(fn).join('');
const setTypes={
  normal:{name:'Normal'},warmup:{name:'Warm-up',code:'W'},
  failure:{name:'Failure',code:'F'},drop:{name:'Drop set',code:'D'}
};
const setType=s=>s.warmup?'warmup':s.tag||'normal';
const labelSets=sets=>joinHTML(sets,s=>`<div class="logged-set">${setType(s)==='normal'?'':`<small class="${setType(s)}">${setTypes[setType(s)].name}</small> `}${esc(s.kg)} kg × ${esc(s.reps)}${s.rir != null && s.rir !== '' ? ' · '+esc(s.rir)+' RIR':''}</div>`);
// Compare date-only values so daylight saving changes never shorten a calendar day.
function friendlyDate(date,today=day()) {
  const days=(Date.parse(today)-Date.parse(date))/86400000;
  if (days===0) return 'Today';
  if (days===1) return 'Yesterday';
  if (days>1 && days<7) return days+' days ago';
  const [year,month,dayOfMonth]=date.split('-');
  const name=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][+month-1];
  return +dayOfMonth+' '+name+(year===today.slice(0,4)?'':' '+year);
}
const ordered=(workouts=db.workouts)=>[...workouts].sort((a,b)=>a.date.localeCompare(b.date)||a.started-b.started);
const previous=(id,w)=>ordered().reverse().find(x=>before(x,w) && rows(x,id).length);
// Categories are independent of muscle labels and can be overridden in Settings.
function category(e){if(['upper','lower','both'].includes(e.category))return e.category;const m=e.muscle.trim().toLowerCase();if(/^(quads|quadriceps|hamstrings|glutes|calves|abs|abdominals|core|legs|hip abductors|hip adductors|adductors|abductors)$/.test(m))return 'lower';if(/^(back|chest|shoulders|delts|biceps|triceps|forearms|traps|lats|arms|pecs)$/.test(m))return 'upper';const memberships=db.routines.filter(r=>r.ids.includes(e.id)).map(r=>r.id);return memberships.includes('upper')&&memberships.includes('lower')?'both':memberships.includes('upper')?'upper':memberships.includes('lower')?'lower':'unclassified'}
function workoutType(w){if(w.routineId)return w.routineId;return db.routines.find(r=>r.name===w.name)?.id||'custom'}
function allowed(e,type){return !!e&&(!['upper','lower'].includes(type)||[type,'both'].includes(category(e)))}
function available(w){return db.exercises.filter(e=>!e.deleted&&allowed(e,workoutType(w))&&!w.items.some(x=>x.id===e.id))}
function progressExercises(){
  const logged=new Set(db.workouts.flatMap(w=>w.items.map(item=>item.id)));
  return db.exercises.filter(e=>!e.deleted||logged.has(e.id));
}
function categoryOptions(value){return [['upper','Upper body'],['lower','Lower body'],['both','Both workouts'],['unclassified','Unclassified']].map(([v,n])=>`<option value="${v}" ${v===value?'selected':''}>${n}</option>`).join('')}
function orderButtons(i,n,action){return [-1,1].map(d=>`<button class="compact" aria-label="Move exercise ${d<0?'up':'down'}" ${i+d<0||i+d>=n?'disabled':''} onclick="${action}(${i},${d})">${d<0?'↑':'↓'}</button>`).join('')}
function move(a,i,d){const j=i+d;if(i<0||j<0||i>=a.length||j>=a.length)return;[a[i],a[j]]=[a[j],a[i]];save();render()}
function tile(n,v){return `<section><small>${esc(n)}</small><div class="metric">${esc(v)}</div></section>`}
function cutoff(days){const d=new Date();d.setDate(d.getDate()-days+1);return day(d)}

let toastTimer;
function notify(text,undo) {
  const box=document.querySelector('#toast');
  clearTimeout(toastTimer);
  box.hidden=false;
  box.innerHTML=`<span>${esc(text)}</span>${undo?'<button>Undo</button>':''}`;
  if (undo) box.querySelector('button').onclick=()=>{box.hidden=true;undo()};
  toastTimer=setTimeout(()=>box.hidden=true,undo ? 7000 : 4000);
}
// A separate dialog keeps the editor and its unsaved fields intact underneath.
const notice=document.querySelector('#notice');
function showNotice(title,message,action,destructive=false) {
  if (notice.open) return Promise.resolve(false);
  notice.querySelector('h2').textContent=title;
  notice.querySelector('p').textContent=message;
  const [cancel,accept]=notice.querySelectorAll('button');
  cancel.hidden=!action;
  accept.textContent=action||'OK';
  accept.className=destructive?'destructive':'primary';
  notice.returnValue='';
  notice.showModal();
  return new Promise(resolve=>{
    notice.addEventListener('close',()=>resolve(notice.returnValue==='accept'),{once:true});
  });
}
function openEditor(title,content) {
  dialog.innerHTML=`<div class="between"><h2 id="editor-title">${esc(title)}</h2>
    <button class="compact" aria-label="Close" onclick="dialog.close()">✕</button></div>${content}`;
  if (!dialog.open) dialog.showModal();
  dialog.scrollTop=0;
}
function changeTab(next) {
  tab=next;
  summaryId=null;
  render();
  window.scrollTo(0,0);
}
function render() {
  const tabs={Workout:workout,Statistics:statistics,History:showHistory,Settings:settings};
  document.querySelector('#nav').innerHTML=joinHTML(Object.keys(tabs),(t,i)=>`
    <button class="${tab===t?'active':''}" ${tab===t?'aria-current="page"':''} onclick="changeTab('${t}')">
      <b aria-hidden="true">${['▣','↗','▦','⚙'][i]}</b><br>${t}</button>`);
  tabs[tab]();
  updateTimer();
  window.lockedInCloud?.refresh();
}
function resetView() {
  editing=db.active?.editing ? db.active.id : null;
  summaryId=null;
  resetWorkoutView();
  document.querySelector('#toast').hidden=true;
  dialog.close();
  render();
}

const openWorkouts=new Set();
const calendarMonths=['January','February','March','April','May','June','July','August','September','October','November','December'];
function pickHistoryMonth() {
  const [year,current]=month.split('-').map(Number);
  openEditor('Calendar month',`<form id="month-picker">
    <div class="between">
      <button type="button" aria-label="Previous year" onclick="this.form.elements.year.stepDown()">‹</button>
      <input aria-label="Year" name="year" type="number" inputmode="numeric" min="1" max="9999" required value="${year}">
      <button type="button" aria-label="Next year" onclick="this.form.elements.year.stepUp()">›</button>
    </div>
    <div class="tabs month-grid">${joinHTML(calendarMonths,(name,i)=>`<button type="button"
      aria-label="${name}" aria-pressed="${current===i+1}" value="${i+1}">${name.slice(0,3)}</button>`)}</div>
    <div class="row"><button type="button" onclick="dialog.close()">Cancel</button>
      <button class="primary" type="submit">✓ Apply</button></div>
  </form>`);
  const form=dialog.querySelector('#month-picker');
  const months=form.querySelectorAll('.month-grid button');
  for (const button of months) button.onclick=()=>{
    for (const option of months) option.setAttribute('aria-pressed',String(option===button));
  };
  form.onsubmit=event=>{
    event.preventDefault();
    const selectedMonth=form.querySelector('[aria-pressed="true"]').value;
    month=String(form.elements.year.valueAsNumber).padStart(4,'0')+'-'+selectedMonth.padStart(2,'0');
    dialog.close();
    showHistory();
    document.querySelector('#history-month').focus({preventScroll:true});
  };
}
function logPastWorkout() {
  if(db.active) return showNotice('Workout in progress','Finish the active workout first.');
  start('custom',true);
}
function openHistoryDay(date) {
  const cards=app.querySelectorAll(`.history-card[data-date="${date}"] > details`);
  if(!cards.length) return;
  for(const card of cards) card.open=true;
  cards[0].querySelector('summary').focus({preventScroll:true});
  cards[0].scrollIntoView({block:'start'});
}
function enableMonthSwipe(calendar) {
  let origin;
  calendar.ontouchstart=event=>{
    origin=event.touches.length===1 ? event.touches[0] : null;
  };
  calendar.ontouchcancel=()=>{origin=null};
  calendar.ontouchend=event=>{
    if(!origin) return;
    const end=event.changedTouches[0],dx=end.clientX-origin.clientX,dy=end.clientY-origin.clientY;
    origin=null;
    if(Math.abs(dx)<50 || Math.abs(dx)<1.5*Math.abs(dy)) return;
    event.preventDefault();
    const next=new Date(month+'-01T00:00:00Z');
    next.setUTCMonth(next.getUTCMonth()+(dx<0?1:-1));
    if(next.getUTCFullYear()<1 || next.getUTCFullYear()>9999) return;
    month=next.toISOString().slice(0,7);
    showHistory();
  };
}
function showHistory() {
  const [yr,mo]=month.split('-').map(Number);
  const first=new Date(month+'-01T00:00:00Z');
  const start=(first.getUTCDay()+6)%7;
  first.setUTCMonth(mo,0);
  const days=first.getUTCDate();
  const today=day(),current=today.slice(0,7);
  const workouts=ordered(db.workouts.filter(w=>w.date.startsWith(month+'-'))).reverse();
  const trained=new Set(workouts.map(w=>w.date));
  app.innerHTML=`<h1>History</h1>
    <section><button id="history-month" class="between full" aria-haspopup="dialog" onclick="pickHistoryMonth()">
      <small>Calendar month</small><span>${calendarMonths[mo-1]} ${yr}</span></button>
    <div class="calendar">${joinHTML([...'MTWTFSS'],d=>`<small>${d}</small>`)}${'<span></span>'.repeat(start)}
    ${joinHTML(Array.from({length:days},(_,i)=>i+1),d=>{
      const date=month+'-'+String(d).padStart(2,'0'),logged=trained.has(date);
      const currentDay=date===today?'aria-current="date"':'';
      if(!logged) return `<span class="day${date>today?' future':''}" ${currentDay}>${d}</span>`;
      return `<button class="day trained" aria-label="View workouts, ${d} ${calendarMonths[mo-1]} ${yr}"
        ${currentDay} onclick="openHistoryDay('${date}')">${d}</button>`;
    })}</div>
    <div class="between month-total"><strong>${workouts.length} workout${workouts.length===1?'':'s'}</strong>
      ${month!==current?`<button class="plain compact accent" onclick="month=day().slice(0,7);showHistory()">This month</button>`:''}</div></section>
    <button class="full" onclick="logPastWorkout()">+ Log a past workout</button>
    ${joinHTML(workouts,w=>`<section class="history-card" data-date="${w.date}">
      <details ${openWorkouts.has(w.id)?'open':''} ontoggle="this.open?openWorkouts.add('${w.id}'):openWorkouts.delete('${w.id}')">
      <summary>
        <span class="history-overview">
          <span class="between"><strong>${esc(w.name)}</strong><small>${friendlyDate(w.date)}</small></span>
          <small>${setCount(count(w),true)} · ${volumeLabel(volumeTotals([w]))} · ${Math.round(w.duration/60)} min</small>
        </span>
      </summary>
      ${joinHTML(w.items,x=>`<details><summary>${esc(ex(x.id)?.name)}<small>${setCount(x.sets.length)}</small></summary>
        ${labelSets(x.sets)}<p class="muted">${esc(x.note)}</p></details>`)}
      <div class="row"><button onclick="openSummary('${w.id}')">Summary</button>
      <button onclick="editWorkout('${w.id}')">Edit</button><button class="danger" onclick="deleteWorkout('${w.id}')">Delete</button></div>
      </details>
    </section>`)||'<p class="muted">No workouts logged for this month.</p>'}`;
  enableMonthSwipe(app.querySelector('.calendar'));
}
function editWorkout(id) {
  if (db.active) return showNotice('Workout in progress','Finish the active workout first.');
  db.active=structuredClone(db.workouts.find(w=>w.id===id));
  db.active.editing=true;
  editing=id;
  resetWorkoutView();
  save();
  changeTab('Workout');
}
async function deleteWorkout(id) {
  if (!await showNotice('Delete workout?','This permanently removes the workout from your history.','Delete workout',true)) return;
  db.workouts=db.workouts.filter(w=>w.id!==id);
  openWorkouts.delete(id);
  save();
  render();
}
function download(name,data,type){const u=URL.createObjectURL(new Blob([data],{type})),a=document.createElement('a');a.href=u;a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),10000)}
function exportJSON(){download('LockedIn-'+day()+'.json',JSON.stringify(db,null,2),'application/json')}
function exportCSV() {
  const cells=[['Date','Workout','Exercise','Muscle','Set','Weight kg','Reps','Notes','Duration seconds','Set type','RIR']];
  for (const w of ordered()) for (const x of w.items) x.sets.filter(valid).forEach((s,i)=>
    cells.push([w.date,w.name,ex(x.id).name,ex(x.id).muscle,i+1,s.kg,s.reps,x.note,w.duration,setType(s)==='normal'?'Working':setTypes[setType(s)].name,s.rir??'']));
  const quote=x=>'"'+String(x??'').replace(/^[=+@\-]/,"'$&").replace(/"/g,'""')+'"';download('LockedIn-'+day()+'.csv','\ufeff'+cells.map(r=>r.map(quote).join(',')).join('\r\n'),'text/csv;charset=utf-8')}

function validBackup(d) {
  const safeId=x=>typeof x==='string' && /^[a-zA-Z0-9_-]+$/.test(x);
  const date=x=>typeof x==='string' && /^\d{4}-\d{2}-\d{2}$/.test(x);
  const positive=x=>Number.isFinite(x) && x>0;
  if (d?.version!==1 || !Array.isArray(d.exercises) || !d.exercises.length) return false;
  if (d.defaultRest!=null && (!Number.isSafeInteger(d.defaultRest) || d.defaultRest<1)) return false;
  if (d.restTimerEnabled!=null && typeof d.restTimerEnabled!=='boolean') return false;
  const ids=new Set(d.exercises.map(e=>e.id));
  const validSet=s=>s && typeof s.done==='boolean' && ['number','string'].includes(typeof s.kg) &&
    ['number','string'].includes(typeof s.reps) && (s.warmup==null || typeof s.warmup==='boolean') &&
    (s.tag==null || (!s.warmup && (s.tag==='drop' || (s.tag==='failure' && s.rir===0)))) &&
    (s.rir==null || s.rir==='' || (Number.isInteger(+s.rir) && +s.rir>=0 && +s.rir<=10));
  const validW=w=>w && safeId(w.id) && date(w.date) && Array.isArray(w.items) &&
    w.items.every(x=>ids.has(x.id) && Array.isArray(x.sets) && x.sets.every(validSet));
  return ids.size===d.exercises.length && d.exercises.every(e=>safeId(e.id) && typeof e.name==='string' &&
    typeof e.muscle==='string' && Number.isInteger(e.sets) && e.sets>0 && e.sets<=30 &&
    (e.customRest==null || typeof e.customRest==='boolean') &&
    [e.min,e.max,e.rest,e.increment].every(positive) && (!e.goal ||
      (Number.isFinite(e.goal.kg) && e.goal.kg>=0 && Number.isInteger(e.goal.reps) && e.goal.reps>0))) &&
    Array.isArray(d.routines) && d.routines.every(r=>safeId(r.id) && typeof r.name==='string' &&
      Array.isArray(r.ids) && r.ids.every(id=>ids.has(id))) &&
    Array.isArray(d.workouts) && d.workouts.every(validW) && (!d.active || validW(d.active)) &&
    Array.isArray(d.body) && d.body.every(b=>date(b.date) && positive(b.v)) &&
    (d.measurements==null || (Array.isArray(d.measurements) && d.measurements.every(b=>
      date(b.date) && Object.hasOwn(bodyFields,b.key) && b.key!=='weight' && positive(b.v))));
}
async function importJSON(input) {
  try {
    const d=JSON.parse(await input.files[0].text());
    if (!validBackup(d)) throw Error('Invalid backup');
    if (!await showNotice('Restore backup?','This replaces all LockedIn data on this device with the selected backup.','Restore backup',true)) return;
    db=d;
    db.timer=null;
    save();
    resetView();
  } catch {
    showNotice('Could not restore backup','Choose a valid LockedIn JSON backup file.');
  }
}
// Reserve only the space occupied by the fixed controls, including safe-area padding.
const bottomControls = new ResizeObserver(entries => {
  for (const {target} of entries) {
    document.documentElement.style.setProperty('--'+target.id, target.getBoundingClientRect().height+'px');
  }
});
for (const control of document.querySelectorAll('#nav, #timer')) {
  bottomControls.observe(control, {box:'border-box'});
}
render();
setInterval(updateTimer,1000);
if ('serviceWorker' in navigator && location.protocol!=='file:') navigator.serviceWorker.register('./sw.js').catch(console.warn);
