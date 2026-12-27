// Blush: a mark beside the subject of the open email, and a reply proposed when the user asks. Each does nothing unless it is turned on in the settings. It never sends an email.
(() => {
  const SETTLE_MS = 900, LIKELY = 65, MAYBE = 50, SHORT = 40;   // an email stays open this long before it is sent; score limits; fewest words judged
  const MACHINE = /^(no-?_?reply|do-?not-?reply|donotreply|notifications?|alerts?|mailer-daemon|postmaster|bounces?|newsletter)([+.\-_@]|$)/i;
  let on = false, replies = false, mine = [];
  const seen = new Map();   // last message id -> answer
  const cards = new Map();  // last message id -> { loading | error | draft, check }
  const THREAD = 30000;     // most characters of a thread sent for one reply; the newest emails go first
  const ask = m => new Promise(done => {
    try { chrome.runtime.sendMessage(m, r => done(chrome.runtime.lastError || !r ? { error: 'Reload Gmail to reconnect.' } : r)); }
    catch { done({ error: 'Reload Gmail to reconnect.' }); }
  });
  const account = () => document.title.match(/([^\s<>]+@[^\s<>]+)\s+-\s+[^-]*$/)?.[1].toLowerCase();
  const isMe = a => a === account() || mine.includes(a);

  function plain(node) {   // the sender's words: quoted earlier emails are left out, so they are never sent
    const n = node.cloneNode(true);
    for (const x of n.querySelectorAll('script,style,.gmail_quote,.gmail_quote_container,blockquote')) x.remove();
    for (const x of n.querySelectorAll('br')) x.replaceWith('\n');
    for (const x of n.querySelectorAll('p,div,li,tr')) x.append('\n');
    return n.textContent.replace(/\u00a0/g, ' ').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  }
  function readThread() {
    const h = [...document.querySelectorAll('h2.hP')].find(x => x.offsetParent), main = h?.closest('[role=main]');
    if (!main) return null;
    const messages = [...main.querySelectorAll('[role=listitem]')].filter(i => i.querySelector('.gD'))
      .map(i => ({ item: i, from: (i.querySelector('.gD').getAttribute('email') || '').toLowerCase(), name: i.querySelector('.gD').getAttribute('name') || '', date: i.querySelector('.g3')?.title || '', body: i.querySelector('.a3s'), id: i.querySelector('[data-legacy-message-id]')?.dataset.legacyMessageId }));
    const last = messages[messages.length - 1];
    return last?.id && last.body ? { h, main, last, id: last.id, subject: h.textContent, messages } : null;
  }
  // Gmail loads only the first line of a folded email, so its full text comes from Gmail's own print page.
  async function printPage(t) {
    const thread = (t.h.dataset.threadPermId || '').replace('#', '');
    let key; for (const x of document.scripts) if ((key = x.textContent.match(/GM_ID_KEY\s*=\s*['"]([0-9a-f]+)/)?.[1])) break;
    if (!thread || !key) return [];
    const page = await new Promise(done => {
      const x = new XMLHttpRequest();
      x.open('GET', `${location.pathname}?ik=${key}&view=pt&search=all&permthid=${encodeURIComponent(thread)}`);
      x.responseType = 'document'; x.timeout = 15000;
      x.onload = () => done(x.status === 200 ? x.response : null); x.onerror = x.ontimeout = () => done(null); x.send();
    });
    return [...(page?.querySelectorAll('table.message') || [])].map(m => {
      const [who, date] = m.querySelectorAll('font'), name = who?.querySelector('b')?.textContent.trim() || '';
      return { from: (who?.textContent.match(/<([^<>\s]+@[^<>\s]+)>\s*$/)?.[1] || name).toLowerCase(), name, date: date?.textContent.trim() || '', body: m.querySelector('div[style*="overflow"]') };
    });
  }
  async function judge(t) {
    const theirs = list => list.filter(m => m.from.includes('@') && !isMe(m.from) && !MACHINE.test(m.from)).pop();
    let m = theirs(t.messages);
    if (!m) return { off: true };
    if (!m.body) { m = theirs(await printPage(t)); if (!m?.body) return { error: 'Open their email and reload Gmail.' }; }
    const text = plain(m.body);
    if (text.split(/\s+/).length < SHORT) return { short: true };
    return ask({ do: 'judge', id: t.id, subject: t.subject, text });
  }

  function show(t, r) {
    const row = t.h.closest('.ha') || t.h.parentElement, old = row.querySelector('.blush-mark');
    if (!on || !r || r.off || r.kind === 'automated') { old?.remove(); return; }
    if (old?.dataset.id === t.id) return;
    old?.remove();
    const grey = 'color:#6b7280;padding:1px 0';
    const [label, css] = r.error ? ['AI ?', grey] : r.short ? ['AI: too short', grey] : r.ai >= LIKELY ? ['Likely AI-written', 'background:#b03358;color:#fff'] :
      r.ai >= MAYBE ? ['Maybe AI-written', 'background:#fff;color:#b03358;box-shadow:inset 0 0 0 1px #b03358'] : [`AI ${r.ai}%`, grey];
    const m = document.createElement('span');
    m.className = 'blush-mark'; m.dataset.id = t.id; m.textContent = label;
    m.style.cssText = 'display:inline-block;margin-left:8px;padding:1px 8px;border-radius:4px;font:500 12px/18px system-ui,Arial,sans-serif;vertical-align:middle;cursor:help;' + css;
    m.title = r.error ? `Not checked. ${r.error}` : r.short ? 'Fewer than 40 words cannot be judged. Nothing was sent.' : `${r.why}\n\nClaude's estimate: ${r.ai}%. It can be wrong, and it is not proof.`;
    row.append(m);
  }

  // --- proposed replies: nothing is sent until the user presses "Propose a reply"
  async function threadText(t) {
    let list = t.messages;
    if (list.some(m => !m.body)) {
      const full = await printPage(t);   // used only when it is clearly the same thread; the open last email stays as shown
      if (full.length >= list.length && full[full.length - 1].from === t.last.from) list = [...full.slice(0, -1), t.last];
    }
    let room = THREAD, missing = false; const out = [];
    for (const m of [...list].reverse()) {
      if (!m.body) { missing = true; continue; }
      if (room < 200) { missing = true; break; }
      const text = plain(m.body).slice(0, Math.min(9000, room)); room -= text.length;
      out.unshift({ me: isMe(m.from), name: m.name.includes('@') ? '' : m.name, date: m.date, text });
    }
    return { messages: out, missing };
  }
  async function propose(t, change, previous) {
    const mark = { loading: true }; cards.set(t.id, mark); refresh();
    const { messages, missing } = await threadText(t);
    const r = await ask({ do: 'reply', subject: t.subject, messages, change, previous });
    if (cards.get(t.id) !== mark) return;   // dismissed or turned off meanwhile
    cards.set(t.id, { ...r, missing, ...(r.error && previous ? { previous, change } : {}) }); refresh();
  }
  const el = (tag, css, text) => { const e = document.createElement(tag); if (css) e.style.cssText = css; if (text) e.textContent = text; return e; };
  function render(text) {   // built node by node, so nothing in an email can add code to the page
    const out = document.createDocumentFragment(); let list = null;
    for (const line of text.split('\n')) {
      const b = line.match(/^\s*(?:([-\u2022])|(\d+)[.)])\s+(.*)/);
      if (b) {
        const tag = b[1] ? 'UL' : 'OL';
        if (list?.tagName !== tag) { out.append(list = el(tag, 'margin:0;padding-left:28px')); if (b[2]) list.start = +b[2]; }
        list.append(el('li', '', b[3]));
      } else { list = null; const d = el('div', '', line.trim()); if (!line.trim()) d.append(el('br')); out.append(d); }
    }
    return out;
  }
  const shown = (main, css) => [...main.querySelectorAll(css)].find(x => x.offsetParent);
  const editor = main => shown(main, 'div[contenteditable="true"][role="textbox"]');
  async function insert(t, text, all) {   // opens Gmail's own reply box and puts the text at its top; the user sends it
    const wait = ms => new Promise(r => setTimeout(r, ms));
    let box = editor(t.main);
    if (!box) {
      const b = shown(t.main, all ? '.ams.bkI' : '.ams.bkH');
      if (!b) return false;
      for (const k of ['mousedown', 'mouseup', 'click']) b.dispatchEvent(new MouseEvent(k, { bubbles: true, cancelable: true, view: window }));
      for (let i = 0; !box && i < 40; i++) { await wait(100); box = editor(t.main); }
      if (!box) return false;
      await wait(900);   // Gmail adds the signature and quote
      box = editor(t.main) || box;
    }
    box.insertBefore(render(text), box.firstChild);
    box.dispatchEvent(new Event('input', { bubbles: true })); box.focus(); box.scrollIntoView({ block: 'nearest' });
    return true;
  }
  const FONT = 'system-ui,Arial,sans-serif';
  function button(label, filled, act) {
    const b = el('button', `font:500 13px ${FONT};padding:6px 14px;border-radius:6px;border:1px solid #b03358;cursor:pointer;margin:0 8px 8px 0;` + (filled ? 'background:#b03358;color:#fff' : 'background:#fff;color:#b03358'), label);
    b.type = 'button'; b.addEventListener('click', act); return b;
  }
  function showCard(t) {
    const old = t.main.querySelector('.blush-card');
    if (!replies || isMe(t.last.from) || MACHINE.test(t.last.from) || !t.last.from.includes('@')) { old?.remove(); return; }
    const c = cards.get(t.id), state = JSON.stringify([t.id, c]);
    if (old?.dataset.state === state && t.last.item.contains(old)) return;
    old?.remove();
    const box = el('div', `margin:16px 0 16px 72px;max-width:720px;font:14px/1.5 ${FONT};color:#1f2937` + (c ? ';padding:12px 16px;background:#fff;border:1px solid #e3d5da;border-radius:8px' : ''));
    box.className = 'blush-card'; box.dataset.state = state;
    for (const k of ['keydown', 'keypress', 'keyup']) box.addEventListener(k, e => e.stopPropagation());   // Gmail's one-key shortcuts stay off while typing here
    const close = () => { cards.delete(t.id); refresh(); };
    if (!c) { const b = button('Propose a reply', false, () => propose(t)); b.title = 'Sends this thread to Anthropic, using your key. Nothing is emailed.'; box.append(b); }
    else if (c.loading) { const d = el('div', 'color:#5b6472', 'Writing a reply...'); d.setAttribute('role', 'status'); box.append(d); }
    else if (c.error) box.append(el('div', 'margin-bottom:10px', c.error), button('Try again', true, () => propose(t, c.change, c.previous)), button('Close', false, close));
    else {
      if (c.draft) { const d = el('div', 'margin:6px 0 12px'); d.append(render(c.draft)); box.append(el('div', 'font-weight:600;color:#b03358', 'Proposed reply'), d); }
      else box.append(el('div', 'margin-bottom:10px', 'No reply seems needed. ' + c.check));
      if (c.draft && c.check) box.append(el('div', 'margin-bottom:10px;font-size:13px;color:#7a4b00', 'Check before sending: ' + c.check));
      if (c.missing) box.append(el('div', 'margin-bottom:10px;font-size:13px;color:#7a4b00', 'Some earlier emails in this thread were not read.'));
      const use = all => async e => {
        const b = e.currentTarget; b.disabled = true;
        if (await insert(t, c.draft, all)) close(); else { b.disabled = false; b.textContent = 'Could not open a reply'; }
      };
      if (c.draft) {
        box.append(button('Use this reply', true, use(false)));
        if (shown(t.main, '.ams.bkI')) box.append(button('Use as reply all', false, use(true)));
      }
      box.append(button('Close', false, close));
      const change = el('input', `display:block;width:100%;box-sizing:border-box;font:13px ${FONT};padding:7px 9px;border:1px solid #8a919c;border-radius:6px;color:#1f2937;background:#fff`);
      change.placeholder = c.draft ? 'Change it, then press Enter: shorter, say yes, offer Tuesday' : 'Reply anyway: say what you want, then press Enter';
      change.setAttribute('aria-label', 'How to change the proposed reply');
      change.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.isComposing && change.value.trim()) propose(t, change.value.trim(), c.draft || '(none)'); });
      box.append(change);
    }
    t.last.item.append(box);
  }

  let settle = null, waiting = '';
  function refresh() {
    const t = readThread();
    if (!t) return;
    showCard(t);
    if (!on || seen.has(t.id)) { show(t, seen.get(t.id)); return; }
    t.h.closest('.ha')?.querySelector('.blush-mark')?.remove();
    if (waiting === t.id) return;
    waiting = t.id; clearTimeout(settle);
    settle = setTimeout(async () => {
      waiting = '';
      const now = readThread();
      if (!on || !now || now.id !== t.id || document.hidden || seen.has(t.id)) return;
      seen.set(t.id, null);
      seen.set(t.id, await judge(now)); refresh();
    }, SETTLE_MS);
  }
  let timer = null;
  const later = () => { if (!timer) timer = setTimeout(() => { timer = null; refresh(); }, 400); };
  const take = s => {
    if ('ai' in s) on = s.ai === true;
    if ('replies' in s && !(replies = s.replies === true)) cards.clear();
    if ('mine' in s) mine = String(s.mine || '').toLowerCase().split(/[\s,;]+/).filter(Boolean);
  };
  chrome.storage.onChanged.addListener((ch, area) => {
    if (area !== 'local' || !('ai' in ch || 'replies' in ch || 'mine' in ch)) return;
    take(Object.fromEntries(Object.entries(ch).map(([k, c]) => [k, c.newValue])));
    if ('ai' in ch || 'mine' in ch) seen.clear();
    waiting = ''; clearTimeout(settle); refresh();
  });
  chrome.storage.local.get({ ai: false, replies: false, mine: '' }, s => {
    take(s);
    new MutationObserver(() => { if (on || replies) later(); }).observe(document.body, { childList: true, subtree: true });
    document.addEventListener('visibilitychange', later);
    later();
  });
})();
