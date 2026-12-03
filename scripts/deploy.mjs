import { readFileSync, writeFileSync, unlinkSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { randomUUID } from 'node:crypto';

const root = new URL('../', import.meta.url);
process.chdir(fileURLToPath(root));
const pkg = resolve('node_modules/wrangler/package.json');
const cli = resolve(dirname(pkg), JSON.parse(readFileSync(pkg)).bin.wrangler);
function wrangler(args, capture=false) {
  const r = spawnSync(process.execPath, [cli,...args], {encoding:'utf8',stdio:capture?['ignore','pipe','inherit']:'inherit',env:{...process.env,CI:'true'}});
  if(r.error || r.status!==0) throw Error('Falló wrangler '+args.slice(0,3).join(' '));
  return r.stdout;
}
const config=JSON.parse(readFileSync('wrangler.jsonc','utf8'));
const binding=config.d1_databases[0];
function lookup(){return JSON.parse(wrangler(['d1','list','--json'],true)).find(db=>db.name===binding.database_name)}
let db=lookup();
if(!db){wrangler(['d1','create',binding.database_name]);db=lookup()}
if(!db?.uuid) throw Error('No se pudo identificar la base D1 del observatorio.');
binding.database_id=db.uuid;
config.workers_dev=true;
const temporary='.deploy-'+randomUUID()+'.json';
try{
  writeFileSync(temporary,JSON.stringify(config),{flag:'wx'});
  wrangler(['d1','migrations','apply','DB','--remote','--config',temporary]);
  wrangler(['deploy','--config',temporary]);
}finally{unlinkSync(temporary)}
                                                                                                                                             