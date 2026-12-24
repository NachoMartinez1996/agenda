const test=require("node:test"),assert=require("node:assert/strict"),m=require("../money.js");
const mk=(id,kind,account,amount,date="2026-12-23",title=id,category="Otros")=>({id,kind,account,amount,date,title,category,created:"2026-12-23T12:00:00Z"});
test("centavos exactos y validación de entradas",()=>{assert.equal(m.cents("1500,50"),150050);assert.equal(m.cents("0.01"),1);assert.equal(m.cents("-12,30",true),-1230);for(const v of ["1.000,50","1.234","1e3","-5","NaN","","1000000001"])assert.throws(()=>m.cents(v));assert.equal(m.validDate("2027-02-29"),false);});
test("saldos, gastos, ingresos, transferencia y edición/eliminación",()=>{let s={...m.empty(),initialized:true,opening:{cash:2000000,digital:5000000}};s=m.change(s,mk("g","expense","cash",350000));s=m.change(s,mk("i","income","digital",1000000));assert.deepEqual(m.balances(s),{cash:1650000,digital:6000000,total:7650000});s=m.change(s,mk("t","transfer","digital",500000));assert.deepEqual(m.balances(s),{cash:2150000,digital:5500000,total:7650000});assert.deepEqual(m.totals(s.entries),{expense:350000,income:1000000});s=m.change(s,mk("g","expense","cash",400000));assert.equal(s.entries.length,3);assert.equal(m.balances(s).cash,2100000);s=m.remove(s,"g");assert.equal(m.balances(s).cash,2500000);assert.equal(m.balances(s).total,8000000);});
test("respaldo, filtros y saldos negativos",()=>{let s=m.change(m.empty(),mk("a","expense","cash",1,"2026-12-23","Café","Alimentación"));s=m.change(s,mk("b","income","digital",1,"2026-11-01"));assert.equal(m.balances(s).cash,-1);assert.equal(m.filter(s,{month:"2026-12",query:"cafe",kind:"expense",account:"cash"}).length,1);assert.deepEqual(m.validate(JSON.parse(JSON.stringify(s))),s);assert.throws(()=>m.validate({...s,entries:[s.entries[0],s.entries[0]]}));assert.throws(()=>m.validate({...s,entries:[{...s.entries[0],amount:0}]}));assert.throws(()=>m.validate({...s,opening:{cash:NaN,digital:0}}));});

test("pendientes no modifican saldo actual, resumen ni historial; pago único con fecha real",()=>{
 let s={...m.empty(),opening:{cash:2000000,digital:5000000}};
 s=m.change(s,mk("p","pending","cash",500000,"2027-01-01","Devolución"));
 s=m.change(s,mk("q","pending","digital",300000,"","Sin fecha"));
 assert.deepEqual(m.balances(s),{cash:2000000,digital:5000000,total:7000000});
 assert.deepEqual(m.planned(s),{committed:{cash:500000,digital:300000,total:800000},remaining:{cash:1500000,digital:4700000,total:6200000}});
 assert.deepEqual(m.totals(s.entries),{expense:0,income:0});assert.equal(m.filter(s).length,0);
 assert.deepEqual(m.validate(JSON.parse(JSON.stringify(s))),s);
 s=m.settle(s,"p","2026-12-24");assert.equal(s.entries.length,2);
 assert.equal(m.balances(s).cash,1500000);assert.equal(m.planned(s).remaining.total,6200000);
 assert.equal(m.filter(s,{month:"2026-12"})[0].date,"2026-12-24");
 assert.throws(()=>m.settle(s,"p","2026-12-24"));
 s=m.remove(s,"q");assert.equal(m.planned(s).committed.total,0);assert.equal(m.balances(s).digital,5000000);
});
test("editar pendiente recalcula compromiso sin descontar; fecha vacía solo para pendientes",()=>{
 let s=m.change(m.empty(),mk("p","pending","cash",100,""));
 s=m.change(s,mk("p","pending","digital",300,"2027-01-01"));
 assert.deepEqual(m.planned(s).committed,{cash:0,digital:300,total:300});assert.equal(m.balances(s).total,0);
 assert.throws(()=>m.change(s,mk("bad","expense","cash",1,"")));assert.throws(()=>m.change(s,mk("bad","pending","cash",1,"2027-02-30")));
});
