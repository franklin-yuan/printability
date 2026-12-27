const {chromium}=require('playwright');
const path=require('node:path');
const assert=require('node:assert/strict');
(async()=>{
 const folder=path.resolve(process.argv[2]||'extension');
 const browser=await chromium.launchPersistentContext('',{
   channel:process.env.BROWSER_CHANNEL||undefined,headless:true,
   args:['--disable-extensions-except='+folder,'--load-extension='+folder]
 });
 try{
 await browser.route(/^https?:/,r=>r.abort());
 let worker=browser.serviceWorkers()[0]||await browser.waitForEvent('serviceworker',{timeout:8000});
 console.log(worker.url());
 const extension=new URL(worker.url()).host;
 const p=await browser.newPage();
 p.setDefaultTimeout(4500);
 const failures=[];
 p.on('pageerror',e=>failures.push(e.message));
 for(const file of ['popup','options','voice','microphone']){
 await p.goto('chrome-extension://'+extension+'/'+file+'.html');
 await p.waitForSelector('h1');
 console.log(file,await p.innerText('h1'));
 if(file==='popup'){
 await p.waitForFunction(()=>document.getElementById('status').textContent.includes('sign in'));
 assert.equal(await p.isDisabled('#voice'),true);
 }
 if(file==='options')assert.equal(await p.textContent('#extension-id'),extension);
 if(file==='voice')assert.ok(await p.isVisible('#cost'));
 }
 // Never sign in or load remote scripts. Use the real extension on a local HTML fixture.
 const dashboard=await browser.newPage();
 dashboard.setDefaultTimeout(6000);
 await dashboard.route('https://cloud.3dprinteros.com/**',route=>route.fulfill({
   contentType:'text/html; charset=utf-8',
   body:'<!doctype html><section><div class="printers-table__item" id="printer-item-3"><span class="printer-details-title">Crane</span><span class="printer-badge">Idle</span></div></section>'
 }));
 await dashboard.goto('https://cloud.3dprinteros.com/#/printers');
 await dashboard.getByText('Available now',{exact:true}).waitFor();
 await p.goto('chrome-extension://'+extension+'/popup.html');
 await p.waitForFunction(()=>!document.getElementById('voice').disabled);
 assert.match(await p.innerText('#status'),/1 of 1/);
 const panel=dashboard.locator('#farm-lights-panel');
 await panel.getByText('Settings',{exact:true}).click();
 await panel.locator('summary').click();
 await panel.getByRole('checkbox',{name:'Crane is out of service'}).check();
 await panel.getByText('Find a printer',{exact:true}).click();
 await panel.getByText('No match',{exact:true}).waitFor();
 await dashboard.reload();
 await panel.getByText('No match',{exact:true}).waitFor();
 assert.deepEqual(failures,[]);
 console.log('PASS extension registered and screens loaded');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
