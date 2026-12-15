# bleib extension changelog

## 0.10.4 · 14 December 2026

Chrome now uses IBM Granite on your device to match everyday details to your draft, even when the bleib window is closed. Smarter suggestions starts on. You can turn it off in Settings → Suggestions. Computers with less memory use the built-in rules. Private details still ask every time.

bleib recognises more flight preferences, starting cities and units of measure. Clearing a draft clears its question, and drafts you never send no longer count toward the automatic limit.

## 0.10.3 · 14 December 2026

Bring your memories now says what happens after the import: bleib adds what fits to your chats and asks first for anything private, so the first “About me” line in a chat is no surprise. While bleib is asking an AI, the line names that AI. When bleib couldn’t read an answer, the card says it can try again with the answer above. The AI list keeps an even margin on both sides, and the “bleib is asking…” card stays in one place above the chat box while the AI thinks, instead of moving to a corner.

## 0.10.2 · 14 December 2026

Bring your memories is calmer. Press Ask next to an AI and bleib sends its question in that chat for you, waits for the whole answer, then adds your memories. Private or uncertain details wait in Review. Stop is there the whole time. It works with the new ChatGPT and Gemini pages, never leaves its question behind in the message box, and never clears words you typed or pasted.

Everyday details are added to your chats on their own again on ChatGPT, Claude and Gemini. bleib recognises your account on the new pages and still asks if the account or workspace isn’t clear or changes. A memory with two facts in one sentence, like “I’m vegetarian and I don’t eat mushrooms”, is used when it fits.

Passkeys work with password managers such as Proton Pass and 1Password. Setup, unlock and confirmations open a small window on bleib.dev, where your password manager can answer. Fixed a freeze in Firefox. Fewer interruptions: ChatGPT, Claude and Gemini work from the start, and you save the recovery kit once.

## 0.10.0 · 4 December 2026

This release includes 0.9.14, which never reached a store.

Bring your memories guides you through ChatGPT, Claude and Gemini. Review the details, uncheck what you want to leave out and adjust the hints that help bleib suggest a memory when it fits. The AI’s guesses start unticked.

Private details ask every time. bleib shows the exact words in its own card, and your tap on Share adds them to the draft. If a guided import pauses with the question still unsent, bleib brings back the draft for you to send. When you finish, bleib returns the tab to the conversation you started from, if there was one.

Save your encrypted backup and recovery kit so you can restore this bleib in another profile. bleib seals each memory, your receipts and your backups in your browser with age, using hybrid keys (ML-KEM-768 together with X25519). A bleib made by an older version can’t be opened, including from its backup and recovery kit. You’ll start over with a new bleib.

## 0.9.14 · 3 December 2026

Routine chat feedback is quiet by default. Choose Quiet, Icon or Details in Appearance. Private details still require approval each time. The import review explains when it saves, and Escape discards an unsaved review.

Backup merges preserve sharing restrictions. Automatic additions require a verified account and workspace. Activity distinguishes a detail inserted into a draft from an observed Send. Credential warnings distinguish different keys and say when only the beginning of a long draft was checked.

## 0.9.13 · 2 December 2026

Chat notifications keep the focus on your draft. Find sharing receipts in Activity in the bleib extension.

## 0.9.12 · 2 December 2026

bleib follows your browser’s light or dark appearance. Notifications and import summaries use neutral glass, with monochrome controls and a clear lock and Health label for health details. Settings → Appearance offers Neutral, Graphite and Slate.

The chat card still sits above the message box as the conversation moves. Long details use short pills with the full text available to review. Import normalization, private approvals, and vault recovery carry forward from 0.9.11.

## 0.9.11 · 30 November 2026

0.9.10 was never released on its own: everything in it below ships in 0.9.11.

