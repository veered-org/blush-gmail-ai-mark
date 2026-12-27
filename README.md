# Gmail AI Mark and Replies (Blush): spot AI-written email, and get a reply proposed

*Why Blush? It's what an email should do when a chatbot wrote it.*

**Runs on** Firefox, Chrome and Microsoft Edge on a computer, as a small browser extension. It works on mail.google.com only, and needs your own Anthropic API key.

**Version 1.0.**

Part of [Veered](https://veered.org): free tools, shared as-is. Questions: support@veered.org

![A made-up email in Gmail with "AI 8%" beside its subject, and a proposed reply under it with blanks for the facts Claude does not know](docs/screenshot.png)

Blush does two things, each with its own switch:

- **AI mark.** Open an email and a mark appears beside the subject: *Likely AI-written*, *Maybe AI-written*, or a small grey score. Point at it to see why.
- **Proposed replies.** Press **Propose a reply** under the email. Claude writes one from the thread and from the notes you give about yourself, and leaves a [blank] where it does not know something. Ask for a change ("shorter", "say yes"), or press **Use this reply** to put it in Gmail's reply box.

**Blush never sends email.** You edit the reply and press Send yourself.

**It can be wrong.** The mark is an estimate, not proof: do not accuse anyone on the strength of it. A proposed reply can state something that isn't so. Read it before you send it.

## What it sends, and what it costs
Both features are off until you turn them on.

- **The AI mark** sends the subject and the sender's words of each email you open from another person. Usually under 2 cents per email.
- **A proposed reply** sends the thread, your own emails in it included, and your notes. Only when you press the button. Usually under 5 cents per reply.

All of it goes to Anthropic, the company that makes Claude, under its terms for your account, and Anthropic bills you. Veered receives nothing. Do not use Blush for mail you must not share. See the [privacy policy](privacy/).

## Install it

### Firefox
1. Click [blush-gmail-ai-mark-firefox.xpi](https://veered.org/gmail-ai-mark/app/dist/blush-gmail-ai-mark-firefox.xpi).
2. Firefox asks whether to add "Blush: AI Mark and Replies for Gmail". Click **Add**.

The add-on is signed by Mozilla, so it stays installed when Firefox restarts. (Opened in another browser, the link only downloads the file: drag it onto a Firefox window.)

### Chrome or Microsoft Edge
1. Download [blush-gmail-ai-mark-chrome-edge.zip](https://veered.org/gmail-ai-mark/app/dist/blush-gmail-ai-mark-chrome-edge.zip) and unzip it.
2. Open `chrome://extensions` (Edge: `edge://extensions`) and turn on **Developer mode**.
3. Click **Load unpacked** and choose the unzipped `chrome` folder. Keep the folder; the browser runs it from there.

### Turn it on
1. Get an API key at [platform.claude.com](https://platform.claude.com/settings/keys). It is billed separately from a Claude subscription, and you can set a spending limit there.
2. Blush opens its settings when installed. Later, click the pink envelope in the toolbar (it may be under the puzzle-piece icon).
3. Turn on the switch you want, read what it sends, paste your key and press **Agree and turn on**. Your browser then asks for permission.
4. For replies, fill in **About you**: your work, your tone, prices or facts you often give.
5. Reload Gmail.

![The settings: a switch for each feature, what it sends, the key, and notes about you](docs/settings.png)

## Good to know
- Emails under 40 words are not judged, and nothing is sent for them. Newsletters and other automated mail get no mark.
- If you send from more than one address, list the others in the settings, so Blush knows which emails are yours.
- **Remove key** deletes the key from your computer and turns everything off.

## Information for nerds
- A content script (`ai.js`) on `https://mail.google.com/*`, and a background script that is the only part to use the key. It talks to `https://api.anthropic.com` directly, with Claude Sonnet 5.6. That address is an optional permission, asked for when you turn a feature on.
- The key is kept in the extension's `storage.local`, which the browser does not encrypt.
- A folded email's full text comes from Gmail's own print page. Quoted earlier emails are cut out before anything is sent. A score from 25 to 80 is a close call, so Blush asks twice more and shows the middle one.
- Email is treated as untrusted: the rules tell Claude to ignore instructions inside it, and the reply is shown as plain text, built node by node.
- Tested on Edge and Firefox with a made-up Gmail page and a stand-in for Anthropic. Gmail changes its page now and then; if Blush stops, the selectors in `ai.js` are the first place to look.
- `chrome/` and `firefox/` hold the same files; only `manifest.json` differs. `dist/` has the packaged downloads. The Firefox .xpi is signed by Mozilla (unlisted: signed, not listed on addons.mozilla.org).

## License
MIT. See [LICENSE](LICENSE). Not affiliated with Google or Anthropic.
