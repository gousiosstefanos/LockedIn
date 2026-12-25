'use strict';

let expanded=null, notesOpen=new Set(), summaryId=null;
const complete=x=>x.sets.length>0 && x.sets.every(valid);

function resetWorkoutView() {
  expanded=null;
  notesOpen.clear();
}
function newItem(id,w){const e=ex(id),p=previous(id,w),old=p?rows(p,id):[];return{id,note:'',sets:Array.from({length:e.sets},(_,i)=>({kg:old[i]?.kg??(e.kind==='bodyweight'?'0':''),reps:old[i]?.reps??String(e.min),done:false}))}}
function start(id,past=false) {
  if (db.active) return;
  const r=db.routines.find(r=>r.id===id);
  const w={id:uid(),name:r?.name||'Custom workout',routineId:r?.id||'custom',date:day(),started:Date.now(),duration:0,items:[]};
  w.items=(r?.ids||[]).filter(id=>allowed(ex(id),w.routineId) && !ex(id).deleted).map(id=>newItem(id,w));
  if (past) w.past=true;
  db.active=w;
  resetWorkoutView();
  save();
  changeTab('Workout');
}

function workout() {
  const w=db.active;
  if (summaryId && db.workouts.some(x=>x.id===summaryId)) return summary();
  if (!w) {
    app.innerHTML=`<h1>Ready to train?</h1><p class="muted">Choose a routine or build a session from scratch.</p>
      ${joinHTML(db.routines,r=>{
        const items=r.ids.map(ex).filter(e=>e && !e.deleted && allowed(e,r.id));
        const last=ordered().reverse().find(x=>x.routineId===r.id);
        return `<section class="routine"><div class="between"><h2>${esc(r.name)}</h2>${last?`<small>Last · ${friendlyDate(last.date)}</small>`:''}</div>
          <p>${items.length} exercises · ${setCount(items.reduce((n,e)=>n+e.sets,0),true)}</p>
          <button class="primary full" onclick="start('${r.id}')">Start workout</button></section>`;
      })}
      <button class="full" onclick="start('custom')">+ Empty workout</button>
      <button class="full" style="margin-top:12px" onclick="changeTab('Settings');routineEditor()">+ Create routine</button>`;
    return;
  }
  if (expanded===null) expanded=(w.items.find(x=>!complete(x)) || w.items[0])?.id || '';
  app.innerHTML=`<div class="between"><h1>${esc(w.name)}</h1>${w.past?'':'<strong class="accent" id="elapsed"></strong>'}</div>
    <div class="between"><span id="session-totals" class="muted"></span><small id="exercise-count"></small></div>
    <progress id="workout-progress" aria-label="Working sets completed" value="0"></progress>
    <details id="workout-info" ${editing || w.past?'open':''}><summary>Session details <small>${friendlyDate(w.date)}</small></summary>
      <label>Workout name<input value="${esc(w.name)}" onchange="db.active.name=this.value;app.querySelector('h1').textContent=this.value;save()"></label>
      <label class="date-picker">Workout date<input type="date" value="${w.date}" onchange="if(this.value){db.active.date=this.value;save();render()}"></label>
      ${editing || w.past?`<label>Duration (minutes)<input type="number" min="0" value="${Math.round(w.duration/60)}" onchange="db.active.duration=Math.max(0,+this.value)*60;save()"></label>`:''}
    </details>
    ${joinHTML(w.items,exerciseCard)}
    <button class="full" onclick="pickExercise()">+ Add exercise</button>
    <p><button class="primary full" id="finish" onclick="finish()">${editing?'Save edited workout':'Finish workout'}</button></p>
    <button class="danger plain full" onclick="cancelWorkout()">Discard ${editing?'changes':'workout'}</button>`;
  updateTotals();
}
function updateTotals() {
  const el=document.querySelector('#session-totals');
  if (!el) return;
  const items=db.active.items;
  const completed=count(db.active);
  const total=items.reduce((sum,item)=>sum+item.sets.filter(s=>!s.warmup).length,0);
  const progress=document.querySelector('#workout-progress');
  progress.hidden=total===0;
  progress.max=total || 1;
  progress.value=completed;
  progress.setAttribute('aria-valuetext',`${completed} of ${total} working sets completed`);
  document.querySelector('#exercise-count').textContent=`${items.filter(complete).length}/${items.length} ${items.length===1?'exercise':'exercises'}`;
  el.textContent=`${setCount(completed,true)} · ${volumeLabel(volumeTotals([db.active]))}`;
}
function exerciseCard(item,i) {
  const w=db.active,e=ex(item.id),open=expanded===item.id;
  const heading=`<button class="card-title" aria-expanded="${open}" onclick="expandItem(${i})">
    <strong>${complete(item)?'<span class="accent">✓ </span>':''}${esc(e.name)}</strong>
    <span>${item.sets.filter(valid).length}/${item.sets.length} ${open?'⌃':'⌄'}</span></button>`;
  if (!open) return `<section class="exercise">${heading}</section>`;
  const p=previous(item.id,w),old=rows(p,item.id),hint=suggestion(e,old);
  const previousNote=p?.items.find(x=>x.id===item.id)?.note;
  let normal=0,work=0;
  return `<section class="exercise current">${heading}<div class="exercise-body">
    <p class="muted">${esc(e.muscle)} · ${e.min===e.max?e.min:e.min+'–'+e.max} reps${restTimerEnabled()?' · '+restLabel(restSeconds(e))+' rest':''}${e.kind==='bodyweight'?' · Added kg':''}</p>
    ${hint?`<p class="accent">${hint}</p>`:''}
    ${e.goal?`<p class="muted">Goal · ${goalLabel(e.goal)}</p>`:''}
    <div class="sets captions"><span>Set</span><span>Last</span><span>kg</span><span>Reps</span><span>Done</span></div>
    ${joinHTML(item.sets,(s,j)=>setRow(s,i,j,setTypes[setType(s)].code||++normal,s.warmup?null:old[work++],e))}
    <button class="full" onclick="addSet(${i})">+ Set</button>
    <div class="row tools"><button onclick="toggleNotes(${i})">Notes${item.note||previousNote?' •':''}</button>
      <button onclick="pickExercise(${i})">Swap</button><button onclick="exerciseTools(${i})">More ⋯</button></div>
    ${notesOpen.has(item.id)?`${previousNote?`<p class="muted">Last time · ${esc(previousNote)}</p>`:''}
      <label>Exercise notes<textarea rows="2" oninput="db.active.items[${i}].note=this.value;save()">${esc(item.note)}</textarea></label>`:''}
    <small>Tap a set number or tag to change its type, edit RIR or remove it.</small></div></section>`;
}
function setRow(s,i,j,label,old,e) {
  const args=`${i},${j}`;
  return `<div class="sets ${setType(s)}">
    <button class="set-options" aria-label="Set ${j+1} options" aria-description="${setTypes[setType(s)].name}" onclick="setOptions(${args})">${label}
      ${s.rir!=null && s.rir!==''?`<small>${esc(s.rir)} RIR</small>`:'<small>⋯</small>'}</button>
    <small>${old?`${esc(old.kg)} × ${esc(old.reps)}`:'—'}</small>
    <div class="stepper">
      <button aria-label="Decrease weight by ${e.increment} kg" onclick="stepWeight(${args},-1)">−</button>
      <input aria-label="Set ${j+1} weight" name="kg" type="text" inputmode="decimal" value="${esc(s.kg)}" oninput="editSet(${args},'kg',this.value)">
      <button aria-label="Increase weight by ${e.increment} kg" onclick="stepWeight(${args},1)">+</button>
    </div>
    <input aria-label="Set ${j+1} reps" type="number" min="1" step="1" inputmode="numeric" value="${esc(s.reps)}" oninput="editSet(${args},'reps',this.value)">
    <button class="${s.done?'done':''}" onclick="toggleSet(${args})" aria-pressed="${s.done}" aria-label="Complete set ${j+1}">✓</button>
  </div>`;
}