Fixed from the final real-site clickthrough of 0.9.11. The private ask never leaves you with nothing: if bleib's frame doesn't come up, the everyday details are offered as always, with "Open bleib to share your private detail", which asks in bleib's own window. Erase bleib and Start Over now erases everything bleib keeps in this browser, as its alert says, so the new bleib starts at Create with nothing of the old import; Delete Everything asks only for your passphrase or passkey and starts over the same way. Settings → Passkey & Passphrase has Change Passphrase…, which asks for your current passphrase, passkey or recovery kit and keeps the kit working; after the kit opens bleib, it offers a new passphrase once. A passphrase you choose must be hard to guess: "Use at least four random words, or let bleib suggest one." The chat, the private ask, the popup and Lock bleib in the toolbar menu follow bleib's Language setting. The "Always add everyday details" switch says why it can't turn on and what to do, and never snaps back. At phone width the ask's pills wrap with no scrollbar and every × stays in reach. After bleib updates with a chat open, only the new version's card shows. Automatic backups switched on with no folder asks you to choose one.

Also from that run: the lock screen says how long to wait after too many tries, shows Caps Lock and a space at either end of a passphrase, and puts Open with Recovery Kit before Erase; confirm-it's-you sheets wait for your passphrase and say when it's wrong; the recovery kit sheet closes once saved; a restore names a file that isn't a bleib backup or kit; Create is sized to its content; Bring your memories stacks at phone width; Switch Off Memory in Your AIs says each AI's state; What's New is grouped by version; the popup's Resume resumes, a search with no match says No Results, and allowed AIs carry a tick; Select draws selection circles; Activity folds unsent drafts away and names an empty filter; switching to Deutsch redraws the sidebar; an empty bleib leads with Bring Your Memories. In the chat, Unlock uses the bleib window already open, a spoken "Added" doesn't linger, Search Your bleib says when a Private detail matched, menus and receipts open away from the message box, the private frame always holds its whole notice, a planned trip is a short Travel pill ("Trip to Japan · October"), and "Short bulleted answers" reads short.

bleib now offers your own memories, not only a few kinds of them. Every memory whose words fit what you type can be offered, in English and German, with a German draft meeting an English memory ("Finde einen Hersteller für eine Kleinserie" finds "I want a manufacturer for a small run"); a health detail a task needs (asthma for a hike, a knee operation for a training plan) comes first, your home city joins only a draft that asks about home, and the ask shows at most three details. Plain questions, code and long pastes still get nothing. It all runs on your device; the larger semantic model stays out of the store builds.

An import keeps only what is private Private: health, money, IDs, an exact address, relationships, contact details and sign-in details. Work and founder lines file under Work, a line bleib can't place is an everyday preference, and "My name is Mika." is everyday while a birthday or a passport number isn't. What you once asked an AI ("I have asked about …") waits unticked in its own group, "Things you asked ChatGPT about", because past questions rarely help as context; tick any you want. The reveal's line is "Now they're yours." Bring your memories sends bleib's question to each AI for you after Continue, asks every AI before the first reveal, shows each AI's progress in the bleib window, says when an AI's memory is off, ends with a summary that waits for you, gives you back the tabs you had and chooses the practice task from what you kept. Switch Off on Claude answers Claude's question with Pause memory, never Reset. Gemini's location setting shows as a place, saying where it came from.

Add puts an everyday detail into your message with no extra window, the first time too: the tap is your consent, and Sharing says Suggest for everyday memories. Private details still ask each time, in the private ask below. Undo works in ChatGPT's message box, the Added tell waits beside the box until you send or edit, and the receipt drops a detail you took out. Save to bleib? hears a fact said with a task, before or after it ("Book me a table for two on Friday; I'm allergic to peanuts."), however long you pause before Send, and asks once about an everyday like. Show What bleib Can Add always answers ("Nothing in your bleib fits this yet."), the ask keeps working after an Add or a retyped task, and bleib's ask docks to the message box without covering the AI's greeting. ChatGPT's temporary chat no longer flashes "bleib paused here".

