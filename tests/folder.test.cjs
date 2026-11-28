const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {webcrypto} = require('node:crypto');
const JSZip = require('../extension/zip.js');
const ctx = vm.createContext({JSZip,crypto:webcrypto,Date,Uint8Array,Blob});
vm.runInContext(fs.readFileSync(path.join(__dirname,'../extension/project.js'),'utf8'),ctx);
function synthetic(files, access='granted', prefix='') {
  return {
    queryPermission:async()=>access,
    getDirectoryHandle:async n=>synthetic(files,access,prefix+n+'/'),
    getFileHandle:async name=>{
      const key=prefix+name;
      if(!(key in files))throw Object.assign(Error('missing'),{name:'NotFoundError'});
      return {getFile:async()=>Object.assign(new Blob([files[key]]),{lastModified:Date.now()})};
    }
  };
}
test('reads current bytes and decisions on each click; omissions and scope',async()=>{
  const files={'DECISIONS.md':'Approved print-red.pdf','art/print-red.pdf':'old','art/unused.pdf':'never include','private-key.txt':'ignore'};
  const rows=[{text:'Check `art/print-red.pdf`, `art/missing.png`, `../sibling.txt`, `private-key.txt`.'}];
  const folder=synthetic(files);
  const one=await ctx.projectEvidence(folder,rows);
  files['DECISIONS.md']='Approved print-blue.pdf; use the second draft';
  files['art/print-red.pdf']='updated';
  const two=await ctx.projectEvidence(folder,rows);
  const zip=await JSZip.loadAsync(await two.blob.arrayBuffer());
  assert.equal(await zip.file('files/DECISIONS.md').async('string'),files['DECISIONS.md']);
  assert.equal(await zip.file('files/art/print-red.pdf').async('string'),'updated');
  assert.equal(one.manifest.files.length,2);
  assert.equal(two.manifest.omitted[0].path,'art/missing.png');
  assert.notEqual(one.manifest.files[1].sha256,two.manifest.files[1].sha256);
  assert.equal(zip.file('files/art/unused.pdf'),null);
  assert.equal(zip.file('files/private-key.txt'),null);
  await assert.rejects(()=>ctx.projectEvidence(synthetic(files,'prompt'),rows),/needs read access/);
});
test('limits file type and traversal',()=>{
  for(const p of ['../x.pdf','/root/x.pdf','sub/.env','x.js','https://example.com/x.txt',' .env.md','x/../y.md','Password.txt'])assert.equal(ctx.safePath(p),null);
  assert.equal(ctx.safePath('Assets/Final Draft.pdf'),'Assets/Final Draft.pdf');
});
