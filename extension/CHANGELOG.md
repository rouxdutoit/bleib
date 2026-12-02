# bleib extension changelog

## 0.9.9 · 2 December 2026

bleib follows your browser’s light or dark appearance. Notifications and the import summary use neutral glass, and buttons stay monochrome. Health approvals show a lock and a highlighted Health label.

Added details show briefly just above the message box, with Undo for each one. Automatic additions start as a small bleib logo on the right. Open it to see the details and Undo. Find receipts under Activity in the extension.

## 0.9.8 · 29 November 2026

After an import, your library fills in behind the reveal at once and is full when you come back from the AI's settings. The reveal is now one moment: the AI's mark and "This is what ChatGPT kept about you." on one line, how much it kept as one large figure with the count spelled out under it, then the founder's line as the headline, one sentence per line, and the list fading out under the buttons where there is more. It lists everything that AI kept, including what was already in your bleib and anything you left unticked (both marked quietly); when a line couldn't be read or you left one out, it says "Now you own what you kept." and Show Unread Lines lists what's missing. Lines about how AIs should answer count as preferences, and everyday lines such as the language you write in, your devices and your routines are no longer Private.

Coming back from the AI during an import reads your clipboard only when it holds the answer bleib asked for, so a copied password is left alone, and any line that looks like a password or key is never ticked to keep. The import checklist ends with Done and one primary. The in-page memory guide has one way out and a Done for when bleib can't see the switch. Imports read prose answers and ChatGPT's dated memories. The lock's button stays calm while the passkey sheet is up, the popup offers Use bleib with an AI once, and shortcut keys have one spelling (⌥⇧U on a Mac, Alt+Umschalttaste+U in German).

German getting-there questions, cover letters and language practice get what English does, and a food you love reaches restaurant searches.

## 0.9.7 · 28 November 2026

After an import, bleib shows what that AI kept about you, how many memories and preferences, and the list itself, then one click takes you to its memory switch, which you flip yourself: "Now you see what ChatGPT owns of yours. Now you own it all." The same for Claude and Gemini. Imports read every answer shape the AIs give, in English and German, say how many lines bleib couldn't read and let you add them; when you come back from the AI, bleib reads the answer you copied for you.

What you keep with Save to bleib? is offered when a chat needs it, and bleib asks before it adds anything private. More everyday memories save by themselves: how you pack ("Carry-on only."), how you like to travel, foods you like and how long answers should be; places you travel to ask first. German imports land in their everyday kinds. Accents, dead keys, IME text and dictation keep bleib working for your draft, and a key pressed right after Add no longer loses the Add.

Every lock surface leads with the bleib mark, keeps Other Ways to Unlock beside the unlock button and stays calm while the passkey sheet is up; the popup unlocks in place. Activity's receipt reads like the chat's, switches are bleib yellow and confirm themselves without moving a row, Setup Check names each item with its state underneath, and the add shortcut has one name everywhere.

## 0.9.6 · 28 November 2026

bleib saves what you say only once you send it, and an AI counts as having seen a detail only once your message goes. Details go into your message as your own sentences, the receipt names exactly what was shared, and pills use short labels such as "Berlin" or "Gangplatz". Everyday memories such as tea, train travel or short answers are no longer Private, and asks speak up for trips, routes, cooking and cover letters in English and German. Always add now adds only where a chat needs that detail, and you can switch it off on the memory or for a whole category.

Tips appear beside what they teach, one at a time, each once, folded into the card they explain. Unlock from a chat opens a small window and brings you straight back. One passkey prompt creates your bleib where your passkey provider supports it.

A backup and recovery kit now restore everything in a new browser profile, and "Backup verified" means the backup restores. Settings restores from a backup in the window. The before-you-send check also spots card numbers and AWS keys. Export Readable Copy includes your receipts. Chat Access has one switch per AI, alerts share one layout, rule packs say who made them and can be removed, and approving a private share takes you back to the chat with the detail added.

## 0.9.5 · 28 November 2026

Use from bleib lists your memories at an empty message box, and one click adds the one you choose. Always add now really adds: after you choose it, those everyday details go in by themselves for that AI. Everyday memories such as your job, your city or a hobby are no longer Private by default; health, money, family, contact and identity details still ask every time.

Importing keeps everything by default, keeps sensitive details Private instead of dropping them, and saves and switches off that AI's memory in one step. Undo on the tour's first add keeps the tour going. Your library updates as soon as you save somewhere else.

The before-you-send check now catches secrets you type, not only ones you paste, and keeps its warning after Return. bleib never takes the keyboard from the message box. Window notifications sit under the toolbar and leave on their own. Shared with always matches your receipts. Creating with a passphrase asks for it twice. Firefox's suites run again, and passkeys need Firefox 150 with a PRF provider.

## 0.9.4 · 26 November 2026

Create your bleib in one step. New passkeys are saved under bleib.dev. If you set up a pilot passkey, you can move it after unlocking. You can still choose a passphrase.

Save your recovery kit and turn on encrypted backup together in Protect your bleib. bleib offers it as you start keeping memories. You can open it any time from Settings → Backup and recovery.

## 0.9.3 · 26 November 2026

Create your bleib, then save your recovery kit. After your first memory, bleib points you to encrypted backups. Bring memories from several AIs in one checklist. The empty wallet has one primary action, and chat notifications are yellow at the top centre.

## 0.9.2 · 26 November 2026

Add suggestions, first-share consent and before-you-send warnings now sit in a single compact row above the message box. About me stays plain text in the draft. The receipt and Undo appear in the top-right notification.

Choose Always add after adding the same kind twice in the same account and workspace. Private details still require approval. The store screenshots show the new layout.

## 0.9.1 · 26 November 2026

Keep working rules in your bleib and share them with approved apps. Bring in your existing instructions, review a team rule pack, or choose to write approved rules to a local tool file.

bleib can suggest a working rule when you repeat an instruction. Coding tools can opt into the same learning and keep their local rules files current after connection.

The About me chip now stays with the chat card when they appear together. The outlined bleib wordmark is consistent across screens and store artwork. Working-rule imports keep recognized private keys out of review and reject credentials in project names and paths.

## 0.9.0 · 26 November 2026

First browser pilot build for Chrome and Firefox. Set up an encrypted wallet, bring in memories from ChatGPT, Claude or Gemini, save everyday details, review suggestions in drafts and see a receipt for each share. The before-you-send check can flag likely secrets in a draft. Save an encrypted backup and recovery kit to restore in another browser profile.

Choose Always add for everyday details you want bleib to add while you stay in the same account and workspace. Switching accounts asks again. Private details always ask.

The project uses `0.9.x` for pilot builds. Bump the patch version in `extension/package.json` and its lockfile on each distributed update, and add an entry here. Both manifests and archive names take the version from `extension/package.json`. Use `1.0.0` for the first public release after acceptance, and keep store versions increasing.