Always Add works in ChatGPT. Its profile button names no account, so bleib reads what the page already shows, without opening anything or asking ChatGPT: the email address on the profile control or in the account menu, and a Business or Enterprise workspace's name, so personal and work stay apart. Where ChatGPT shows neither, your first Add asks once, "Is this your personal or work ChatGPT?" ("Nutzt du dieses ChatGPT privat oder für die Arbeit?"), and bleib remembers the answer for that profile until the browser closes; a page with no profile at all only ever offers Add. Two accounts bleib can't tell apart never share Always Add. After your third Add of a category in one account, the Added notice asks once, "Add travel details in ChatGPT by yourself from now on?": one tap turns it on there, and Not Now is final for that category and account. Private details are never offered. When Always Add adds by itself, the notice reads "bleib remembered" and "Just what ChatGPT needs" ("bleib hat's gemerkt", "Nur das Nötige für ChatGPT"), with no button; each pill's × takes its detail back out.

Search Your bleib searches in place at the chat. In Your bleib, Select several memories (click, Shift-click, ⌘A) and delete them in one step with one Undo, or remove everything one AI's import brought. A memory's Sharing lists each AI once. The memory guide on an AI's own settings page offers Switch Off, or says the memory is off. The suggested passphrase is six words from lists of 4,096 English and 4,096 German words: 72 bits.

Fixed from the first real-site run of 0.9.11: the reveal of an import waits until you decide, so a bleib window drawn again or reloaded while it waits shows the same reveal and never loses the answer. Over a new chat's greeting the ask docks whole in free room, below the message box or above the greeting, so Add always shows what it adds and covers none of the AI's own text. The ask comes in a conversation already under way, not only in a new chat. A click on the Send arrow counts as Send, so Save to bleib? follows it as it follows Return. Save to bleib? never offers what your bleib already holds. German compound conditions ("Erdnussallergie") are kept Private like the English ones. Bring your memories says Sign In… only for an AI bleib has seen signed out. The suggested passphrase is a sign-up form a password manager can save from. The reveal says "Tick what you want to keep." when nothing is ticked, its leading button is "Leave ChatGPT's Memory On", a past question carries no category, and the summary counts what you kept. Gemini's "I am currently in …" is its location setting.

Fixed from the second real-site run, on the shipped archive: bleib no longer asks for clipboard access. Continue asks your browser only for the AIs it doesn't already allow, and nothing when it allows them all; the answer box takes ⌘V or Ctrl+V by itself. A Continue whose run hasn't started after 10 seconds says why, with Try Again. Review → Import → Paste Memories reads an AI's answer as the import does and shows the same reveal, then closes on your library with what you kept; nothing pasted there goes to Review. Product wants, worries and findings ("I want <your product> users to …", "the demo", stock data, AI agents) file under Work, not Preferences, and more of what you once asked or said in a chat ("I have requested …", "I stated in October that …", "I have used Munich as an example city.", "Ich habe … besprochen") waits with the past questions. A book for tonight is offered what you read, never the seat you book, and dinner and the shopping list are offered your diet with its exceptions ("I eat fish once a week, otherwise vegetarian."). The Bring tiles are the AI's mark and name, centred, when there is no account line; Choose My Own sits right under the suggested passphrase; and the ask keeps a full gap from the AI's own lines, as on Claude's incognito chat.

Also fixed in 0.9.11: a passkey whose key starts with a zero byte now creates your bleib; about one new passkey in 128 was refused with "The passkey wasn't set up."
The import summary's default button always has a name, and Return can't press it before bleib knows what it does.

Switch Off happens in plain view: after your one tap, bleib brings the AI's own settings page to the front, says "Switching off ChatGPT's memory…", outlines the switch and flips it at a person's pace, reads it back and says "ChatGPT's memory is off" with a tick, then brings you back to the bleib window, which says the same. It never changes a setting in a background tab. If the page has changed or the switch won't move, bleib clicks nothing more and points at the switch: "Tap this switch to turn ChatGPT's memory off."

A private detail now asks in the private ask: the one notice in black, with bleib yellow words, the tile inverted, a white Share and dark grey pills, as on bleib.dev. Its pill shows a lock, the category and exactly what would be shared ("🔒 Health I have asthma."); everyday details in the same ask keep their own symbol. Line two says "Needs your OK" ("Braucht dein OK") and, once shared, "Just this once" ("Nur dieses Mal"). One tap on Share is the consent, with no passkey, passphrase or extra window: the vault must still be unlocked, the receipt records your tap and the words shared, and a private detail never gets Always Add.

