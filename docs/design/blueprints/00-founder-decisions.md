# Founder decisions and Claude's corrections (these override the blueprints where they differ)

Claude reviewed every blueprint against its Apple original. The Apple models are right. These corrections bring them in line with decisions the founder has already made:

1. **New memory is the centred "Tell bleib" chat sheet** that run AV builds: a blurred backdrop, the site's composer, a small conversation, and Done. It is **not** the staged form in the detail column that `02-your-bleib.md` describes. "+" and ⌘N open that sheet everywhere.
2. **A memory is one sentence. There's no separate Title.** The list row and the detail heading show the memory sentence itself ("I'm vegetarian."), and Edit has one text field for it, plus Category and Private. Never show the same thing twice; the founder has rejected "Vegetarian / I am vegetarian" before. The detail heading uses the title style and wraps; the list row ellipsizes.
3. **Delete: fewer controls.** Delete appears at the bottom of the edit form as a destructive button (as in Passwords edit), in the context menu, and with the Delete key on a selected row. All go through the delete alert. Don't add a "More" button to the detail header.
4. **Success moments use the founder's human voice,** never flat status text. These are the approved starting points (EN; write the DE natively, never translate):
   - **Setup:** "That's it. Your bleib is yours, and only yours."
   - **Import:** replaced on 28 Nov by the reveal, the import sheet's own last step: "This is what {AI} kept about you." with the count, the list, "Now they’re yours." (0.10 spec, LOOPFIX 6) and Switch Off {AI}'s Memory ([blueprint 08](08-first-run-import.md)).
   - **Provider Memory off:** "{AI} won't keep new memories." with "Your bleib keeps your memories, and so do you." (loop 5 copy rule: every label says whose thing it is) (loop 5: the headline now says only what switching Memory off does, so the line names what bleib keeps; was "Your bleib does, so do you.")
   - **First Added:** "{AI} knows just enough. Nothing more."
   - **Backup:** "Backed up. Lose the laptop, keep the memories."
   - **Passkey:** "Just your face or fingerprint from now on."
   - **Before-you-send:** "Your API key stayed with you."
   - **Saved from Tell bleib or a chat:** "Saved. It's yours now." with the detail pills and Undo.
   - **Deleted:** "Gone from your bleib." with Undo.

   Each is a drawn yellow tick, one short headline and one line, at most.
5. **Already decided, so keep:**
   - **Navigation:** four sidebar items (Your bleib, Review, Activity, Settings). Lock is the window toolbar's trailing button (lock symbol), a Lock command in the navigation menu, and automatic locking. Never at the foot of the sidebar (HIG Sidebars: avoid critical actions at the bottom; corrected 27 Nov against macOS 27). Place, key and timer: decision 14.
   - **Brand components from bleib.dev:** buttons, pills, the toggle, the composer and the window.
   - **Import:** bleib fills the prompt, the person presses Send and copies the answer, then "Paste answer". bleib never reads AI output by itself and never sends.
   - **Provider settings:** the person flips the provider's Memory switch themselves.
   - **Consent:** in a chat the Add tap is the consent for an everyday detail, the first time too (LOOPFIX 6, finding 16); sensitive kinds always ask: in a chat in the private ask, bleib's own black notice in its own frame, where one tap on Share is the consent (30 Nov 2026: no passkey); elsewhere with the approval window.
   - **Permissions:** each AI's site access is requested when it's needed.
   - **Firefox:** passphrase first.

## Added 26 Nov, after the founder saw run AV (verbatim, angry)

6. **Every bleib notification is the website's bleib card, exactly.** "This is not how we show the notifications in the browser??? We have the notifications as we have on the website???" The card is `site/src/components/BleibCard.astro` in `/home/roux/Documents/bleib`:
   - **container:** fill background, radius 14, padding 10 / 10 / 10 / 12, gap 8;
   - **header:** the bleib mark in its 22 px app tile, then the title in the footnote style and secondary colour ("Saved to bleib" / "In bleib gespeichert", "Added from bleib", …);
   - **pills:** one per detail, with its 14 px symbol, weight 500, on the cell colour, fully rounded;
   - **undo:** removable pills end in the small ×. Tapping × takes that detail out again, and that **is** the undo. No separate big Undo button.

   Use this one component for every notification and card bleib shows: in ChatGPT, Claude and Gemini (Added, Saved, Save to bleib?, receipts), as the reply in "Tell bleib", and in the owner window wherever a save or add is confirmed. Where a card needs a decision ("Save to bleib?"), add only our site buttons below the pills, never another layout. The human-voice success line (decision 4) may replace the title text, but the card stays the same. Add a design check that every notification is this component at the site's computed geometry.
