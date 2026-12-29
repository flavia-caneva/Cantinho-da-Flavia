const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const html=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
const source=[...html.matchAll(/<script([^>]*)>([\s\S]*?)<\/script>/g)].find(x=>!x[1].includes('src')&&!x[1].includes('module'))[2];
function boot(seed={}){
 const data=new Map(Object.entries(seed)),els=new Map();
 const element=()=>({style:{},innerHTML:'',className:'',textContent:'',setAttribute(){},removeAttribute(){},addEventListener(){}});
 const document={addEventListener(){},querySelector(s){if(!els.has(s))els.set(s,element());return els.get(s)},getElementById(s){return this.querySelector('#'+s)}};
 const box={console,document,localStorage:{getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,String(v)),removeItem:k=>data.delete(k)},navigator:{onLine:true},setInterval(){},setTimeout(){},clearTimeout(){},clearInterval(){},addEventListener(){},confirm:()=>true,alert(){},scrollTo(){}};
 box.window=box;vm.createContext(box);vm.runInContext(source,box);return {data,box,run:code=>vm.runInContext(code,box)};
}
test('dados antigos preservados, nenhuma associação inicial ou upload de visitante',()=>{
 const original=JSON.stringify({compras:[{id:'legacy',nome:'Legado'}]});const {run,data}=boot({'cantinho-da-flavia-v1':original});
 assert.equal(run('S.compras.length'),0);assert.equal(run('legacyAvailable()'),true);
 run('var sends=0;window.fbSave=()=>sends++;S.compras.push({id:"guest",nome:"guest"});save()');assert.equal(run('sends'),0);
 assert.equal(data.get('cantinho-da-flavia-v1'),original);
});
test('A, B e visitante têm estados, avisos e pendências independentes; volta para A recupera A',()=>{
 const {run,data}=boot();
 run('switchProfile("alice");S.compras.push({id:"a",nome:"Privado A"});save();marcarAvisoLocal("a");switchProfile("bob")');
 assert.equal(run('S.compras.length'),0);assert.equal(run('avisoLocal("a")'),undefined);assert.equal(data.has('cantinho-v2:uid:bob:pending'),false);
 run('S.compras.push({id:"b",nome:"Privado B"});save();switchProfile(null)');assert.equal(run('S.compras.length'),0);
 run('switchProfile("alice")');assert.equal(run('S.compras[0].id'),'a');assert.equal(run('avisoLocal("a")'),run('hoje()'));
});
test('migração explícita mantém original e impede outra conta de reivindicar',()=>{
 const original=JSON.stringify({compras:[{id:'legacy',nome:'Legado'}]});const {run,data}=boot({'cantinho-da-flavia-v1':original});
 run('switchProfile("alice");confirm=()=>false;recoverLegacy()');assert.equal(run('S.compras.length'),0);assert.equal(run('legacyAvailable()'),true);
 run('confirm=()=>true;recoverLegacy()');assert.equal(run('S.compras[0].id'),'legacy');assert.equal(data.get('cantinho-da-flavia-v1'),original);
 run('switchProfile("bob");recoverLegacy()');assert.equal(run('S.compras.length'),0);assert.equal(run('legacyAvailable()'),false);
});
test('resposta antiga da nuvem não entra no perfil novo',()=>{
 const {run}=boot();run('switchProfile("alice");var old=cantinhoProfile().epoch;switchProfile("bob");applyCloudState({compras:[{id:"a",nome:"A"}]},"alice",old);aplicarEstadoUnido({compras:[{id:"a",nome:"A"}]},"alice",old)');assert.equal(run('S.compras.length'),0);
});
test('cache só limpa prefixo do Cantinho',async()=>{
 const callbacks={},deleted=[];const cache={keys:async()=>['cantinho-da-flavia-v16','cantinho-da-flavia-v17','meu-chines-v89','meus-idiomas-v16'],delete:async k=>deleted.push(k)};
 vm.runInNewContext(fs.readFileSync(path.join(__dirname,'..','sw.js'),'utf8'),{caches:cache,self:{addEventListener:(n,f)=>callbacks[n]=f,clients:{claim:async()=>{}}},Promise});
 let task;callbacks.activate({waitUntil(p){task=p}});await task;assert.deepEqual(deleted,['cantinho-da-flavia-v16']);
});
