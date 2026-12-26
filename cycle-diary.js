/* Diário de ciclo — armazenamento criptografado independente do estado e do Firebase. */
(function(){
'use strict';
const FORMAT='cantinho-ciclo-v1',FLOW=['nao_informado','sem','escape','leve','moderado','intenso'],LABEL={nao_informado:'Não informado',sem:'Sem sangramento',escape:'Escape',leve:'Leve',moderado:'Moderado',intenso:'Intenso'};
let uid=null,key=null,salt=null,state=null,month='',busy=false,epoch=0,editDate='';
const te=new TextEncoder(),td=new TextDecoder(),get=id=>document.getElementById(id);
const b64=b=>{const v=new Uint8Array(b);let s='';for(let i=0;i<v.length;i+=16384)s+=String.fromCharCode(...v.subarray(i,i+16384));return btoa(s)},un64=s=>Uint8Array.from(atob(s),x=>x.charCodeAt(0));
function day(v){return typeof v==='string'&&/^20\d{2}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v+'T00:00:00Z'))&&new Date(v+'T00:00:00Z').toISOString().slice(0,10)===v}
function field(v,n){return typeof v==='string'?v.slice(0,n):''}
function source(x){if(!x||typeof x!=='object'||Array.isArray(x))return {};let o={};for(const [k,v] of Object.entries(x).slice(0,50)){if(!/^[a-zA-Z0-9_]{1,60}$/.test(k)||['__proto__','constructor','prototype'].includes(k))continue;if(v===null||typeof v==='boolean'||typeof v==='number'&&Number.isFinite(v)||typeof v==='string')o[k]=typeof v==='string'?v.slice(0,5000):v}return o}
function parse(x){
 if(!x||x.format!==FORMAT||!Array.isArray(x.entries)||!Array.isArray(x.periodRecords)||x.entries.length>18000||x.periodRecords.length>18000)throw Error('Backup não reconhecido.');
 const a=new Map(),p=new Map();
 for(const e of x.entries){if(!e||!day(e.date)||a.has(e.date))throw Error('Data inválida ou repetida no backup.');a.set(e.date,{date:e.date,flow:FLOW.includes(e.flow)?e.flow:'nao_informado',start:e.start===true,symptoms:field(e.symptoms,1000),mood:field(e.mood,500),note:field(e.note,4000),source:source(e.source)})}
 for(const e of x.periodRecords){if(!e||!day(e.date))throw Error('Registro de ciclo inválido.');let r={date:e.date,source:source(e.source)};p.set(JSON.stringify(r),r)}
 return {format:FORMAT,entries:[...a.values()].sort((a,b)=>b.date.localeCompare(a.date)),periodRecords:[...p.values()].sort((a,b)=>b.date.localeCompare(a.date))}
}
function merge(old,incoming){const a=new Map(old.entries.map(e=>[e.date,e])),p=new Map(old.periodRecords.map(e=>[JSON.stringify(e),e]));let kept=0;
 for(const e of incoming.entries){if(a.has(e.date)){kept++;const prev=a.get(e.date);a.set(e.date,{...prev,source:{...e.source,...prev.source}})}else a.set(e.date,e)}
 for(const e of incoming.periodRecords)p.set(JSON.stringify(e),e);
 return {data:parse({format:FORMAT,entries:[...a.values()],periodRecords:[...p.values()]}),kept}
}
function storage(u){return 'cantinho-ciclo-privado-v1:'+encodeURIComponent(u)}
async function makeKey(password,s){const material=await crypto.subtle.importKey('raw',te.encode(password),'PBKDF2',false,['deriveKey']);return crypto.subtle.deriveKey({name:'PBKDF2',salt:s,iterations:250000,hash:'SHA-256'},material,{name:'AES-GCM',length:256},false,['encrypt','decrypt'])}
async function seal(data,k,s,u){const iv=crypto.getRandomValues(new Uint8Array(12));const c=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:te.encode(u)},k,te.encode(JSON.stringify(data)));return JSON.stringify({v:1,salt:b64(s),iv:b64(iv),data:b64(c)})}
async function open(raw,k,u){const e=JSON.parse(raw);if(e.v!==1||typeof e.data!=='string')throw Error('Formato inválido');return parse(JSON.parse(td.decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:un64(e.iv),additionalData:te.encode(u)},k,un64(e.data)))))}
function lock(){epoch++;key=null;salt=null;state=null;busy=false;editDate=''}
function msg(text){const e=get('cycleMsg');if(e)e.textContent=text}
function draw(){if(tab==='ciclo')render()}
function current(t,u){return t===epoch&&u===uid}
async function unlock(){
 if(busy||!uid)return;
 const input=get('cyclePassword'),p=input?.value||'';if(input)input.value='';if(p.length<8){msg('Use no mínimo oito caracteres.');return}
 const u=uid,t=epoch;busy=true;msg('Abrindo…');
 try{
  const raw=localStorage.getItem(storage(u));if(!raw&&get('cycleConfirm')?.value!==p)throw Error('As senhas não coincidem.');
  const s=raw?un64(JSON.parse(raw).salt):crypto.getRandomValues(new Uint8Array(16)),k=await makeKey(p,s),d=raw?await open(raw,k,u):parse({format:FORMAT,entries:[],periodRecords:[]});
  if(!current(t,u))return;
  if(!raw){const encrypted=await seal(d,k,s,u);if(!current(t,u))return;localStorage.setItem(storage(u),encrypted)}
  key=k;salt=s;state=d;month=hoje().slice(0,7);editDate='';draw()
 }catch(e){if(current(t,u))msg('Não foi possível abrir o diário. Confira a senha e o armazenamento. Nenhum dado foi apagado.')}
 finally{if(current(t,u))busy=false}
}
async function persist(data){
 if(busy||!uid||!key||!state)throw Error('Diário bloqueado');
 const t=epoch,u=uid,k=key,s=salt;busy=true;
 try{const d=parse(data),encrypted=await seal(d,k,s,u);if(!current(t,u))throw Error('Conta ou tela alterada');localStorage.setItem(storage(u),encrypted);state=d;return true}finally{if(current(t,u))busy=false}
}
function editor(d){editDate=day(d)?d:hoje();draw()}
async function saveEntry(){
 if(!state||busy)return;const d=get('cycleDate')?.value;
 if(!day(d)||d>hoje()){msg('Escolha uma data válida até hoje.');return}const old=state.entries.find(x=>x.date===d);
 const record={date:d,flow:get('cycleFlow').value,start:get('cycleStart').checked,symptoms:get('cycleSymptoms').value,mood:get('cycleMood').value,note:get('cycleNote').value,source:old?.source||{}};
 if(record.start&&['sem','nao_informado'].includes(record.flow)){msg('Para marcar início, informe o sangramento registrado.');return}
 const data={...state,entries:state.entries.filter(e=>e.date!==d).concat([record])};
 try{await persist(data);editDate='';month=d.slice(0,7);draw();msg('Registro salvo neste aparelho.')}catch(e){msg('Não foi possível salvar. Os registros anteriores foram preservados.')}
}
async function importer(ev){
 const f=ev.target.files?.[0];ev.target.value='';if(!f||!state||busy)return;
 const t=epoch,u=uid;if(f.size>8*1024*1024){msg('Arquivo muito grande.');return}
 try{const d=parse(JSON.parse(await f.text()));if(!current(t,u)||!state)return;if(!confirm('Importar '+d.entries.length+' anotações e '+d.periodRecords.length+' registros de ciclo? Datas existentes não serão sobrescritas.'))return;const m=merge(state,d);await persist(m.data);if(!current(t,u))return;draw();msg('Importação concluída. '+m.kept+' datas existentes preservadas. Confirme manualmente os inícios importados.')}catch(e){if(current(t,u))msg('Não foi possível importar. Use o JSON convertido do backup; nenhum dado foi apagado.')}
}
function exportData(){if(!state||busy||!confirm('O arquivo JSON contém dados sensíveis sem criptografia. Guarde-o em local seguro. Exportar?'))return;const url=URL.createObjectURL(new Blob([JSON.stringify(state,null,2)],{type:'application/json'})),a=document.createElement('a');a.href=url;a.download='Meu-Cantinho-ciclo-'+hoje()+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}
function monthGrid(m,entries,periods){
 const [y,mo]=m.split('-').map(Number),first=new Date(Date.UTC(y,mo-1,1)).getUTCDay(),last=new Date(Date.UTC(y,mo,0)).getUTCDate(),byDay=new Map(entries.map(x=>[x.date,x])),fromBackup=new Set(periods.map(x=>x.date));
 let h='<div style="display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:4px;text-align:center;align-items:center" aria-label="Calendário do ciclo">'+['D','S','T','Q','Q','S','S'].map(x=>'<small class="mu">'+x+'</small>').join('')+'<span></span>'.repeat(first);
 for(let n=1;n<=last;n++){const d=m+'-'+String(n).padStart(2,'0'),e=byDay.get(d),mark=e?.start?'I':e&&e.flow!=='nao_informado'&&e.flow!=='sem'?'•':fromBackup.has(d)?'?':e?'·':'';
 h+='<button type="button" class="ghost" style="min-width:0;padding:6px 1px;line-height:1.2;min-height:42px;margin:0" aria-label="'+esc(fmtData(d)+(e?' · '+LABEL[e.flow]:'')+(e?.start?' · início confirmado':'')+(fromBackup.has(d)?' · registro importado':''))+'" '+(d>hoje()?'disabled':'')+' onclick="Cycle.edit(\''+d+'\')">'+n+'<small style="display:block;min-height:12px">'+mark+'</small></button>'}
 return h+'</div><p class="mu">I = início confirmado · • = sangramento registrado · ? = dado importado a conferir · · = outra anotação</p>';
}
function html(){
 const back='<button class="ghost" onclick="go(\'calendario\')">← Calendário</button>';
 if(!uid)return back+'<section class="card"><h2>Diário do ciclo</h2><p>Entre na sua conta para acessar o diário privado neste aparelho.</p><button onclick="go(\'config\')">Entrar</button></section>';
 if(!state){let exists=false;try{exists=!!localStorage.getItem(storage(uid))}catch(e){}
 return back+'<section class="card"><h2>Diário do ciclo</h2><p class="mu">Dados criptografados neste aparelho, separados do backup geral e da nuvem. A senha do diário não é a senha da conta; não há recuperação automática. Guarde sua senha.</p><label>Senha privada do diário<input id="cyclePassword" type="password" autocomplete="'+(exists?'current-password':'new-password')+'"></label>'+(!exists?'<label>Confirme a senha<input id="cycleConfirm" type="password" autocomplete="new-password"></label>':'')+'<button onclick="Cycle.unlock()">'+(exists?'Desbloquear':'Criar diário')+'</button><p id="cycleMsg" role="status" class="mu"></p></section>'}
 const currentMonth=hoje().slice(0,7),monthOptions=Array.from({length:12},(_,i)=>{const d=new Date();d.setDate(1);d.setMonth(d.getMonth()-i);return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')});let months=Array.from(new Set([currentMonth,...monthOptions,...state.entries.map(e=>e.date.slice(0,7)),...state.periodRecords.map(e=>e.date.slice(0,7))])).sort().reverse();if(!months.includes(month))month=months[0];
 const entries=state.entries.filter(e=>e.date.slice(0,7)===month),sourcePeriods=state.periodRecords.filter(e=>e.date.slice(0,7)===month),last=state.entries.find(e=>e.start);
 let h=back+'<section class="card"><h2>Diário do ciclo</h2><p class="mu">Último início confirmado: '+(last?esc(fmtData(last.date)):'nenhum')+'. Registre o que aconteceu, sem prever fertilidade ou diagnóstico.</p><div class="row"><button onclick="Cycle.edit(\''+hoje()+'\')">Registrar hoje</button><button class="ghost" onclick="Cycle.edit(\'\')">Outra data</button><button class="ghost" onclick="Cycle.lock()">Bloquear</button></div><p class="mu" id="cycleMsg" role="status"></p></section>';
 if(editDate){const e=state.entries.find(x=>x.date===editDate)||{flow:'nao_informado',start:false,symptoms:'',mood:'',note:''};
 h+='<section class="card"><h2>Registro diário</h2><label>Data<input type="date" id="cycleDate" onchange="Cycle.edit(this.value)" max="'+hoje()+'" value="'+esc(editDate)+'"></label><label>Fluxo<select id="cycleFlow">'+FLOW.map(f=>'<option value="'+f+'" '+(f===e.flow?'selected':'')+'>'+LABEL[f]+'</option>').join('')+'</select></label><label><input type="checkbox" id="cycleStart" '+(e.start?'checked':'')+'> Início da menstruação confirmado</label><label>Sintomas<input id="cycleSymptoms" maxlength="1000" value="'+esc(e.symptoms)+'" placeholder="Cólicas, dor de cabeça…"></label><label>Humor<input id="cycleMood" maxlength="500" value="'+esc(e.mood)+'"></label><label>Anotações<textarea id="cycleNote" maxlength="4000">'+esc(e.note)+'</textarea></label><div class="row"><button onclick="Cycle.save()">Salvar</button><button class="ghost" onclick="Cycle.cancel()">Cancelar</button></div></section>'}
 h+='<section class="card"><h2>Calendário e registros</h2><label>Mês<select onchange="Cycle.month(this.value)">'+months.map(m=>'<option value="'+m+'" '+(m===month?'selected':'')+'>'+m.slice(5)+'/'+m.slice(0,4)+'</option>').join('')+'</select></label>'+monthGrid(month,entries,sourcePeriods)+(entries.length?entries.map(e=>'<details><summary>'+esc(fmtData(e.date))+' · '+LABEL[e.flow]+(e.start?' · Início confirmado':'')+'</summary><p>'+esc(e.symptoms||'')+'</p><p>'+esc(e.mood||'')+'</p><p>'+esc(e.note||'')+'</p><button class="ghost" onclick="Cycle.edit(\''+e.date+'\')">Editar</button>'+(Object.keys(e.source).length?'<details><summary>Campos originais do backup</summary><p class="mu">Códigos sem interpretação automática.</p><pre style="white-space:pre-wrap;overflow-wrap:anywhere">'+esc(JSON.stringify(e.source,null,2))+'</pre></details>':'')+'</details>').join(''):'<p class="mu">Nenhum registro neste mês.</p>')+'</section>';
 if(sourcePeriods.length)h+='<section class="card"><h2>Registros de ciclo importados</h2><p class="mu">O backup usa códigos não documentados. Confira as datas e confirme o início somente se for correto.</p>'+sourcePeriods.map(e=>'<details><summary>'+esc(fmtData(e.date))+' · a confirmar</summary><button class="ghost" onclick="Cycle.edit(\''+e.date+'\')">Conferir/registrar data</button><pre style="white-space:pre-wrap;overflow-wrap:anywhere">'+esc(JSON.stringify(e.source,null,2))+'</pre></details>').join('')+'</section>';
 return h+'<section class="card"><h2>Backup privado</h2><p class="mu">Importe o JSON convertido do Meu Calendário; o arquivo original não é alterado. Total: '+state.entries.length+' registros diários e '+state.periodRecords.length+' registros de origem.</p><input id="cycleImport" type="file" accept=".json,application/json" onchange="Cycle.import(event)"><button class="ghost" onclick="Cycle.export()">Exportar meu diário</button></section>';
}
window.Cycle={view:html,auth(u){if(uid!==u){lock();uid=u;if(tab==='ciclo')draw()}},leave:lock,unlock,edit:editor,cancel(){editDate='';draw()},save:saveEntry,month(m){month=m;draw()},import:importer,export:exportData,lock(){lock();draw()}};
if(typeof module!=='undefined')module.exports={parse,merge,makeKey,seal,open,day};
window.addEventListener('pagehide',lock);
})();