7. **Switches in the desktop window are too big.** "The toggle is so much bigger than the rest??? Is this how apple has it?" No. 51 × 31 is the iPhone size, which goes with iOS's 17 pt text. On the Mac, System Settings uses a smaller switch scaled to its 13 pt rows. Keep the site's switch look exactly (white knob, shadow, green, motion) but size it to the macOS control size for 13/16 rows. Derive the size from the macOS System Settings switch relative to its row text in Apple's public macOS 27 screenshots, and document the measurement. Keep the 51 × 31 iOS size only where the surface uses iOS-sized type (e.g. a 360 px layout, if Apple would). Add the size to the design file and a check that switch height matches the row's control size.
8. **Where in-chat cards appear: asks near the box, tells at the top right.** Founder, verbatim: "realistically we can't put a notification between the input bar and the chat box", "it shouldn't push the chat box up, it should actually appear above it", then "Would it make sense to always have it top right… where the extensions are? What is the best UX? For users saying 'add it' we need it differently to 'bleib saved x y and z'."
   - **Asks: anything that needs a decision about what the person is typing,** at the message box. That covers "Add to your message?", "Save to bleib?" for sensitive or uncertain items, the before-you-send warning, and first-share consent. These float **directly above the message box**: a layer over the bottom of the conversation, 8 px above the box, aligned to its leading edge, no wider than the box. They never push the box or the page (layout shift 0), follow the box as it grows, resizes or scrolls, never cover the typed text or Send, and stay until answered or dismissed. Apple precedent: AutoFill suggestions appear at the field.
   - **Tells: bleib did something and needs nothing from the person.** "Added from bleib", "Saved to bleib: X, Y, Z", receipts, and background events (export arrived, backup paused). These appear at the **top right of the page, just below where the bleib icon sits in the toolbar**, sliding in from the top like Chrome's own "Password saved" bubble and macOS notifications.
     - **Layout:** the same site BleibCard, at most one at a time; several saves merge into one card ("Saved to bleib" with all the pills).
     - **Timing:** they leave on their own after about 6 s. Hover or focus pauses that, and the × on a pill is the undo.
     - **Badge:** the bleib toolbar icon briefly shows a small tick badge (`chrome.action.setBadgeText`), so the confirmation is also findable from the icon.
     - **Never:** they never cover the site's own top-right controls for longer than the card's own lifetime, and never steal focus.

9. **FIX: compact asks follow Safari AutoFill.** Add, first-share and the before-you-send check use one 40 px row at the same 8 px composer gap. The row has a 16 px mark, the offered pills or the warning, compact actions, and a quiet dismissal. Keep the exact everyday preview available on its pill. Keep the About me text in the draft and the receipt and Undo in the top-right tell. Offer Always add after two confirmed one-time additions of the same kind in the same account and workspace. The existing approval, receipt and automatic scope checks still apply.

10. **RED: shorter setup and clearer guidance.** Use one fixed Setup Assistant panel with a trailing primary action. Create your bleib, then save the recovery kit. Confirm the download automatically. The recovery kit helps if the passkey is lost. Until the first verified backup, memories live only on this device. Offer Backup after the first memory, in a tip in the wallet and popup. Import uses one checklist with progress and a way to skip. Tells and import tips are yellow, top centre. Asks stay attached above the composer. Menus open beneath the trigger with a highlight on the item itself. (Corrected 27 Nov against macOS 27, which hides menu item icons: commands are text-led, and a symbol appears only where an item is an object or concept.)

11. **RED app icon and activity.** Use the rounded yellow tile with the black bleib mark for the browser action, Add-ons, favicon and store icon in both themes. Inside the app, symbols remain untiled. Keep the sidebar free of a repeating title. Activity uses a single filter row and one empty state. Only describe sharing or privacy when there is a receipt to support the message.

12. **PASS: get in, then protect what you save.** Creation with a passkey or passphrase opens the wallet in one step. This replaces the required recovery step in decision 10. Offer one Protect your bleib sheet after the first import, third saved memory or first private memory, whichever comes first. Settings → Backup and recovery always offers it. The popup can remind you once a week, with at most one automatic offer per day across surfaces. The sheet saves a recovery kit and a verified encrypted backup, using a folder where the browser supports it and Save As elsewhere. Until you back up, memories live only on this device. If you lose your passkey or forget your passphrase before saving the kit, you may have to start over.

13. **PASS: save new passkeys under bleib.dev.** `https://bleib.dev/*` is a required host permission granted at install (founder, 27 Nov), so passkey creation never shows a permission prompt; the three AI sites stay optional. Keep passphrase setup available. Offer an authenticated move after unlocking with a pilot passkey. Keep the previous passkey usable until its replacement has opened the wallet successfully.

## Added 28 Nov: the lock (founder: "The lock is weird no? The location? Maybe also a shortcut to lock? … should the user be able to set it? Like bitwarden? They can even always have it open (not recommended).")

14. **Lock where people look, one key, and a choice of timer.**
   - **Place:** the window toolbar's trailing item (as Passwords and Safari end their toolbars), the popup header's trailing item, and **Lock bleib** in the toolbar icon's own menu (right-click). The band over the sidebar carries nothing.
   - **Key:** one browser command, Alt+Shift+L (⌥⇧L on a Mac, the same on a German keyboard), so it works from any tab. Every tooltip, menu and Settings → Suggestions → Keyboard shows the key the browser actually has. The in-window ⌃⌘L retired.
   - **Timer:** Settings → Passkey & Passphrase → Lock → **Lock Automatically**: After 1, 5, **10** (default), 30 Minutes, After 1 or 4 Hours, When the Browser Quits, Never; idle-based. **Lock When Your Computer Locks**, on by default.
   - **Never:** allowed, not recommended. An NSAlert asks first ("Keep bleib unlocked?") and teaches the core idea: unlocked, anyone using this browser could read your memories, the way an AI company reads the memories it keeps for you; Keep Locked is the default. The group then says "Always unlocked. Anyone using this browser can read your bleib." with an inline Lock Automatically link back to the pop-up, and the Setup Check warns. It survives a restart through a sealed key whose limits `docs/fin-security.md` states plainly.
   - **Unlock stays one tap:** with a passkey set up, the lock screen leads with it, so short timers never hurt (Passwords).
