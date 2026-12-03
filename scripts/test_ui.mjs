import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import test from 'node:test';
const read = path => readFileSync(new URL('../'+path,import.meta.url),'utf8');
const json=path=>JSON.parse(read('public/'+path+'.json'));
const data={rows:json('data'),quality:json('calidad'),candidates:json('candidates'),circulars:json('circulares')};
function open(hash){
  const events={},listeners={};
  const main={innerHTML:'',addEventListener(type,fn){events[type]=fn}};
  const context={window:{ARCHIVE:data,addEventListener(type,fn){listeners[type]=fn}},location:{hash},document:{querySelector:()=>main,querySelectorAll:()=>[]},URLSearchParams,Intl};
  vm.runInNewContext(read('public/app.js'),context);
  return {main,events,context,listeners};
}
test('portada histórica y enlaces a elecciones',()=>{
 const {main}=open('#/');
 assert.match(main.innerHTML,/44,21 %/);assert.match(main.innerHTML,/8,40 puntos porcentuales/);assert.match(main.innerHTML,/href="#\/resultados\?id=/);
});
test('consulta por periodo y programa sin asumir ceros',()=>{
 const {main}=open('#/programas?q=civil&periods=2025-2028');
 assert.match(main.innerHTML,/1 elecciones/);assert.match(main.innerHTML,/civil/i);
 assert.doesNotMatch(main.innerHTML.split('<tbody>')[1],/Consejo de Programa de Medicina/); 
});
test('candidaturas de Consejo Superior, años anteriores y filtro compartible',()=>{
 const r=data.rows.find(x=>x.organ==='Consejo Superior'&&x.group==='Estudiantes'&&x.period==='2025-2028');
 const {main,events,context}=open('#/resultados?id='+r.id);
 assert.equal((main.innerHTML.match(/class="candidate"/g)||[]).length,3);
 events.change({target:{dataset:{key:'period'},value:'2021-2023'}});
 assert.equal(context.location.hash,'#/resultados?period=2021-2023');
 assert.match(open(context.location.hash).main.innerHTML,/estadísticas agregadas/);
});
test('calidad, documentación y panel de solo lectura en el visor',()=>{
 assert.match(open('#/fuentes').main.innerHTML,/Revisión de los archivos/);
 assert.match(open('#/administracion').main.innerHTML,/Cloudflare Workers/);
});