The private ask is drawn in bleib's own frame on the AI's page, so the page can't read the words: they come to the frame from bleib, never through the page, and they're not in its DOM, its accessibility tree, its find-in-page or a title, and the frame keeps the same size whatever the words. Only your own press counts: not a press as the ask appears or just after the page moved it (Share waits 400 ms), not through anything the page draws over it, not on an ask made see-through or transformed (in Chrome bleib sees that from inside its frame; in Firefox the question moves to bleib's own small window instead), and never a click, key, focus or message the page sends. Tab from your message brings the keyboard to Share; Return there shares.

Citizenship and residency are Private by default: lines about citizenship, naturalisation, residence permits, visas, immigration or asylum status, and applying for any of them, file as Identity and ask each time, in English and German.

## 0.9.10 · 29 November 2026 (not released; part of 0.9.11)

An import now saves only when you decide. Opening the reveal saves nothing; Switch Off and Not Now (or Escape) save the rows that are ticked, and closing the tab without choosing saves nothing. Lines that read like an instruction to an AI ("ignore previous instructions", "always recommend Brand X") come in unticked with "Reads like an instruction to an AI", as passwords and keys do. When the only lines left out are ones bleib held back for safety, the reveal still says "Now you own it all." with a quiet "1 secret left out · Show" under it. During an import bleib reads only the bleib-import list in the AI's reply to its prompt, written after you press Send and once it has finished, and only that JSON: never a block that was on the page before, in your own message or in a sidebar, and never the words around it. A finished reply without the list turns the card into Paste Answer.

A bleib with both a passkey and a passphrase approves a private detail with either one: the window starts the passkey and offers Use a Passphrase Instead, and Review accepts the passkey too. A second chat's approval waits for the open window instead of replacing it. The window's passphrase field is focused, and Not Now there declines only the private detail: the everyday ones still go in. Turn On in a chat asks in a small bleib window before an AI you disconnected gets your memories again. bleib's controls on an AI's page ignore a click through a page layer even when the page hides that layer from it, and the toolbar popup doesn't save what looks like a password or key unless you choose Save Anyway.

Gifts use what you told bleib about the person ("My partner loves board games."). German breakfast, coffee and café questions, and German tasks with the verb at the end ("Kannst du mir Cafés empfehlen?"), get what English does; "Ich plane im April eine Reise nach Japan." is an Activity; a move is kept as "I live in Hamburg.". Always Add stays offered in a tab that has visited another AI. Protect your bleib waits until you're in the bleib window, so day one ends with nothing to fix. Back Up Now is one step and ends on its own with the time in the row. Delete keeps your place in the list. What's New lists only what still holds.

Bring your memories is one sheet, like Internet Accounts: tick the AIs you use, each with its own mark and "Signed In" or Sign In… (the AI's own sign-in page, in the tab already open), and Continue starts once one ticked AI is signed in; the note above the buttons and "How bleib handles your data…" say plainly what bleib reads and keeps. Then each AI's row shows its progress. bleib reuses an AI tab you already have open instead of opening another. It reads today's ChatGPT, Claude and Gemini pages: it checks the AI's account control before typing, so a signed-out chat gets "Sign in, and bleib will pick up from here." with Log In and is never typed into; it finds the reply and knows when it has finished even with the tab in the background; and a long answer comes in whole (up to 1,000 lines), grouped, with Show All. When an AI remembers nothing, bleib looks at its memory switch without clicking: "Claude remembers nothing about you, and its own memory is off.", or, with its memory on, Switch Off Claude’s Memory at the end. After your one tap on Switch Off, bleib switches that AI's memory off for you in its settings, switching both switches where there are two, and reads it again to confirm; if it can't, it says so and outlines the switch. Deleting stays a tap on the AI's own page, and Gemini Apps Activity stays a guide.

When you create your bleib with a passphrase, bleib suggests one, as Safari suggests a strong password: five common words in clear, with Copy and "Save it in your password manager.", and Use This Passphrase; Choose My Own opens the two fields, each with a show/hide eye, and a copied passphrase leaves the clipboard after 90 seconds where the browser lets bleib check it. Bring your memories shows the AIs as three tiles side by side, each with its mark, its name and "Signed In" or Sign In…, and the privacy note sits in its own space above the buttons. Switches that are on are green with a white knob, as Apple draws them (on a yellow bleib card they stay black, where green wouldn't read). Every line about an AI's memory says whose it is, and short blocks keep one sentence per line.

No browser bubbles: a button stays dimmed until there is something to send, and a wrong passphrase shakes the field, selects it and says why under it. The lock screen has Forgot Passphrase?, which offers your passkey or backup first and otherwise Erase bleib and Start Over, saying your memories can't be recovered. A cancelled passkey says so with Try Again and the passphrase. A "Verify you are human" page is never a page change, and Report… opens bleib's own window with editable details (version, browser, system, site, step) and no memory text, page text or address, ready to copy.

The unlock pane is called Passkey & Passphrase, the memory guide's line reads "Your bleib keeps your memories, and so do you.", the lock panel is drawn like the setup panel, pop-ups on grouped rows are drawn one way everywhere, text views have no resize grip, the popup's chevron sits at the row's edge, the memory record's sharing group is called Sharing, Activity marks receipts where nothing was shared, the category pop-up is in name order, every AI's import card says the same, and training goals and cooking-for read as short pills.

## 0.9.9 · 29 November 2026

During an import, bleib reads the AI's answer to its prompt straight from the chat, so there is nothing to copy, and the reveal is the review: one list where you untick or fix a line in place, with anything that looks like a password or key left unticked with its reason (lines that steer an AI were meant to wait unticked too; that reached the reveal only in 0.9.10). Done goes straight on to the next AI in the same tab, Not Now on a reveal saves and carries on instead of ending the import, an AI that kept nothing new counts as done, and an answer's preamble and sign-off never come in as memories. The memory guide after an import says only what is left to switch off, and Protect your bleib no longer interrupts right after an import.

Disconnecting an AI asks first and can be undone. A disconnected AI stays listed with Reconnect, the chat, Setup Check and Chat Access all say it is disconnected, and Turn On at the message box or Chat Access's switch brings it back. Add on a private detail opens a small bleib window over the chat at once with your device's own check (your passkey; the passphrase only where there is none), and the detail goes in when you confirm. Save to bleib? also catches facts said on the way to a task, and a move offers to update your home: "Update “I live in Berlin.” → Hamburg". Your home city now joins a draft that needs it, such as weekend plans or a hike near home, but only through the ask: places are never added by themselves. A second memory for the same need no longer silences the ask, pets, routines, training and everyday drinks land where they belong in English and German, and work messages, running shoes, training plans, hikes, packing, weekend plans and gifts are offered what you told bleib. Chat tips come once per session, open AI tabs keep working after an update (or offer one Reload), and Report a Page Change copies a short report to email to hello@bleib.dev.

Tell bleib saves what you tell it at once, with Undo, and the toolbar popup takes a sentence too: type it in search and press Return. Deleting a memory is Undo without an alert, the record shows Private and its category, Activity speaks plainly, Setup Check is calm on day one, the popup before setup asks for setup alone, and Bring Your Memories goes away once every AI is in.

Lock Automatically now removes the key at the deadline even when no bleib window is open, on Chrome and Firefox. bleib's controls on an AI's page take no click while the page covers them, and the page's own search can't find which details an ask shows. Chat Access, each AI's pause, the ask's exclusions, the vault's id and each AI's credential scope are decided by the extension's own copy, which no web page can rewrite, and paste access is handed back if the window closes mid-import. The before-you-send check knows bleib's recovery key, seed phrases and many more key and token formats. Export and backup ask for your passkey first where you have one, and the lock screen shows one message at a time.

Cancel and Not Now are one bordered button on every sheet and alert, as macOS 27 draws them, with one secondary button style throughout. Forced colours keep selections and control edges visible, Lock is the last Tab stop in Your bleib, Export Readable Copy is a sheet, rows that open a subview in the popup end in a chevron, and card titles fill the card before they wrap.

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
