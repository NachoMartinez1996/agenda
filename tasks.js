/* Agenda · Objetivos, tareas e hitos · almacenamiento local independiente */
(()=>{'use strict';
const KEY='agenda:tasks:v1',MILESTONES_KEY='agenda:milestones:v1',PROFILE='agenda:tasks-active-account-v1';
const $=id=>document.getElementById(id),uid=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,8);
let account=null,serverReady=false,syncGeneration=0,unsubscribe=null,syncTimer=null,dirty=false;
let goals=[],milestones=[],editingGoal=null,editingTask=null,parentGoal=null,editingMilestone=null;
const dirtyKey=()=> 'agenda:tasks-dirty:'+encodeURIComponent(account||'guest');
const storageKey=()=>account?KEY+':uid:'+encodeURIComponent(account):KEY;
const milestonesStorageKey=()=>account?MILESTONES_KEY+':uid:'+encodeURIComponent(account):MILESTONES_KEY;
function validDateKey(value){
 if(typeof value!=='string'||! /^\d{4}-\d{2}-\d{2}$/.test(value))return false;
 const p=value.split('-').map(Number),d=new Date(p[0],p[1]-1,p[2]);
 return p[0]>=1000&&d.getFullYear()===p[0]&&d.getMonth()===p[1]-1&&d.getDate()===p[2];
}
function validGoals(value){
 if(!Array.isArray(value)||value.length>5000)throw Error('La copia de objetivos no es válida.');
 const ids=new Set();
 for(const g of value){
  if(!g||typeof g.id!=='string'||!g.id||ids.has(g.id)||typeof g.title!=='string'||!g.title.trim()||!Array.isArray(g.tasks)||g.tasks.length>5000)throw Error('Hay un objetivo inválido.');
  ids.add(g.id);
  if(g.completedAt!=null&&!validDateKey(g.completedAt))throw Error('La fecha de un objetivo no es válida.');
  for(const t of g.tasks)if(!t||typeof t.id!=='string'||typeof t.title!=='string'||!t.title.trim())throw Error('Hay una tarea inválida.');
 }
 return JSON.parse(JSON.stringify(value));
}
function validMilestones(value){
 if(!Array.isArray(value)||value.length>10000)throw Error('La copia de hitos no es válida.');
 const ids=new Set();
 for(const m of value){
  if(!m||typeof m.id!=='string'||!m.id||ids.has(m.id)||typeof m.title!=='string'||!m.title.trim()||!validDateKey(m.date))throw Error('Hay un hito inválido.');
  if(m.description!=null&&typeof m.description!=='string')throw Error('La descripción de un hito no es válida.');
  if(m.sourceGoalId!=null&&typeof m.sourceGoalId!=='string')throw Error('El origen de un hito no es válido.');
  ids.add(m.id);
 }
 return JSON.parse(JSON.stringify(value));
}
function readGoals(){try{return validGoals(JSON.parse(localStorage.getItem(storageKey())||'[]'))}catch(e){console.error('Agenda: objetivos locales no disponibles',e);return []}}
function readMilestones(){try{return validMilestones(JSON.parse(localStorage.getItem(milestonesStorageKey())||'[]'))}catch(e){console.error('Agenda: hitos locales no disponibles',e);return []}}
function persistLocal(){
 goals=validGoals(goals);milestones=validMilestones(milestones);
 localStorage.setItem(storageKey(),JSON.stringify(goals));
 localStorage.setItem(milestonesStorageKey(),JSON.stringify(milestones));
}
function scheduleSync(){
 if(account){dirty=true;try{localStorage.setItem(dirtyKey(),'1')}catch{}}
 if(!account||!serverReady||!window.AgendaTasksTransport)return;
 clearTimeout(syncTimer);
 syncTimer=setTimeout(async()=>{
  const a=account,g=syncGeneration,payload={goals:JSON.parse(JSON.stringify(goals)),milestones:JSON.parse(JSON.stringify(milestones))};
  try{
   await window.AgendaTasksTransport.push(a,payload.goals,payload.milestones);
   if(a===account&&g===syncGeneration){dirty=false;localStorage.removeItem(dirtyKey())}
  }catch(e){if(a===account&&g===syncGeneration)console.warn('Agenda: no se pudieron sincronizar objetivos e hitos',e)}
 },350);
}
function save(){
 try{persistLocal();scheduleSync();return true}
 catch(e){console.error('Agenda: no se pudieron guardar los datos',e);window.PWADialogs?.alert('No se pudieron guardar los cambios en este dispositivo.',{title:'No se pudieron guardar los cambios'});return false}
}
function stopSync(){syncGeneration++;serverReady=false;unsubscribe?.();unsubscribe=null;clearTimeout(syncTimer)}
function connectAccount(user){
 stopSync();account=user?.uid||null;
 try{account?localStorage.setItem(PROFILE,account):localStorage.removeItem(PROFILE)}catch{}
 dirty=!!(account&&localStorage.getItem(dirtyKey())==='1');
 goals=readGoals();milestones=readMilestones();render();
 if(!account||!window.AgendaTasksTransport)return;
 const a=account,g=syncGeneration;
 try{
  unsubscribe=window.AgendaTasksTransport.subscribe(a,(remote,meta)=>{
   if(a!==account||g!==syncGeneration)return;
   if(meta.cached){serverReady=false;return}
   try{
    if(remote===null){serverReady=true;scheduleSync();return}
    if(dirty){serverReady=true;scheduleSync();return}
    goals=validGoals(Array.isArray(remote)?remote:(Array.isArray(remote.goals)?remote.goals:[]));
    milestones=validMilestones(Array.isArray(remote)?[]:(Array.isArray(remote.milestones)?remote.milestones:[]));
    persistLocal();serverReady=true;render();
   }catch(e){serverReady=false;console.error('Agenda: copia remota inválida; datos locales conservados.',e)}
  },e=>{serverReady=false;console.warn('Agenda: sincronización de objetivos e hitos no disponible',e)})
 }catch(e){console.warn(e)}
}
window.addEventListener('agenda-cloud-auth',e=>connectAccount(e.detail));
window.addEventListener('agenda-tasks-transport-ready',()=>{const user=window.AgendaCloud?.getUser();if(user)connectAccount(user)});
window.addEventListener('online',()=>{if(account&&!serverReady)connectAccount({uid:account})});
goals=readGoals();milestones=readMilestones();
const saveBoth=(nextGoals,nextMilestones)=>{
 const previousGoals=goals,previousMilestones=milestones;
 goals=validGoals(nextGoals);milestones=validMilestones(nextMilestones);
 if(!save()){goals=previousGoals;milestones=previousMilestones;return false}
 return true;
};
window.AgendaTasksBackup={
 exportData:()=>JSON.parse(JSON.stringify(goals)),
 exportMilestones:()=>JSON.parse(JSON.stringify(milestones)),
 validate:validGoals,
 validateMilestones:validMilestones,
 restore:(value,milestoneValue)=>{
  const nextGoals=value===undefined?goals:validGoals(value);
  const nextMilestones=milestoneValue===undefined?milestones:validMilestones(milestoneValue);
  if(!saveBoth(nextGoals,nextMilestones))throw Error('No se pudo restaurar objetivos e hitos.');
  render();return true;
 },
 restoreMilestones:value=>{
  if(!saveBoth(goals,validMilestones(value)))throw Error('No se pudieron restaurar los hitos.');
  render();return true;
 }
};
const esc=s=>String(s||'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const pct=g=>g.tasks.length?Math.round(g.tasks.filter(t=>t.done).length/g.tasks.length*100):(g.done?100:0);
const fmt=d=>d?new Date(d+'T12:00:00').toLocaleDateString('es-AR',{day:'numeric',month:'short',year:'numeric'}):'';
const todayKey=()=>{const d=new Date();return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')};
const hasGoalMilestone=id=>milestones.some(m=>m.sourceGoalId===id);
function renderMilestones(){
 const select=$('milestonesYearFilter'),previous=select.value||'all';
 const years=[...new Set(milestones.map(m=>m.date.slice(0,4)))].sort((a,b)=>b.localeCompare(a));
 select.innerHTML='<option value="all">Todos los años</option>'+years.map(y=>'<option value="'+esc(y)+'">'+esc(y)+'</option>').join('');
 select.value=previous==='all'||years.includes(previous)?previous:'all';
 const q=$('milestonesSearch').value.trim().toLocaleLowerCase('es');
 const shown=milestones.filter(m=>(select.value==='all'||m.date.slice(0,4)===select.value)&&(!q||(m.title+' '+(m.description||'')+' '+(m.sourceGoalTitle||'')).toLocaleLowerCase('es').includes(q)))
  .sort((a,b)=>b.date.localeCompare(a.date)||(b.createdAt||'').localeCompare(a.createdAt||''));
 $('milestonesCount').textContent=String(milestones.length);
 $('milestonesResultCount').textContent='Mostrando '+shown.length+' de '+milestones.length+' hitos';
 $('milestonesList').innerHTML=shown.length?shown.map(m=>
  '<article class="milestone-card" data-milestone="'+esc(m.id)+'">'+
   '<div class="milestone-card-head"><time datetime="'+esc(m.date)+'">'+esc(fmt(m.date))+'</time><h2>'+esc(m.title)+'</h2></div>'+
   (m.description?'<p class="milestone-description">'+esc(m.description)+'</p>':'')+
   (m.sourceGoalId?'<p class="milestone-origin">Objetivo cumplido: '+esc(m.sourceGoalTitle||m.title)+'</p>':'')+
   '<div class="milestone-actions"><button type="button" data-action="edit-milestone">Editar</button><button type="button" data-action="delete-milestone">Eliminar</button></div>'+
  '</article>'
 ).join(''):'<div class="milestones-empty"><h2>'+(milestones.length?'No encontramos hitos con esos filtros.':'Todavía no registraste hitos.')+'</h2><p>'+(milestones.length?'Probá con otro año o término de búsqueda.':'Anotá acá esos acontecimientos que no querés olvidar. También podés convertir en hito un objetivo cumplido.')+'</p>'+(milestones.length?'':'<button class="money-primary" type="button" data-action="new-milestone">＋ Registrar mi primer hito</button>')+'</div>';
}
function render(){
 const active=goals.filter(g=>!g.done),pending=goals.reduce((n,g)=>n+g.tasks.filter(t=>!t.done).length,0),done=goals.reduce((n,g)=>n+g.tasks.filter(t=>t.done).length,0);
 $('tasksGoalCount').textContent=active.length;$('tasksPendingCount').textContent=pending;$('tasksDoneCount').textContent=done;
 const filter=$('tasksFilter').value,q=$('tasksSearch').value.trim().toLocaleLowerCase('es');
 const shown=goals.filter(g=>(filter==='all'||(filter==='active'?!g.done:g.done))&&(!q||(g.title+' '+g.description+' '+g.tasks.map(t=>t.title+' '+t.description).join(' ')).toLocaleLowerCase('es').includes(q)));
 $('tasksList').innerHTML=shown.length?shown.map(g=>{
  const p=pct(g),registered=hasGoalMilestone(g.id);
  return '<article class="task-goal" data-goal="'+esc(g.id)+'"><div class="task-goal-head"><div class="task-goal-title"><button class="task-toggle" data-action="toggle-goal" aria-label="'+(g.done?'Reabrir':'Completar')+' objetivo" aria-pressed="'+g.done+'">'+(g.done?'✓':'○')+'</button><div><h2 class="'+(g.done?'is-done':'')+'">'+esc(g.title)+'</h2><p>'+(g.due?'Fecha objetivo: '+fmt(g.due):'Sin fecha límite')+' · '+(g.priority==='high'?'Prioridad alta':g.priority==='low'?'Prioridad baja':'Prioridad normal')+(g.done&&g.completedAt?' · Cumplido: '+fmt(g.completedAt):'')+'</p></div></div><div class="task-actions"><button data-action="edit-goal">Editar</button><button data-action="add-task">＋ Tarea</button>'+(g.done?'<button data-action="promote-goal" '+(registered?'disabled':'')+'>'+(registered?'Hito registrado ✓':'Convertir en hito')+'</button>':'')+'</div></div>'+(g.description?'<p class="task-description">'+esc(g.description)+'</p>':'')+'<div class="task-progress"><div class="task-progress-label"><strong>'+p+'%</strong><span>'+g.tasks.filter(t=>t.done).length+' de '+g.tasks.length+' tareas completadas</span></div><div class="task-progress-track" role="progressbar" aria-valuenow="'+p+'" aria-valuemin="0" aria-valuemax="100" aria-label="Progreso de '+esc(g.title)+'"><span style="width:'+p+'%"></span></div></div><div class="task-items">'+(g.tasks.length?g.tasks.map(t=>'<div class="task-item"><button class="task-check '+(t.done?'checked':'')+'" data-action="toggle-task" data-task="'+esc(t.id)+'" aria-label="'+(t.done?'Marcar pendiente':'Marcar realizada')+'" aria-pressed="'+t.done+'">'+(t.done?'✓':'')+'</button><button class="task-item-main '+(t.done?'is-done':'')+'" data-action="edit-task" data-task="'+esc(t.id)+'"><strong>'+esc(t.title)+'</strong><small>'+(t.due?'Vence: '+fmt(t.due):'')+(t.priority==='high'?' · Prioridad alta':'')+(t.description?' · '+esc(t.description):'')+'</small></button><button class="task-edit-mini" data-action="edit-task" data-task="'+esc(t.id)+'" aria-label="Editar tarea">✎</button></div>').join(''):'<p class="money-sub">Todavía no agregaste tareas. Dividí este objetivo en pasos pequeños.</p>')+'</div></article>';
 }).join(''):'<div class="tasks-empty"><h2>Tu próximo avance empieza acá</h2><p>Creá un objetivo grande y dividilo en tareas concretas. El progreso se actualizará a medida que las completes.</p><button class="money-primary" data-action="new-goal">Crear mi primer objetivo</button></div>';
 renderMilestones();
}
function openGoal(g){
 editingGoal=g?.id||null;$('taskForm').reset();$('taskDialogTitle').textContent=g?'Editar objetivo':'Nuevo objetivo';
 $('taskTitle').value=g?.title||'';$('taskDescription').value=g?.description||'';$('taskDue').value=g?.due||'';$('taskPriority').value=g?.priority||'normal';
 $('taskDelete').hidden=!g;$('taskDialog').showModal();$('taskTitle').focus();
}
function openTask(g,t){
 parentGoal=g.id;editingTask=t?.id||null;$('subtaskForm').reset();$('subtaskDialogTitle').textContent=t?'Editar tarea':'Nueva tarea';
 $('subtaskTitle').value=t?.title||'';$('subtaskDescription').value=t?.description||'';$('subtaskDue').value=t?.due||'';$('subtaskPriority').value=t?.priority||'normal';
 $('subtaskDelete').hidden=!t;$('subtaskDialog').showModal();$('subtaskTitle').focus();
}
function openMilestone(m){
 editingMilestone=m?.id||null;$('milestoneForm').reset();$('milestoneDialogTitle').textContent=m?'Editar hito':'Nuevo hito';
 $('milestoneTitle').value=m?.title||'';$('milestoneDate').value=m?.date||todayKey();$('milestoneDescription').value=m?.description||'';
 $('milestoneDelete').hidden=!m;$('milestoneDialog').showModal();$('milestoneTitle').focus();
}
function setMilestoneStatus(message){$('milestonesStatus').textContent=message}
$('taskAddGoal').onclick=()=>openGoal();
$('taskCancel').onclick=$('taskClose').onclick=()=>$('taskDialog').close();
$('subtaskCancel').onclick=$('subtaskClose').onclick=()=>$('subtaskDialog').close();
$('milestoneAdd').onclick=()=>openMilestone();
$('milestoneCancel').onclick=$('milestoneClose').onclick=()=>$('milestoneDialog').close();
$('taskForm').onsubmit=e=>{
 e.preventDefault();const title=$('taskTitle').value.trim();if(!title)return;
 let g=goals.find(x=>x.id===editingGoal);
 if(g)Object.assign(g,{title,description:$('taskDescription').value.trim(),due:$('taskDue').value,priority:$('taskPriority').value});
 else goals.unshift({id:uid(),title,description:$('taskDescription').value.trim(),due:$('taskDue').value,priority:$('taskPriority').value,done:false,tasks:[],created:Date.now()});
 if(!save())return;render();$('taskDialog').close();
};
$('subtaskForm').onsubmit=e=>{
 e.preventDefault();const g=goals.find(x=>x.id===parentGoal),title=$('subtaskTitle').value.trim();if(!g||!title)return;
 let t=g.tasks.find(x=>x.id===editingTask);
 if(t)Object.assign(t,{title,description:$('subtaskDescription').value.trim(),due:$('subtaskDue').value,priority:$('subtaskPriority').value});
 else g.tasks.push({id:uid(),title,description:$('subtaskDescription').value.trim(),due:$('subtaskDue').value,priority:$('subtaskPriority').value,done:false});
 if(!save())return;render();$('subtaskDialog').close();
};
$('milestoneForm').onsubmit=e=>{
 e.preventDefault();const title=$('milestoneTitle').value.trim(),date=$('milestoneDate').value;
 if(!title||!validDateKey(date)){setMilestoneStatus('Completá el nombre y elegí una fecha válida.');return}
 const now=new Date().toISOString(),existing=milestones.find(m=>m.id===editingMilestone);
 if(existing)Object.assign(existing,{title,date,description:$('milestoneDescription').value.trim(),updatedAt:now});
 else milestones.unshift({id:uid(),title,date,description:$('milestoneDescription').value.trim(),createdAt:now,updatedAt:now});
 if(!save())return;$('milestoneDialog').close();setMilestoneStatus('Hito guardado.');render();
};
$('taskDelete').onclick=async()=>{
 const g=goals.find(x=>x.id===editingGoal);
 if(g&&await window.PWADialogs.confirm('¿Eliminar este objetivo y todas sus tareas?',{title:'Eliminar objetivo',accept:'Eliminar'})){goals=goals.filter(x=>x!==g);if(save()){render();$('taskDialog').close()}}
};
$('subtaskDelete').onclick=async()=>{
 const g=goals.find(x=>x.id===parentGoal);
 if(g&&await window.PWADialogs.confirm('¿Eliminar esta tarea?',{title:'Eliminar tarea',accept:'Eliminar'})){g.tasks=g.tasks.filter(x=>x.id!==editingTask);if(save()){render();$('subtaskDialog').close()}}
};
$('milestoneDelete').onclick=async()=>{
 const m=milestones.find(x=>x.id===editingMilestone);
 if(m&&await window.PWADialogs.confirm('¿Eliminar este hito?',{title:'Eliminar hito',accept:'Eliminar'})){milestones=milestones.filter(x=>x!==m);if(save()){$('milestoneDialog').close();setMilestoneStatus('Hito eliminado.');render()}}
};
$('tasksList').addEventListener('click',e=>{
 const b=e.target.closest('[data-action]');if(!b)return;
 const card=b.closest('[data-goal]'),g=goals.find(x=>x.id===card?.dataset.goal);
 if(b.dataset.action==='new-goal'){openGoal();return}
 if(!g)return;
 const t=g.tasks.find(x=>x.id===b.dataset.task);
 switch(b.dataset.action){
  case'toggle-goal':
   if(!g.done)g.completedAt=todayKey();else if(!hasGoalMilestone(g.id))delete g.completedAt;
   g.done=!g.done;break;
  case'edit-goal':openGoal(g);return;
  case'add-task':openTask(g);return;
  case'promote-goal':
   if(!g.done||hasGoalMilestone(g.id))return;
   const now=new Date().toISOString(),date=validDateKey(g.completedAt)?g.completedAt:todayKey();
   g.completedAt=date;
   milestones.unshift({id:uid(),title:g.title,date,description:g.description||'',sourceGoalId:g.id,sourceGoalTitle:g.title,createdAt:now,updatedAt:now});
   break;
  case'toggle-task':if(t)t.done=!t.done;break;
  case'edit-task':if(t)openTask(g,t);return;
 }
 if(save())render();
});
$('tasksFilter').onchange=render;$('tasksSearch').oninput=render;
$('milestonesYearFilter').onchange=renderMilestones;$('milestonesSearch').oninput=renderMilestones;
$('milestonesList').addEventListener('click',async e=>{
 const b=e.target.closest('[data-action]');if(!b)return;
 if(b.dataset.action==='new-milestone'){openMilestone();return}
 const card=b.closest('[data-milestone]'),m=milestones.find(x=>x.id===card?.dataset.milestone);if(!m)return;
 if(b.dataset.action==='edit-milestone'){openMilestone(m);return}
 if(b.dataset.action==='delete-milestone'&&await window.PWADialogs.confirm('¿Eliminar este hito?',{title:'Eliminar hito',accept:'Eliminar'})){
  milestones=milestones.filter(x=>x!==m);if(save()){setMilestoneStatus('Hito eliminado.');render()}
 }
});
const cal=$('tabCalendar'),money=$('tabMoney'),tasks=$('tabTasks'),hit=$('tabMilestones');
const cp=$('calendarPanel'),mp=$('moneyPanel'),tp=$('tasksPanel'),hp=$('milestonesPanel');
const TAB_STORAGE_KEY='agenda:last-section';
function tab(which,persist=true){
 if(!['calendar','tasks','milestones','money'].includes(which))which='calendar';
 cp.hidden=which!=='calendar';mp.hidden=which!=='money';tp.hidden=which!=='tasks';hp.hidden=which!=='milestones';
 [[cal,'calendar'],[tasks,'tasks'],[hit,'milestones'],[money,'money']].forEach(([b,k])=>b.setAttribute('aria-pressed',String(which===k)));
 if(persist){try{localStorage.setItem(TAB_STORAGE_KEY,which)}catch{}}
}
cal.addEventListener('click',()=>tab('calendar'));money.addEventListener('click',()=>tab('money'));
tasks.addEventListener('click',()=>tab('tasks'));hit.addEventListener('click',()=>tab('milestones'));
let initialTab='calendar';
try{const savedTab=localStorage.getItem(TAB_STORAGE_KEY);if(['calendar','tasks','milestones','money'].includes(savedTab))initialTab=savedTab}catch{}
tab(initialTab,false);
render();
if(window.AgendaCloud?.getUser())connectAccount(window.AgendaCloud.getUser());
})();