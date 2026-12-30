/* Organizador · Registro monetario local, en centavos de ARS. */
(function (root) {
  "use strict";
  const KEY = "agenda-money-v1", DRAFT = "agenda-money-draft-v1", PROFILE = "agenda-money-active-account-v1", MAX = 100000000000, LIMIT = 20000;
  const accounts = ["cash", "digital"], kinds = ["expense", "income", "transfer", "pending"];
  const categories = ["Sin categoría", "Alimentación", "Transporte", "Trabajo", "Hogar", "Salud", "Ocio", "Compras", "Servicios", "Otros"];
  const empty = () => ({version:1, opening:{cash:0,digital:0}, initialized:false, entries:[]});
  function cents(value, signed=false) {
    const str=String(value).trim(), pattern=signed?/^-?\d{1,10}(?:[,.]\d{1,2})?$/:/^\d{1,10}(?:[,.]\d{1,2})?$/;
    if(!pattern.test(str)) throw Error("Ingresá un importe sin separador de miles y con hasta dos decimales.");
    const negative=str.startsWith("-"), parts=str.replace(/^-/,"").split(/[,.]/);
    const n=Number(parts[0])*100+Number((parts[1]||"").padEnd(2,"0"));
    if(n>MAX) throw Error("El importe supera el máximo admitido.");
    return negative?-n:n;
  }
  function validDate(s){if(typeof s!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(s))return false;const d=new Date(s+"T00:00:00Z");return Number.isFinite(+d)&&d.toISOString().slice(0,10)===s&&s>="1900-01-01";}
  const amountOK=(n,signed=false)=>Number.isSafeInteger(n)&&Math.abs(n)<=MAX&&(signed||n>0);
  function validEntry(e){return e&&typeof e.id==="string"&&e.id.length>0&&e.id.length<=100&&kinds.includes(e.kind)&&accounts.includes(e.account)&&amountOK(e.amount)&&(validDate(e.date)||(e.kind==="pending"&&e.date===""))&&typeof e.title==="string"&&e.title.trim().length>0&&e.title.length<=120&&categories.includes(e.category)&&typeof e.created==="string"&&Number.isFinite(Date.parse(e.created));}
  function validate(s){
    if(!s||s.version!==1||typeof s.initialized!=="boolean"||!s.opening||!accounts.every(a=>amountOK(s.opening[a],true))||!Array.isArray(s.entries)||s.entries.length>LIMIT||!s.entries.every(validEntry)||new Set(s.entries.map(e=>e.id)).size!==s.entries.length)throw Error("La copia no tiene un formato válido de Dinero.");
    return {version:1,initialized:s.initialized,opening:{cash:s.opening.cash,digital:s.opening.digital},entries:s.entries.map(({id,kind,account,amount,date,title,category,created})=>({id,kind,account,amount,date,title,category,created}))};
  }
  function balances(s){const b={...s.opening};for(const e of s.entries){if(e.kind==="pending")continue;b[e.account]+=e.kind==="income"?e.amount:-e.amount;if(e.kind==="transfer")b[e.account==="cash"?"digital":"cash"]+=e.amount;}return {...b,total:b.cash+b.digital};}
  function planned(s){
    const committed={cash:0,digital:0};
    for(const e of s.entries)if(e.kind==="pending")committed[e.account]+=e.amount;
    const b=balances(s);
    return {committed:{...committed,total:committed.cash+committed.digital},remaining:{cash:b.cash-committed.cash,digital:b.digital-committed.digital,total:b.total-committed.cash-committed.digital}};
  }
  function settle(s,id,date){
    const e=s.entries.find(x=>x.id===id);
    if(!e||e.kind!=="pending"||!validDate(date))throw Error("Este egreso ya no está pendiente o la fecha no es válida.");
    return change(s,{...e,kind:"expense",date});
  }
  function totals(entries){return entries.reduce((t,e)=>{if(e.kind==="expense")t.expense+=e.amount;else if(e.kind==="income")t.income+=e.amount;return t;},{expense:0,income:0});}
  function change(s,entry){if(!validEntry(entry))throw Error("Completá correctamente el movimiento.");return validate({...s,entries:s.entries.some(e=>e.id===entry.id)?s.entries.map(e=>e.id===entry.id?entry:e):[...s.entries,entry]});}
  function remove(s,id){return validate({...s,entries:s.entries.filter(e=>e.id!==id)});}
  function filter(s,{month="",account="",kind="",query=""}={}){const norm=v=>String(v).normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();return s.entries.filter(e=>e.kind!=="pending"&&(!month||e.date.startsWith(month+"-"))&&(!account||e.account===account||e.kind==="transfer")&&(!kind||e.kind===kind)&&(!query||norm(e.title+" "+e.category).includes(norm(query.trim())))).sort((a,b)=>b.date.localeCompare(a.date)||b.created.localeCompare(a.created)||b.id.localeCompare(a.id));}
  const API={empty,cents,validate,balances,totals,change,remove,filter,validDate,planned,settle};
  if(typeof module!=="undefined"&&module.exports){module.exports=API;return;}
  const core=root.MoneySyncCore;
  const $=id=>document.getElementById(id), money=$("moneyPanel");
  if(!money)return;
  const fmt=new Intl.NumberFormat("es-AR",{style:"currency",currency:"ARS",minimumFractionDigits:2});
  const format=n=>fmt.format(n/100), accountName=a=>a==="cash"?"Efectivo":"Digital", kindName=k=>({expense:"Gasto",income:"Ingreso",transfer:"Transferencia",pending:"Egreso pendiente"})[k];
  const dateNow=()=>{const d=new Date();return [d.getFullYear(),String(d.getMonth()+1).padStart(2,"0"),String(d.getDate()).padStart(2,"0")].join("-");};
  const dateLabel=s=>new Intl.DateTimeFormat("es-AR",{day:"numeric",month:"short",year:"numeric",timeZone:"UTC"}).format(new Date(s+"T00:00:00Z"));
  let uid=null;try{uid=localStorage.getItem(PROFILE)||null;}catch{}
  const scopeKey=()=>uid?KEY+":uid:"+encodeURIComponent(uid):KEY;
  const draftKey=()=>uid?DRAFT+":uid:"+encodeURIComponent(uid):DRAFT;
  const revision=()=>root.crypto?.randomUUID?.()||Date.now()+"-"+Math.random();
  let env=core.fresh(), state=empty(), raw=null, readable=true, editing=null, editingSnapshot=null, offset=0, busy=false;
  let unsubscribe=null, authUid=null, serverReady=false, syncError="", running=false, requested=false, generation=0, profileEpoch=0;
  function loadData(data,account=uid){
    if(account){const value=data===null?core.fresh():core.validate(JSON.parse(data),API);return {env:value,state:core.ledger(value,API)};}
    return {env:core.fresh(),state:data===null?empty():validate(JSON.parse(data))};
  }
  function localGuest(){try{let value=localStorage.getItem(KEY);return value?validate(JSON.parse(value)):empty();}catch{return null;}}
  function hasData(s){return !!s&&(s.initialized||s.entries.length>0);}
  function linkAllowed(){return !!uid&&serverReady&&readable&&!Object.keys(env.records).length&&!Object.keys(env.pending).length&&hasData(localGuest());}
  function syncUI(){
    const count=Object.keys(env.pending).length, conflicts=core.conflictKeys(env);
    $("moneySyncStatus").textContent=!uid?"Modo local · iniciá sesión con Google para sincronizar.":syncError?syncError:authUid!==uid?"Cuenta guardada · disponible sin conexión. Esperando recuperar la sesión.":!serverReady?"Esperando conexión y confirmación de Firebase…":conflicts.length?"Hay cambios distintos en otro dispositivo. Revisá los conflictos.":count?count+" cambios pendientes de confirmación": "Sincronizado con Firebase";
    $("moneySyncStatus").classList.toggle("money-danger",!!syncError||!!conflicts.length);
    $("moneySyncNow").hidden=!uid; $("moneyLinkLocal").hidden=!linkAllowed();
    $("moneyLocalNotice").hidden=!uid||!hasData(localGuest())||linkAllowed()||hasData(state);
    $("moneyConflict").hidden=!uid||!conflicts.length;
    $("moneyConflict").textContent="Revisar conflicto ("+conflicts.length+")";
  }
  const report=(msg,error=false)=>{$("moneyStatus").textContent=msg;$("moneyStatus").classList.toggle("money-danger",error);};
  function read(){try{raw=localStorage.getItem(scopeKey());const data=loadData(raw);state=data.state;env=data.env;readable=true;}catch(e){readable=false;state=empty();env=core.fresh();report("No se pudieron leer los datos de dinero. No se sobrescribirán; conservá una copia y revisá el almacenamiento.",true);}}
  async function commit(next){
    const expected=raw, key=scopeKey(), account=uid, epoch=profileEpoch;
    const write=()=>{
    if(!readable)throw Error("El almacenamiento no está disponible o está dañado.");
    if(scopeKey()!==key||epoch!==profileEpoch)throw Error("La cuenta cambió. Volvé a intentar.");
    const valid=validate(next), nextEnv=account?core.edit(env,valid,API,revision):env, serialized=JSON.stringify(account?nextEnv:valid);
    if(localStorage.getItem(key)!==expected){read();render();throw Error("Otra pestaña cambió los datos. Revisá los cambios y volvé a intentar.");}
    localStorage.setItem(key,serialized); raw=serialized;env=nextEnv;state=account?core.ledger(env,API):valid;render();
    };
    if(navigator.locks?.request)await navigator.locks.request(key,{mode:"exclusive"},write);else write();
    if(epoch!==profileEpoch)throw Error("La cuenta cambió. El movimiento queda en su perfil original.");
    if(account)void runSync();
  }
  function todayForm(){ $("moneyDate").value=$("moneyKind").value==="pending"?"":dateNow();}
  function updateType(){
    const transfer=$("moneyKind").value==="transfer",pending=$("moneyKind").value==="pending";
    $("moneyDateLabel").textContent=pending?"Fecha prevista (opcional)":"Fecha";$("moneyDate").required=!pending;$("moneyDate").max=pending?"":dateNow();
    $("moneyAccountLabel").textContent=transfer?"Desde":"Medio";
    $("moneyDestination").hidden=!transfer;
    $("moneyDestination").textContent="Hacia: "+accountName($("moneyAccount").value==="cash"?"digital":"cash");
    $("moneyCategoryField").hidden=transfer;
    if(transfer)$("moneyCategory").value=categories[0];
  }
  function resetForm(kind="expense"){editing=null;editingSnapshot=null;$("moneyForm").reset();$("moneyKind").value=kind;todayForm();$("moneyFormTitle").textContent="Registrar movimiento";$("moneySave").textContent="Guardar movimiento";$("moneyCancel").hidden=true;updateType();}
  function draft(){
    if(editing)return;
    try{localStorage.setItem(draftKey(),JSON.stringify({kind:$("moneyKind").value,account:$("moneyAccount").value,amount:$("moneyAmount").value,title:$("moneyTitle").value,date:$("moneyDate").value,category:$("moneyCategory").value}));}
    catch{report("No se pudo conservar el borrador de dinero.",true);}
  }
  function restoreDraft(){
    try{const d=JSON.parse(localStorage.getItem(draftKey())||"null");if(!d)return;
      for(const [id,val,allowed] of [["moneyKind",d.kind,kinds],["moneyAccount",d.account,accounts],["moneyCategory",d.category,categories]])if(allowed.includes(val))$(id).value=val;
      if(typeof d.amount==="string")$("moneyAmount").value=d.amount.slice(0,20);
      if(typeof d.title==="string")$("moneyTitle").value=d.title.slice(0,120);
      if((d.kind==="pending"&&(d.date===""||validDate(d.date)))||(validDate(d.date)&&d.date<=dateNow()))$("moneyDate").value=d.date;
      updateType();
    }catch{}
  }
  function clearDraft(){try{localStorage.removeItem(draftKey());}catch{}}
  function render(){
    const b=balances(state);
    for(const a of ["cash","digital","total"]){const el=$("moneyBalance"+a[0].toUpperCase()+a.slice(1));el.textContent=readable?format(b[a]):"—";el.classList.toggle("money-danger",readable&&b[a]<0);}
    const p=planned(state);
    for(const a of ["cash","digital","total"]){
      const suffix=a[0].toUpperCase()+a.slice(1);
      $("moneyCommitted"+suffix).textContent=readable?format(p.committed[a]):"—";
      $("moneyRemaining"+suffix).textContent=readable?format(p.remaining[a]):"—";
      $("moneyRemaining"+suffix).classList.toggle("money-danger",readable&&p.remaining[a]<0);
    }
    const outstanding=readable?state.entries.filter(e=>e.kind==="pending").sort((a,b)=>(a.date||"9999-12-31").localeCompare(b.date||"9999-12-31")||a.created.localeCompare(b.created)):[];
    const pendingList=$("moneyPendingList");pendingList.replaceChildren();
    $("moneyPendingCount").textContent=readable?outstanding.length+" "+(outstanding.length===1?"egreso pendiente":"egresos pendientes"):"Pendientes no disponibles";
    if(!outstanding.length){const empty=document.createElement("p");empty.className="money-sub";empty.textContent=readable?"No tenés egresos pendientes.":"No se pudieron leer los datos.";pendingList.append(empty);}
    for(const e of outstanding)pendingList.append(entryCard(e,true));
    $("moneyOpeningTip").hidden=state.initialized||!readable;
    $("moneyOpeningButton").textContent=state.initialized?"Editar saldos iniciales":"Cargar saldos iniciales";
    $("moneySave").disabled=!readable;
    $("moneyOpeningButton").disabled=!readable;
    const criteria={month:$("moneyMonth").value||"",account:$("moneyFilterAccount").value,kind:$("moneyFilterKind").value,query:$("moneySearch").value};
    const period=filter(state,{month:criteria.month}), t=totals(period);
    $("moneyTotalIncome").textContent=readable?format(t.income):"—";
    $("moneyTotalExpense").textContent=readable?format(t.expense):"—";
    const items=readable?filter(state,criteria):[], list=$("moneyHistory");list.replaceChildren();
    $("moneyCount").textContent=items.length+" "+(items.length===1?"movimiento":"movimientos");
    if(!items.length){const p=document.createElement("p");p.className="money-sub";p.textContent=readable?"No hay movimientos que coincidan con estos filtros.":"Historial no disponible.";list.append(p);}
    for(const e of items.slice(0,offset+30))list.append(entryCard(e));
    $("moneyMore").hidden=items.length<=offset+30;
    const cats=new Map();for(const e of period)if(e.kind==="expense")cats.set(e.category,(cats.get(e.category)||0)+e.amount);
    const breakdown=$("moneyBreakdown");breakdown.replaceChildren();for(const [name,val] of [...cats].sort((a,b)=>b[1]-a[1])){
      const row=document.createElement("div");row.className="money-category";const text=document.createElement("span"),num=document.createElement("strong");text.textContent=name;num.textContent=format(val);row.append(text,num);breakdown.append(row);
    }
    $("moneyCategories").hidden=!cats.size||!readable;
    syncUI();
  }
  function entryCard(e,pending=false){
      const card=document.createElement("article");card.className="money-entry";
      const info=document.createElement("div"), title=document.createElement("strong"), meta=document.createElement("small");
      title.textContent=e.title;meta.textContent=[pending?(e.date?(e.date<dateNow()?"Vencido: ":"Previsto: ")+dateLabel(e.date):"Sin fecha prevista"):dateLabel(e.date),kindName(e.kind),e.kind==="transfer"?accountName(e.account)+" → "+accountName(e.account==="cash"?"digital":"cash"):accountName(e.account),e.category!=="Sin categoría"&&e.kind!=="transfer"?e.category:""].filter(Boolean).join(" · ");
      info.append(title,meta);
      const amount=document.createElement("strong");amount.className="money-amount "+(e.kind==="expense"||pending?"money-danger":e.kind==="income"?"money-positive":"");amount.textContent=(e.kind==="income"?"+":e.kind==="expense"||pending?"−":"")+format(e.amount);
      const actions=document.createElement("div");actions.className="money-entry-actions";
      for(const [label,fn] of [...(pending?[["Marcar pagado",()=>pay(e)]]:[]),["Editar",()=>edit(e)],[pending?"Cancelar pendiente":"Eliminar",()=>del(e)]]){const button=document.createElement("button");button.type="button";button.className="money-small";button.textContent=label;button.setAttribute("aria-label",label+" "+e.title);button.addEventListener("click",fn);actions.append(button);}
      card.append(info,amount,actions);return card;
    }
  async function pay(e){
    const expected=JSON.stringify(e), scope=scopeKey(), epoch=profileEpoch;
    if(!await root.PWADialogs.confirm("¿Ya pagaste "+e.title+" por "+format(e.amount)+" en "+accountName(e.account)+"? Se descontará del saldo real con fecha de hoy.",{title:"Confirmar pago",accept:"Marcar pagado"}))return;
    try{
      if(epoch!==profileEpoch||scopeKey()!==scope||JSON.stringify(state.entries.find(x=>x.id===e.id))!==expected)throw Error("El egreso cambió o ya fue pagado. Revisalo antes de continuar.");
      const date=dateNow();
      await commit(settle(state,e.id,date));
      if(editing===e.id){resetForm();restoreDraft();}
      $("moneyMonth").value=date.slice(0,7);$("moneySearch").value="";$("moneyFilterAccount").value="";$("moneyFilterKind").value="";offset=0;render();
      report("Pago registrado. Saldo actualizado.");
    }catch(error){report(error.message,true);}
  }
  function edit(e){
    editing=e.id;editingSnapshot=JSON.stringify(e);$("moneyFormTitle").textContent="Editar movimiento";$("moneySave").textContent="Guardar cambios";$("moneyCancel").hidden=false;
    $("moneyKind").value=e.kind;$("moneyAccount").value=e.account;$("moneyAmount").value=(e.amount/100).toFixed(2);$("moneyTitle").value=e.title;$("moneyDate").value=e.date;$("moneyCategory").value=e.category;updateType();$("moneyForm").scrollIntoView({block:"start"});$("moneyTitle").focus({preventScroll:true});
  }
  async function del(e){
    const expected=JSON.stringify(e), scope=scopeKey(), epoch=profileEpoch;
    if(!await root.PWADialogs.confirm(e.kind==="pending"?"¿Cancelar "+e.title+"? No se descontará dinero.":"¿Eliminar "+e.title+"? El saldo se recalculará.",{title:e.kind==="pending"?"Cancelar pendiente":"Eliminar movimiento",accept:e.kind==="pending"?"Cancelar pendiente":"Eliminar"}))return;
    try{if(epoch!==profileEpoch||scopeKey()!==scope||JSON.stringify(state.entries.find(x=>x.id===e.id))!==expected)throw Error("El movimiento cambió. Revisalo antes de eliminarlo.");await commit(remove(state,e.id));if(editing===e.id){resetForm();restoreDraft();}report(e.kind==="pending"?"Egreso pendiente cancelado.":"Movimiento eliminado.");}catch(error){report(error.message,true);}
  }
  function selectView(isMoney,focus=false){$("calendarPanel").hidden=isMoney;money.hidden=!isMoney;$("tabCalendar").setAttribute("aria-pressed",String(!isMoney));$("tabMoney").setAttribute("aria-pressed",String(isMoney));if(isMoney){render();if(focus)$("moneyHeading").focus({preventScroll:true});}}
  $("tabCalendar").addEventListener("click",()=>selectView(false));$("tabMoney").addEventListener("click",()=>selectView(true,true));
  $("moneyKind").addEventListener("change",()=>{if($("moneyKind").value==="pending")$("moneyDate").value="";else if(!validDate($("moneyDate").value)||$("moneyDate").value>dateNow())$("moneyDate").value=dateNow();updateType();});$("moneyAccount").addEventListener("change",updateType);
  $("moneyForm").addEventListener("input",draft);$("moneyForm").addEventListener("change",draft);
  $("moneyForm").addEventListener("submit",async ev=>{
    ev.preventDefault();if(busy)return;busy=true;
    try{
      const kind=$("moneyKind").value,account=$("moneyAccount").value,amount=cents($("moneyAmount").value),date=$("moneyDate").value;
      const title=$("moneyTitle").value.trim()||(kind==="transfer"?"Transferencia entre medios":"");
      if(!amount||!title||(kind==="pending"?(date!==""&&!validDate(date)):(!validDate(date)||date>dateNow())))throw Error(kind==="pending"?"Completá el importe y el concepto; la fecha prevista es opcional.":"Completá el importe, el concepto y una fecha no futura.");
      const previous=state.entries.find(e=>e.id===editing);if(editing&&JSON.stringify(previous)!==editingSnapshot)throw Error("El movimiento cambió o fue eliminado. Cancelá la edición y revisalo.");
      const entry={id:editing||(root.crypto?.randomUUID?.()||Date.now()+"-"+Math.random()),kind,account,amount,date,title,category:kind==="transfer"?categories[0]:$("moneyCategory").value,created:previous?.created||new Date().toISOString()};
      await commit(change(state,entry));
      const wasEdit=!!editing;resetForm(kind);$("moneyAccount").value=account;updateType();if(wasEdit)restoreDraft();else clearDraft();
      // The saved movement must be visible even if an old filter was active.
      if(kind!=="pending")$("moneyMonth").value=date.slice(0,7);$("moneySearch").value="";$("moneyFilterAccount").value="";$("moneyFilterKind").value="";offset=0;render();
      report(kind==="pending"?"Egreso pendiente guardado. No se descontó dinero.":wasEdit?"Movimiento actualizado.":"Movimiento guardado.");
    }catch(error){report(error.message||"No se pudo guardar.",true);}finally{busy=false;}
  });
  $("moneyCancel").addEventListener("click",()=>{resetForm();restoreDraft();report("Edición cancelada.");});
  $("moneyOpeningButton").addEventListener("click",()=>{$("moneyOpeningCash").value=(state.opening.cash/100).toFixed(2);$("moneyOpeningDigital").value=(state.opening.digital/100).toFixed(2);$("moneyOpeningError").textContent="";$("moneyOpeningDialog").showModal();});
  $("moneyOpeningClose").addEventListener("click",()=>$("moneyOpeningDialog").close());
  $("moneyOpeningForm").addEventListener("submit",async ev=>{ev.preventDefault();if(busy)return;busy=true;try{const opening={cash:cents($("moneyOpeningCash").value,true),digital:cents($("moneyOpeningDigital").value,true)};await commit({...state,opening,initialized:true});$("moneyOpeningDialog").close();report("Saldos iniciales guardados.");}catch(err){$("moneyOpeningError").textContent=err.message;}finally{busy=false;}});
  for(const id of ["moneyMonth","moneyFilterAccount","moneyFilterKind","moneySearch"]){$(id).addEventListener("input",()=>{offset=0;render();});$(id).addEventListener("change",()=>{offset=0;render();});}
  $("moneyAllMonths").addEventListener("click",()=>{$("moneyMonth").value="";offset=0;render();});
  $("moneyThisMonth").addEventListener("click",()=>{$("moneyMonth").value=dateNow().slice(0,7);offset=0;render();});
  $("moneyMore").addEventListener("click",()=>{offset+=30;render();});
  $("moneyExport").addEventListener("click",()=>{try{
    const body=readable?JSON.stringify({format:"agenda-money-backup-v1",data:state},null,2):localStorage.getItem(scopeKey());
    if(body==null)throw Error("No hay datos disponibles para exportar.");
    const url=URL.createObjectURL(new Blob([body],{type:"application/json"})),a=document.createElement("a");a.href=url;a.download="agenda-dinero-"+dateNow()+".json";document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);report("Copia de dinero preparada para descargar.");
  }catch(e){report(e.message,true);}});
  $("moneyImport").addEventListener("click",()=>$("moneyImportFile").click());
  $("moneyImportFile").addEventListener("change",async ev=>{const f=ev.target.files[0];ev.target.value="";if(!f)return;const startEpoch=profileEpoch,startScope=scopeKey();try{
    if(f.size>10000000)throw Error("La copia es demasiado grande.");
    const payload=JSON.parse(await f.text());if(startEpoch!==profileEpoch||startScope!==scopeKey())throw Error("La cuenta cambió mientras se leía la copia.");if(payload.format!=="agenda-money-backup-v1")throw Error("Elegí una copia exportada desde Dinero.");
    const next=validate(payload.data), before=raw, scope=scopeKey();
    if(!readable)throw Error("No es seguro reemplazar los datos dañados. Exportá primero la copia original.");
    if(!await root.PWADialogs.confirm("Esto reemplazará los saldos y movimientos de dinero de este dispositivo. Exportá la copia actual antes de continuar.",{title:"Restaurar dinero",accept:"Reemplazar"}))return;
    if(startEpoch!==profileEpoch||scopeKey()!==scope||raw!==before)throw Error("Los datos cambiaron durante la confirmación. Revisalos y volvé a importar.");
    await commit(next);resetForm();clearDraft();offset=0;render();report("Copia de dinero restaurada.");
  }catch(error){report(error.message,true);}});
  window.addEventListener("storage",ev=>{if(ev.key===PROFILE&&uid&&ev.newValue!==uid&&authUid!==uid){setSession(null);return;}if(ev.key===scopeKey()){read();render();report(readable?"Datos actualizados desde otra pestaña.":"No se pudieron leer los datos actualizados.",!readable);void runSync();}});

  // Apply authoritative snapshots and conflict decisions to the active account atomically.
  async function mutateEnvelope(account,transform){
    const key=KEY+":uid:"+encodeURIComponent(account);
    const write=()=>{
      if(uid!==account) return false;
      const current=localStorage.getItem(key), data=loadData(current,account);
      const next=core.validate(transform(data.env),API), serialized=JSON.stringify(next);
      if(localStorage.getItem(key)!==current)throw Error("Otra pestaña cambió los datos; reintentá.");
      if(serialized!==current)localStorage.setItem(key,serialized);
      raw=serialized;env=next;state=core.ledger(next,API);readable=true;render();return true;
    };
    return navigator.locks?.request?await navigator.locks.request(key,{mode:"exclusive"},write):write();
  }
  function errorSync(error){console.warn("Agenda dinero: sincronización no completada",error?.code||error?.message);syncError=error?.code==="permission-denied"?"Firebase denegó el acceso a Dinero. Publicá las reglas nuevas y reintentá.":"No se pudo sincronizar. Los cambios guardados siguen en este dispositivo.";syncUI();}
  async function runSync(){
    if(!uid||authUid!==uid||!serverReady||!readable||!navigator.onLine||!root.AgendaMoneyTransport){syncUI();return;}
    requested=true;if(running)return;running=true;
    const account=uid, session=generation;
    try{
      while(requested&&account===uid&&session===generation&&serverReady){
        requested=false;
        const conflicts=new Set(core.conflictKeys(env));
        for(const [key,op] of Object.entries(env.pending)){
          if(account!==uid||session!==generation||!serverReady)break;
          if(conflicts.has(key)||env.pending[key]?.rev!==op.rev)continue;
          const result=await root.AgendaMoneyTransport.push(account,key,op);
          // Keep the outbox until an authoritative snapshot confirms the exact revision.
          if(result.conflict)continue;
        }
      }
      if(session===generation){syncError="";syncUI();}
    }catch(error){if(session===generation)errorSync(error);}
    finally{running=false;if(requested&&serverReady)void runSync();}
  }
  function connect(){
    unsubscribe?.();unsubscribe=null;serverReady=false;syncError="";const session=++generation,account=uid;
    if(!account||authUid!==account||!root.AgendaMoneyTransport){syncUI();return;}
    try{
      unsubscribe=root.AgendaMoneyTransport.subscribe(account,async (records,meta)=>{
        if(session!==generation||uid!==account)return;
        if(meta.cached){serverReady=false;syncUI();return;}
        try{
          const ok=await mutateEnvelope(account,current=>{if(session!==generation)throw Error("Sesión de sincronización anterior.");return core.acceptSnapshot(current,records,API);});
          if(!ok||session!==generation)return;serverReady=true;syncError="";syncUI();void runSync();
        }catch(error){if(session===generation&&uid===account){serverReady=false;errorSync(error);}}
      },error=>{if(session===generation){serverReady=false;errorSync(error);}});
    }catch(error){errorSync(error);}
    syncUI();
  }
  function setSession(account){
    const next=account||null;authUid=next;
    if(next!==uid){
      profileEpoch++;unsubscribe?.();unsubscribe=null;generation++;serverReady=false;syncError="";
      uid=next;
      try{if(uid)localStorage.setItem(PROFILE,uid);else localStorage.removeItem(PROFILE);}catch{}
      if($("moneyOpeningDialog").open)$("moneyOpeningDialog").close();
      resetForm();read();restoreDraft();offset=0;render();
    }
    connect();
  }
  function checkSession(){const session=root.AgendaMoneyTransport?.getSession();if(session)setSession(session.uid);}
  root.addEventListener("agenda-cloud-auth",ev=>setSession(ev.detail?.uid||null));
  root.addEventListener("agenda-money-transport-ready",checkSession);
  root.addEventListener("online",()=>{if(uid&&authUid===uid)connect();});
  root.addEventListener("offline",()=>{serverReady=false;syncUI();});
  $("moneySyncNow").addEventListener("click",()=>{checkSession();if(uid&&authUid===uid)connect();});
  $("moneyLinkLocal").addEventListener("click",async()=>{
    const account=uid,epoch=profileEpoch;if(!linkAllowed())return;
    const guest=localGuest();
    if(!await root.PWADialogs.confirm("¿Vincular la agenda de dinero local con esta cuenta de Google? Se copiarán los saldos y movimientos; la copia local anterior se conservará.",{title:"Vincular dinero",accept:"Vincular"}))return;
    try{if(epoch!==profileEpoch||uid!==account||!linkAllowed()||JSON.stringify(localGuest())!==JSON.stringify(guest))throw Error("Los datos cambiaron. Revisalos y volvé a intentar.");await commit(guest);report("Datos vinculados. Esperando confirmación de la nube.");}catch(error){report(error.message,true);}
  });
  function describe(value){if(value===null||value===undefined)return "Eliminado o inexistente";if(value.opening)return "Saldo inicial: efectivo "+format(value.opening.cash)+", digital "+format(value.opening.digital);return value.title+" · "+kindName(value.kind)+" · "+format(value.amount)+" · "+accountName(value.account)+(value.date?" · "+dateLabel(value.date):"");}
  $("moneyConflict").addEventListener("click",async()=>{
    const account=uid,epoch=profileEpoch,key=core.conflictKeys(env)[0];if(!account||!key)return;
    const p=env.pending[key],remote=env.records[key], expected=JSON.stringify({p,remote});
    const answer=await root.PWADialogs.confirm("En este dispositivo: "+describe(p.value)+"\nEn Firebase: "+describe(remote?.value)+"\n¿Conservar el cambio de este dispositivo? Si cancelás, el conflicto queda pendiente.",{title:"Conflicto de sincronización",accept:"Conservar mi cambio",cancel:"Cancelar"});
    if(!answer){
      // A second explicit confirmation is necessary before discarding local data.
      const useRemote=await root.PWADialogs.confirm("¿Preferís usar la versión de Firebase? Se descartará únicamente el cambio local en conflicto.",{title:"Usar versión de Firebase",accept:"Usar Firebase",cancel:"Seguir revisando"});
      if(!useRemote)return;
    }
    try{await mutateEnvelope(account,current=>{if(epoch!==profileEpoch||JSON.stringify({p:current.pending[key],remote:current.records[key]})!==expected)throw Error("El conflicto cambió. Revisalo otra vez.");return core.resolve(current,key,answer?"local":"remote",API,revision);});void runSync();}catch(error){report(error.message,true);}
  });
  categories.forEach(c=>{const o=document.createElement("option");o.value=c;o.textContent=c;$("moneyCategory").append(o);});
  read();resetForm();restoreDraft();$("moneyMonth").value=dateNow().slice(0,7);render();checkSession();
})(typeof window!=="undefined"?window:globalThis);
