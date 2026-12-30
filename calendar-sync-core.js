/* Calendar outbox. Existing Firestore document types and paths are unchanged. */
(function(root){
"use strict";
const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
const map=()=>Object.create(null);
function canon(v){if(v===null||typeof v!=="object")return v;if(Array.isArray(v))return v.map(canon);return Object.fromEntries(Object.keys(v).sort().map(k=>[k,canon(v[k])]));}
const equal=(a,b)=>JSON.stringify(canon(a))===JSON.stringify(canon(b));
const fresh=()=>({version:1,records:{},pending:{}});
const idOK=id=>typeof id==="string"&&id.length>0&&encodeURIComponent(id).length<=1400&&![".",".."].includes(id)&&!/^__.*__$/.test(id);
const key=id=>"e:"+id;
const value=(m,k)=>own(m,k)?m[k]:null;
const record=(e)=>({kind:"event",id:e.id,event:e,updatedAt:e.updatedAt||e.createdAt||new Date(0).toISOString()});
function validRecord(r,k,validEvent){
 if(!r||!idOK(r.id)||k!==key(r.id))return false;
 return r.kind==="deleted"?typeof r.deletedAt==="number"&&Number.isFinite(r.deletedAt)&&r.deletedAt>0:
 r.kind==="event"&&validEvent(r.event)&&r.event.id===r.id;
}
function validate(env,validEvent){
 if(!env||env.version!==1||!env.records||typeof env.records!=="object"||Array.isArray(env.records)||!env.pending||typeof env.pending!=="object"||Array.isArray(env.pending))throw Error("Formato de calendario inválido");
 for(const [k,r] of Object.entries(env.records))if(!validRecord(r,k,validEvent))throw Error("Registro de calendario inválido");
 for(const [k,p] of Object.entries(env.pending)){
  if(!p||!validRecord(p.value,k,validEvent)||!(p.base===null||validRecord(p.base,k,validEvent))||!Array.isArray(p.prior)||!p.prior.every(v=>validRecord(v,k,validEvent)))throw Error("Cambio de calendario inválido");
 }
 return env;
}
function values(env){const result=Object.assign(map(),env.records);for(const [k,p] of Object.entries(env.pending))result[k]=p.value;return result;}
function events(env){return Object.values(values(env)).filter(r=>r.kind==="event").map(r=>r.event).sort((a,b)=>a.startDate.localeCompare(b.startDate)||a.title.localeCompare(b.title,"es")||a.id.localeCompare(b.id));}
function edit(env,next,validEvent,now=Date.now()){
 const old=values(env),incoming=map(),pending={...env.pending};
 for(const e of next){if(!validEvent(e)||!idOK(e.id)||own(incoming,key(e.id)))throw Error("Evento inválido o repetido");incoming[key(e.id)]=record(e);}
 for(const k of new Set([...Object.keys(old),...Object.keys(incoming)])){
  const before=value(old,k);
  if(!incoming[k]&&before?.kind!=="event")continue;
  const after=incoming[k]||{kind:"deleted",id:before.id,deletedAt:now};
  if(equal(before,after)||before?.kind==="event"&&after.kind==="event"&&equal(before.event,after.event))continue;
  const p=pending[k];
  pending[k]={base:p?p.base:value(env.records,k),prior:p?[...p.prior,p.value].slice(-32):[],value:after};
 }
 return validate({...env,pending},validEvent);
}
function remoteRecords(docs,validEvent){
 const records=map();
 for(const item of docs){
  const r=item.data,k=key(r?.id);
  if(!validRecord(r,k,validEvent)||encodeURIComponent(r.id)!==item.id||own(records,k))throw Error("Documento remoto inválido; no se modificarán los datos.");
  records[k]=r;
 }
 return records;
}
function accept(env,records,validEvent){
 const pending={...env.pending};
 // Never turn an unexplained missing server document into a silent deletion or upload.
 for(const [k,r] of Object.entries(env.records))if(!own(records,k)&&!own(pending,k)&&r.kind==="event")pending[k]={base:r,prior:[],value:r};
 for(const [k,p] of Object.entries(pending))if(equal(value(records,k),p.value))delete pending[k];
 return validate({version:1,records,pending},validEvent);
}
function canWrite(remote,op){return equal(remote,op.value)||equal(remote,op.base)||op.prior.some(v=>equal(remote,v));}
function conflicts(env){return Object.keys(env.pending).filter(k=>!canWrite(value(env.records,k),env.pending[k]));}
function resolve(env,k,choice,validEvent){
 if(!conflicts(env).includes(k))throw Error("El conflicto cambió.");
 const pending={...env.pending};
 if(choice==="remote")delete pending[k];
 else if(choice==="local")pending[k]={base:value(env.records,k),prior:[],value:pending[k].value};
 else throw Error("Decisión inválida");
 return validate({...env,pending},validEvent);
}
function acknowledge(env,k,op,validEvent){
 const current=env.pending[k];
 if(!current)return env;
 const remote=value(env.records,k);
 // A later snapshot may have already advanced the record; never replace that observation.
 if(!canWrite(remote,op))return env;
 const records={...env.records,[k]:op.value},pending={...env.pending};
 if(equal(current.value,op.value))delete pending[k];
 else if(equal(current.base,op.base)||current.prior.some(v=>equal(v,op.value)))pending[k]={...current,base:op.value,prior:[]};
 return validate({...env,records,pending},validEvent);
}
const localOnly=env=>({version:1,records:values(env),pending:{}});
const api={localOnly,fresh,idOK,key,equal,record,validate,events,edit,remoteRecords,accept,canWrite,conflicts,resolve,acknowledge};
if(typeof module!=="undefined"&&module.exports)module.exports=api;else root.AgendaCalendarCore=api;
})(typeof window!=="undefined"?window:globalThis);
