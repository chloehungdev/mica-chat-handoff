const fs=require('fs');
const path=require('path');
const assert=require('node:assert/strict');
const {pathToFileURL}=require('url');
const {chromium}=require('playwright');
(async()=>{
 const b=await chromium.launch({executablePath:process.env.CHROME_BIN || undefined});
 try{
 const c=await b.newContext({permissions:['clipboard-read','clipboard-write']});
 const page=await c.newPage();
 await page.goto(pathToFileURL(path.resolve(__dirname,'../docs/index.html')).href);
 const url=await page.locator('#carry').getAttribute('href');
 for(const w of [320,390,768,1440]){
   await page.setViewportSize({width:w,height:800});
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
 }
 await page.locator('#carry').click();assert(await page.locator('#tip').isVisible());
 const requested=[];
 await c.route('**/*',r=>{
   requested.push(r.request().url());
   const source=r.request().url().includes('/c/');
   r.fulfill({contentType:'text/html',body:source?`<textarea disabled></textarea><div data-message-author-role="user">stale-old ${'a'.repeat(22000)}</div><div data-message-author-role="assistant">Use draft 3.</div><div data-message-author-role="user">Latest decision: use draft 4.</div><div style="display:none" data-message-author-role="assistant">private-hidden</div><a id="bookmark">Test saved bookmark</a>`:'<textarea></textarea>'})
 });
 await page.goto('https://chatgpt.com/c/synthetic-demo');
 await page.locator('#bookmark').evaluate((el,href)=>el.href=href,url);
 const child=c.waitForEvent('page');
 await page.locator('#bookmark').click();const dest=await child;await dest.waitForLoadState();
 const txt=await dest.evaluate(()=>navigator.clipboard.readText());
 assert(txt.includes('Latest decision: use draft 4.'));
 assert(txt.includes('[Earlier text omitted]'));
 assert(!txt.includes('stale-old'));assert(!txt.includes('private-hidden'));
 assert(txt.includes('attachment contents are unavailable'));
 assert.equal(dest.url(),'https://chatgpt.com/');assert.equal(await dest.locator('textarea').inputValue(),'');
 await dest.locator('textarea').focus();await dest.keyboard.press('ControlOrMeta+v');
 assert.equal(await dest.locator('textarea').inputValue(),txt);
 assert(requested.every(u=>!u.includes('?')));console.log('PASS: native clipboard, clean new tab, exact paste, disabled original composer, latest decision, truncation, hidden node exclusion, zero private URL params, four responsive widths.');
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exit(1)});
