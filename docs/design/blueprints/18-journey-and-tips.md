# Journey and tips

## Apple original

Teach each feature at the moment it becomes useful, never up front, with TipKit: a tip appears beside the control it explains, points at it, shows once, and goes away for good when the person does the thing. Safari AutoFill and iCloud Keychain set the tone in the AIs: present at the field when there is something to fill, invisible otherwise, and never in the way of typing or Send. [HIG · Offering help](https://developer.apple.com/design/human-interface-guidelines/offering-help) · [TipKit](https://developer.apple.com/documentation/tipkit) · [WWDC23 · Make features discoverable with TipKit](https://developer.apple.com/videos/play/wwdc2023/10229/) · [Apple Support · Safari AutoFill](https://support.apple.com/guide/safari/autofill-ibrwa005/mac) · [Apple Support · Passwords](https://support.apple.com/guide/passwords/welcome/mac)

## Rules

- **One tip at a time** per document, chosen by `nextTip` from the rules in `extension/src/tip-catalog.ts` (priority order per surface). Tips state (`bleibTipsV1` in `chrome.storage.local`) is shared by the wallet, the popup and every chat page, and **Settings → Reset Tips** clears it.
- **Each tip shows once** (`maxDisplays`, default 1). Its × closes it for good; its action or the thing it teaches (`invalidatedBy`, as TipKit's `invalidate(reason: .actionPerformed)`) retires it.
- **Moments, not nags.** A chat tip is offered only by the moment it teaches (`onlyTips(...)`), so a save never presents the ask's tip. Moment tips have no cooldown; nudges (Use from bleib, import an AI, Connect an app) keep the surface's one-day cooldown and wait for counts and days (`after`, `ageDays`).
- **At the control.** In the AIs a tip is never a second yellow card on top of another (loop-1 P2-1; tips stay bleib yellow, founder item 20). Over an ask (Add, Always Add, Replace, Save to bleib?, Make it a rule?) it folds into the ask as TipKit's inline tip: the card's first section, parted from the ask's row by a hairline, so the row stays on the composer and nothing covers the composer, the typed text or Send. In a tell (Added, Saved, Added for you) it is the tell's last section, under what it explains, and the tell then stays 8 s in all (`--notification-tip-time`), counted from when it appeared. Only Use from bleib, which is a key rather than a card, gets a TipKit popover with its arrow at the key; it lives in the shadow root's own tip layer, never inside the composer surface, and leaves with the key. Each kind of ask retires only its own tip on its first use (`add-ask-used`, `warning-used`, `save-ask-used`, `rule-ask-used`, `always-used`), on the click rather than the press, so the card never changes under the pointer. Tip sentences name the action (“Remove any detail…”), never a symbol such as ×. The owner window and popup only get tips for things done there.
- **Counted when seen, shared safely.** A tip counts as shown once its place has taken it, so a tip whose card went away meanwhile teaches the next time. One document presents one tip at a time. Every tab merges its record with the others' (counts and closed tips only grow, first times only shrink); Reset Tips starts a new generation that wins over older records.
- **Protection is paced by the background** (decision 12): `needs-protection` and the capture reply's `suggestProtection` allow at most one automatic offer a day across surfaces, and the protect rules only add the one-at-a-time lock. The background's triggers are decision 12's (first import, third saved memory or first private memory), which stand in for “about five memories or three days”.
- **Private by design.** Events are counts and first times only. The coding signal (`looksLikeCode`) counts code-like drafts; no draft text is stored.

## Anatomy

A tip is TipKit's `TipView` (macOS 27) in bleib yellow, with the yellow-card profile's colours (`--notice-*` in `design.css`):

- **Symbol** (16 px lightbulb) at the leading edge, centred on the title's first line.
- **Title** in the headline style (13/16, semibold), wrapping under itself.
- **Message** in the secondary colour (`--notice-secondary`) directly under the title, with no gap beyond the line.
- **Actions**, when a tip has them, as text buttons in a row below a hairline (`--notice-hairline`), in the action colour (`--notice-action`) at normal weight, never bold, aligned with the title.
- **Close** at the top trailing edge, centred on the title's first line: the same 18 px circle × as every pill (`.notice-x`), named “Close tip” (“Tipp schließen”).
- **Insets** 12 px on every side (`--tip-inset`).

The popover variant adds the shadow and the arrow at its control; the inline variant is the same card in place, and folded into a chat card it takes that card's colour, edge and shadow. `test/geometry.mjs` measures each shown tip: symmetric insets, symbol and × on the title's first line, message under the title, a hairline above the actions and plain-weight actions.

## The journey

| Moment | What bleib does | What the person learns |
| --- | --- | --- |
| Install, setup | Setup Assistant, then the wallet | Library tips: chat access first, then answers and Try it in a chat |
| First visit to an AI | Nothing until the composer is focused and empty: Use from bleib rests there (AutoFill's key) | After three visits, Use from bleib and Alt+Shift+U |
| First ask (first share) | The compact ask, 8 px above the composer | Add puts it in your message; removing a pill leaves that detail out |
| First Add | The Added tell, top centre, with View receipt and × per pill | Every add has a receipt; removing a pill takes that detail back out |
| Second one-time Add of a kind | Always add appears in the ask (decision 9) | What Always add does and where to turn it off |
| First automatic add | The Added tell without an ask | It was your Always add, in this account only |
| First quiet save | Saved. It's yours now. with × on the pill | × takes it back out of your bleib |
| First private save | Save to bleib? at the composer | Private things ask first and only you can open them |
| First secret in a draft | The before-you-send row: Replace, … and × | bleib checks before you send; the site can read the box even before you press Send |
| A repeated instruction | Make it a rule? at the composer | A rule goes to every AI when it fits |
| A few saves in | Protect your bleib, once a day at most | The recovery kit and automatic backup |
| Several days of visits to an AI not yet imported | One gentle nudge at Use from bleib | Bring what that AI knows |
| Drafts that look like code | Connect an app, in the wallet and the popup | bleib works in coding tools too |
| Review, Activity | First visit to each | What waits there and why |
| After an update that changes a default or adds something automatic | One What's New tell, top centre in the owner window on open (decision 10), with Settings when it names a place; retired as soon as it shows, so no other surface repeats it | What changed and where to change it; Settings → About → What's New keeps the list |

## Every tip

| Id | Surface and placement | Rule | Copy (EN / DE) | Apple reference |
| --- | --- | --- | --- | --- |
| `chat-access` | Library band | Outranks all while no AI is allowed; cooldown 0 | Use bleib in your AIs — Choose the AIs where bleib can check your drafts. [Choose AIs] / Nutze bleib in deinen KIs — Wähl die KIs, in denen bleib deine Entwürfe prüfen darf. [KIs auswählen] | Safari's website permissions |
| `passkey-domain` | Library band | After unlocking with a pilot passkey; up to 3 times (decision 13) | Move your passkey to bleib.dev — So your password manager can offer it on every device. [Move Passkey] / Passkey zu bleib.dev verschieben — Damit dein Passwortmanager ihn auf jedem Gerät anbietet. [Passkey verschieben] | Passwords' upgrade to passkey |
| `protect` | Library band, popup, chat inline under Saved | Background-paced (`needs-protection`, `suggestProtection`), reminder, one offer a day | Protect your bleib — The recovery kit gets you back in if you lose your passkey (forget your passphrase). [Set Up Protection] / Dein bleib schützen — Mit dem Paket kommst du wieder rein, falls du deinen Passkey verlierst (deine Passphrase vergisst). [Schutz einrichten] | iCloud Keychain recovery, Time Machine's first offer |
| `answers` | Library band | With memories, once | How do you like answers? — Tell bleib once, and every AI gets it right. [Choose] / Wie magst du Antworten? — Sag es bleib einmal, und jede KI macht es richtig. [Auswählen] | TipKit inline tip |
| `try-chat` | Library band | With memories, until bleib has added something in a chat | Try it in a chat — Ask an AI about something you saved. [Choose an AI] / Probier es im Chat — Frag eine KI nach etwas, das du gespeichert hast. [KI auswählen] | TipKit inline tip |
| `shortcut` | Popover at New memory (inline below 45em) | After 3 manual adds; retired by using ⌘N | Add faster — Press ⌘N for a new memory. / Schneller hinzufügen — Drück ⌘N für eine neue Erinnerung. | TipKit popover, keyboard shortcut tips |
| `connect-app` | Library band, popup | After 3 code-like drafts in the AIs; retired by connecting an app | Use bleib in your coding tools — Connect Claude Code, Cursor or Codex, and they follow your rules too. [Connect an App] / Nutze bleib in deinen Coding-Tools — Verbinde Claude Code, Cursor oder Codex, dann halten auch sie sich an deine Regeln. [App verbinden] | TipKit parameter-driven tip |
| `first-visit-review` | Review band | First visit | Keep what's right — Imports and anything bleib wasn't sure about wait here for you. / Behalte, was stimmt — Importe und alles, bei dem bleib unsicher war, warten hier auf dich. | TipKit inline tip |
| `first-visit-activity` | Activity band | First visit | Every share has a receipt — See what each AI got, and when. / Jede Weitergabe hat einen Beleg — Sieh, was jede KI bekommen hat und wann. | Safari Privacy Report |
| `first-warning` | Chat, folded into the before-you-send row as its first section | First warning; retired by Replace or any use of the warning | bleib checks before you send — Replace puts a placeholder in your draft. The site can read your message as soon as it’s in the box, even before you press Send. / bleib prüft vor dem Senden — Ersetzen setzt einen Platzhalter in deinen Entwurf. Die Seite kann deine Nachricht lesen, sobald sie im Feld steht, auch vor dem Senden. | Safari's weak-password warning at the field |
| `always-add` | Chat, folded into the ask as its first section | First time Always add is offered; retired by choosing it or using that ask | Always add, if you like — bleib then adds these for you in this account, without asking. You can switch it off any time. / Immer hinzufügen, wenn du magst — Dann fügt bleib sie in diesem Konto ohne Nachfrage für dich hinzu. Du kannst das jederzeit ausschalten. | AutoFill's “Use automatically” |
| `first-card` | Chat, folded into the first ask as its first section; kept while typing on refreshes the ask | First ask; retired by the first use of an Add ask (Add, a pill's ×, Escape) | Add it to your message — Remove any detail you don’t want. Once it’s in the box, the site can read it, even before you press Send. / Füg es deiner Nachricht hinzu — Nimm raus, was nicht mit soll. Sobald es im Feld steht, kann die Seite es lesen, auch vor dem Senden. | AutoFill suggestion at the field |
| `first-automatic` | Chat, folded into the Added tell as its last section | First automatic add | Added for you — You chose Always add for these, in this account only. Remove any you don’t want here. / Für dich hinzugefügt — Für diese hast du Immer hinzufügen gewählt, nur in diesem Konto. Nimm raus, was hier nicht mit soll. | Notification Center banner |
| `first-added` | Chat, folded into the Added tell as its last section | First Add; retired by opening a receipt | Every add has a receipt — View receipt shows what went into this draft. Remove a detail to take it back out. / Jedes Hinzufügen hat einen Beleg — „Beleg ansehen“ zeigt, was in diesen Entwurf kam. Nimmst du eine Angabe raus, ist sie wieder draußen. | Safari Privacy Report |
| `first-save-ask` | Chat, folded into Save to bleib? as its first section | First private save; retired by using that ask | Private things ask first — Save keeps it in your bleib, where only you can open it. / Privates fragt zuerst — Speichern legt es in dein bleib. Nur du kannst es öffnen. | Passwords' save prompt |
| `first-saved` | Chat, folded into the Saved tell as its last section | First quiet save | Saved means yours — Remove a detail to take it back out of your bleib. / Gespeichert heißt: deins — Nimmst du eine Angabe raus, ist sie wieder aus deinem bleib. | Notification Center banner |
| `working-rule` | Chat, folded into Make it a rule? as its first section | First rule offer; retired by saving a rule or using that ask | Say it once — A rule goes to every AI you use, when it fits. You can change it in your bleib. / Einmal sagen reicht — Eine Regel bekommt jede KI, die du nutzt, wenn sie passt. Ändern kannst du sie in deinem bleib. | TipKit popover |
| `use-from-bleib` | Chat, popover over Use from bleib (or its picks menu) at the focused, empty composer, once the key has settled | After 3 chat visits, one-day cooldown; retired by a manual fill | Add from your bleib — Choose what this AI should know. Or press Alt+Shift+U. / Aus deinem bleib einfügen — Wähl, was diese KI wissen soll. Oder drück Alt+Shift+U. | AutoFill's key in the field |
| `import-chatgpt`, `import-claude`, `import-gemini` | Chat, popover over Use from bleib in that AI | After any import, 5 visits to that AI over at least 3 days, one-day cooldown; retired by importing from it | Bring what {AI} knows — Import it once, and every AI you use can have it. [Import from {AI}] / Hol, was {AI} weiß — Einmal importieren, dann hat es jede KI, die du nutzt. [Aus {AI} importieren] | Safari's Import from another browser |

## In-page controls the tips point at

- **Use from bleib** (`composerUse`): a 28 px yellow tile with the black mark, 8 px above the composer's leading edge, only while the composer is focused and empty. Manual fill is also in the popup (“Use from bleib in this chat”) and on Alt+Shift+U with an empty draft. It replaces the resting bottom-right capsule (P1-11).
- **The compact ask** (`chatAsk`): one 40 px row with no trailing ×; each pill's × leaves a detail out and the last one dismisses the ask, as Escape does. The before-you-send row leads with the warning symbol and keeps Replace and its ×, with Not a secret and Send anyway in the 24 px … menu (P2-18). The locked state is the same row with Unlock and ×.
- **Tells** (`chatTells`): top centre, one at a time, about 6 s, paused by hover, focus or a tip about them.

## Verification

`test/unit.mjs` checks every rule (`nextTip`, `tipEligible`, `onlyTips`), EN and DE copy for every tip, and the code signal. `test/chrome-chat-moments.mjs`, run by `test/chrome-geometry.mjs`, captures each in-page moment on the ChatGPT, Claude and Gemini fixtures in light and dark, English and German, and fails on geometry, on a tip that covers the composer or Send or leaves the window, on an ask that is not 8 px above the composer on its leading edge or is wider than it, on any composer movement, and on more than one tell.
