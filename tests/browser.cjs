// Desktop integration checks. Playwright routes every request to local files or a mock.
const assert=require('node:assert/strict');
const path=require('node:path');
const {chromium}=require('playwright');
const root=path.resolve(__dirname,'..');
const manifest=require('../extension/manifest.json');
const project='https://printability.test';
const fixture=[
  ['Crane','Idle','PLA','rgb(45,100,245)','mount.3mf'],
  ['Heron','Printing','PLA','red','clip.3mf'],
  ['Osprey','Idle','PETG','black','base.3mf'],
  ['Falcon','Paused','PLA','green','part.3mf'],
  ['Raven','Finished','PLA','white','tab.3mf']
].map(([name,state,material,color,file],i)=>`<section>
 <div class="printers-table__item" id="printer-item-${i+1}">
 <div class="printer-details-title">${name}</div><div class="printer-badge">${state}</div>
 <div class="filament-properties-parent"><div class="filament-properties"><span class="filament-color" style="background-color:${color}"></span><span class="filament-extra">${material}</span></div></div></div>
 <table><tbody class="${i===1?'collapse-jobs--in-progress':''}"><tr id="printers-job__row_${i+1}"><td><button class="file-details-title" onclick="window.opened=this.textContent">${file}</button></td><td class="print-time">1:12h</td><td class="job-status" aria-label="${i===1?'In progress':'Stored'}"></td></tr></tbody></table>
 </section>`).join('');

async function main(){
  const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||undefined});
  try{
    const page=await browser.newPage({deviceScaleFactor:2,viewport:{width:1000,height:880}});
    const errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    page.setDefaultTimeout(3500);
    await page.route('**/*',route=>{
      const url=new URL(route.request().url());
      if(url.origin!==project)return route.abort();
      if(url.pathname==='/fixture')return route.fulfill({contentType:'text/html; charset=utf-8',body:'<!doctype html>'+fixture});
      if(url.pathname==='/favicon.ico')return route.fulfill({status:204});
      return route.fulfill({path:path.join(root,url.pathname)});
    });
    await page.addInitScript(()=>{
      window.saved={printers:{Crane:{broken:false,light:1}},hardwareEnabled:true,collectionMinutes:5};
      window.calls=[];
      window.chrome=window.chrome||{};
      window.chrome.runtime={
        id:'a'.repeat(32),
        onMessage:{addListener(fn){window.receive=fn;}},
        sendMessage:async message=>{
          if(message.type==='get-settings')return {value:window.saved};
          if(message.type==='save-settings')window.saved=message.value;
          if(message.type==='test-connection')return {ok:message.token==='b'.repeat(32)};
          if(message.type==='hardware'){
            window.calls.push(message.payload.lights);
            return {ok:true,hardware:{connected:true,maxLights:6,modules:[{id:1,online:true},{id:6,online:true,broken:!!window.down}]}};
          }
          return {ok:true};
        }
      };
      chrome.storage={local:{get:async()=>({}),set:async value=>{window.pair=value;}}};
      chrome.tabs={query:async()=>[]};
    });
    const click=(name)=>page.getByRole('button',{name,exact:true}).click();
    const shot=async (locator,name)=>{
      if(process.env.CAPTURE_DIR)await locator.screenshot({path:path.join(process.env.CAPTURE_DIR,name+'.png')});
    };
    await page.goto(project+'/fixture#/printers');
    for(const file of manifest.content_scripts[0].js)await page.addScriptTag({url:project+'/extension/'+file});
    const panel=page.locator('#farm-lights-panel .panel');
    const result=panel.locator('.result');
    await result.waitFor();
    assert.equal(await page.locator('.printers-table__item:visible').count(),5);
    const choose=async (name,value)=>panel.getByLabel(name,{exact:true}).selectOption(value);
    await choose('Material','PLA');
    await choose('Color','Blue');
    assert.match(await result.innerText(),/Crane/);
    assert.match(await panel.innerText(),/2 of 5/);
    await shot(panel,'finder');
    await choose('Color','Red');
    assert.match(await result.innerText(),/No known wait/);
    await page.evaluate(()=>{
      const modal=document.createElement('dialog');
      modal.id='job-details-modal';
      modal.innerHTML='<div>Job Details</div><div>Heron</div><div>clip.3mf</div><div>Time left: 0:23h</div><div>[12:00 10/14/2026] The printer status changed: from heating to printing.</div><button>Pause</button>';
      document.body.append(modal);modal.show();
    });
    await page.getByText('~28 min wait').waitFor();
    await shot(panel,'wait');
    await page.evaluate(()=>document.querySelector('dialog').remove());
    await choose('Color','Black');
    assert.match(await result.innerText(),/No match/);
    await choose('Material','PETG');
    assert.match(await result.innerText(),/Osprey/);
    await click('Clear filters');
    await click('Matching');
    await shot(panel,'matches');
    await click('Find a printer');
    await click('Show printer and flash light 1');
    assert.equal(await page.locator('[data-printability-selected]').innerText().then(s=>s.includes('Crane')),true);
    assert.equal(await page.evaluate(()=>window.calls.at(-1)[0].flash),1);
    const before=await page.evaluate(()=>window.calls.length);
    await page.waitForTimeout(200);
    assert.ok(await page.evaluate(()=>window.calls.length)<=before+1);
    await click('Open');
    await click('Clear');
    assert.equal(await page.locator('[data-printability-selected]').count(),0);
    await click('Browse files');
    const search=page.getByRole('searchbox');
    await search.fill('clip');
    assert.equal(await page.locator('.file-grid article').count(),1);
    await click('Details for clip.3mf on Heron');
    assert.equal(await page.evaluate(()=>window.opened),'clip.3mf');
    await click('Open');
    await click('Clear');
    await click('Settings');
    await choose('Printer for light 6','Crane');
    assert.equal(await panel.getByLabel('Printer for light 1').inputValue(),'');
    await page.evaluate(()=>window.down=true);
    await click('Find a printer');
    await result.getByText('Osprey').waitFor();
    await page.setViewportSize({width:320,height:550});
    assert.equal(await panel.evaluate(n=>n.scrollWidth<=n.clientWidth),true);
    await click('Browse files');
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('dialog:visible').count(),0);
    await page.evaluate(()=>location.hash='#/login');
    await panel.waitFor({state:'hidden'});
    const calls=await page.evaluate(()=>window.calls.length);
    await page.waitForTimeout(2100);
    assert.equal(await page.evaluate(()=>window.calls.length),calls);
    await page.goto(project+'/extension/popup.html');
    assert.match(await page.innerText('#status'),/sign in/);
    assert.ok(await page.isDisabled('#voice'));
    await page.goto(project+'/extension/options.html');
    await page.fill('#token','a'.repeat(32));
    await click('Test and save connection');
    assert.equal(await page.evaluate(()=>window.pair),undefined);
    await page.fill('#token','b'.repeat(32));
    await click('Test and save connection');
    assert.equal(await page.evaluate(()=>window.pair.printyConnection.token),'b'.repeat(32));
    assert.deepEqual(errors,[]);
    console.log('PASS Native dashboard, panel, file lookup, six lights, switch, popup and setup');
  }finally{await browser.close();}
}
main().catch(error=>{console.error(error);process.exitCode=1;});