function expandItem(i) {
  const id=db.active.items[i].id;
  expanded=expanded===id?'':id;
  renderCardChange(()=>app.querySelector('.current')?.scrollIntoView({block:'nearest',behavior:cardScrollBehavior()}));
}
const cardScrollBehavior=()=>matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth';
function renderCardChange(after) {
  const cards=[...app.querySelectorAll('.exercise')];
  const previous=cards.findIndex(card=>card.classList.contains('current'));
  const outgoing=cards[previous]?.querySelector('.exercise-body');
  const height=outgoing?.getBoundingClientRect().height;
  render();
  const incoming=app.querySelector('.current .exercise-body');
  if (cardScrollBehavior()==='instant') return after();
  const timing={duration:200,easing:'ease-out'};
  const closed={height:'0px',opacity:0};
  // Keep the previous rows visible but non-interactive until the card closes.
  if (outgoing) {
    outgoing.inert=true;
    app.querySelectorAll('.exercise')[previous].append(outgoing);
    const collapse=outgoing.animate([{height:height+'px',opacity:1},closed],timing);
    collapse.onfinish=()=>{
      const current=outgoing.isConnected;
      outgoing.remove();
      if (current && !incoming) after();
    };
  }
  if (incoming) {
    const expand=incoming.animate([closed,{height:incoming.offsetHeight+'px',opacity:1}],timing);
    expand.onfinish=()=>{if (incoming.isConnected) after()};
  }
}
function toggleNotes(i) {
  const id=db.active.items[i].id;
  if (notesOpen.has(id)) notesOpen.delete(id); else notesOpen.add(id);
  render();
  app.querySelector('textarea')?.focus();
}
function editSet(i,j,k,v) {
  const s=db.active.items[i].sets[j];
  s[k]=k==='kg'?normalizeWeight(v):v;
  if (s.done && !valid(s)) {
    s.done=false;
    const check=app.querySelectorAll('.current .sets button[aria-pressed]')[j];
    check.setAttribute('aria-pressed','false');
    check.classList.remove('done');
    const item=db.active.items[i];
    app.querySelector('.current .card-title strong').textContent=ex(item.id).name;
    app.querySelector('.current .card-title>span').textContent=`${item.sets.filter(valid).length}/${item.sets.length} ⌃`;
  }
  save();
  updateTotals();
}
function stepWeight(i,j,d) {
  const item=db.active.items[i],s=item.sets[j];
  const value=Math.max(0,(+s.kg||0)+d*ex(item.id).increment);
  editSet(i,j,'kg',String(+value.toFixed(6)));
  render();
}
function toggleSet(i,j) {
  const w=db.active,item=w.items[i],s=item.sets[j];
  s.done=!s.done;
  if (s.done && !valid(s)) {
    s.done=false;
    return showNotice('Check this set','Enter a weight of zero or more and a positive whole number of reps.');
  }
  if (s.done && !editing && !w.past && restTimerEnabled()) {
    if (alertsEnabled()) prepareSound();
    const started=Date.now();
    db.timer={started,end:started+restSeconds(ex(item.id))*1000};
  }
  const done=complete(item);
  if (done) {
    const next=[...w.items.slice(i+1),...w.items.slice(0,i)].find(x=>!complete(x));
    expanded=next?.id||'';
    if (!editing) {
      const current={...w,items:[item]};
      const hits=recordLog([...ordered().filter(x=>before(x,w)),current]).get(w.id);
      if (hits.length) notify(`PR · ${ex(item.id).name} · ${hits.map(recordText).join(' / ')}`);
    }
  }
  save();
  if (done && !editing && w.date===day()) playCompletionSound();
  if (done) return renderCardChange(()=>{
    if (!expanded) app.querySelector('#finish')?.scrollIntoView({block:'nearest',behavior:cardScrollBehavior()});
    else if (editing) app.querySelector('.current')?.scrollIntoView({block:'nearest',behavior:cardScrollBehavior()});
    else revealNextSet();
  });
  render();
  if (s.done && !editing) revealNextSet();
}
function revealNextSet() {
  const row=app.querySelector('.current .sets > button[aria-pressed="false"]')?.parentElement;
  if (!row) return;
  // Measure the timer directly because it may have appeared during this render.
  const controls=document.querySelector('#timer:not([hidden]), #nav');
  const limit=controls.getBoundingClientRect().top;
  const {top,bottom}=row.getBoundingClientRect();
  if (top>=0 && bottom<=limit) return;
  window.scrollBy({
    top:top<0 ? top-12 : bottom-limit+12,
    behavior:cardScrollBehavior()
  });
}
function addSet(i,warmup=false) {
  const item=db.active.items[i],sets=item.sets;
  const last=sets.filter(s=>!!s.warmup===warmup).at(-1);
  const next={kg:last?.kg??'',reps:last?.reps??String(ex(item.id).min),warmup,done:false};
  const firstWork=sets.findIndex(s=>!s.warmup);
  if (warmup && firstWork>=0) sets.splice(firstWork,0,next); else sets.push(next);
  save();
  render();
}
function setOptions(i,j) {
  const s=db.active.items[i].sets[j],type=setType(s);
  openEditor('Set '+(j+1),`<form onsubmit="saveSetOptions(event,${i},${j})">
    <fieldset class="set-types" onchange="updateSetType(this.form)">
      <legend>Set type</legend>
      ${joinHTML(Object.entries(setTypes),([key,t])=>`<label class="${key}">
        <input type="radio" name="type" value="${key}" ${key===type?'checked':''}>
        <b aria-hidden="true">${t.code||'#'}</b>${t.name}</label>`)}
    </fieldset>
    <p class="muted" id="type-hint" aria-live="polite"></p>
    <label>Reps in reserve (RIR)<select name="rir"><option value="">Untracked</option>
      ${joinHTML(Array.from({length:11},(_,n)=>n),n=>`<option value="${n}" ${String(s.rir)===String(n)?'selected':''}>${n}</option>`)}</select></label>
    <button class="primary full">Apply</button></form>
    <button class="full insert-warmup" onclick="dialog.close();addSet(${i},true)">Insert warm-up before working sets</button>
    <button class="danger full plain" onclick="removeSet(${i},${j})">Remove set</button>`);
  updateSetType(dialog.querySelector('form'));
}
function updateSetType(form) {
  const type=form.elements.type.value,rir=form.elements.rir;
  if (type==='failure') {
    rir.dataset.previous=rir.value;
    rir.value='0';
    rir.disabled=true;
  } else if (rir.disabled) {
    rir.disabled=false;
    rir.value=rir.dataset.previous;
  }
  form.querySelector('#type-hint').textContent={
    normal:'Counts toward volume, records and targets.',
    warmup:'Saved in History and excluded from volume, records and targets.',
    failure:'Counts as a working set with 0 reps in reserve.',
    drop:'A working set at a reduced weight. Enter the weight you used.'
  }[type];
}
function saveSetOptions(event,i,j) {
  event.preventDefault();
  const data=new FormData(event.target),s=db.active.items[i].sets[j],type=data.get('type');
  s.warmup=type==='warmup';
  if (type==='failure'||type==='drop') s.tag=type; else delete s.tag;
  if (type==='failure') s.rir=0;
  else if (data.get('rir')==='') delete s.rir;
  else s.rir=+data.get('rir');
  dialog.close();
  save();
  render();
}
function removeSet(i,j) {
  const item=db.active.items[i], [s]=item.sets.splice(j,1);
  dialog.close();
  save();
  render();
  notify('Set removed',()=>{
    if (!db.active?.items.includes(item)) return;
    item.sets.splice(j,0,s);
    expanded=item.id;
    save();
    render();
  });
}

