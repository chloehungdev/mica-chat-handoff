// Only known records and explicit project-relative references are candidates.
// Do not enumerate a selected directory or follow links found in its documents.
const records = ['DECISIONS.md','QA.md','REVIEW.md','HANDOFF.md',
  'docs/DECISIONS.md','docs/QA.md','docs/REVIEW.md','docs/HANDOFF.md'];
function safePath(raw) {
  if (typeof raw !== 'string' || raw.length > 240) return null;
  const path = raw.trim().replace(/^\.\//,'');
  if (!/\.(md|txt|pdf|png|jpe?g|webp|mp4|webm|pptx|docx|xlsx)$/i.test(path)) return null;
  const parts = path.split('/');
  if (parts.length > 12 || parts.some(p => !/^[\p{L}\p{N}_ -][\p{L}\p{N}_. -]*$/u.test(p) || p.endsWith('.') || p!==p.trim())) return null;
  if (parts.some(p => /(?:secret|credential|password|token|private.key|\.env\b)|^(?:node_modules|vendor|Library|Downloads|Documents|Desktop)$/i.test(p))) return null;
  return path;
}
function references(rows) {
  const found = new Set();
  for (const row of [...rows].reverse()) {
    const candidates = [...(row.refs || [])];
    for (const match of row.text.matchAll(/`([^`\n]{1,240})`|\]\(([^()\n]{1,240})\)/g)) candidates.push(match[1] || match[2]);
    for (const raw of candidates) {
      const path = safePath(raw);
      if (path) found.add(path);
    }
  }
  return [...found];
}
async function readRelative(root,path) {
  let dir = root;
  const parts = path.split('/');
  try {
    for (const part of parts.slice(0,-1)) dir = await dir.getDirectoryHandle(part);
    return await (await dir.getFileHandle(parts.at(-1))).getFile();
  } catch (error) {
    if (['NotFoundError','TypeMismatchError'].includes(error.name)) return null;
    throw error;
  }
}
async function projectEvidence(root,rows) {
  if (await root.queryPermission({mode:'read'}) !== 'granted') throw Error('The chosen folder needs read access again.');
  const archive = new JSZip(), files = [], omitted = [];
  const paths = new Set(references(rows));
  let room = 24 * 1024 * 1024;
  const candidates = [...new Set([...records,...paths])];
  for (const path of candidates.slice(0,64)) {
    const file = await readRelative(root,path);
    if (!file) {
      if (paths.has(path)) omitted.push({path,reason:'missing'});
      continue;
    }
    if (file.size > room) { omitted.push({path,reason:'size limit'}); continue; }
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (bytes.length > room) { omitted.push({path,reason:'size limit'}); continue; }
    const hash = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)), b=>b.toString(16).padStart(2,'0')).join('');
    archive.file('files/'+path,bytes);
    files.push({path,bytes:bytes.length,sha256:hash,modifiedUtc:new Date(file.lastModified).toISOString()});
    room -= bytes.length;
  }
  const skipped = candidates.slice(64);
  for (const path of skipped) omitted.push({path,reason:'reference limit'});
  const manifest = {capturedUtc:new Date().toISOString(),scope:'Named decision and QA records plus supported project-relative file references in loaded chat messages. File dates do not establish approval.',files,omitted};
  archive.file('manifest.json',JSON.stringify(manifest,null,2));
  return {blob:await archive.generateAsync({type:'blob'}),manifest};
}
