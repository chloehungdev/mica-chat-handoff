const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const crypto = require('node:crypto').webcrypto;
const root = path.join(__dirname,'../extension');
const script = file => fs.readFileSync(path.join(root,file),'utf8');
function harness(choice,hasDraft=false){
  const callbacks={},events=name=>({addListener:f=>{callbacks[name]=f}});
  const session={},packets=new Map(),opened=[],staged=[];
  const source={id:5,title:'Demo',url:'https://chatgpt.com/c/demo-chat'};
  const chrome={
    action:{onClicked:events('click')},alarms:{onAlarm:events('alarm'),create:async()=>{},clear:async()=>{}},
    runtime:{getURL:s=>'extension://test/'+s,onStartup:events('startup'),onInstalled:events('install')},
    tabs:{create:async o=>opened.push(o.url),onRemoved:events('remove'),onUpdated:events('update')},
    storage:{session:{get:async k=>({[k]:session[k]}),remove:async k=>{delete session[k]},set:async o=>Object.assign(session,o)}},
    scripting:{executeScript:async({func,args})=>{
      if(func.name==='captureVisible')return [{documentId:'abc',result:{rows:[{role:'user',text:'Keep the blue headline.'}],hasDraft,url:source.url,documentTime:5}}];
      if(func.name==='navigateOriginal')return [{result:{moved:true}}];
      staged.push(args);return [{result:{ok:true}}];
    }}
  };
  const ctx=vm.createContext({chrome,importScripts(){},crypto,Blob,Uint8Array,btoa,transact:async(store,mode,fn)=>fn({
    get:k=>({result:store==='choices'?choice:packets.get(k)}),put:(v,k)=>({result:packets.set(k,v)}),
    delete:k=>({result:packets.delete(k)}),clear:()=>({result:packets.clear()})
  }).result});
  vm.runInContext(script('composer.js'),ctx);vm.runInContext(script('background.js'),ctx);
  return {callbacks,source,staged,opened,packets};
}
test('first click asks scope for the original conversation',async()=>{
  const h=harness(null);await h.callbacks.click(h.source);assert.match(h.opened[0],/#setup-/);assert.equal(h.staged.length,0);
});
test('subsequent click prepares a fresh text-only chat and clears temporary evidence',async()=>{
  const h=harness({title:'Demo',chat:'demo-chat',folder:null});await h.callbacks.click(h.source);
  await h.callbacks.update(5,{status:'complete'},{url:'https://chatgpt.com/'});
  assert.equal(h.staged.length,1);assert.match(h.staged[0][0],/Keep the blue headline/);assert.equal(h.staged[0][1],null);
  assert.equal(h.packets.size,0);
});
test('existing source draft is preserved; review keeps a downloadable fallback',async()=>{
  const h=harness({title:'Demo',folder:null},true);await h.callbacks.click(h.source);
  assert.match(h.opened[0],/#packet-/);assert.equal(h.staged.length,0);assert.equal(h.packets.size,1);
});
