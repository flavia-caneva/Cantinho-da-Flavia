const {test}=require('node:test'),assert=require('node:assert/strict');
global.window={addEventListener(){}};
const {parse,merge,makeKey,seal,open,day}=require('../cycle-diary.js');
const record={format:'cantinho-ciclo-v1',entries:[{date:'2025-01-02',flow:'leve',start:true,note:'Teste fictício'}],periodRecords:[{date:'2025-01-01',source:{period:-2,cycle:30}}]};
test('validates and does not interpret imported period codes',()=>{const d=parse(record);assert.equal(d.entries[0].start,true);assert.equal(d.periodRecords[0].source.period,-2);assert.equal(d.periodRecords[0].start,undefined);assert.equal(day('2025-02-30'),false);assert.throws(()=>parse({...record,entries:[...record.entries,...record.entries]}));});
test('merges with manual entry preserved and idempotent source archive',()=>{const old=parse(record),incoming=parse({...record,entries:[{date:'2025-01-02',flow:'intenso',note:'Importado'}]});const m=merge(old,incoming);assert.equal(m.kept,1);assert.equal(m.data.entries[0].flow,'leve');assert.equal(m.data.periodRecords.length,1);assert.equal(merge(m.data,incoming).data.periodRecords.length,1);});
test('encrypts data and binds ciphertext to account and password',async()=>{const salt=crypto.getRandomValues(new Uint8Array(16)),key=await makeKey('fake-passphrase',salt),raw=await seal(parse(record),key,salt,'fictitious-owner');assert.doesNotMatch(raw,/Teste fictício|2025-01-02/);assert.equal((await open(raw,key,'fictitious-owner')).entries[0].note,'Teste fictício');await assert.rejects(()=>open(raw,key,'other-account'));const wrong=await makeKey('wrong-passphrase',salt);await assert.rejects(()=>open(raw,wrong,'fictitious-owner'));});
const {cycleStats,confirmDates}=require('../cycle-diary.js');
test('cálculos: diferença entre inícios, fim inclusivo, média recente, estimativa e dia atual',()=>{
 const d=parse({format:'cantinho-ciclo-v1',entries:[
  {date:'2025-01-01',start:true,flow:'leve',endDate:'2025-01-04',pain:0},
  {date:'2025-01-27',start:true,endDate:'2025-01-29',flow:'leve'},
  {date:'2025-02-23',start:true,flow:'intenso',endDate:'2025-02-27',pain:8},
  {date:'2025-03-22',start:true,flow:'moderado'}
 ],periodRecords:[]});
 const s=cycleStats(d,'2025-03-24');assert.deepEqual(s.intervals,[26,27,27]);assert.equal(s.mean,26.7);assert.equal(s.day,3);assert.equal(s.bleedingMean,4);assert.equal(s.min,26);assert.equal(s.max,27);assert.equal(s.estimate,'2025-04-18');assert.equal(s.last.bleeding,null);assert.equal(d.entries.find(e=>e.date==='2025-01-01').pain,0);
});
test('datas importadas não são inícios até confirmação, conflitos não sobrescrevem registros e confirmação é idempotente',()=>{
 const d=parse({format:'cantinho-ciclo-v1',entries:[{date:'2025-01-01',flow:'sem',note:'preservar'},{date:'2025-02-01',flow:'leve',note:'também preservar'}],periodRecords:[{date:'2025-01-01',source:{period:-2,cycle:31}},{date:'2025-02-01',source:{period:3}},{date:'2025-03-01',source:{period:0}}]});
 assert.equal(cycleStats(d,'2025-03-02').mean,null);
 const r=confirmDates(d,['2025-01-01','2025-02-01','2025-03-01','2025-02-02'],'2025-03-02');assert.equal(r.count,2);assert.equal(r.conflicts,1);assert.equal(r.data.entries.find(e=>e.date==='2025-01-01').note,'preservar');assert.equal(r.data.entries.find(e=>e.date==='2025-02-01').note,'também preservar');assert.equal(cycleStats(r.data,'2025-03-02').mean,28);assert.equal(confirmDates(r.data,['2025-02-01'],'2025-03-02').count,0);
});
test('fim inválido e datas futuras não produzem duração ou estimativa falsa',()=>{
 const d=parse({format:'cantinho-ciclo-v1',entries:[{date:'2025-01-01',start:true,endDate:'2025-02-15'},{date:'2025-02-01',start:true,endDate:'2025-02-08'},{date:'2025-05-01',start:true}],periodRecords:[]});const r=cycleStats(d,'2025-02-03');assert.equal(r.last.start,'2025-02-01');assert.equal(r.bleedingMean,null);assert.equal(r.estimate,'');
});

const {finishPeriod}=require('../cycle-diary.js');
test('fim direto preserva todos os campos e impede sobreposição, datas futuras e início inexistente',()=>{
 const d=parse({format:'cantinho-ciclo-v1',entries:[{date:'2025-01-01',start:true,note:'preservar',source:{period:-2}},{date:'2025-02-01',start:true}],periodRecords:[]});
 const updated=finishPeriod(d,'2025-01-01','2025-01-05','2025-02-07');
 assert.equal(updated.entries.find(e=>e.date==='2025-01-01').note,'preservar');
 assert.equal(updated.entries.find(e=>e.date==='2025-01-01').source.period,-2);
 assert.equal(cycleStats(updated,'2025-02-07').bleedingMean,5);
 assert.equal(d.entries.find(e=>e.date==='2025-01-01').endDate,'');
 assert.throws(()=>finishPeriod(d,'2025-01-01','2025-02-01','2025-02-07'));
 assert.throws(()=>finishPeriod(d,'2025-02-01','2025-02-08','2025-02-07'));
 assert.throws(()=>finishPeriod(d,'2025-01-02','2025-01-05','2025-02-07'));
});
