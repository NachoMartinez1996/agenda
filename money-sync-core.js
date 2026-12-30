/* Financial sync metadata, local outbox and deterministic per-record operations.
   No Firebase dependency. A pending deletion is a tombstone, never a physical deletion. */
(function(root){
"use strict";
const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const fresh=()=>({version:1,records:{},pending:{}});
const OPEN="opening", entryKey=id=>"e:"+id;
const validKey=k=>k===OPEN||(typeof k==="string"&&k.startsWith("e:")&&k.length>2&&k.length<=102);
const validRev=r=>typeof r==="string"&&r.length>0&&r.length<=128;
function recordsOf(ledger){
 const result={[OPEN]:{opening:ledger.opening,initialized:ledger.initialized}};
 for(const e of ledger.entries)result[entryKey(e.id)]=e;
 return result;
}
function fromValues(values,ledgerAPI){
 const initial=values[OPEN]||{opening:{cash:0,digital:0},initialized:false};
 const entries=Object.keys(values).filter(k=>k!==OPEN&&values[k]!==null).sort().map(k=>{
   if(values[k]?.id!==k.slice(2))throw Error("Identificador de movimiento inválido");
   return values[k];
 });
 return ledgerAPI.validate({version:1,opening:initial.opening,initialized:initial.initialized,entries});
}
function validate(env,api){
 if(!env||env.version!==1||!env.records||!env.pending||Array.isArray(env.records)||Array.isArray(env.pending))throw Error("Metadatos de sincronización inválidos");
 for(const [k,r] of Object.entries(env.records)){
  if(!validKey(k)||!r||!validRev(r.rev)||!("value" in r)||(k===OPEN&&r.value===null))throw Error("Registro remoto inválido");
  if(r.value!==null)fromValues({[k]:r.value},api);
 }
 for(const [k,p] of Object.entries(env.pending)){
  if(!validKey(k)||!p||!validRev(p.rev)||!(p.base===null||validRev(p.base))||!Array.isArray(p.prior)||!p.prior.every(validRev)||!("value" in p)||(k===OPEN&&p.value===null))throw Error("Cambio pendiente inválido");
  if(p.value!==null)fromValues({[k]:p.value},api);
 }
 ledger(env,api);return env;
}
function ledger(env,api){
 const vals={};for(const [k,r] of Object.entries(env.records))vals[k]=r.value;
 for(const [k,p] of Object.entries(env.pending))vals[k]=p.value;
 return fromValues(vals,api);
}
function edit(env,next,api,newRev){
 const before=recordsOf(ledger(env,api)),after=recordsOf(api.validate(next)), pending={...env.pending};
 for(const k of new Set([...Object.keys(before),...Object.keys(after)])){
  const old=before[k]??null,value=after[k]??null;if(equal(old,value))continue;
  const p=pending[k];pending[k]={rev:newRev(),base:p?p.base:env.records[k]?.rev??null,prior:p?[...new Set([...p.prior,p.rev])]:[],value};
 }
 return validate({...env,pending},api);
}
function acceptSnapshot(env,records,api){
 // Only complete authoritative server snapshots may advance the base.
 const pending={...env.pending};
 // Missing authoritative records are not proof of intentional deletion. Preserve them as conflicts.
 for(const [k,r] of Object.entries(env.records))if(!Object.hasOwn(records,k)&&!Object.hasOwn(pending,k))pending[k]={rev:r.rev,base:r.rev,prior:[],value:r.value};
 for(const [k,p] of Object.entries(pending))if(records[k]&&(records[k].rev===p.rev||equal(records[k].value,p.value)))delete pending[k];
 return validate({version:1,records,pending},api);
}
function conflictKeys(env){
 return Object.keys(env.pending).filter(k=>{
   const p=env.pending[k],r=env.records[k]?.rev??null;return r!==p.base&&r!==p.rev&&!p.prior.includes(r);
 });
}
function resolve(env,key,choice,api,newRev){
 if(!conflictKeys(env).includes(key))throw Error("El conflicto ya cambió.");
 const pending={...env.pending};
 if(choice==="remote")delete pending[key];
 else if(choice==="local")pending[key]={...pending[key],rev:newRev(),base:env.records[key]?.rev??null,prior:[]};
 else throw Error("Decisión inválida.");
 return validate({...env,pending},api);
}
function canWrite(remote,op){
 const rev=remote?.rev??null;
 return rev===op.rev||rev===op.base||op.prior.includes(rev);
}
const core={fresh,validate,ledger,edit,acceptSnapshot,conflictKeys,resolve,canWrite};
if(typeof module!=="undefined"&&module.exports)module.exports=core;else root.MoneySyncCore=core;
})(typeof window!=="undefined"?window:globalThis);
