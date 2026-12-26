/* Diário de ciclo — armazenamento criptografado independente do estado e do Firebase. */
(function(){
'use strict';
const FORMAT='cantinho-ciclo-v1',FLOW=['nao_informado','sem','escape','leve','moderado','intenso'],LABEL={nao_informado:'Não informado',sem:'Sem sangramento',escape:'Escape',leve:'Leve',moderado:'Moderado',intenso:'Intenso'};
let uid=null,key=null,salt=null,state=null,month='',busy=false,epoch=0,editDate='',section='overview',endMode='',startPreset=false;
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
function lock(){epoch++;key=null;salt=null;state=null;busy=false;editDate='';endMode='';startPreset=false;section='overview'}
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
function editor(d,preset=false){endMode='';startPreset=preset;editDate=day(d)&&d<=hoje()?d:hoje();draw();get('cycleEditor')?.scrollIntoView({block:'start'})}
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
 try{await persist(data);editDate='';startPreset=false;month=d.slice(0,7);draw();msg('Registro salvo neste aparelho.')}catch(e){msg('Não foi possível salvar. Os registros anteriores foram preservados.')}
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
function finishPeriod(data,start,end,today){
 const old=data.entries.find(e=>e.date===start&&e.start),next=data.entries.filter(e=>e.start&&e.date>start).sort((a,b)=>a.date.localeCompare(b.date))[0];
 if(!old||!day(end)||end<start||end>today||(next&&end>=next.date))throw Error('Escolha o último dia entre o início e hoje, antes do próximo ciclo.');
 return parse({...data,entries:data.entries.map(e=>e.date===start?{...e,endDate:end}:e)});
}
function openEnd(d){if(!state?.entries.some(e=>e.date===d&&e.start))return;editDate='';endMode=d;draw();get('cycleEditor')?.scrollIntoView({block:'start'})}
async function saveEnd(){if(!state||busy||!endMode)return;try{let d=finishPeriod(state,endMode,get('cycleFinish').value,hoje());await persist(d);endMode='';draw();msg('Último dia registrado. Duração atualizada.')}catch(e){msg(e.message||'Não foi possível salvar. Os dados anteriores foram preservados.')}}
const num=v=>valueText(v),days=v=>v===null?'—':num(v)+' dias';
function monthName(m){return new Date(m+'-01T12:00:00Z').toLocaleDateString('pt-BR',{month:'long',year:'numeric',timeZone:'UTC'})}
function cycleDashboard(data,today){
 const st=cycleStats(data,today),r=st.last,unconfirmed=importedDates(data,today).filter(d=>!data.entries.some(e=>e.date===d&&e.start)).length;
 const pending=unconfirmed?'<button class="cy-link" onclick="Cycle.section(\'history\')">Conferir '+unconfirmed+' datas do backup ›</button>':'';
 const metric=(title,v,sub)=>'<div class="cy-metric"><span>'+title+'</span><strong>'+v+'</strong><small>'+sub+'</small></div>';
 const remaining=st.estimate?diffDays(today,st.estimate):null,estimate=remaining===null?'Ainda sem estimativa':remaining>0?'Em '+remaining+' '+(remaining===1?'dia':'dias'):remaining===0?'Data estimada: hoje':'Data estimada já passou';
 return '<section class="cy-hero"><div class="cy-kicker">ACOMPANHAMENTO DO CICLO</div><div class="cy-hero-main"><div><h2>Meu ciclo</h2><div class="cy-big">'+(st.day===null?'—':st.day)+'<span> '+(st.day===null?'':'º dia')+'</span></div><p>'+(r?'Desde '+dateText(r.start):'Registre o primeiro início')+'</p></div><div class="cy-est"><small>Próxima menstruação</small><strong>'+estimate+'</strong>'+(st.estimate?'<span>'+dateText(st.estimate)+'</span>':'<span>Após 3 intervalos confirmados</span>')+'</div></div>'+(st.mean!==null?'<div class="cy-track"><div style="width:'+Math.min(100,Math.round(st.day/st.mean*100))+'%"></div></div><small>Dia atual em relação à média registrada · '+days(st.mean)+'</small>':'')+'</section>'+
 '<div class="cy-actions"><button onclick="Cycle.start()">Registrar início</button><button class="cy-secondary" '+(!r?'disabled':'')+' onclick="Cycle.end(\''+(r?.start||'')+'\')">'+(r?.end?'Editar fim':'Registrar fim')+'</button><button class="cy-secondary cy-wide" onclick="Cycle.edit(\''+today+'\')">Registrar hoje</button></div>'+
 '<section class="cy-panel"><h3>Seus indicadores</h3><div class="cy-metrics">'+metric('Ciclo médio',days(st.mean),st.sample?st.sample+' intervalos recentes':'A partir de 2 inícios')+metric('Menstruação média',days(st.bleedingMean),st.bleeding.length+' fins confirmados')+metric('Ciclo anterior',days(st.intervals.at(-1)??null),'Entre os últimos inícios')+metric('Variação recente',st.sample?st.min+'–'+st.max+' dias':'—','Menor e maior intervalo')+'</div></section>'+
 '<section class="cy-panel"><h3>Última menstruação</h3>'+(r?'<div class="cy-historyrow"><div><strong>'+dateText(r.start)+' – '+dateText(r.end)+'</strong><small>'+(r.end?days(r.bleeding):'Fim ainda não registrado')+'</small></div><button class="cy-link" onclick="Cycle.edit(\''+r.start+'\')">Editar</button></div>':'<p class="cy-muted">Nenhum início confirmado.</p>')+pending+'</section>'+
 trend(st)+'<p class="cy-foot">As médias usam até 6 registros recentes confirmados. Registros ausentes podem distorcer os cálculos. A previsão não confirma ovulação, fertilidade ou gravidez.</p>';
}
function trend(st){
 const rows=st.rows.filter(r=>r.length!==null).slice(0,6).reverse(),max=Math.max(1,...rows.map(r=>r.length));
 return '<section class="cy-panel"><h3>Variação dos últimos ciclos</h3>'+(rows.length?'<div class="cy-chart" aria-label="Duração dos ciclos registrados">'+rows.map(r=>'<div class="cy-bar"><span>'+r.length+'d</span><i style="height:'+Math.max(5,Math.round(r.length/max*75))+'px"></i><small>'+r.start.slice(8)+'/'+r.start.slice(5,7)+'</small></div>').join('')+'</div>':'<p class="cy-muted">O gráfico aparece quando houver dois inícios confirmados.</p>')+'</section>';
}
function cycleHistory(data,today){
 const st=cycleStats(data,today);if(!st.rows.length)return '<p class="cy-muted">Nenhum ciclo confirmado. Registre um início ou confira as datas importadas.</p>';
 return st.rows.map(r=>'<article class="cy-historyrow"><div><strong>'+dateText(r.start)+'</strong><small>'+ (r.end?'Até '+dateText(r.end):'Fim não registrado')+'</small><button class="cy-link" onclick="Cycle.edit(\''+r.start+'\')">Editar datas</button></div><div class="cy-historynumbers"><strong>'+(r.length===null?'Atual':days(r.length))+'</strong><small>Menstruação: '+days(r.bleeding)+'</small></div></article>').join('');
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
 const [y,mo]=m.split('-').map(Number),first=new Date(Date.UTC(y,mo-1,1)).getUTCDay(),last=new Date(Date.UTC(y,mo,0)).getUTCDate(),byDay=new Map(entries.map(x=>[x.date,x])),fromBackup=new Set(periods.map(x=>x.date)),st=cycleStats(state,hoje()),ranges=st.rows.filter(r=>r.end);
 let h='<div class="cy-grid" aria-label="Calendário do ciclo">'+['D','S','T','Q','Q','S','S'].map(x=>'<small>'+x+'</small>').join('')+'<span></span>'.repeat(first);
 for(let n=1;n<=last;n++){const d=m+'-'+String(n).padStart(2,'0'),e=byDay.get(d),recorded=e&&['leve','moderado','intenso','escape'].includes(e.flow),confirmed=e?.start||ranges.some(r=>d>=r.start&&d<=r.end),prediction=d===st.estimate&&!confirmed&&!recorded;
 const cls=['cy-day',confirmed?'cy-bleed':'',recorded&&!confirmed?'cy-flow':'',prediction?'cy-pred':'',fromBackup.has(d)&&!confirmed?'cy-import':'',d===hoje()?'cy-today':''].join(' ');
 h+='<button type="button" class="'+cls+'" aria-label="'+esc(fmtData(d)+(e?' · '+LABEL[e.flow]:'')+(confirmed?' · menstruação confirmada':'')+(prediction?' · estimativa':'')+(fromBackup.has(d)?' · registro importado':''))+'" '+(d>hoje()?'disabled':'')+' onclick="Cycle.edit(\''+d+'\')">'+n+'<small>'+(e?.start?'I':recorded?'•':prediction?'○':fromBackup.has(d)&&!confirmed?'?':e?'·':'&nbsp;')+'</small></button>'}
 return h+'</div><div class="cy-legend"><span><i class="cy-dot"></i> Menstruação</span><span>• Fluxo</span><span>○ Estimativa</span><span>? A conferir</span><span>· Registro</span></div>';
}
function calendarView(){
 const entries=state.entries.filter(e=>e.date.slice(0,7)===month),periods=state.periodRecords.filter(e=>e.date.slice(0,7)===month);
 return '<section class="cy-panel"><div class="cy-month"><button class="cy-secondary" aria-label="Mês anterior" onclick="Cycle.shift(-1)">‹</button><strong>'+monthName(month)+'</strong><button class="cy-secondary" aria-label="Próximo mês" onclick="Cycle.shift(1)">›</button></div><input aria-label="Escolher mês" type="month" value="'+month+'" onchange="Cycle.month(this.value)">'+monthGrid(month,entries,periods)+'</section><section class="cy-panel"><h3>Registros do mês <small>('+entries.length+')</small></h3>'+(entries.length?entries.map(e=>'<details class="cy-record"><summary>'+dateText(e.date)+' · '+LABEL[e.flow]+'</summary><p>Dor: '+(e.pain===null?'—':e.pain+'/10')+' · Energia: '+esc(e.energy||'—')+'</p><p>Sintomas: '+esc(e.symptoms||'—')+'</p><p>Humor: '+esc(e.mood||'—')+'</p><p>Cuidados: '+esc(e.medication||'—')+'</p><p>'+esc(e.note||'')+'</p><button class="cy-link" onclick="Cycle.edit(\''+e.date+'\')">Editar registro</button>'+(Object.keys(e.source).length?'<details><summary>Campos originais</summary><pre>'+esc(JSON.stringify(e.source,null,2))+'</pre></details>':'')+'</details>').join(''):'<p class="cy-muted">Toque em uma data para adicionar um registro.</p>')+'</section>'+(periods.length?'<details class="cy-panel"><summary>Dados originais do mês</summary>'+periods.map(e=>'<details><summary>'+dateText(e.date)+'</summary><pre>'+esc(JSON.stringify(e.source,null,2))+'</pre></details>').join('')+'</details>':'');
}
function historyView(){
 return '<section class="cy-panel"><h3>Histórico de ciclos e duração</h3>'+cycleHistory(state,hoje())+'</section><details class="cy-panel"><summary>Conferir histórico importado</summary>'+importedReview(state,hoje())+'</details><details class="cy-panel"><summary>Backup privado</summary><p class="cy-muted">Dados locais criptografados; o backup exportado é um JSON sem criptografia. Guarde-o em segurança.</p><p>'+state.entries.length+' registros diários · '+state.periodRecords.length+' registros de origem</p><input id="cycleImport" type="file" accept=".json,application/json" onchange="Cycle.import(event)"><button class="cy-secondary" onclick="Cycle.export()">Exportar meu diário</button></details>';
}
function html(){
 const back='<button class="ghost" onclick="go(\'calendario\')">← Calendário</button>';
 if(!uid)return back+'<section class="card"><h2>Diário do ciclo</h2><p>Entre na sua conta para acessar o diário privado neste aparelho.</p><button onclick="go(\'config\')">Entrar</button></section>';
 if(!state){let exists=false;try{exists=!!localStorage.getItem(storage(uid))}catch(e){}
 return back+'<section class="card"><h2>Diário do ciclo</h2><p class="mu">Dados criptografados neste aparelho, separados do backup geral e da nuvem. A senha do diário não é a senha da conta; não há recuperação automática. Guarde sua senha.</p><label>Senha privada do diário<input id="cyclePassword" type="password" autocomplete="'+(exists?'current-password':'new-password')+'"></label>'+(!exists?'<label>Confirme a senha<input id="cycleConfirm" type="password" autocomplete="new-password"></label>':'')+'<button onclick="Cycle.unlock()">'+(exists?'Desbloquear':'Criar diário')+'</button><p id="cycleMsg" role="status" class="mu"></p></section>'}
 let h=back+'<div class="cy-shell">'+STYLE+'<header class="cy-header"><div><small>MEU CANTINHO</small><h2>Diário do ciclo</h2></div><button class="cy-link" onclick="Cycle.lock()">Bloquear</button></header><div class="cy-tabs" role="tablist" aria-label="Seções do diário">'+[['overview','Visão geral'],['calendar','Calendário'],['history','Histórico']].map(([id,label])=>'<button role="tab" aria-selected="'+(section===id)+'" onclick="Cycle.section(\''+id+'\')">'+label+'</button>').join('')+'</div><p class="cy-status" id="cycleMsg" role="status"></p>';
 if(endMode){const e=state.entries.find(x=>x.date===endMode);h+='<section class="cy-panel" id="cycleEditor"><h3>Último dia da menstruação</h3><p>Início: '+dateText(endMode)+'</p><label>Último dia com sangramento<input type="date" id="cycleFinish" min="'+endMode+'" max="'+hoje()+'" value="'+(e.endDate||hoje())+'"></label><div class="cy-actions"><button onclick="Cycle.saveEnd()">Salvar fim</button><button class="cy-secondary" onclick="Cycle.cancel()">Cancelar</button></div></section>'}
 if(editDate){const e=state.entries.find(x=>x.date===editDate)||{flow:'nao_informado',start:false,endDate:'',pain:null,energy:'',medication:'',symptoms:'',mood:'',note:''};
 h+='<section class="cy-panel" id="cycleEditor"><h3>Registro diário</h3><label>Data<input type="date" id="cycleDate" onchange="Cycle.changeDate(this.value)" max="'+hoje()+'" value="'+esc(editDate)+'"></label><label>Fluxo<select id="cycleFlow">'+FLOW.map(f=>'<option value="'+f+'" '+(f===e.flow?'selected':'')+'>'+LABEL[f]+'</option>').join('')+'</select></label><label><input type="checkbox" id="cycleStart" '+(e.start||startPreset?'checked':'')+'> Início da menstruação confirmado</label><label>Último dia da menstruação (preencher no registro de início, se souber)<input id="cycleEnd" type="date" min="'+esc(editDate)+'" max="'+hoje()+'" value="'+esc(e.endDate||'')+'"></label><label>Dor / cólica (0 = nenhuma, 10 = máxima)<select id="cyclePain"><option value="">Não informado</option>'+Array.from({length:11},(_,n)=>'<option value="'+n+'" '+(e.pain===n?'selected':'')+'>'+n+'</option>').join('')+'</select></label><h3>Bem-estar</h3><label>Energia<input id="cycleEnergy" maxlength="100" placeholder="Normal, cansada…" value="'+esc(e.energy||'')+'"></label><label>Medicamentos ou observações sobre cuidados<input id="cycleMedication" maxlength="500" value="'+esc(e.medication||'')+'"></label><label>Sintomas<input id="cycleSymptoms" maxlength="1000" value="'+esc(e.symptoms)+'" placeholder="Cólicas, dor de cabeça…"></label>'+chips('cycleSymptoms',['Cólica','Dor de cabeça','Inchaço','Acne','Sensibilidade mamária','Cansaço'])+'<label>Humor<input id="cycleMood" maxlength="500" value="'+esc(e.mood)+'"></label>'+chips('cycleMood',['Bem','Irritada','Ansiosa','Sensível','Triste','Calma'])+'<label>Anotações<textarea id="cycleNote" maxlength="4000">'+esc(e.note)+'</textarea></label><div class="row"><button onclick="Cycle.save()">Salvar</button><button class="ghost" onclick="Cycle.cancel()">Cancelar</button></div></section>'}
 return h+(section==='calendar'?calendarView():section==='history'?historyView():cycleDashboard(state,hoje()))+'<p class="cy-foot">Diário privado · dados neste aparelho</p></div>';
}
function chips(id,values){return '<div class="cy-chips">'+values.map(v=>'<button type="button" class="cy-secondary" onclick="Cycle.chip(\''+id+'\',\''+v+'\')">'+v+'</button>').join('')+'</div>'}
const STYLE=`<style>
.cy-shell{--cy-plum:#7d3958;--cy-light:#f8eaf0;--cy-border:#e8d9e1;--cy-muted:#76646d;color:var(--texto,#30252b);max-width:720px;margin:0 auto;padding:5px 0 12px;font-size:15px}
.cy-shell *{box-sizing:border-box}.cy-shell button{margin:0;min-height:44px;padding:10px 12px;font:inherit;font-weight:650;border-radius:12px;border:1px solid var(--cy-plum);background:var(--cy-plum);color:#fff;line-height:1.25;cursor:pointer}.cy-shell button:disabled{opacity:.45;cursor:default}.cy-shell button.cy-secondary{background:var(--cartao,#fff);color:var(--cy-plum);border-color:var(--cy-border)}.cy-shell button.cy-link{background:transparent;border:0;color:var(--cy-plum);padding:4px 7px;min-height:36px;text-align:left}.cy-shell button:focus-visible{outline:2px solid #b05b82;outline-offset:2px}.cy-header{display:flex;align-items:center;justify-content:space-between;margin:8px 0 16px;gap:8px}.cy-header small,.cy-kicker{font-size:10px;letter-spacing:.13em;font-weight:700;color:var(--cy-muted)}.cy-header h2{font-size:24px;margin:3px 0}.cy-tabs{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));background:var(--cy-light);padding:4px;gap:3px;border-radius:14px;margin-bottom:14px}.cy-tabs button{background:transparent;color:#684052;border:0;font-size:13px;padding:10px 3px}.cy-tabs button[aria-selected=true]{background:#fff;color:#743351;box-shadow:0 1px 5px #4d253019}.cy-status:empty{display:none}.cy-status{color:var(--cy-plum);font-weight:600;padding:8px 0;position:sticky;top:0;z-index:2;background:var(--cartao,#fff)}.cy-hero{border-radius:20px;background:linear-gradient(135deg,#783650,#a75978);color:#fff;padding:20px;margin:0 0 12px;box-shadow:0 5px 16px #78365024}.cy-hero .cy-kicker{color:#f9dbe7}.cy-hero h2{font-size:16px;font-weight:500;margin:10px 0 0;color:#fff}.cy-hero-main{display:grid;grid-template-columns:1fr 1fr;gap:12px;align-items:center}.cy-big{font-size:50px;line-height:1.1;font-weight:750;letter-spacing:-2px}.cy-big span{font-size:16px;letter-spacing:0}.cy-hero p{font-size:12px;margin:8px 0;color:#fce5ee}.cy-est{border-left:1px solid #ffffff4a;padding-left:12px;display:grid;gap:6px}.cy-est small,.cy-est span{font-size:12px;color:#fce5ee}.cy-est strong{font-size:17px}.cy-track{height:6px;background:#ffffff38;border-radius:10px;margin:12px 0 6px;overflow:hidden}.cy-track div{height:100%;background:#ffd6e6;border-radius:10px}.cy-hero>small{font-size:11px;color:#fce5ee}.cy-actions{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin:12px 0}.cy-wide{grid-column:1/-1}.cy-panel{background:var(--cartao,#fff);border:1px solid var(--borda,#ded6db);padding:15px;border-radius:17px;margin:12px 0;overflow:hidden}.cy-panel h3{font-size:16px;line-height:1.3;margin:0 0 12px;color:inherit}.cy-panel p{overflow-wrap:anywhere}.cy-metrics{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}.cy-metric{border:1px solid var(--cy-border);padding:11px 10px;border-radius:12px;display:flex;flex-direction:column;gap:5px}.cy-metric span{font-size:12px;color:var(--cy-muted);font-weight:600}.cy-metric strong{font-size:21px;line-height:1.15;color:var(--cy-plum)}.cy-metric small,.cy-muted,.cy-foot{color:var(--cy-muted);font-size:12px;line-height:1.45}.cy-foot{margin:12px 4px}.cy-historyrow{display:flex;gap:10px;justify-content:space-between;align-items:center;padding:12px 0;border-bottom:1px solid var(--cy-border)}.cy-historyrow:last-child{border-bottom:0}.cy-historyrow small{display:block;color:var(--cy-muted);font-size:12px;margin-top:5px}.cy-historynumbers{text-align:right}.cy-historynumbers strong{color:var(--cy-plum)}.cy-chart{display:flex;gap:6px;align-items:flex-end;justify-content:space-around;padding:6px 0}.cy-bar{display:flex;flex-direction:column;align-items:center;gap:5px;flex:1;min-width:0;font-size:11px}.cy-bar i{width:68%;max-width:36px;background:#a45c7a;border-radius:6px 6px 2px 2px}.cy-bar small{font-size:10px;color:var(--cy-muted)}.cy-month{display:grid;grid-template-columns:44px 1fr 44px;align-items:center;text-align:center;gap:8px;text-transform:capitalize;margin-bottom:10px}.cy-grid{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:4px;text-align:center;margin-top:12px}.cy-grid>small{font-size:12px;color:var(--cy-muted);padding:6px 0}.cy-grid button.cy-day{background:transparent;color:inherit;border:1px solid transparent;min-width:0;padding:7px 0;min-height:46px;border-radius:10px;font-size:14px}.cy-grid .cy-day small{display:block;font-size:10px;line-height:1}.cy-grid button.cy-bleed{background:#f3d6e2;color:#702a49}.cy-grid button.cy-flow{background:#f9eaf0;color:#702a49}.cy-grid button.cy-pred{border:1px dashed #ad6d89;color:#8a4764;opacity:1}.cy-grid button.cy-import{border:1px dotted #ac8a9a}.cy-grid button.cy-today{outline:2px solid #8e4665;outline-offset:-2px}.cy-legend{display:flex;flex-wrap:wrap;gap:10px;margin-top:12px;font-size:11px;color:var(--cy-muted)}.cy-dot{display:inline-block;width:10px;height:10px;border-radius:4px;background:#df9ab7}.cy-record{padding:9px 0;border-bottom:1px solid var(--cy-border)}.cy-panel summary{font-weight:650;cursor:pointer;padding:5px 0}.cy-panel pre{white-space:pre-wrap;overflow-wrap:anywhere}.cy-panel label{display:block;margin:9px 0;font-size:13px;font-weight:600}.cy-panel input[type=checkbox]{width:auto;margin-right:6px}.cy-panel input,.cy-panel select,.cy-panel textarea{max-width:100%;font-size:16px}.cy-chips{display:flex;flex-wrap:wrap;gap:5px;margin:6px 0 14px}.cy-chips button{font-size:12px;min-height:34px;padding:6px 10px;border-radius:20px}.cy-panel#cycleEditor{scroll-margin-top:12px;border:2px solid #d3a6b9}
</style>`;
window.Cycle={view:html,auth(u){if(uid!==u){lock();uid=u;if(tab==='ciclo')draw()}},leave:lock,unlock,edit:editor,start(){editor(hoje(),true)},end:openEnd,saveEnd,changeDate(d){editor(d,startPreset)},cancel(){editDate='';endMode='';startPreset=false;draw()},save:saveEntry,section(s){if(!['overview','calendar','history'].includes(s))return;section=s;editDate='';endMode='';startPreset=false;draw()},month(m){if(/^20\d{2}-(0[1-9]|1[0-2])$/.test(m)){month=m;section='calendar';draw()}},shift(n){const d=new Date(month+'-01T12:00:00Z');d.setUTCMonth(d.getUTCMonth()+n);this.month(d.toISOString().slice(0,7))},chip(id,v){const el=get(id);if(!el)return;const list=el.value.split(',').map(x=>x.trim()).filter(Boolean);if(!list.includes(v))list.push(v);el.value=list.join(', ').slice(0,el.maxLength)},selectImported(checked){document.querySelectorAll('.cycle-confirm-date').forEach(e=>e.checked=checked)},confirmImported,import:importer,export:exportData,lock(){lock();draw()}};
if(typeof module!=='undefined')module.exports={parse,merge,makeKey,seal,open,day,cycleStats,confirmDates,importedDates,finishPeriod};
window.addEventListener('pagehide',lock);
})();
