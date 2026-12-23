import {test} from 'node:test';import assert from 'node:assert/strict';import {merge} from '../public/js/merge.js';import {versioned} from '../lib/version-core.js';
const pu=(id,o={})=>({id,employeeId:'a',type:'in',at:1,history:[],...o}),em=(id,o={})=>({id,name:id,active:true,createdAt:1,...o}),d=(employees=[],punches=[],accountAt=0)=>({employees,punches,accountAt});
test('unir: se conservan las marcaciones de todos los equipos',()=>{const r=merge(d([em('a')],[pu('1'),pu('2')]),d([em('a'),em('b')],[pu('2'),pu('3')]));assert.deepEqual(r.punches.map(p=>p.id).sort(),['1','2','3']);assert.equal(r.employees.length,2);assert.equal(r.push,true);assert.equal(r.pull,true);
 const s=merge(r,r);assert.equal(s.push,false);assert.equal(s.pull,false)});
test('unir: gana la corrección, en cualquier orden, y no se pierde el historial',()=>{const x={when:5,note:'x'},y={when:9,note:'y'},A=d([],[pu('1',{at:7,history:[x]})]),B=d([],[pu('1')]);for(const[l,r]of[[A,B],[B,A]])assert.equal(merge(l,r).punches[0].at,7);
 const C=d([],[pu('1',{at:8,history:[y]})]);for(const[l,r]of[[A,C],[C,A]]){const p=merge(l,r).punches[0];assert.equal(p.at,8);assert.deepEqual(p.history,[x,y])}});
test('unir: el retiro gana y borra la cara; la edición más nueva gana',()=>{const old=d([em('a',{descriptors:[[1]],updatedAt:99})]),gone=d([{id:'a',name:'a',active:false,createdAt:1,retiredAt:5}]);for(const[l,r]of[[old,gone],[gone,old]]){const e=merge(l,r).employees[0];assert.equal(e.active,false);assert.equal(e.descriptors,undefined)}
 assert.equal(merge(d([em('a',{name:'v',updatedAt:1})]),d([em('a',{name:'n',updatedAt:2})])).employees[0].name,'n')});
test('unir: la clave más nueva manda',()=>{assert.equal(merge(d([],[],1),d([],[],2)).account,'remote');assert.equal(merge(d([],[],2),d([],[],1)).account,'local');assert.equal(merge(d([],[],2),d([],[],1)).push,true)});
test('servidor: tres equipos a la vez no se pisan',async()=>{const m=new Map(),store={count:async()=>m.size,has:async k=>m.has(k),get:async k=>{await 0;return m.get(k)??null},put:async(k,b)=>{await new Promise(r=>setTimeout(r,2));m.set(k,b)}},go=versioned(store),id='a'.repeat(64);
 assert.equal((await go({method:'PUT',id,body:Buffer.from('[]'),version:'ninguna'})).status,200);
 const dev=async n=>{for(let i=0;i<50;i++){const g=await go({method:'GET',id});const l=JSON.parse(g.body);l.push(n);const r=await go({method:'PUT',id,body:Buffer.from(JSON.stringify(l)),version:g.version});if(r.status===200)return;assert.equal(r.status,412)}assert.fail()};
 await Promise.all([1,2,3,4,5].map(dev));const g=await go({method:'GET',id});assert.deepEqual(JSON.parse(g.body).sort(),[1,2,3,4,5]);
 assert.equal((await go({method:'GET',id,version:g.version})).status,304);assert.equal((await go({method:'PUT',id,body:Buffer.from('x')})).status,428)});
