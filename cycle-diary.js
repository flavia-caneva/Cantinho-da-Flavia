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
 for(const e of x.entries){if(!e||!day(e.date)||a.has(e.date))throw Error('Data inválida ou repetida no backup.');a.set(e.date,{date:e.date,flow:FLOW.includes(e.flow)?e.flow:'nao_informado',start:e.start===true,endDate:e.start===true&&day(e.endDate)&&e.endDate>=e.date?e.endDate:'',pain:e.pain!==null&&e.pain!==undefined&&Number.isInteger(e.pain)&&e.pain>=0&&e.pain<=10?e.pain:null,energy:field(e.energy,100),medication:field(e.medication,500),symptoms:field(e.symptoms,1000),mood:field(e.mood,500),note:field(e.note,4000),source:source(e.source)})}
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
 const start=get('cycleStart').checked,endDate=start?get('cycleEnd').value:'',painRaw=get('cyclePain').value;
 if(endDate&&(!day(endDate)||endDate<d||endDate>hoje())){msg('O último dia deve estar entre o início e hoje.');return}
 const nextStart=state.entries.filter(e=>e.start&&e.date>d).sort((a,b)=>a.date.localeCompare(b.date))[0];
 if(endDate&&nextStart&&endDate>=nextStart.date){msg('O último dia não pode coincidir com o início do ciclo seguinte.');return}
 const record={date:d,flow:get('cycleFlow').value,start,endDate,pain:painRaw===''?null:Number(painRaw),energy:get('cycleEnergy').value,medication:get('cycleMedication').value,symptoms:get('cycleSymptoms').value,mood:get('cycleMood').value,note:get('cycleNote').value,source:old?.source||{}};
 if(record.start&&record.flow==='sem'){msg('Início da menstruação não pode ser marcado como sem sangramento. Se não lembrar a intensidade, selecione Não informado.');return}
 const data={...state,entries:state.entries.filter(e=>e.date!==d).concat([record])};
 try{await persist(data);editDate='';month=d.slice(0,7);draw();msg('Registro salvo neste aparelho.')}catch(e){msg('Não foi possível salvar. Os registros anteriores foram preservados.')}
}
async function importer(ev){
 const f=ev.target.files?.[0];ev.target.value='';if(!f||!state||busy)return;
 const t=epoch,u=uid;if(f.size>8*1024*1024){msg('Arquivo muito grande.');return}
 try{const d=parse(JSON.parse(await f.text()));if(!current(t,u)||!state)return;if(!confirm('Importar '+d.entries.length+' anotações e '+d.periodRecords.length+' registros de ciclo? Datas existentes não serão sobrescritas.'))return;const m=merge(state,d);await persist(m.data);if(!current(t,u))return;draw();msg('Importação concluída. '+m.kept+' datas existentes preservadas. Confirme manualmente os inícios importados.')}catch(e){if(current(t,u))msg('Não foi possível importar. Use o JSON convertido do backup; nenhum dado foi apagado.')}
}
function exportData(){if(!state||busy||!confirm('O arquivo JSON contém dados sensíveis sem criptografia. Guarde-o em local seguro. Exportar?'))return;const url=URL.createObjectURL(new Blob([JSON.stringify(state,null,2)],{type:'application/json'})),a=document.createElement('a');a.href=url;a.download='Meu-Cantinho-ciclo-'+hoje()+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}
const diffDays=(a,b)=>Math.round((Date.parse(b+'T00:00:00Z')-Date.parse(a+'T00:00:00Z'))/86400000);
const addDays=(d,n)=>new Date(Date.parse(d+'T00:00:00Z')+n*86400000).toISOString().slice(0,10);
const average=v=>v.length?Math.round(v.reduce((a,b)=>a+b,0)/v.length*10)/10:null;
function cycleStats(data,today){
 const starts=data.entries.filter(e=>e.start&&day(e.date)&&e.date<=today).slice().sort((a,b)=>a.date.localeCompare(b.date)),rows=starts.map((e,i)=>{
 const next=starts[i+1]?.date||'',end=day(e.endDate)&&e.endDate>=e.date&&e.endDate<=today&&(!next||e.endDate<next)?e.endDate:'';
 return {start:e.date,end,next,length:next?diffDays(e.date,next):null,bleeding:end?diffDays(e.date,end)+1:null}
 });
 const intervals=rows.filter(r=>r.length>0).map(r=>r.length),bleeding=rows.filter(r=>r.bleeding!==null).map(r=>r.bleeding),recent=intervals.slice(-6),last=rows.at(-1)||null,est=recent.length>=3&&last?addDays(last.start,Math.round(average(recent))):'';
 return {rows:rows.reverse(),last,intervals,bleeding,mean:average(recent),min:recent.length?Math.min(...recent):null,max:recent.length?Math.max(...recent):null,bleedingMean:average(bleeding.slice(-6)),day:last?diffDays(last.start,today)+1:null,estimate:est,sample:recent.length}
}
function importedDates(data,today){
 return [...new Set(data.periodRecords.map(e=>e.date).filter(d=>day(d)&&d<=today))].sort()
}
function confirmDates(data,dates,today){
 const candidates=new Set(importedDates(data,today)),map=new Map(data.entries.map(e=>[e.date,e]));let count=0,conflicts=0;
 for(const d of new Set(dates)){if(!candidates.has(d))continue;const old=map.get(d);if(old?.start)continue;if(old?.flow==='sem'){conflicts++;continue}map.set(d,{...(old||{date:d,flow:'nao_informado',source:{}}),start:true});count++}
 return {data:parse({...data,entries:[...map.values()]}),count,conflicts}
}
function dateText(d){return d?esc(fmtData(d)):'—'}
function valueText(v){return v===null?'—':String(v).replace('.',',')}
function cycleDashboard(data,today){
 const st=cycleStats(data,today),last=st.last,metric=(label,v,sub='')=>'<div style="padding:12px;border-radius:12px;border:1px solid var(--line,#ddd);min-width:0"><small class="mu">'+label+'</small><div style="font-size:1.45rem;font-weight:700;margin:4px 0">'+v+'</div>'+(sub?'<small class="mu">'+sub+'</small>':'')+'</div>';
 let h='<section class="card"><h2>Meu ciclo</h2><div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px">'+metric('Ciclo médio',valueText(st.mean)+(st.mean===null?'':' dias'),st.sample?st.sample+' intervalos recentes':'Confirme 2 inícios')+metric('Menstruação média',valueText(st.bleedingMean)+(st.bleedingMean===null?'':' dias'),'Até 6 com fim confirmado')+metric('Dia do ciclo',st.day===null?'—':st.day,'Desde o último início')+metric('Ciclo anterior',valueText(st.intervals.at(-1)??null)+(st.intervals.length?' dias':''),'Entre inícios registrados')+'</div>';
 if(last)h+='<p><b>Última menstruação:</b> '+dateText(last.start)+' – '+dateText(last.end)+(last.end?' · '+last.bleeding+' dias':' · fim não informado')+'</p><button class="ghost" onclick="Cycle.edit(\''+last.start+'\')">Editar início / fim</button>';
 if(st.sample)h+='<p class="mu">Menor e maior intervalo recente: '+st.min+' – '+st.max+' dias. A média usa até 6 intervalos entre inícios confirmados; registros ausentes podem alterar o resultado.</p>';
 if(st.estimate)h+='<div style="border:1px dashed var(--line,#aaa);padding:10px;border-radius:10px"><b>Próximo início estimado: '+dateText(st.estimate)+'</b><p class="mu">Estimativa pelo histórico, não confirma ovulação, fertilidade ou gravidez.'+(st.estimate<today?' A data estimada já passou; confira se houve um novo início.':'')+'</p></div>';
 else h+='<p class="mu">A estimativa de próximo início aparece após 3 intervalos confirmados.</p>';
 return h+'</section>'
}
function cycleHistory(data,today){
 const st=cycleStats(data,today);if(!st.rows.length)return '<p class="mu">Confirme as datas do seu histórico para calcular os ciclos.</p>';
 return '<p class="mu">Ciclo: intervalo de um início ao próximo. Menstruação: do início ao último dia de sangramento confirmado (inclusive).</p>'+st.rows.map(r=>'<details><summary>'+dateText(r.start)+' · '+(r.length===null?'ciclo atual':r.length+' dias de ciclo')+'</summary><p>Último dia do sangramento: '+dateText(r.end)+(r.bleeding===null?'':' · '+r.bleeding+' dias')+'</p><p>Próximo início: '+dateText(r.next)+'</p><button class="ghost" onclick="Cycle.edit(\''+r.start+'\')">Editar início e fim</button></details>').join('')
}
function importedReview(data,today){
 const confirmed=new Set(data.entries.filter(e=>e.start).map(e=>e.date)),dates=importedDates(data,today),pending=dates.filter(d=>!confirmed.has(d));if(!dates.length)return '<p class="mu">Nenhum registro de ciclo importado.</p>';
 const intervals=dates.slice(1).map((d,i)=>diffDays(dates[i],d));let h='<p>'+dates.length+' datas do backup · '+(dates.length-pending.length)+' confirmadas</p>';
 if(intervals.length)h+='<p class="mu">Espaçamento médio entre as datas importadas: '+valueText(average(intervals))+' dias (a conferir; não é ainda uma média de ciclo).</p>';
 if(!pending.length)return h+'<p>Todas as datas de origem foram conferidas e marcadas como início.</p>';
 h+='<p>Selecione somente as datas que você reconhece como início da menstruação. O código de duração da origem não é interpretado automaticamente.</p><button class="ghost" onclick="Cycle.selectImported(true)">Selecionar todas</button><button class="ghost" onclick="Cycle.selectImported(false)">Desmarcar todas</button><div style="max-height:320px;overflow:auto">'+pending.slice().reverse().map(d=>{const r=data.periodRecords.find(e=>e.date===d);return '<label style="display:flex;gap:8px;align-items:center;padding:8px 0"><input type="checkbox" class="cycle-confirm-date" value="'+d+'" style="width:auto;margin:0"><span>'+dateText(d)+'<small class="mu" style="display:block">Origem: ciclo '+esc(String(r?.source?.cycle??'—'))+' · período '+esc(String(r?.source?.period??'—'))+'</small></span></label>'}).join('')+'</div><button onclick="Cycle.confirmImported()">Confirmar inícios selecionados</button>';
 return h
}
async function confirmImported(){
 if(!state||busy)return;const dates=Array.from(document.querySelectorAll('.cycle-confirm-date:checked')).map(x=>x.value);
 if(!dates.length){msg('Selecione as datas que você conferiu.');return}if(!confirm('Confirma que estas '+dates.length+' datas são inícios reais de menstruação?'))return;
 const m=confirmDates(state,dates,hoje());try{await persist(m.data);draw();msg(m.count+' inícios confirmados. '+(m.conflicts?m.conflicts+' registros sem sangramento não foram alterados.':'Se souber o fim, edite cada início.'))}catch(e){msg('Não foi possível salvar. Os dados anteriores foram preservados.')}
}
function monthGrid(m,entries,periods){
 const [y,mo]=m.split('-').map(Number),first=new Date(Date.UTC(y,mo-1,1)).getUTCDay(),last=new Date(Date.UTC(y,mo,0)).getUTCDate(),byDay=new Map(entries.map(x=>[x.date,x])),fromBackup=new Set(periods.map(x=>x.date)),confirmedRanges=state?cycleStats(state,hoje()).rows.filter(r=>r.end):[];
 let h='<div style="display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:4px;text-align:center;align-items:center" aria-label="Calendário do ciclo">'+['D','S','T','Q','Q','S','S'].map(x=>'<small class="mu">'+x+'</small>').join('')+'<span></span>'.repeat(first);
 for(let n=1;n<=last;n++){const d=m+'-'+String(n).padStart(2,'0'),e=byDay.get(d),mark=e?.start?'I':e&&e.flow!=='nao_informado'&&e.flow!=='sem'?'•':fromBackup.has(d)?'?':e?'·':'',confirmed=confirmedRanges.some(r=>d>=r.start&&d<=r.end);
 h+='<button type="button" class="ghost" style="min-width:0;padding:6px 1px;line-height:1.2;min-height:42px;margin:0;'+(e?.start||confirmed?'background:#f3ced7;color:#571b32;border-color:#cf8299':mark==='?'?'border-style:dashed':'')+'" aria-label="'+esc(fmtData(d)+(e?' · '+LABEL[e.flow]:'')+(e?.start?' · início confirmado':'')+(confirmed?' · menstruação confirmada':'')+(fromBackup.has(d)?' · registro importado':''))+'" '+(d>hoje()?'disabled':'')+' onclick="Cycle.edit(\''+d+'\')">'+n+'<small style="display:block;min-height:12px">'+mark+'</small></button>'}
 return h+'</div><p class="mu">Rosa = menstruação confirmada · I = início · • = fluxo registrado · ? = origem a conferir · · = outra anotação</p>';
}
function html(){
 const back='<button class="ghost" onclick="go(\'calendario\')">← Calendário</button>';
 if(!uid)return back+'<section class="card"><h2>Diário do ciclo</h2><p>Entre na sua conta para acessar o diário privado neste aparelho.</p><button onclick="go(\'config\')">Entrar</button></section>';
 if(!state){let exists=false;try{exists=!!localStorage.getItem(storage(uid))}catch(e){}
 return back+'<section class="card"><h2>Diário do ciclo</h2><p class="mu">Dados criptografados neste aparelho, separados do backup geral e da nuvem. A senha do diário não é a senha da conta; não há recuperação automática. Guarde sua senha.</p><label>Senha privada do diário<input id="cyclePassword" type="password" autocomplete="'+(exists?'current-password':'new-password')+'"></label>'+(!exists?'<label>Confirme a senha<input id="cycleConfirm" type="password" autocomplete="new-password"></label>':'')+'<button onclick="Cycle.unlock()">'+(exists?'Desbloquear':'Criar diário')+'</button><p id="cycleMsg" role="status" class="mu"></p></section>'}
 const currentMonth=hoje().slice(0,7),monthOptions=Array.from({length:12},(_,i)=>{const d=new Date();d.setDate(1);d.setMonth(d.getMonth()-i);return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')});let months=Array.from(new Set([currentMonth,...monthOptions,...state.entries.map(e=>e.date.slice(0,7)),...state.periodRecords.map(e=>e.date.slice(0,7))])).sort().reverse();if(!months.includes(month))month=months[0];
 const entries=state.entries.filter(e=>e.date.slice(0,7)===month),sourcePeriods=state.periodRecords.filter(e=>e.date.slice(0,7)===month);
 let h=back+'<section class="card"><h2>Diário do ciclo</h2><p class="mu">Acompanhe seus ciclos e registros pessoais.</p><div class="row"><button onclick="Cycle.edit(\''+hoje()+'\')">Registrar hoje</button><button class="ghost" onclick="Cycle.edit(\'\')">Outra data</button><button class="ghost" onclick="Cycle.lock()">Bloquear</button></div><p class="mu" id="cycleMsg" role="status"></p></section>'+cycleDashboard(state,hoje());
 if(editDate){const e=state.entries.find(x=>x.date===editDate)||{flow:'nao_informado',start:false,endDate:'',pain:null,energy:'',medication:'',symptoms:'',mood:'',note:''};
 h+='<section class="card"><h2>Registro diário</h2><label>Data<input type="date" id="cycleDate" onchange="Cycle.edit(this.value)" max="'+hoje()+'" value="'+esc(editDate)+'"></label><label>Fluxo<select id="cycleFlow">'+FLOW.map(f=>'<option value="'+f+'" '+(f===e.flow?'selected':'')+'>'+LABEL[f]+'</option>').join('')+'</select></label><label><input type="checkbox" id="cycleStart" '+(e.start?'checked':'')+'> Início da menstruação confirmado</label><label>Último dia da menstruação (preencher no registro de início, se souber)<input id="cycleEnd" type="date" min="'+esc(editDate)+'" max="'+hoje()+'" value="'+esc(e.endDate||'')+'"></label><label>Dor / cólica (0 = nenhuma, 10 = máxima)<select id="cyclePain"><option value="">Não informado</option>'+Array.from({length:11},(_,n)=>'<option value="'+n+'" '+(e.pain===n?'selected':'')+'>'+n+'</option>').join('')+'</select></label><label>Energia<input id="cycleEnergy" maxlength="100" placeholder="Normal, cansada…" value="'+esc(e.energy||'')+'"></label><label>Medicamentos ou observações sobre cuidados<input id="cycleMedication" maxlength="500" value="'+esc(e.medication||'')+'"></label><label>Sintomas<input id="cycleSymptoms" maxlength="1000" value="'+esc(e.symptoms)+'" placeholder="Cólicas, dor de cabeça…"></label><label>Humor<input id="cycleMood" maxlength="500" value="'+esc(e.mood)+'"></label><label>Anotações<textarea id="cycleNote" maxlength="4000">'+esc(e.note)+'</textarea></label><div class="row"><button onclick="Cycle.save()">Salvar</button><button class="ghost" onclick="Cycle.cancel()">Cancelar</button></div></section>'}
 h+='<section class="card"><h2>Calendário</h2><label>Mês<select onchange="Cycle.month(this.value)">'+months.map(m=>'<option value="'+m+'" '+(m===month?'selected':'')+'>'+m.slice(5)+'/'+m.slice(0,4)+'</option>').join('')+'</select></label>'+monthGrid(month,entries,sourcePeriods)+'</section><details class="card"><summary>Registros do mês · '+entries.length+'</summary><p class="mu">'+entries.filter(e=>['leve','moderado','intenso'].includes(e.flow)).length+' dias com fluxo registrado · '+entries.filter(e=>e.pain!==null&&e.pain>0).length+' com dor registrada</p>'+(entries.length?entries.map(e=>'<details><summary>'+esc(fmtData(e.date))+' · '+LABEL[e.flow]+(e.start?' · Início confirmado':'')+'</summary><p>Dor: '+(e.pain===null?'não informada':e.pain+'/10')+'</p><p>Sintomas: '+esc(e.symptoms||'—')+'</p><p>Humor: '+esc(e.mood||'—')+'</p><p>Energia: '+esc(e.energy||'—')+'</p><p>Cuidados: '+esc(e.medication||'—')+'</p><p>'+esc(e.note||'')+'</p><button class="ghost" onclick="Cycle.edit(\''+e.date+'\')">Editar</button>'+(Object.keys(e.source).length?'<details><summary>Campos originais do backup</summary><p class="mu">Códigos sem interpretação automática.</p><pre style="white-space:pre-wrap;overflow-wrap:anywhere">'+esc(JSON.stringify(e.source,null,2))+'</pre></details>':'')+'</details>').join(''):'<p class="mu">Nenhum registro neste mês.</p>')+'</details>';
 h+='<details class="card"><summary>Histórico de ciclos e duração</summary>'+cycleHistory(state,hoje())+'</details>';
 h+='<details class="card" '+(state.periodRecords.length&&!state.entries.some(e=>e.start)?'open':'')+'><summary>Conferir histórico importado</summary>'+importedReview(state,hoje())+'</details>';
 if(sourcePeriods.length)h+='<details class="card"><summary>Dados originais do mês</summary><p class="mu">O backup usa códigos não documentados. Confira as datas e confirme o início somente se for correto.</p>'+sourcePeriods.map(e=>'<details><summary>'+esc(fmtData(e.date))+' · a confirmar</summary><button class="ghost" onclick="Cycle.edit(\''+e.date+'\')">Conferir/registrar data</button><pre style="white-space:pre-wrap;overflow-wrap:anywhere">'+esc(JSON.stringify(e.source,null,2))+'</pre></details>').join('')+'</details>';
 return h+'<details class="card"><summary>Backup privado</summary><p class="mu">Importe o JSON convertido do Meu Calendário; o arquivo original não é alterado. Total: '+state.entries.length+' registros diários e '+state.periodRecords.length+' registros de origem.</p><input id="cycleImport" type="file" accept=".json,application/json" onchange="Cycle.import(event)"><button class="ghost" onclick="Cycle.export()">Exportar meu diário</button></details>';
}
window.Cycle={view:html,auth(u){if(uid!==u){lock();uid=u;if(tab==='ciclo')draw()}},leave:lock,unlock,edit:editor,cancel(){editDate='';draw()},save:saveEntry,month(m){month=m;draw()},selectImported(checked){document.querySelectorAll('.cycle-confirm-date').forEach(e=>e.checked=checked)},confirmImported,import:importer,export:exportData,lock(){lock();draw()}};
if(typeof module!=='undefined')module.exports={parse,merge,makeKey,seal,open,day,cycleStats,confirmDates,importedDates};
window.addEventListener('pagehide',lock);
})();
