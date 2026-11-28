const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFile, stat } = require('node:fs/promises');
const path = require('node:path');
const vm = require('node:vm');
const { webcrypto, createHash } = require('node:crypto');
const JSZip = require('../extension/zip.js');

const projectRoot = path.resolve(__dirname, '../examples/first-week');

function directoryHandle(directory) {
  return {
    queryPermission: async () => 'granted',
    getDirectoryHandle: async name => {
      const next = path.join(directory, name);
      if (!(await stat(next).catch(() => null))?.isDirectory()) throw new DOMException('Missing', 'NotFoundError');
      return directoryHandle(next);
    },
    getFileHandle: async name => {
      const target = path.join(directory, name);
      const metadata = await stat(target).catch(() => null);
      if (!metadata?.isFile()) throw new DOMException('Missing', 'NotFoundError');
      return {getFile: async () => ({
        size: metadata.size,
        lastModified: metadata.mtimeMs,
        arrayBuffer: async () => Uint8Array.from(await readFile(target)).buffer,
      })};
    },
  };
}

test('the handoff preserves the approval, the open check and the missing file', async () => {
  const context = vm.createContext({ JSZip, crypto: webcrypto, Uint8Array });
  vm.runInContext(await readFile(path.join(__dirname, '../extension/project.js'), 'utf8'), context);
  const rows = [{role:'user',text:'Please check `docs/DECISIONS.md` and `docs/proof.pdf`.'}];
  const {blob,manifest} = await context.projectEvidence(directoryHandle(projectRoot), rows);
  const zip = await JSZip.loadAsync(await blob.arrayBuffer());
  assert.deepEqual(Array.from(manifest.files, file => file.path).sort(), ['docs/DECISIONS.md', 'docs/QA.md']);
  for (const file of manifest.files) {
    const bytes = await zip.file('files/' + file.path).async('nodebuffer');
    assert.equal(file.sha256, createHash('sha256').update(bytes).digest('hex'));
    assert.deepEqual(bytes, await readFile(path.join(projectRoot, file.path)));
  }
  assert.ok(manifest.omitted.some(file => file.path === 'docs/proof.pdf' && file.reason === 'missing'));
  assert.match(await zip.file('files/docs/DECISIONS.md').async('string'), /v3 is a proposed revision awaiting review/);
  assert.match(await zip.file('files/docs/QA.md').async('string'), /physical print remains pending/);
});