function exerciseTools(i) {
  const items=db.active.items;
  openEditor(ex(items[i].id).name,`<div class="between">Move exercise<div class="order-controls">
    ${orderButtons(i,items.length,'moveItem')}</div></div>
    <button class="danger full" onclick="removeItem(${i})">Remove from this workout</button>`);
}
function moveItem(i,d) {
  dialog.close();
  move(db.active.items,i,d);
}
async function removeItem(i) {
  if (!await showNotice('Remove exercise?','This removes the exercise and all its sets from this workout.','Remove exercise',true)) return;
  db.active.items.splice(i,1);
  expanded=null;
  dialog.close();
  save();
  render();
}
function pickExercise(i=-1) {
  const items=available(db.active);
  openEditor(i<0?'Add exercise':'Swap for this workout',`
    <input type="search" placeholder="Search name or muscle" aria-label="Search exercises" oninput="filterList(this)">
    <div class="choices">${joinHTML(items,e=>`<button class="list-item" onclick="chooseExercise('${e.id}',${i})">
      ${esc(e.name)}<small>${esc(e.muscle)}</small></button>`)}
      <p class="muted" ${items.length?'hidden':''}>No matching exercises.</p></div>`);
}
async function chooseExercise(id,i) {
  const w=db.active;
  if (!available(w).some(e=>e.id===id)) return;
  const item=newItem(id,w);
  if (i<0) w.items.push(item);
  else {
    const old=w.items[i];
    if ((old.sets.some(valid)||old.note) && !await showNotice('Swap exercise?','This removes the current exercise’s sets and notes from this session.','Swap exercise',true)) return;
    w.items[i]=item;
  }
  expanded=id;
  dialog.close();
  save();
  render();
  app.querySelector('.current')?.scrollIntoView({block:'nearest'});
}
async function finish() {
  const w=db.active;
  if (!w.items.some(x=>x.sets.some(valid))) return showNotice('No completed sets','Complete at least one set before saving your workout.');
  if (w.items.some(x=>x.sets.some(s=>!valid(s))) && !await showNotice('Save completed sets?','Unfinished sets will be left out of this workout.','Save workout')) return;
  w.items=w.items.map(x=>({...x,sets:x.sets.filter(valid)})).filter(x=>x.sets.length);
  if (!editing && !w.past) w.duration=Math.round((Date.now()-w.started)/1000);
  db.workouts=db.workouts.filter(x=>x.id!==w.id);
  delete w.editing;
  delete w.past;
  db.workouts.push(w);
  month=w.date.slice(0,7);
  const celebrate=!editing && w.date===day();
  editing=null;
  db.active=null;
  db.timer=null;
  save();
  openSummary(w.id);
  if (celebrate) playCompletionSound(true);
}
async function cancelWorkout() {
  const action=editing?'Discard changes':'Discard workout';
  const message=editing?'Your saved workout will stay unchanged.':'All progress in this workout will be lost.';
  if (!await showNotice(action+'?',message,action,true)) return;
  db.active=null;
  db.timer=null;
  editing=null;
  save();
  render();
}

