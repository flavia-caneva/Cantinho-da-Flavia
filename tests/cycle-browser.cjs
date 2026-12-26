const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs'),http=require('node:http'),path=require('node:path');
(async()=>{
 const root=path.resolve(__dirname,'..');const server=http.createServer((req,res)=>{const p=req.url==='/'?'index.html':new URL(req.url,'http://localhost').pathname.slice(1),f=path.resolve(root,p);if(!f.startsWith(root+path.sep)||!fs.existsSync(f)||!fs.statSync(f).isFile()){res.writeHead(404);res.end();return}res.setHeader('content-type',p.endsWith('.js')?'text/javascript':p.endsWith('.html')?'text/html; charset=utf-8':'application/octet-stream');res.end(fs.readFileSync(f))});await new Promise(r=>server.listen(0,'127.0.0.1',r));const url='http://127.0.0.1:'+server.address().port;let browser;
 try{
  browser=await chromium.launch({headless:true,args:['--no-sandbox']});const c=await browser.newContext({viewport:{width:393,height:873},serviceWorkers:'block'});
  await c.route('**/*',async r=>r.request().url().startsWith(url)?r.continue():r.abort());const p=await c.newPage();p.on('dialog',d=>d.accept());
  await p.goto(url);await p.evaluate(()=>go('calendario'));await p.getByRole('button',{name:'Diário do ciclo',exact:true}).click();await p.getByText('Entre na sua conta para acessar o diário privado neste aparelho.').waitFor();
  await p.evaluate(()=>Cycle.auth('fake-alice'));await p.locator('#cyclePassword').fill('example-only');await p.locator('#cycleConfirm').fill('example-only');await p.getByRole('button',{name:'Criar diário'}).click();await p.getByRole('button',{name:'Registrar hoje'}).waitFor();
  await p.getByRole('heading',{name:'Meu ciclo',exact:true}).waitFor();
  await p.getByRole('button',{name:'Registrar hoje'}).click();await p.locator('#cycleFlow').selectOption('leve');await p.locator('#cycleStart').check();await p.locator('#cyclePain').selectOption('4');await p.locator('#cycleNote').fill('DADO FICTICIO');await p.getByRole('button',{name:'Salvar',exact:true}).click();await p.getByText('Registro salvo neste aparelho.').waitFor();assert.equal(await p.evaluate(()=>localStorage.getItem('cantinho-ciclo-privado-v1:fake-alice').includes('DADO FICTICIO')),false);
  await p.getByRole('button',{name:'Registrar fim',exact:true}).click();await p.getByRole('button',{name:'Salvar fim'}).click();await p.getByText('Último dia registrado. Duração atualizada.').waitFor();
  await p.getByRole('tab',{name:'Calendário'}).click();await p.getByRole('button',{name:'Mês anterior'}).click();await p.getByRole('button',{name:'Próximo mês'}).click();assert.equal(await p.locator('.cy-today').count(),1);
  await p.getByRole('tab',{name:'Visão geral'}).click();assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),true);
  await p.evaluate(()=>Cycle.auth('fake-bob'));await p.locator('#cycleConfirm').waitFor();assert.equal(await p.getByText('DADO FICTICIO').count(),0);
  await p.evaluate(()=>Cycle.auth('fake-alice'));await p.locator('#cyclePassword').fill('example-only');await p.getByRole('button',{name:'Desbloquear'}).click();await p.getByRole('button',{name:'Registrar hoje'}).waitFor();
  const data={format:'cantinho-ciclo-v1',entries:[{date:'2025-01-02',note:'Registro fictício, importado',flow:'nao_informado'}],periodRecords:[{date:'2025-01-01',source:{period:-2}}]};
  await p.getByRole('tab',{name:'Histórico'}).click();await p.getByText('Backup privado',{exact:true}).click();await p.locator('#cycleImport').setInputFiles({name:'fake.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(data))});await p.getByText(/Importação concluída/).waitFor();
  await p.getByText('Conferir histórico importado',{exact:true}).click();await p.locator('.cycle-confirm-date').first().check();await p.getByRole('button',{name:'Confirmar inícios selecionados'}).click();await p.getByText(/1 inícios confirmados/).waitFor();
  await p.getByRole('heading',{name:'Histórico de ciclos e duração'}).waitFor();assert.equal(await p.locator('.cy-historyrow').count(),2);assert.equal(await p.evaluate(()=>localStorage.getItem('cantinho-ciclo-privado-v1:fake-alice').includes('Registro fictício')),false);
  await p.evaluate(()=>go('calendario'));await p.getByRole('button',{name:'Diário do ciclo',exact:true}).click();await p.locator('#cyclePassword').waitFor();
  console.log('PASS: diário móvel, conta isolada, importação, criptografia e bloqueio ao sair.');
 }finally{if(browser)await browser.close();server.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
