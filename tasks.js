/* Agenda · Objetivos y tareas · almacenamiento local independiente */
(()=>{'use strict';
const KEY='agenda:tasks:v1', PROFILE='agenda:tasks-active-account-v1', $=id=>document.getElementById(id), uid=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,8);
let account=null, serverReady=false, syncGeneration=0, unsubscribe=null, syncTimer=null, dirty=false;
const dirtyKey=()=> 'agenda:tasks-dirty:'+encodeURIComponent(account||'guest');
const storageKey=()=>account?KEY+':uid:'+encodeURIComponent(account):KEY;
function validGoals(value){
 if(!Array.isArray(value)||value.length>5000)throw Error('La copia de objetivos no es válida.');
 const ids=new Set();
 for(const g of value){if(!g||typeof g.id!=='string'||!g.id||ids.has(g.id)||typeof g.title!=='string'||!g.title.trim()||!Array.isArray(g.tasks)||g.tasks.length>5000)throw Error('Hay un objetivo inválido.');ids.add(g.id);for(const t of g.tasks)if(!t||typeof t.id!=='string'||typeof t.title!=='string'||!t.title.trim())throw Error('Hay una tarea inválida.');}
 return JSON.parse(JSON.stringify(value));
}
function readGoals(){try{return validGoals(JSON.parse(localStorage.getItem(storageKey())||'[]'))}catch(e){console.error('Agenda: objetivos locales no disponibles',e);return []}}
function setGoals(value){goals=validGoals(value);try{localStorage.setItem(storageKey(),JSON.stringify(goals));return true}catch(e){alert('No se pudieron guardar los objetivos en este dispositivo.');return false}}
function scheduleSync(){if(account){dirty=true;try{localStorage.setItem(dirtyKey(),'1')}catch{}}if(!account||!serverReady||!window.AgendaTasksTransport)return;clearTimeout(syncTimer);syncTimer=setTimeout(async()=>{const a=account,g=syncGeneration,payload=JSON.parse(JSON.stringify(goals));try{await window.AgendaTasksTransport.push(a,payload);if(a===account&&g===syncGeneration){dirty=false;localStorage.removeItem(dirtyKey())}}catch(e){if(a===account&&g===syncGeneration)console.warn('Agenda: no se pudieron sincronizar objetivos',e)}},350)}
function stopSync(){syncGeneration++;serverReady=false;unsubscribe?.();unsubscribe=null;clearTimeout(syncTimer)}
function connectAccount(user){
 stopSync();account=user?.uid||null;try{account?localStorage.setItem(PROFILE,account):localStorage.removeItem(PROFILE)}catch{}
 dirty=!!(account&&localStorage.getItem(dirtyKey())==='1');goals=readGoals();render();
 if(!account||!window.AgendaTasksTransport)return;
 const a=account,g=syncGeneration;
 try{unsubscribe=window.AgendaTasksTransport.subscribe(a,(remote,meta)=>{
  if(a!==account||g!==syncGeneration)return;if(meta.cached){serverReady=false;return;}
  try{if(remote===null){serverReady=true;if(dirty)scheduleSync();else scheduleSync();return;}serverReady=true;if(dirty){scheduleSync();return;}goals=validGoals(remote);localStorage.setItem(storageKey(),JSON.stringify(goals));render();}
  catch(e){serverReady=false;console.error('Agenda: copia remota inválida; datos locales conservados.',e)}
 },e=>{serverReady=false;console.warn('Agenda: sincronización de objetivos no disponible',e)})}catch(e){console.warn(e)}
}
window.addEventListener('agenda-cloud-auth',e=>connectAccount(e.detail));
window.addEventListener('agenda-tasks-transport-ready',()=>{const user=window.AgendaCloud?.getUser();if(user)connectAccount(user)});
window.addEventListener('online',()=>{if(account&&!serverReady)connectAccount({uid:account})});
let goals=readGoals(),editingGoal=null,editingTask=null,parentGoal=null;
const save=()=>{if(setGoals(goals))scheduleSync()};
window.AgendaTasksBackup={exportData:()=>JSON.parse(JSON.stringify(goals)),validate:validGoals,restore:value=>{const checked=validGoals(value);if(!setGoals(checked))throw Error('No se pudo guardar la copia de objetivos.');render();scheduleSync();return true}};
const esc=s=>String(s||'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const pct=g=>g.tasks.length?Math.round(g.tasks.filter(t=>t.done).length/g.tasks.length*100):(g.done?100:0);
const fmt=d=>d?new Date(d+'T12:00:00').toLocaleDateString('es-AR',{day:'numeric',month:'short',year:'numeric'}):'';
function render(){
 const active=goals.filter(g=>!g.done),pending=goals.reduce((n,g)=>n+g.tasks.filter(t=>!t.done).length,0),done=goals.reduce((n,g)=>n+g.tasks.filter(t=>t.done).length,0);
 $('tasksGoalCount').textContent=active.length;$('tasksPendingCount').textContent=pending;$('tasksDoneCount').textContent=done;
 const filter=$('tasksFilter').value,q=$('tasksSearch').value.trim().toLocaleLowerCase();
 const shown=goals.filter(g=>(filter==='all'||(filter==='active'?!g.done:g.done))&&(!q||(g.title+' '+g.description+' '+g.tasks.map(t=>t.title+' '+t.description).join(' ')).toLocaleLowerCase().includes(q)));
 $('tasksList').innerHTML=shown.length?shown.map(g=>{const p=pct(g);return `<article class="task-goal" data-goal="${g.id}"><div class="task-goal-head"><div class="task-goal-title"><button class="task-toggle" data-action="toggle-goal" aria-label="${g.done?'Reabrir':'Completar'} objetivo" aria-pressed="${g.done}">${g.done?'✓':'○'}</button><div><h2 class="${g.done?'is-done':''}">${esc(g.title)}</h2><p>${g.due?'Fecha objetivo: '+fmt(g.due):'Sin fecha límite'} · ${g.priority==='high'?'Prioridad alta':g.priority==='low'?'Prioridad baja':'Prioridad normal'}</p></div></div><div class="task-actions"><button data-action="edit-goal">Editar</button><button data-action="add-task">＋ Tarea</button></div></div>${g.description?'<p class="task-description">'+esc(g.description)+'</p>':''}<div class="task-progress"><div class="task-progress-label"><strong>${p}%</strong><span>${g.tasks.filter(t=>t.done).length} de ${g.tasks.length} tareas completadas</span></div><div class="task-progress-track" role="progressbar" aria-valuenow="${p}" aria-valuemin="0" aria-valuemax="100" aria-label="Progreso de ${esc(g.title)}"><span style="width:${p}%"></span></div></div><div class="task-items">${g.tasks.length?g.tasks.map(t=>`<div class="task-item"><button class="task-check ${t.done?'checked':''}" data-action="toggle-task" data-task="${t.id}" aria-label="${t.done?'Marcar pendiente':'Marcar realizada'}" aria-pressed="${t.done}">${t.done?'✓':''}</button><button class="task-item-main ${t.done?'is-done':''}" data-action="edit-task" data-task="${t.id}"><strong>${esc(t.title)}</strong><small>${t.due?'Vence: '+fmt(t.due):''}${t.priority==='high'?' · Prioridad alta':''}${t.description?' · '+esc(t.description):''}</small></button><button class="task-edit-mini" data-action="edit-task" data-task="${t.id}" aria-label="Editar tarea">✎</button></div>`).join(''):'<p class="money-sub">Todavía no agregaste tareas. Dividí este objetivo en pasos pequeños.</p>'}</div></article>`}).join(''):'<div class="tasks-empty"><h2>Tu próximo avance empieza acá</h2><p>Creá un objetivo grande y dividilo en tareas concretas. El progreso se actualizará a medida que las completes.</p><button class="money-primary" data-action="new-goal">Crear mi primer objetivo</button></div>';
}
function openGoal(g){editingGoal=g?.id||null;$('taskForm').reset();$('taskDialogTitle').textContent=g?'Editar objetivo':'Nuevo objetivo';$('taskTitle').value=g?.title||'';$('taskDescription').value=g?.description||'';$('taskDue').value=g?.due||'';$('taskPriority').value=g?.priority||'normal';$('taskDelete').hidden=!g;$('taskDialog').showModal();$('taskTitle').focus()}
function openTask(g,t){parentGoal=g.id;editingTask=t?.id||null;$('subtaskForm').reset();$('subtaskDialogTitle').textContent=t?'Editar tarea':'Nueva tarea';$('subtaskTitle').value=t?.title||'';$('subtaskDescription').value=t?.description||'';$('subtaskDue').value=t?.due||'';$('subtaskPriority').value=t?.priority||'normal';$('subtaskDelete').hidden=!t;$('subtaskDialog').showModal();$('subtaskTitle').focus()}
$('taskAddGoal').onclick=()=>openGoal();$('taskCancel').onclick=$('taskClose').onclick=()=>$('taskDialog').close();$('subtaskCancel').onclick=$('subtaskClose').onclick=()=>$('subtaskDialog').close();
$('taskForm').onsubmit=e=>{e.preventDefault();const title=$('taskTitle').value.trim();if(!title)return;let g=goals.find(x=>x.id===editingGoal);if(g)Object.assign(g,{title,description:$('taskDescription').value.trim(),due:$('taskDue').value,priority:$('taskPriority').value});else goals.unshift({id:uid(),title,description:$('taskDescription').value.trim(),due:$('taskDue').value,priority:$('taskPriority').value,done:false,tasks:[],created:Date.now()});save();render();$('taskDialog').close()};
$('subtaskForm').onsubmit=e=>{e.preventDefault();const g=goals.find(x=>x.id===parentGoal),title=$('subtaskTitle').value.trim();if(!g||!title)return;let t=g.tasks.find(x=>x.id===editingTask);if(t)Object.assign(t,{title,description:$('subtaskDescription').value.trim(),due:$('subtaskDue').value,priority:$('subtaskPriority').value});else g.tasks.push({id:uid(),title,description:$('subtaskDescription').value.trim(),due:$('subtaskDue').value,priority:$('subtaskPriority').value,done:false});save();render();$('subtaskDialog').close()};
$('taskDelete').onclick=()=>{const g=goals.find(x=>x.id===editingGoal);if(g&&confirm('¿Eliminar este objetivo y todas sus tareas?')){goals=goals.filter(x=>x!==g);save();render();$('taskDialog').close()}};
$('subtaskDelete').onclick=()=>{const g=goals.find(x=>x.id===parentGoal);if(g&&confirm('¿Eliminar esta tarea?')){g.tasks=g.tasks.filter(x=>x.id!==editingTask);save();render();$('subtaskDialog').close()}};
$('tasksList').addEventListener('click',e=>{const b=e.target.closest('[data-action]');if(!b)return;const card=b.closest('[data-goal]'),g=goals.find(x=>x.id===card?.dataset.goal);if(b.dataset.action==='new-goal'){openGoal();return}if(!g)return;const t=g.tasks.find(x=>x.id===b.dataset.task);switch(b.dataset.action){case'toggle-goal':g.done=!g.done;break;case'edit-goal':openGoal(g);return;case'add-task':openTask(g);return;case'toggle-task':if(t)t.done=!t.done;break;case'edit-task':if(t)openTask(g,t);return;}save();render()});
$('tasksFilter').onchange=render;$('tasksSearch').oninput=render;
const cal=$('tabCalendar'),money=$('tabMoney'),tasks=$('tabTasks'),cp=$('calendarPanel'),mp=$('moneyPanel'),tp=$('tasksPanel');
function tab(which){cp.hidden=which!=='calendar';mp.hidden=which!=='money';tp.hidden=which!=='tasks';[[cal,'calendar'],[money,'money'],[tasks,'tasks']].forEach(([b,k])=>b.setAttribute('aria-pressed',String(which===k)));}
cal.addEventListener('click',()=>tab('calendar'));money.addEventListener('click',()=>tab('money'));tasks.addEventListener('click',()=>tab('tasks'));
render();
if(window.AgendaCloud?.getUser())connectAccount(window.AgendaCloud.getUser());
})();
