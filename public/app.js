'use strict';
const main = document.querySelector('main');
const official = 'https://elecciones.unimagdalena.edu.co/pages/publicaciondefinitivaderesultados';
const missing = 'Sin información disponible';
const periods = ['2021-2023','2023-2025','2025-2028'];
const esc = x => String(x ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt = (x, digits=0) => x == null || !Number.isFinite(x) ? missing : new Intl.NumberFormat('es-CO',{minimumFractionDigits:digits,maximumFractionDigits:digits}).format(x);
const rate = (n,d) => n == null || d == null || d<=0 ? null : n*100/d;
const pct = x => x == null ? missing : fmt(x,2)+' %';
const fold = x => String(x??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
const unique = xs => [...new Set(xs)].sort((a,b)=>String(a).localeCompare(String(b),'es'));
const label = x => esc(x).replaceAll('-','–');
let rows=[], candidates=[], quality={}, circulars=[], route, query;
function url(path, params={}) {
  const q=new URLSearchParams(Object.entries(params).filter(([,v])=>v!=null&&v!=='')).toString();
  return '#/'+path+(q?'?'+q:'');
}
function change(key,value) {
  const next=Object.fromEntries(query);
  if(value) next[key]=value; else delete next[key];
  if(key==='organ'||key==='group') delete next.council;
  location.hash=url(route,next);
}
function pick(key,title,values,current,empty=false) {
  return '<label class="field">'+esc(title)+'<select data-key="'+key+'">'+(empty?'<option value="">Todos</option>':'')+values.map(v=>'<option '+(v===current?'selected ':'')+'value="'+esc(v)+'">'+esc(v)+'</option>').join('')+'</select></label>';
}
function stat(name,value){return '<div class="stat"><span>'+esc(name)+'</span><strong>'+esc(value)+'</strong></div>'}
function heading(kicker,title){return '<div class="eyebrow">'+esc(kicker)+'</div><h2>'+esc(title)+'</h2>'}
function resultLink(r){return url('resultados',{id:r.id})}
function source(r){return esc(r.file)+' · Por elección · fila '+esc(r.row)}
function chart(series){
 const points=series.map((r,i)=>r&&rate(r.voters,r.census)!=null?{r,x:95+i*200,y:170-rate(r.voters,r.census)*1.46}:null);
 const axis=[0,50,100].map(v=>'<line x1="60" x2="540" y1="'+(170-v*1.46)+'" y2="'+(170-v*1.46)+'" stroke="#dfe8ed"/><text x="5" y="'+(175-v*1.46)+'">'+v+' %</text>').join('');
 const segments=points.map((p,i)=>p&&points[i-1]?'<line x1="'+points[i-1].x+'" y1="'+points[i-1].y+'" x2="'+p.x+'" y2="'+p.y+'" stroke="#3677a0" stroke-width="4"/>':'').join('');
 return '<svg class="spark" viewBox="0 0 575 211" role="group" aria-label="Participación por periodo. Seleccione un punto para consultar la elección.">'+axis+segments+periods.map((s,i)=>'<text text-anchor="middle" x="'+(95+i*200)+'" y="201">'+label(s)+'</text>').join('')+points.map(p=>p?'<a href="'+resultLink(p.r)+'"><title>'+esc(p.r.council)+' · '+pct(rate(p.r.voters,p.r.census))+'</title><circle cx="'+p.x+'" cy="'+p.y+'" r="7" fill="#1d638c"/><text x="'+p.x+'" y="'+(p.y-13)+'" text-anchor="middle">'+pct(rate(p.r.voters,p.r.census))+'</text></a>':'').join('')+'</svg>';
}
function home(){
 const organ=query.get('organ')||'Consejo Superior', latest=rows.filter(r=>r.period===periods[2]&&r.group==='Estudiantes');
 const options=latest.filter(r=>r.organ===organ), r=options.find(r=>r.council===query.get('council'))||options[0]||latest[0];
 const series=periods.map(p=>rows.find(x=>x.period===p&&x.organ===r.organ&&fold(x.council)===fold(r.council)&&x.group===r.group));
 const current=rate(r.voters,r.census),before=series[1]&&rate(series[1].voters,series[1].census);
 const delta=current!=null&&before!=null?current-before:null;
 return '<div class="hero"><div class="eyebrow">Universidad del Magdalena · Observatorio independiente</div><h1>Más allá del voto.</h1><p>La democracia universitaria comienza con la participación y se fortalece con el seguimiento.</p><div class="links"><a class="btn" href="#/resultados">Explorar resultados →</a><a href="#/participacion">Ver participación histórica</a></div></div><section><div class="heading"><div>'+heading('Estudiantes · 2025–2028','Panorama electoral')+'</div><div class="links">'+pick('organ','Órgano',unique(latest.map(x=>x.organ)),r.organ)+(options.length>1?pick('council','Elección',options.map(x=>x.council),r.council):'')+'</div></div><div class="grid">'+stat('Habilitados',fmt(r.census))+stat('Votantes',fmt(r.voters))+stat('Participación',pct(current))+stat('Abstención',r.census==null||r.voters==null?missing:pct(rate(r.census-r.voters,r.census)))+'</div><small>'+source(r)+'</small></section><section class="panels"><article class="panel">'+heading('Serie histórica','Evolución de la participación')+'<p>'+esc(r.council)+' · Estudiantes</p>'+chart(series)+'<small>Votantes como porcentaje del censo de cada elección.</small></article><article class="panel dark"><h2>La democracia universitaria en cifras</h2><p>'+(delta==null?'Sin periodo anterior comparable.':'En esta elección, la participación '+(delta<0?'bajó':'subió')+' <b>'+fmt(Math.abs(delta),2)+' puntos porcentuales</b> frente a 2023–2025.')+'</p><hr><p>'+fmt(r.candidacies)+' candidaturas registradas en esta elección.</p><p>El archivo estudiantil incluye '+unique(latest.map(x=>x.council)).length+' espacios con registro, entre ellos '+latest.filter(x=>x.organ==="Consejos de Facultad").length+' consejos de facultad y '+latest.filter(x=>x.organ==="Consejos de Programa").length+' consejos de programa.</p></article></section><section class="links"><a href="#/facultades">Consultar mi facultad →</a><a href="#/programas">Buscar mi programa →</a><a href="#/fuentes">Revisar fuentes →</a></section>';
}
const columns=[['period','Periodo'],['organ','Órgano'],['council','Consejo o comité'],['group','Estamento'],['census','Habilitados'],['voters','Votantes'],['participation','Participación'],['absent','Abstención (personas)'],['abstention','Abstención (%)'],['candidacies','Candidaturas'],['candidate_votes','Votos a candidaturas'],['blank','En blanco'],['null_votes','Nulos'],['unmarked','Sin marcar'],['file','Fuente'],['row','Fila']];
function enriched(r){
 const absent=r.census!=null&&r.voters!=null?r.census-r.voters:null;
 return {...r,absent,participation:pct(rate(r.voters,r.census)),abstention:pct(rate(absent,r.census))};
}
function table(data){
 return '<div class="scroll"><table><thead><tr>'+columns.map(([,s])=>'<th>'+s+'</th>').join('')+'</tr></thead><tbody>'+data.map(raw=>{const r=enriched(raw);return '<tr>'+columns.map(([k])=>'<td>'+ (k==='council'?'<a href="'+resultLink(r)+'">'+esc(r[k])+'</a>':esc(r[k]??missing))+'</td>').join('')+'</tr>'}).join('')+'</tbody></table></div>';
}
let filtered=[];
function explorer(){
 const fixed={facultades:'Consejos de Facultad',programas:'Consejos de Programa'}[route];
 const organ=fixed||query.get('organ')||'',group=query.has('group')?query.get('group'):'Estudiantes', council=query.get('council')||'';
 const selected=(query.get('periods')||periods.join(',')).split(',');
 const base=rows.filter(r=>(!organ||r.organ===organ)&&(group==='Todos'||r.group===group));
 const search=query.get('q')||'';
 filtered=base.filter(r=>(!council||r.council===council)&&selected.includes(r.period)&&fold(r.council).includes(fold(search)));
 return heading('Explorador de datos',{facultades:'Facultades',programas:'Programas académicos',participacion:'Participación histórica'}[route])+'<p class="lead">Compara elecciones por periodo, estamento y órgano. Selecciona un consejo para abrir su ficha.</p><div class="tools">'+pick('group','Estamento',['Todos',...unique(rows.map(r=>r.group))],group)+(!fixed?pick('organ','Órgano',unique(rows.map(r=>r.organ)),organ,true):'')+pick('council','Consejo o comité',unique(base.map(r=>r.council)),council,true)+'<label>Buscar<input id="search" type="search" value="'+esc(search)+'" placeholder="Nombre del consejo"></label></div><div class="links">'+periods.map(p=>'<label><input type="checkbox" data-period="'+p+'" '+(selected.includes(p)?'checked':'')+'> '+label(p)+'</label>').join('')+'</div><section class="heading"><h3>'+filtered.length+' elecciones</h3><button id="csv">Descargar CSV</button></section>'+table(filtered)+(filtered.length?'':'<p>Sin información disponible para esta selección.</p>');
}
let activeElection;
function results(){
 const list=rows.filter(r=>r.period===(query.get('period')||periods[2]));
 const r=rows.find(x=>x.id===query.get('id'))||list.find(x=>x.organ==='Consejo Superior'&&x.group==='Estudiantes')||list[0];
 activeElection=r;
 const matches=candidates.filter(c=>String(c.election_id)===String(r.id)).sort((a,b)=>b.votes-a.votes);
 const series=periods.map(p=>rows.find(x=>x.period===p&&fold(x.council)===fold(r.council)&&x.group===r.group&&x.organ===r.organ));
 const person=c=>(Array.isArray(c.names)?c.names:[c.names]).join(' · ');
 return heading('Archivo electoral','Resultados electorales')+'<div class="tools">'+pick('period','Periodo',periods,r.period)+'<label class="field">Elección<select data-key="id">'+rows.filter(x=>x.period===r.period).map(x=>'<option value="'+esc(x.id)+'" '+(x.id===r.id?'selected':'')+'>'+esc(x.group)+' · '+esc(x.council)+'</option>').join('')+'</select></label></div><article class="panel"><div class="eyebrow">'+label(r.period)+' · '+esc(r.group)+'</div><h2>'+esc(r.council)+'</h2><div class="grid">'+stat('Votos emitidos',fmt(r.voters))+stat('Habilitados',fmt(r.census))+stat('Participación',pct(rate(r.voters,r.census)))+stat('Votos en blanco',fmt(r.blank))+'</div><p><small>'+source(r)+'</small></p><h3>Distribución de votos</h3>'+[['A candidaturas',r.candidate_votes],['En blanco',r.blank],['Nulos',r.null_votes],['Tarjetones sin marcar',r.unmarked]].map(([name,n])=>'<div>'+name+' · '+fmt(n)+' <small>'+pct(rate(n,r.voters))+' de los emitidos</small><div class="bars"><i style="width:'+(rate(n,r.voters)||0)+'%"></i></div></div>').join('')+'<h3>Candidaturas</h3>'+(matches.length?matches.map(c=>'<div class="candidate"><small>Tarjetón '+esc(c.ballot)+'</small><h3>'+esc(person(c))+'</h3><b>'+fmt(c.votes)+' votos</b> · '+pct(rate(c.votes,r.voters))+' de los emitidos · '+pct(rate(c.votes,r.census))+' del censo<div class="bars"><i style="width:'+(rate(c.votes,r.voters)||0)+'%"></i></div><small>Porcentaje oficial: '+(c.official_pct==null?missing:esc(c.official_pct)+' %')+' · Consulta '+esc(c.consulted)+' · <a href="'+official+'">Publicación definitiva</a></small></div>').join(''):'<p>'+missing+'. '+(r.period===periods[2]?'El desglose individual está pendiente de incorporación o verificación.':'El archivo de este periodo contiene estadísticas agregadas.')+'</p>')+(matches.length>1?'<p>Diferencia entre las dos primeras candidaturas: <b>'+fmt(matches[0].votes-matches[1].votes)+' votos</b> ('+fmt(rate(matches[0].votes-matches[1].votes,r.voters),2)+' puntos porcentuales sobre los emitidos).</p>':'')+'<small>La votación de una candidatura se consulta por separado de la declaratoria de elección y del ejercicio actual del cargo.</small></article><section class="panel"><h3>Participación de esta elección en el tiempo</h3>'+chart(series)+(r.note?'<p>Observación del archivo: '+esc(r.note)+'</p>':'')+'</section>';
}
function sources(){return heading('Trazabilidad','Fuentes y control de calidad')+'<article class="panel"><h3>Estadísticas por elección</h3>'+periods.map(p=>'<p><b>'+label(p)+'</b> · '+rows.filter(r=>r.period===p).length+' registros · '+esc(rows.find(r=>r.period===p)?.file)+'</p>').join('')+'<h3>Documentación institucional</h3><p><a href="'+official+'">Resultados definitivos 2025–2028</a> · <a href="https://elecciones.unimagdalena.edu.co/pages/circulares">Circulares electorales</a> · <a href="https://elecciones.unimagdalena.edu.co/">Portal electoral</a></p><details><summary>Circulares del Comité de Garantías</summary><ul>'+circulars.map(d=>'<li><a href="'+esc(d.url)+'">'+esc(d.title)+'</a></li>').join('')+'</ul></details><h3>Revisión de los archivos</h3><button id="quality">Descargar informe de validación (JSON)</button></article>'}
function methodology(){return heading('Transparencia','Metodología y uso de datos')+'<article class="panel"><h3>Cómo leer los porcentajes</h3><p>La participación divide los votantes entre el censo de la misma elección. La abstención cuenta a quienes estaban habilitados y no votaron. La variación histórica resta dos tasas comparables y se expresa en puntos porcentuales.</p><p>La distribución usa los votos emitidos como denominador. El respaldo de una candidatura usa las personas habilitadas. Un dato ausente o un denominador igual a cero se muestra como «Sin información disponible».</p><h3>Alcance e independencia</h3><p>Proyecto independiente de consulta e investigación sobre la Universidad del Magdalena. Cada registro corresponde a una elección. Una persona puede votar en varios órganos. Los archivos contienen datos agregados y resultados públicos de candidaturas.</p><p>Al citar los datos, incluye periodo, estamento, consejo, fuente y fecha de consulta. Los resultados publicados permiten estudiar participación y diferencias de votos. La verificación del cargo requiere su soporte institucional.</p></article>'}
function admin(){if(window.ARCHIVE)return heading('Administración','Edición de resultados')+'<article class=panel>La importación de resultados está disponible en la instalación con Cloudflare Workers y D1. Esta edición permite consultar el archivo electoral del 3 de diciembre de 2026.</article>';return heading('Acceso autorizado','Importar resultados oficiales')+'<article class="panel"><p>Importa una elección completa mediante el servicio privado de Cloudflare. El servidor verifica la credencial y contrasta los votos con el registro electoral.</p><form id="import"><label class="field">Credencial administrativa<input required type="password" name="token" autocomplete="off"></label><label class="field">Archivo JSON de la elección<input required name="file" type="file" accept=".json,application/json"></label><p><button>Validar e importar</button></p><output role="status"></output></form></article>'}
function download(name,content,type){const u=URL.createObjectURL(new Blob([content],{type})),a=document.createElement('a');a.href=u;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(u),1000)}
function render(){
 const [path,params]=(location.hash.slice(1)||'/').split('?');route=path.replace(/^\//,'');query=new URLSearchParams(params);
 const pages={'':home,participacion:explorer,facultades:explorer,programas:explorer,resultados:results,fuentes:sources,metodologia:methodology,administracion:admin};
 main.innerHTML=(pages[route]||(()=>'<h2>Página no encontrada</h2><a href="#/">Volver al inicio</a>'))();
 document.querySelectorAll('nav a').forEach(a=>{if(a.hash.split('?')[0]==='#/'+route)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current')});
}
main.addEventListener('change',e=>{const t=e.target;if(t.dataset.key){if(t.dataset.key==='period')location.hash=url('resultados',{period:t.value});else change(t.dataset.key,t.value)}if(t.id==='search')change('q',t.value);if(t.dataset.period){const selection=[...main.querySelectorAll('[data-period]:checked')].map(x=>x.dataset.period);change('periods',selection.join(',')||'ninguno')}});
main.addEventListener('click',e=>{if(e.target.id==='quality')download('control-de-calidad.json',JSON.stringify(quality,null,2),'application/json');if(e.target.id==='csv'){const fields=[...columns,['generated','Fecha de generación'],['method','Metodología']];const cell=x=>'"'+String(x??missing).replaceAll('"','""')+'"';download('participacion.csv','\ufeff'+[fields.map(x=>cell(x[1])).join(';'),...filtered.map(row=>{const r={...enriched(row),generated:new Date().toISOString(),method:'Participación = votantes / habilitados × 100'};return fields.map(([k])=>cell(r[k])).join(';')})].join('\r\n'),'text/csv;charset=utf-8')}});
main.addEventListener('submit',async e=>{e.preventDefault();const form=e.target,out=form.querySelector('output');try{if(location.protocol==='file:'||window.ARCHIVE)throw Error('Abra el panel en la instalación con Cloudflare Workers y D1.');const body=JSON.parse(await form.file.files[0].text());const resp=await fetch('/api/admin/import',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+form.token.value},body:JSON.stringify(body)});const data=await resp.json();if(!resp.ok)throw Error(data.error||'Importación rechazada');out.textContent='Importación completada.';candidates=await (await fetch('/api/candidates')).json()}catch(error){out.textContent=error.message}finally{form.token.value=''}});
async function read(endpoint,fallback){try{const response=await fetch(endpoint);if(!response.ok)throw Error();return await response.json()}catch{return (await fetch(fallback)).json()}}
async function init(){try{if(window.ARCHIVE)({rows,candidates,quality,circulars}=window.ARCHIVE);else [rows,candidates,quality,circulars]=await Promise.all([read('/api/elections','data.json'),read('/api/candidates','candidates.json'),read('calidad.json','calidad.json'),read('circulares.json','circulares.json')]);render();window.addEventListener('hashchange',render)}catch{main.textContent='No se pudieron cargar los archivos electorales. Recarga la página para reintentar.'}}
init();
