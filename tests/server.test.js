import {test} from 'node:test';import assert from 'node:assert/strict';import {spawn,spawnSync,execFileSync} from 'node:child_process';
import {mkdtempSync,readdirSync,readFileSync} from 'node:fs';import {tmpdir} from 'node:os';import {join} from 'node:path';
import {newCode,normalizeCode,backupId,seal,unseal} from '../public/js/crypto.js';
test('servidor propio: descarga, no duplica y se puede leer con el código',async t=>{
 const port=3217,srv=spawn('node',['dev-server.js'],{env:{...process.env,PORT:port}});t.after(()=>srv.kill());await new Promise(r=>srv.stdout.once('data',r));
 const code=newCode(),id=execFileSync('bash',['-c','printf "biometrico:id:%s" "$1"|sha256sum|cut -d" " -f1','x',normalizeCode(code)]).toString().trim();assert.equal(id,await backupId(code));
 const URL=`http://127.0.0.1:${port}/api/backup`,DIR=mkdtempSync(join(tmpdir(),'c-')),run=()=>spawnSync('bash',['servidor/copiar.sh'],{env:{...process.env,ID:id,DIR,URL,no_proxy:'127.0.0.1'}});
 assert.equal(run().status,3);assert.deepEqual(readdirSync(DIR),[]);
 await fetch(URL,{method:'PUT',body:await seal({hola:1},code),headers:{'x-copia':id}});
 assert.match(run().stdout.toString(),/Copia guardada/);assert.match(run().stdout.toString(),/Sin cambios/);assert.equal(readdirSync(DIR).length,2);
 assert.deepEqual(await unseal(new Uint8Array(readFileSync(join(DIR,'actual.bin'))),code),{hola:1});
 srv.kill();await new Promise(r=>srv.once('exit',r));assert.equal(run().status,1);assert.equal(readdirSync(DIR).length,2)});
