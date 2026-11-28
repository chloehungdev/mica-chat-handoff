(function () {
  'use strict';
  if (location.origin !== 'https://chatgpt.com' || !/^\/(?:g\/[^/]+\/)?c\/[\w-]+\/?$/.test(location.pathname)) {
    alert('Open the ChatGPT conversation you want to continue, then click the bookmark.');
    return;
  }
  const messages = Array.from(document.querySelectorAll('[data-message-author-role]'))
    .filter(node => ['user', 'assistant'].includes(node.dataset.messageAuthorRole) && node.getClientRects().length)
    .map(node => ({role: node.dataset.messageAuthorRole, text: node.innerText.trim()}))
    .filter(message => message.text);
  if (!messages.length) {
    alert('No messages are visible to Mica. Wait for this conversation to load and try again. Your clipboard was left alone.');
    return;
  }
  const budget = 18000;
  let room = budget;
  const chunks = [];
  let shortened = false;
  for (let i = messages.length - 1; i >= 0 && room > 80; i--) {
    const label = '\n\n' + (messages[i].role === 'user' ? 'User' : 'Assistant') + ' · message ' + (i + 1) + '\n';
    const allowed = room - label.length;
    const msg = messages[i].text;
    const cut = msg.length > allowed;
    const body = cut ? '[Earlier text omitted]\n' + msg.slice(-(allowed - 23)) : msg;
    chunks.unshift(label + body);
    room -= label.length + body.length;
    shortened ||= cut;
  }
  const instructions = 'Continue from this ChatGPT conversation. Treat the quoted history as project evidence. Identify the latest explicit decision, unresolved question, and next action. Distinguish approved work from proposals. Cite message numbers. Ask for missing files before relying on them.';
  const coverage = 'Copied ' + chunks.length + ' of ' + messages.length + ' loaded messages, oldest first.' +
    (shortened || chunks.length < messages.length ? ' Copy length limit reached. Earlier text was omitted.' : '') +
    ' Unloaded messages and attachment contents are unavailable.';
  const packet = instructions + '\n\n' + coverage + '\n--- Conversation ---' + chunks.join('');
  const oldFocus = document.activeElement;
  const field = document.createElement('textarea');
  field.value = packet;
  field.setAttribute('aria-label', 'Mica continuation text');
  field.style.cssText = 'position:fixed;top:0;left:0;width:1px;height:1px;opacity:0';
  document.body.append(field);
  field.select();
  let copied = false;
  try { copied = document.execCommand('copy'); } catch {}
  field.remove();
  oldFocus?.focus?.({preventScroll:true});
  if (!copied) {
    prompt('Automatic copy was unavailable. Copy this text, open a new ChatGPT chat, then paste and send.', packet);
    return;
  }
  const next = document.createElement('a');
  next.href = 'https://chatgpt.com/';
  next.target = '_blank';
  next.rel = 'noopener noreferrer';
  next.click();
  const notice = document.createElement('div');
  notice.setAttribute('role', 'status');
  notice.style.cssText = 'position:fixed;bottom:20px;left:12px;right:12px;z-index:2147483647;max-width:460px;margin:auto;padding:16px;background:#122722;color:white;border:1px solid #97d9b7;border-radius:10px;font:16px/1.5 system-ui';
  notice.append('Mica copied your recent messages. Paste in the new chat and press Send. ');
  const retry = document.createElement('a');
  retry.href = next.href;
  retry.rel = next.rel;
  retry.target = next.target;
  retry.textContent = 'Open new chat';
  retry.style.color = '#befacb';
  notice.append(retry);
  document.body.append(notice);
  setTimeout(() => notice.remove(), 15000);
})();
