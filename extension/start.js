const el=id=>document.getElementById(id);
const key=location.hash.slice(1);
const setStatus=text=>{el('status').textContent=text};
async function manage(){
  const choices=await transact('choices','readonly',s=>s.getAll());
  el('saved').replaceChildren();
  if(!choices.length){el('saved').textContent='No saved chats.';return}
  for(const c of choices){
    const row=document.createElement('p'),button=document.createElement('button');
    row.append(document.createTextNode(c.title+' · '+(c.folder?c.folder.name:'Chat text only')+' '));
    button.textContent='Forget';button.onclick=async()=>{
      await transact('choices','readwrite',s=>s.delete(c.chat));await manage();
    };
    row.append(button);el('saved').append(row);
  }
}
async function init(){
  await manage();
  if(!/^(?:setup|packet)-[a-f\d-]+$/i.test(key))return;
  const cfg=(await chrome.storage.session.get(key))[key];
  if(!cfg){setStatus('This setup or handoff expired. Open your conversation and click Mica again.');return}
  el('home').hidden=true;
  if(key.startsWith('setup-')){
    el('setup').hidden=false;el('title').textContent=cfg.title;
    const choose=async(useFolder)=>{
      try{
        const folder=useFolder?await showDirectoryPicker({mode:'read',id:'mica-project'}):null;
        await transact('choices','readwrite',s=>s.put({title:cfg.title,chat:cfg.chat,folder},cfg.chat));
        await chrome.storage.session.remove(key);el('setup').hidden=true;
        setStatus('Saved. Return to the original chat and click Mica to prepare the handoff.');
        await manage();
      }catch(error){setStatus(error.name==='AbortError'?'Folder selection cancelled. Choose an option to continue.':error.message)}
    };
    el('folder').onclick=()=>choose(true);el('text').onclick=()=>choose(false);
  }else{
    el('review').hidden=false;el('reason').textContent=cfg.reason;
    const p=await transact('packets','readonly',s=>s.get(key));
    if(p){
      el('notes').href=URL.createObjectURL(new Blob([p.text],{type:'text/markdown'}));el('notes').hidden=false;
      if(p.blob){el('files').href=URL.createObjectURL(p.blob);el('files').hidden=false;}
    }
  }
}
init().catch(e=>setStatus(e.message));
