import {readFile,writeFile,mkdir,cp} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
const root = new URL('../',import.meta.url);
const file = path => new URL(path,root);
const read = path => readFile(file(path),'utf8');
const json = async path => JSON.parse(await read('public/'+path+'.json'));
const [rows,candidates,quality,circulars,html,css,app]=await Promise.all([
  json('data'),json('candidates'),json('calidad'),json('circulares'),
  read('public/index.html'),read('public/style.css'),read('public/app.js')
]);
await mkdir(file('dist/'),{recursive:true});
await cp(file('public/'),file('dist/'),{recursive:true});
const data = JSON.stringify({rows,candidates,quality,circulars}).replaceAll('<','\\u003c');
const offline=html.replace('<link rel="stylesheet" href="style.css">',()=>'<style>'+css+'</style>')
  .replace('<script src="app.js" defer></script>',()=>'<script>window.ARCHIVE='+data+'</script><script>'+app+'</script>');
await writeFile(file('dist/index.html'),offline);
console.log('Visor autónomo generado: '+fileURLToPath(file('dist/index.html')));
