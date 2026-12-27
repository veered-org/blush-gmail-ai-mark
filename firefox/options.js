// Settings page. Everything here is saved on this computer only.
const $ = id => document.getElementById(id);
let clear;
function save(k, v) {
  chrome.storage.local.set({ [k]: v }, () => {
    $('saved').textContent = chrome.runtime.lastError ? 'Could not save.' : 'Saved';
    clearTimeout(clear); clear = setTimeout(() => { $('saved').textContent = ''; }, 1500);
  });
}

// Each feature is turned on only by "Agree and turn on", after the text above that button and with the user's own key.
const NEEDS = { origins: ['https://api.anthropic.com/*'] };
const NAMES = { ai: 'The AI mark', replies: 'Proposed replies' };
const say = t => { clearTimeout(clear); $('saved').textContent = t; };
const inPopup = () => chrome.extension.getViews({ type: 'popup' }).includes(window);
let hasKey = false, asking = '';   // asking: the feature whose notice is waiting for an answer
chrome.storage.local.get({ ai: false, replies: false, key: '', mine: '', about: '' }, s => {
  hasKey = !!s.key; $('ai').checked = s.ai; $('replies').checked = s.replies; $('mine').value = s.mine; $('about').value = s.about;
  const want = location.hash.slice(1);
  if (NAMES[want] && !s[want]) asking = want;   // sent here by the small window
  paint();
});
function paint() {
  $('setup').hidden = !(asking || (hasKey && !inPopup()));
  for (const f in NAMES) $('n-' + f).hidden = !!asking && asking !== f;
  $('f-about').hidden = asking === 'ai' && !$('replies').checked;
  $('key').placeholder = hasKey ? 'Saved. Type a new key to replace it.' : 'sk-ant-...';
  $('forget').hidden = !hasKey;
  $('agree').textContent = asking ? 'Agree and turn on' : 'Save';
}
for (const f in NAMES) $(f).addEventListener('change', async () => {
  if (!$(f).checked) { save(f, false); return paint(); }
  $(f).checked = false;                                    // stays off until they agree
  if (inPopup()) { await chrome.tabs.create({ url: chrome.runtime.getURL('options.html#' + f) }); return window.close(); }   // the browser's permission question would close this small window
  asking = f; say(''); paint(); $(hasKey ? 'agree' : 'key').focus();
});
$('agree').addEventListener('click', async () => {
  const typed = $('key').value.trim(), f = asking;
  if (!typed && !hasKey) { say('Enter your Anthropic key first.'); return $('key').focus(); }
  const wants = { ...NEEDS };
  if (chrome.runtime.getManifest().browser_specific_settings) wants.data_collection = ['personalCommunications', 'authenticationInfo'];   // Firefox asks for these itself
  let ok = false;
  try { ok = await chrome.permissions.request(wants); } catch {}
  if (!ok) return say((f ? 'Not turned on' : 'Not saved') + ': the browser permission was declined.');
  $('agree').disabled = true;
  if (typed || f) {
    say('Checking your key...');
    const key = typed || (await chrome.storage.local.get('key')).key;
    const r = await chrome.runtime.sendMessage({ do: 'check', key }).catch(() => null);
    if (!r?.ok) { $('agree').disabled = false; return say(r?.error || 'Could not check the key.'); }
    await chrome.storage.local.set({ key }); hasKey = true; $('key').value = '';
  }
  await chrome.storage.local.set({ mine: $('mine').value.trim(), about: $('about').value.trim(), ...(f ? { [f]: true } : {}) });
  $('agree').disabled = false;
  if (f) $(f).checked = true;
  asking = ''; paint(); say(f ? `${NAMES[f]} ${f === 'ai' ? 'is' : 'are'} on. Reload Gmail if it is open.` : 'Saved');
});
$('forget').addEventListener('click', async () => {
  await chrome.storage.local.remove('key'); await chrome.storage.local.set({ ai: false, replies: false });
  await chrome.permissions.remove(NEEDS).catch(() => {});
  hasKey = false; asking = ''; $('ai').checked = $('replies').checked = false; paint(); say('Key removed. Everything is off.');
});
