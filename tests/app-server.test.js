import {test} from 'node:test';import assert from 'node:assert/strict';import {spawn} from 'node:child_process';import {request} from 'node:http';
import {mkdtempSync,readdirSync} from 'node:fs';import {tmpdir} from 'node:os';import {join} from 'node:path';
test('app propia: páginas, copias que sobreviven a un reinicio y nada fuera de public',async t=>{
 const port=3218,DATA_DIR=mkdtempSync(join(tmpdir(),'a-')),U=`http://127.0.0.1:${port}`,id='a'.repeat(64);let s;
 const up=async()=>{s=spawn('node',['servidor/app.js'],{env:{...process.env,PORT:port,DATA_DIR}});await new Promise(r=>s.stdout.once('data',r))};t.after(()=>s.kill());await up();
 const h=await fetch(U+'/');assert.equal(h.status,200);assert.match(h.headers.get('permissions-policy'),/camera=\(self\)/);
 const raw=p=>new Promise(r=>request({port,host:'127.0.0.1',path:p},x=>{x.resume();r(x.statusCode)}).end());
 assert.equal(await raw('/../package.json'),404);assert.equal(await raw('/%2e%2e%2fpackage.json'),404);assert.equal(await raw('/%zz'),400);
 let v='ninguna';const put=async b=>{const r=await fetch(U+'/api/backup',{method:'PUT',body:b,headers:{'x-copia':id,'x-version':v}});v=r.headers.get('x-version')??v;return r};
 assert.equal((await put('uno')).status,200);assert.equal((await put('dos')).status,200);assert.equal((await put(Buffer.alloc(4000001))).status,413);
 s.kill();await new Promise(r=>s.once('exit',r));await up();
 assert.equal(await (await fetch(U+'/api/backup',{headers:{'x-copia':id}})).text(),'dos');assert.equal(readdirSync(DATA_DIR).length,2)});
