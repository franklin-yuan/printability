// Run against local HTML, a Pages artifact directory or the live site.
const assert = require('node:assert/strict');
const {chromium} = require('playwright');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const address = process.env.SITE_URL || pathToFileURL(path.resolve(__dirname, '../index.html')).href;
const captures = process.env.CAPTURE_DIR;

async function test(){
  const browser = await chromium.launch({channel:process.env.BROWSER_CHANNEL||undefined});
  try{
    const page=await browser.newPage({reducedMotion:'reduce'});
    page.setDefaultTimeout(8000);
    const problems=[];
    page.on('pageerror',e=>problems.push(e.message));
    page.on('response',response=>{if(response.status()>=400)problems.push(response.url());});
    await page.route('**/*',route=>{
      const url=new URL(route.request().url());
      if(url.origin!==new URL(address).origin) {
        problems.push('Unexpected request: '+url.origin);
        return route.abort();
      }
      return route.continue();
    });
    await page.goto(address);
    for(const width of [1360,1024,920,768,390,360,320]){
      await page.setViewportSize({width,height:850});
      await page.evaluate(()=>window.scrollTo(0,0));
      assert.equal(await page.title(),'Printability · Georgia Tech Invention Studio');
      await page.locator('.hero img').evaluate(image=>image.decode());
      await page.locator('#see-rack').click();
      await page.locator('#viewer img').evaluate(img=>img.decode());
      await page.keyboard.press('ArrowRight');
      assert.match(await page.innerText('#viewer small'),/ESP32-S3/);
      await page.keyboard.press('Escape');
      await page.locator('.hero .action').click();
      for(const [color,name] of [['Red','Heron'],['Blue','Crane']]){
        await page.getByRole('button',{name:color+' PLA'}).click();
        assert.match(await page.innerText('article:visible'),new RegExp(name));
        await page.locator('.screens img:visible').evaluate(image=>image.decode());
      }
      if(captures&&[1360,390].includes(width))
        await page.locator('#workflow').screenshot({path:path.join(captures,'story'+width+'.png')});
      for(const n of [2,3,1]){
        await page.getByLabel('Next photo').click();
        await page.locator('figure:visible img').evaluate(i=>i.decode());
        assert.ok((await page.innerText('figure:visible')).includes('0'+n));
      }
      await page.locator('figure:visible a').click();
      await page.getByLabel('Previous expanded photo').click();
      assert.match(await page.innerText('#viewer small'),/Invention Studio/);
      await page.getByLabel('Close photo').click();
      assert.equal(await page.locator('dialog:visible').count(),0);
      await page.getByLabel('Previous photo').press('ArrowLeft');
      assert.match(await page.innerText('figure:visible'),/03 \/ 03/);
      await page.getByLabel('Next photo').click();
      await page.locator('summary').click();
      assert.ok(await page.getByText('chrome://extensions').isVisible());
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);
      assert.equal(await page.evaluate(()=>[...document.links].filter(a=>a.hash&&a.origin===location.origin&&!document.getElementById(a.hash.slice(1))).length),0);
      if(captures&&[1360,390].includes(width))
        await page.locator('#setup').screenshot({path:path.join(captures,'setup'+width+'.png')});
      await page.locator('summary').click();
    }
    if(process.env.SITE_URL){
      const download=page.waitForEvent('download');
      await page.locator('a[download]').click();
      const zip=await download;
      assert.equal(zip.suggestedFilename(),'printability-extension.zip');
      assert.equal(await zip.failure(),null);
      if(captures)await zip.saveAs(path.join(captures,'served.zip'));
      await page.goto(new URL('demo/',address).href);
      await page.waitForURL(new URL('./',address).href);
      await page.locator('#workflow').waitFor();
    }
    assert.deepEqual(problems,[]);
    console.log('PASS 320–1360px, extension screenshots, gallery, setup, links'+(process.env.SITE_URL?', download, redirect':''));
  }finally{await browser.close();}
}
test().catch(error=>{console.error(error);process.exitCode=1;});
