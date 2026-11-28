importScripts('state.js','zip.js','project.js','composer.js');
const sourcePattern = /^https:\/\/chatgpt\.com\/(?:g\/[^/]+\/)?c\/([\w-]+)\/?(?:[?#].*)?$/;
const destination = 'https://chatgpt.com/';
const capturing = new Set(), staging = new Set();
function openPage(fragment='') {
  return chrome.tabs.create({url:chrome.runtime.getURL('start.html')+fragment});
}
async function erase(key) {
  await transact('packets','readwrite',s=>s.delete(key));
  await chrome.storage.session.remove(key);
  await chrome.alarms.clear(key);
}
chrome.alarms.onAlarm.addListener(a=>{if(a.name.startsWith('packet-'))return erase(a.name)});
chrome.runtime.onStartup.addListener(()=>transact('packets','readwrite',s=>s.clear()));
chrome.runtime.onInstalled.addListener(async details=>{
  await transact('packets','readwrite',s=>s.clear());
  if(details.reason==='install')await openPage();
});
async function start(tab) {
  const match = sourcePattern.exec(tab.url||'');
  if(!tab.id||!match){await openPage();return}
  if(capturing.has(tab.id))return;
  capturing.add(tab.id);
  const key='packet-'+crypto.randomUUID();
  try {
    const choice=await transact('choices','readonly',s=>s.get(match[1]));
    if(!choice || (choice.folder && await choice.folder.queryPermission({mode:'read'})!=='granted')){
      const setup='setup-'+crypto.randomUUID();
      await chrome.storage.session.set({[setup]:{chat:match[1],title:tab.title,tab:tab.id}});
      await openPage('#'+setup);
      return;
    }
    const [frame]=await chrome.scripting.executeScript({target:{tabId:tab.id},func:captureVisible,args:[match[1]]});
    const c=frame?.result;
    if(!frame?.documentId||!c?.rows?.length||c.url!==tab.url)throw Error('The open conversation changed or has no loaded messages. Return to the chat and click Mica again.');
    const packet=choice.folder?await projectEvidence(choice.folder,c.rows):null;
    const scope=packet?'Folder evidence: '+packet.manifest.files.length+' files included, '+packet.manifest.omitted.length+' omissions. Check manifest.json in the ZIP.':'Conversation text only. Original attachments and files on this device were not included.';
    const text=['# Conversation handoff','Source: '+tab.url,'Only loaded messages were captured. Earlier messages and other chats can be missing.',scope,...c.rows.map((r,i)=>'## '+(i+1)+' · '+r.role+'\n\n'+r.text)].join('\n\n');
    await chrome.alarms.create(key,{delayInMinutes:30});
    await transact('packets','readwrite',s=>s.put({text,blob:packet?.blob},key));
    if(c.hasDraft)throw Error('Your source contains a draft. Mica kept it open. The captured files can be downloaded below.');
    await chrome.storage.session.set({['tab-'+tab.id]:key});
    const [out]=await chrome.scripting.executeScript({target:{tabId:tab.id,documentIds:[frame.documentId]},func:navigateOriginal,args:[c.url,c.documentTime,destination]});
    if(!out?.result?.moved){await chrome.storage.session.remove('tab-'+tab.id);throw Error(out?.result?.why||'The open page changed. Its draft has been preserved.');}
  }catch(error){
    await chrome.storage.session.remove('tab-'+tab.id);
    await chrome.storage.session.set({[key]:{reason:error.message}});
    await chrome.alarms.create(key,{delayInMinutes:30});
    await openPage('#'+key);
  }finally{capturing.delete(tab.id)}
}
chrome.action.onClicked.addListener(start);
chrome.tabs.onRemoved.addListener(async id=>{
  const field='tab-'+id, key=(await chrome.storage.session.get(field))[field];
  if(key){await chrome.storage.session.remove(field);await erase(key)}
});
chrome.tabs.onUpdated.addListener(async(id,update,tab)=>{
  if(update.status!=='complete'||staging.has(id))return;
  staging.add(id);
  try{
    const field='tab-'+id,key=(await chrome.storage.session.get(field))[field];
    if(!key)return;
    await chrome.storage.session.remove(field);
    try{
      if(tab.url!==destination)throw Error('The destination changed. Your current page was preserved.');
      const packet=await transact('packets','readonly',s=>s.get(key));
      if(!packet)throw Error('The temporary handoff expired. Try again from your conversation.');
      let evidence=null;
      if(packet.blob){
        const bytes=new Uint8Array(await packet.blob.arrayBuffer()),parts=[];
        for(let i=0;i<bytes.length;i+=16384)parts.push(String.fromCharCode(...bytes.subarray(i,i+16384)));
        evidence={base64:btoa(parts.join(''))};
      }
      const [frame]=await chrome.scripting.executeScript({target:{tabId:id},func:prepareDraft,args:[packet.text,evidence]});
      if(!frame?.result?.ok)throw Error(frame?.result?.reason||'ChatGPT did not confirm staging. Check the draft before retrying.');
      await erase(key);
    }catch(error){
      await chrome.storage.session.set({[key]:{reason:error.message}});
      await openPage('#'+key);
    }
  }finally{staging.delete(id)}
});
