const {chromium}=require('playwright');
const fs=require('fs'),assert=require('node:assert/strict');
const bg=fs.readFileSync(require('node:path').join(__dirname,'../extension/composer.js'),'utf8');
const code=bg;
(async()=>{
 const b=await chromium.launch({executablePath:process.env.CHROME_BIN || undefined});
 try{
  const p=await b.newPage();await p.route('https://chatgpt.com/**',r=>r.fulfill({body:'<html></html>',contentType:'text/html'}));await p.goto('https://chatgpt.com/');
  await p.addScriptTag({content:code});
  const run=()=>p.evaluate(()=>prepareDraft('source notes',{base64:'dGVzdA=='}));
  await p.evaluate(()=>{document.body.innerHTML='<button aria-pressed="true">Work</button><button aria-pressed="false">Chat</button><textarea aria-label="Work with ChatGPT"></textarea>';document.querySelectorAll('button')[1].onclick=()=>{document.body.innerHTML='<button aria-pressed="true">Chat</button><div role="textbox" contenteditable="true" aria-label="Ask ChatGPT"></div><span></span>';document.querySelector('[role=textbox]').onpaste=e=>{e.preventDefault();document.querySelector('span').textContent=Array.from(e.clipboardData.files,f=>f.name).join(' ');window.pasted=e.clipboardData.files.length}};});
  assert.equal((await run()).ok,true);assert.equal(await p.evaluate(()=>window.pasted),2);
  await p.evaluate(()=>{document.body.innerHTML='<textarea aria-label="Ask ChatGPT"></textarea><span></span>';document.querySelector('textarea').ondrop=e=>{e.preventDefault();document.querySelector('span').textContent=Array.from(e.dataTransfer.files,f=>f.name).join(' ')};});
  assert.equal((await run()).ok,true);
  await p.evaluate(()=>{document.body.innerHTML='<textarea aria-label="Ask ChatGPT">keep me</textarea>';});
  assert.match((await run()).reason,/unsent draft/);
  await p.evaluate(()=>{document.body.innerHTML='<button disabled>Add files and more</button><textarea aria-label="Ask ChatGPT"></textarea>';const t=Date.now;let off=0;Date.now=()=>t()+1000*(off++);});
  const disabled=await run();assert.equal(disabled.attachControl,'disabled');assert.match(disabled.reason,/disabled/);
  console.log('Chrome composer regression passed: Work-to-Chat transition, hydrated role=textbox, two paste-file receipts, drop-only editor, existing draft protection, persistent disabled uploads diagnostic.');
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
