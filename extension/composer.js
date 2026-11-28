function captureVisible(expected){
  const match=location.pathname.match(/^\/(?:g\/[^/]+\/)?c\/([\w-]+)\/?$/);
  if(location.origin!=='https://chatgpt.com'||match?.[1]!==expected)throw Error('The source tab changed during capture.');
  const rows=Array.from(document.querySelectorAll('[data-message-author-role]'))
    .filter(n=>['user','assistant'].includes(n.dataset.messageAuthorRole)&&n.getClientRects().length)
    .map(n=>({role:n.dataset.messageAuthorRole,text:n.innerText.trim(),refs:Array.from(n.querySelectorAll('a[href],code'),e=>e.textContent.trim())})).filter(r=>r.text);
  const draft=document.querySelector('#prompt-textarea,textarea[name="prompt-textarea"]');
  const container=draft?.closest('form')||draft?.parentElement;
  const hasDraft=!!((draft?.value||draft?.textContent||'').trim()||container?.querySelector('input[type="file"]')?.files?.length||container?.querySelector('[data-testid*="attachment"],[aria-label*="Remove file"]'));
  return {rows,hasDraft,url:location.href,documentTime:performance.timeOrigin};
}
async function prepareDraft(text,evidence=null){
  const sleep=ms=>new Promise(r=>setTimeout(r,ms));
  const visible=el=>el?.getClientRects().length>0;
  const name=el=>(el?.getAttribute('aria-label')||el?.getAttribute('title')||el?.innerText||'').trim();
  const buttons=()=>Array.from(document.querySelectorAll('button,[role=button],[role=tab]')).filter(visible);
  const editor=()=>Array.from(document.querySelectorAll('#prompt-textarea,textarea,[contenteditable=true][role=textbox],div[contenteditable=true]')).find(el=>visible(el)&&!el.disabled&&el.getAttribute('aria-disabled')!=='true');
  const bodyText=el=>(el?.value||el?.innerText||el?.textContent||'').trim();
  const locatorLabel=el=>[el?.getAttribute('aria-label'),el?.getAttribute('placeholder'),el?.getAttribute('data-placeholder'),el?.querySelector('[data-placeholder]')?.getAttribute('data-placeholder')].filter(Boolean).join(' ');
  const disabled=el=>el?.disabled||el?.getAttribute('aria-disabled')==='true';
  const parts=evidence?['HANDOFF.md','project-evidence.zip']:['HANDOFF.md'];
  const receipts=()=>parts.filter(n=>document.body.innerText.includes(n)||Array.from(document.querySelectorAll('[title],[aria-label]')).some(el=>visible(el)&&[el.title,el.getAttribute('aria-label')].some(v=>v?.includes(n))));
  let method='none';
  const fail=reason=>{
    const current=editor();
    const files=buttons().find(el=>/add files|upload files|attach files/i.test(name(el)));
    const alert=Array.from(document.querySelectorAll('[role=alert]')).filter(visible).map(el=>el.innerText.trim()).filter(Boolean).join(' ').slice(0,200);
    return {ok:false,reason,method,editor:locatorLabel(current).slice(0,80),attachControl:files?(disabled(files)?'disabled':'available'):'absent',received:receipts(),alert};
  };
  if(location.origin!=='https://chatgpt.com'||location.pathname!=='/')return fail('Destination was not a new ChatGPT chat.');
  let box,filesButton,lastSwitch=0;
  const until=Date.now()+30000;
  do {
    box=editor();
    const choices=buttons();
    const work=choices.find(b=>name(b)==='Work'),chat=choices.find(b=>name(b)==='Chat');
    const active=e=>e?.getAttribute('aria-pressed')==='true'||e?.getAttribute('aria-selected')==='true'||e?.getAttribute('data-state')==='active';
    const isWork=active(work)||(/work with chatgpt/i.test(locatorLabel(box))&&!active(chat));
    if(isWork){
      if(!chat||disabled(chat)) {await sleep(200);continue}
      if(Date.now()-lastSwitch>3000){chat.click();lastSwitch=Date.now()}
      await sleep(200);continue;
    }
    if(box){
      if(bodyText(box))return fail('The new chat already contains an unsent draft.');
      filesButton=choices.find(el=>/add files|upload files|attach files/i.test(name(el)));
      if(!disabled(filesButton))break;
    }
    await sleep(250);
  }while(Date.now()<until);
  if(!box||!visible(box)||/work with chatgpt/i.test(locatorLabel(box)))return fail('Chat mode did not open an editable composer within 30 seconds.');
  if(disabled(filesButton))return fail('ChatGPT kept its Add files control disabled for 30 seconds.');
  const form=box.closest('form')||document.body;
  if(receipts().length||form.querySelector('[data-testid*=attachment][data-state=complete],[aria-label*="Remove file"]')||Array.from(form.querySelectorAll('input[type=file]')).some(el=>el.files.length))return fail('A file is already staged. Existing attachments were preserved.');
  const transfer=new DataTransfer();transfer.items.add(new File([text],'HANDOFF.md',{type:'text/markdown'}));
  if(evidence){
    const raw=atob(evidence.base64),bytes=new Uint8Array(raw.length);
    for(let i=0;i<raw.length;i++)bytes[i]=raw.charCodeAt(i);
    transfer.items.add(new File([bytes],'project-evidence.zip',{type:'application/zip'}));
  }
  const input=Array.from(document.querySelectorAll('input[type=file]')).find(el=>!disabled(el)&&!el.webkitdirectory&&(!evidence||el.multiple)&&(!el.accept||/\*\/\*|\.md\b|text\/|\.txt\b/i.test(el.accept)));
  if(input){
    if(input.files.length)return fail('The file input already contained an attachment.');
    method='file input';input.files=transfer.files;input.dispatchEvent(new Event('change',{bubbles:true}));
  }else{
    box.focus();
    // Select a single transport. An uncancelled paste may still upload asynchronously.
    const dropzone=box.closest('[data-testid*="dropzone" i],[data-dropzone]')||(typeof box.ondrop==='function'?box:null);
    if(dropzone){
      method='drop';dropzone.dispatchEvent(new DragEvent('drop',{dataTransfer:transfer,bubbles:true,cancelable:true,composed:true}));
    }else{
      method='paste';box.dispatchEvent(new ClipboardEvent('paste',{clipboardData:transfer,bubbles:true,cancelable:true,composed:true}));
    }
  }
  const timeout=Date.now()+60000;
  while(receipts().length!==parts.length&&Date.now()<timeout){
    const errors=Array.from(document.querySelectorAll('[role=alert]')).filter(visible).some(el=>/upload failed|upload limit|unsupported file|couldn.t upload|unable to upload|timed out/i.test(el.innerText));
    if(errors)return fail('ChatGPT reported a file upload error.');
    await sleep(250);
  }
  if(receipts().length!==parts.length)return fail('ChatGPT did not acknowledge both required attachments within 60 seconds.');
  box=editor();
  if(!box||bodyText(box))return fail('The composer changed while the files were being staged.');
  const instruction=evidence?'Continue the project using HANDOFF.md and project-evidence.zip. Open the archive, verify the referenced files and reconcile dated source decisions before proceeding. Read the maintained review and QA records. Report missing inputs and checks still open.':'Continue the project in HANDOFF.md. Identify the latest decision and next unfinished task. Flag missing references before using them.';
  box.focus();
  if(box instanceof HTMLTextAreaElement){
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(box,instruction);
    box.dispatchEvent(new Event('input',{bubbles:true}));
  }else if(!document.execCommand('insertText',false,instruction))return fail('ChatGPT received the files, but the editor declined the continuation prompt.');
  return bodyText(box).includes(instruction)?{ok:true}:fail('The composer did not retain the continuation prompt.');
}
function navigateOriginal(url,documentTime,destination){
  // The check and navigation run in the originating document's same event-loop turn.
  if(location.href!==url||performance.timeOrigin!==documentTime)return {moved:false,why:'The original tab changed while preparing the files.'};
  const selector='#prompt-textarea,textarea,[contenteditable=true][role=textbox],div[contenteditable=true]';
  const composer=Array.from(document.querySelectorAll(selector)).find(e=>e.getClientRects().length);
  const scope=composer?.closest('form')||composer?.parentElement;
  if((composer?.value||composer?.innerText||composer?.textContent||'').trim()||
      scope?.querySelector('[data-testid*="attachment"],[aria-label*="Remove file"]')||
      Array.from(scope?.querySelectorAll('input[type=file]')||[]).some(e=>e.files.length)){
    return {moved:false,why:'An unsent draft or attachment appeared while preparing the files.'};
  }
  location.assign(destination);
  return {moved:true};
}
