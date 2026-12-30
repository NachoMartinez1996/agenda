const assert=require('node:assert/strict'), test=require('node:test'), c=require('../calendar-sync-core.js');
const event=(id,title)=>({id,title,startDate:'2027-01-01',endDate:'2027-01-01',updatedAt:'2026-12-30T00:00:00Z'});
const valid=e=>e&&typeof e.title==='string'&&e.title.length>0;
const remote=(...events)=>c.remoteRecords(events.map(e=>({id:encodeURIComponent(e.id),data:c.record(e)})),valid);
const a=event('a','Antiguo'),changed=event('a','Modificado localmente'),other=event('a','Cambio remoto');
test('empty local profile never overwrites server data',()=>{
 let env=c.accept(c.fresh(),remote(a),valid);
 assert.deepEqual(c.events(env),[a]);assert.equal(Object.keys(env.pending).length,0);
});
test('new local event is pending until exact remote acknowledgement',()=>{
 let env=c.edit(c.fresh(),[a],valid);
 const op=env.pending['e:a'];assert.equal(op.base,null);
 assert(c.canWrite(null,op));assert(!c.canWrite(c.record(other),op));
 env=c.accept(env,remote(),valid);assert.equal(Object.keys(env.pending).length,1);
 env=c.acknowledge(env,'e:a',op,valid);assert.equal(Object.keys(env.pending).length,0);
 assert.deepEqual(c.events(env),[a]);
});
test('conflicting remote change never overwrites local pending silently',()=>{
 let env=c.accept(c.fresh(),remote(a),valid);
 env=c.edit(env,[changed],valid);env=c.accept(env,remote(other),valid);
 assert.deepEqual(c.conflicts(env),['e:a']);assert.deepEqual(c.events(env),[changed]);
 assert(!c.canWrite(c.record(other),env.pending['e:a']));
 let keep=c.resolve(env,'e:a','local',valid);assert(c.canWrite(c.record(other),keep.pending['e:a']));
 let discard=c.resolve(env,'e:a','remote',valid);assert.deepEqual(c.events(discard),[other]);
});
test('remote record disappears: retain local copy and ask before writing',()=>{
 let env=c.accept(c.fresh(),remote(a),valid);env=c.accept(env,remote(),valid);
 assert.deepEqual(c.conflicts(env),['e:a']);assert.deepEqual(c.events(env),[a]);
 assert(!c.canWrite(null,env.pending['e:a']));
});
test('old ACK and later local edit preserve newer desired event',()=>{
 let env=c.edit(c.fresh(),[a],valid),old=env.pending['e:a'];
 env=c.edit(env,[changed],valid);env=c.accept(env,remote(a),valid);
 assert(c.canWrite(c.record(a),env.pending['e:a']));
 env=c.acknowledge(env,'e:a',old,valid);assert.deepEqual(c.events(env),[changed]);
 assert(c.canWrite(c.record(a),env.pending['e:a']));
});
test('deletions use compatible tombstone and are never inferred from other profile',()=>{
 let env=c.accept(c.fresh(),remote(a),valid);env=c.edit(env,[],valid,1234);
 const op=env.pending['e:a'];assert.deepEqual(op.value,{kind:'deleted',id:'a',deletedAt:1234});
 assert(c.canWrite(c.record(a),op));assert(!c.canWrite(c.record(other),op));
 env=c.acknowledge(env,'e:a',op,valid);assert.deepEqual(c.events(env),[]);
});
test('reject malformed documents and encoded ID mismatch',()=>{
 assert.throws(()=>c.remoteRecords([{id:'wrong',data:c.record(a)}],valid));
 assert.throws(()=>c.remoteRecords([{id:'a',data:{kind:'event',id:'a'}}],valid));
 assert.throws(()=>c.validate({version:1,records:{bad:c.record(a)},pending:{}},valid));
 assert.throws(()=>c.edit(c.fresh(),[a,a],valid));
});
test('guest profile stores local events without a cloud outbox',()=>{
 const env=c.localOnly(c.edit(c.fresh(),[a],valid));
 assert.deepEqual(c.events(env),[a]);assert.deepEqual(env.pending,{});
 assert.deepEqual(c.events(c.fresh()),[]);
});
