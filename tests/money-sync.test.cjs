const test=require("node:test"),assert=require("node:assert/strict"),m=require("../money.js"),c=require("../money-sync-core.js");
let seq=0;const rev=()=>String(++seq);
const item=(id,amount=100,kind="expense")=>({id,kind,account:"cash",amount,date:"2026-12-23",title:id,category:"Otros",created:"2026-12-23T00:00:00Z"});
const apply=(env,entry)=>c.edit(env,m.change(c.ledger(env,m),entry),m,rev);
function serverWrite(env,key,server){const op=env.pending[key];if(!c.canWrite(server[key],op))throw Error("conflict");return {...server,[key]:{rev:op.rev,value:op.value}}}
const ack=(env,remote)=>c.acceptSnapshot(env,remote,m);
test("migración conserva IDs y saldo; una confirmación limpia solamente la revisión enviada",()=>{
 let e=c.edit(c.fresh(),{...m.empty(),initialized:true,opening:{cash:2000,digital:3000},entries:[item("x",500,"pending")]},m,rev);
 let remote={};for(const k of Object.keys(e.pending))remote=serverWrite(e,k,remote);
 e=ack(e,remote);assert.equal(Object.keys(e.pending).length,0);assert.equal(m.balances(c.ledger(e,m)).total,5000);assert.equal(m.planned(c.ledger(e,m)).committed.total,500);
 const second=ack(c.fresh(),remote);assert.deepEqual(c.ledger(second,m),c.ledger(e,m));
});
test("movimientos nuevos en dos dispositivos se combinan sin duplicación",()=>{
 let a=apply(c.fresh(),item("a")),b=apply(c.fresh(),item("b")),remote={};
 remote=serverWrite(a,"e:a",remote);remote=serverWrite(b,"e:b",remote);
 a=ack(a,remote);b=ack(b,remote);assert.equal(c.ledger(a,m).entries.length,2);assert.deepEqual(c.ledger(a,m),c.ledger(b,m));
 assert.equal(Object.keys(a.pending).length,0);
});
test("borrado queda como tombstone y un dispositivo desactualizado no lo resucita",()=>{
 let a=apply(c.fresh(),item("x")),remote=serverWrite(a,"e:x",{});a=ack(a,remote);
 let b=apply(ack(c.fresh(),remote),item("x",500));
 a=c.edit(a,m.remove(c.ledger(a,m),"x"),m,rev);remote=serverWrite(a,"e:x",remote);
 b=ack(b,remote);assert.deepEqual(c.conflictKeys(b),["e:x"]);assert.equal(c.canWrite(remote["e:x"],b.pending["e:x"]),false);
 b=c.resolve(b,"e:x","remote",m,rev);assert.equal(c.ledger(b,m).entries.length,0);
});
test("pago offline conserva ID y no descuenta dos veces; conflicto de edición explícito",()=>{
 let a=apply(c.fresh(),item("p",100,"pending")),remote=serverWrite(a,"e:p",{});a=ack(a,remote);
 let b=ack(c.fresh(),remote);
 a=c.edit(a,m.settle(c.ledger(a,m),"p","2026-12-23"),m,rev);
 b=c.edit(b,m.settle(c.ledger(b,m),"p","2026-12-23"),m,rev);
 remote=serverWrite(a,"e:p",remote);a=ack(a,remote);b=ack(b,remote);
 assert.equal(c.ledger(b,m).entries.length,1);assert.equal(m.balances(c.ledger(b,m)).cash,-100);
 assert.deepEqual(c.conflictKeys(b),[]);assert.equal(Object.keys(b.pending).length,0);assert.equal(m.balances(c.ledger(b,m)).cash,-100);
});
test("edición durante un envío conserva la operación más reciente y acepta revisión intermedia",()=>{
 let a=apply(c.fresh(),item("x")),remote=serverWrite(a,"e:x",{});
 a=apply(a,item("x",400));a=ack(a,remote);assert.equal(c.conflictKeys(a).length,0);
 assert.equal(c.ledger(a,m).entries[0].amount,400);remote=serverWrite(a,"e:x",remote);
 a=ack(a,remote);assert.equal(Object.keys(a.pending).length,0);assert.equal(c.ledger(a,m).entries[0].amount,400);
});
test("decisión conservar local rebasea y la cola sobrevive al reinicio",()=>{
 let a=apply(c.fresh(),item("x")),remote=serverWrite(a,"e:x",{});a=ack(a,remote);
 let b=apply(a,item("x",200));a=apply(a,item("x",300));remote=serverWrite(a,"e:x",remote);
 b=ack(b,remote);assert.deepEqual(c.conflictKeys(b),["e:x"]);b=c.resolve(b,"e:x","local",m,rev);
 b=c.validate(JSON.parse(JSON.stringify(b)),m);remote=serverWrite(b,"e:x",remote);b=ack(b,remote);assert.equal(c.ledger(b,m).entries[0].amount,200);
});

test("una lectura remota vacía inesperada no borra saldos o movimientos confirmados",()=>{
 let env=c.edit(c.fresh(),{...m.empty(),initialized:true,opening:{cash:2500,digital:5000},entries:[item("x")]},m,rev);
 let remote={};for(const k of Object.keys(env.pending))remote=serverWrite(env,k,remote);
 env=ack(env,remote);env=ack(env,{});
 assert.equal(m.balances(c.ledger(env,m)).total,7400);
 assert.deepEqual(c.conflictKeys(env).sort(),["e:x","opening"]);
 for(const k of Object.keys(env.pending))assert(!c.canWrite(null,env.pending[k]));
});
