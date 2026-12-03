import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import worker from '../worker.js';

// Adaptador local de sentencias preparadas con las mismas operaciones que usa D1.
const db = new DatabaseSync(':memory:');
for (const migration of ['0001_electoral.sql','0002_datos.sql','0003_candidates.sql']) {
  db.exec(readFileSync(new URL('../migrations/'+migration,import.meta.url),'utf8'));
}
function bound(sql,params=[]) {
  const statement = db.prepare(sql);
  return {
    bind:(...values)=>bound(sql,values),
    all:()=>({results:statement.all(...params)}),
    first:()=>statement.get(...params),
    run:()=>statement.run(...params)
  };
}
const token = crypto.randomUUID();
const env = {
  ADMIN_TOKEN:token,
  DB:{
    prepare:bound,
    batch(statements){
      db.exec('BEGIN');
      try { for (const statement of statements) statement.run(); db.exec('COMMIT'); }
      catch(e){ db.exec('ROLLBACK'); throw e; }
    }
  }
};
const api = (path,options={})=>worker.fetch(new Request('https://demo.test'+path,options),env);
const write = (body,secret=token)=>api('/api/admin/import',{method:'POST',headers:{
  'Content-Type':'application/json',Authorization:'Bearer '+secret},body:JSON.stringify(body)});
const pick = db.prepare("SELECT * FROM elections WHERE period='2025-2028' AND council='Consejo Superior' AND \"group\"='Estudiantes'").get();
const path = '/api/candidates?election_id='+pick.id;

test('el API devuelve las fórmulas oficiales por elección y la distribución concuerda',async()=>{
  const response=await api(path);
  assert.equal(response.status,200);
  const formulas=await response.json();
  assert.deepEqual(formulas.map(r=>r.votes),[1206,6215,3795]);
  assert.equal(formulas.reduce((n,r)=>n+r.votes,0)+pick.blank,pick.voters);
  assert.ok(formulas.every(r=>Array.isArray(r.names)));
  assert.equal((await(await api('/api/elections')).json()).length,272);
  assert.equal((await(await api('/api/candidates')).json()).length,173);
});

test('importación autenticada, validación del agregado y trazabilidad',async()=>{
  const rows=await(await api(path)).json();
  const body={election_id:pick.id,candidates:rows,consulted:rows[0].consulted,source:rows[0].source};
  assert.equal((await write(body,'denied')).status,401);
  assert.equal((await write({...body,candidates:rows.slice(1)})).status,422);
  const duplicate=structuredClone(rows);
  duplicate[0].ballot=duplicate[1].ballot;
  assert.equal((await write({...body,candidates:duplicate})).status,422);
  assert.equal((await write({...body,source:'https://example.org'})).status,422);
  const result=await write(body);
  assert.equal(result.status,200);
  assert.equal((await result.json()).imported,3);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM import_audit').get().n,1);
  assert.equal((await(await api(path)).json()).length,3);
});