let audioContext;
const alertsEnabled=()=>localStorage.getItem('lockedin-alerts')!=='off';
const workoutSoundsEnabled=()=>localStorage.getItem('lockedin-workout-sounds')!=='off';
function prepareSound() {
  try {
    const Audio=window.AudioContext||window.webkitAudioContext;
    if (!Audio) return;
    if (!audioContext || audioContext.state==='closed') audioContext=new Audio();
    if (audioContext.state!=='running') audioContext.resume().catch(()=>{});
    return audioContext;
  } catch { /* Audio is optional. */ }
}
// WebKit can leave the audio context interrupted after switching apps or a call.
function resumeWorkoutAudio() {
  if (!document.hidden && audioContext && audioContext.state!=='running' &&
      (alertsEnabled() || workoutSoundsEnabled())) prepareSound();
}
document.addEventListener('visibilitychange',resumeWorkoutAudio);
window.addEventListener('pageshow',resumeWorkoutAudio);
document.addEventListener('click',resumeWorkoutAudio,true);
function playCompletionSound(workout=false) {
  if (!workoutSoundsEnabled() || document.hidden) return;
  const ctx=prepareSound();
  if (!ctx) return;
  const start=ctx.currentTime;
  const notes=workout ? [523.25,783.99] : [659.25];
  notes.forEach((frequency,i)=>{
    const at=start+i*0.13;
    const tone=ctx.createOscillator(),gain=ctx.createGain();
    tone.frequency.value=frequency;
    gain.gain.setValueAtTime(0,at);
    gain.gain.linearRampToValueAtTime(0.11,at+0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001,at+0.24);
    tone.connect(gain).connect(ctx.destination);
    tone.start(at);
    tone.stop(at+0.25);
  });
}
function restAlert() {
  if (!alertsEnabled()) return;
  navigator.vibrate?.([180,80,180]);
  const ctx=prepareSound();
  if (!ctx) return;
  const t=ctx.currentTime;
  for (const offset of [0,0.22]) {
    const tone=ctx.createOscillator(),gain=ctx.createGain();
    tone.frequency.value=880;
    gain.gain.setValueAtTime(0.13,t+offset);
    gain.gain.exponentialRampToValueAtTime(0.001,t+offset+0.18);
    tone.connect(gain).connect(ctx.destination);
    tone.start(t+offset);
    tone.stop(t+offset+0.19);
  }
}
let lastAlert=null, animatedEnd=null;
function updateTimer() {
  const el=document.querySelector('#elapsed');
  if (el && db.active) {
    const s=editing?db.active.duration:Math.max(0,Math.floor((Date.now()-db.active.started)/1000));
    el.textContent=`${Math.floor(s/60)}:${String(s%60).padStart(2,'0')}`;
  }
  const t=document.querySelector('#timer');
  t.hidden=!restTimerEnabled() || !db.timer || document.body.classList.contains('cloud-locked');
  if (t.hidden) return;
  const left=db.timer.end-Date.now(),s=Math.ceil(left/1000);
  const extra=left<=0;
  t.classList.toggle('extra',extra);
  t.querySelector('#shorten-rest').hidden=extra;
  t.querySelector('#rest-progress').hidden=extra;
  if (animatedEnd!==db.timer.end) {
    const bar=t.querySelector('#rest-progress');
    bar.getAnimations().forEach(animation=>animation.cancel());
    if (left>0) {
      const duration=Math.max(left,db.timer.end-(db.timer.started??Date.now()));
      bar.animate([{transform:`scaleX(${left/duration})`},{transform:'scaleX(0)'}],left);
    }
    animatedEnd=db.timer.end;
  }
  t.querySelector('strong').textContent=extra ? `Extra rest +${restLabel(-s)}` : `Rest ${restLabel(s)}`;
  if (extra && lastAlert!==db.timer.end) {
    lastAlert=db.timer.end;
    if (left>-30000 && !document.hidden) restAlert();
  }
}
function adjustRest(seconds) {
  const now=Date.now();
  if (!db.timer || (seconds<0 && db.timer.end<=now)) return;
  if (db.timer.end<=now || !db.timer.started) db.timer.started=now;
  const remaining=Math.max(0,db.timer.end-now);
  db.timer.end=now+Math.max(0,remaining+seconds*1000);
  if (alertsEnabled()) prepareSound();
  save();
  updateTimer();
}
