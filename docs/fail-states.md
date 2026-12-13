# Fail states

Every way a bleib flow can fail, what bleib shows, and the one-click way forward (founder, loop 5: "We need all fail states accounted for"). No row ends in a dead end. Wording is quoted in English; every string has its German twin in the same source file (`vault-copy.ts`, `owner-copy.ts`, `copy.ts`, `import-tour-content.ts`, `owner-import-tour.ts`, `page-report.ts`). **Test** names the check that drives the row (`extension/test/…`, real Chrome 158 on the store build unless it says unit); **Founder** marks what the harness can't drive and you check on a real device.

Apple's pattern throughout: a dimmed primary until the step can go (never a browser validation bubble), one plain sentence where the problem is, and the next action as the default button or one quiet text button.

## Setup

| Fail | What bleib shows | Way forward | Test |
| --- | --- | --- | --- |
| Passkey sheet cancelled | "No passkey was created. Try again, or use a passphrase instead." The button reads Try Again. | Try Again, or Other Options → Use a Passphrase Instead | `chrome-loop5 checkPasskeyFailStates` |
| Passkey times out | The same as cancelled (the browser ends the ceremony with the same error). | Try Again, or the passphrase | `checkPasskeyFailStates` (refused ceremony); Founder: a real 2-minute timeout |
| Phone QR never connects | The browser's own sheet; closing it is a cancel. | Try Again, or the passphrase | Founder (needs a phone) |
| Passkey without PRF (or setup fails) | The passphrase step: "The passkey wasn't set up. You can use a passphrase instead." | Type a passphrase and Create, or Back to try the passkey | `checkPasskeyFailStates` (either branch); Founder: a provider without PRF |
| Passphrase too weak or not matching | Create stays dimmed; the rule "Use at least 12 characters." sits above the field; a mismatch says "The passphrases don't match." | Keep typing | `chrome.mjs` setup; unit no-`required` rule |
| Copying the suggested passphrase refused by the browser | The passphrase is selected in its field with "Select the passphrase, then copy it." | Copy with the keyboard, or Use This Passphrase anyway | Founder (needs a browser that refuses the clipboard); `checkSuggestedPassphrase` covers Copy |
| The suggested passphrase not wanted | Choose My Own opens the two fields, each with a show/hide eye. | Type your own | `checkSuggestedPassphrase` (EN, DE) |

## Unlock

| Fail | What bleib shows | Way forward | Test |
| --- | --- | --- | --- |
| Empty field | Unlock stays dimmed; no browser bubble. | Type | `checkUnlockFailStates` (EN, DE) |
| Wrong passphrase | The field shakes (not with reduced motion), its text is selected, "Check your passphrase and try again." under it. | Type over it, Unlock | `checkUnlockFailStates` |
| Forgotten passphrase | Forgot Passphrase? (quiet text; in the small unlock window, in Other Ways). With a passkey or a saved kit: "Open your bleib another way" with Unlock with Passkey / Open with Recovery Kit and Erase bleib…. Otherwise "Erase bleib and start over?", which says memories can't be recovered without the passphrase, a passkey or the kit. | The other way in, or Erase bleib and Start Over (destructive, behind its alert), which returns to setup | `checkUnlockFailStates` (erase path); Founder: the kit path |
| Passkey missing or deleted | "bleib couldn't confirm your passkey." with Try Again. Other Ways offers the passphrase, the kit, and on a passkey-only bleib "Can't Use Your Passkey?" (kit, else Erase). | Try Again, Other Ways | `checkPasskeyFailStates` |
| Passkey on another device | The browser's sheet offers the phone; cancelling is a failed passkey (above). | Try Again, Other Ways | Founder (needs a phone) |
| Unlock window from a chat | Same states; on success it closes and the ask comes back. | — | `chrome.mjs` lock surfaces |

## Import (Bring your memories, then the tour)

| Fail | What bleib shows | Way forward | Test |
| --- | --- | --- | --- |
| One AI signed out | Its row: Sign In… (opens the AI's own sign-in page in its open tab); the row turns to "Signed In" by itself when the chat box shows. | Sign In…, or untick it and Continue | `checkBringSheet` (EN, DE) |
| All chosen AIs signed out | Continue stays dimmed; each row has Sign In…. | Sign In… | `checkBringSheet` |
| Sign-in tab closed | The row still says Sign In…. | Sign In… again | `checkBringSheet` (same control) |
| Signed out in the AI tab, even with a chat box showing (ChatGPT lets signed-out people type) | bleib checks the AI's own account control before it drafts: with none after a short wait, "Sign in, and bleib will pick up from here." with Log In (the AI's known sign-in address, in the same tab); bleib drafts once the account control appears. Nothing is typed into a signed-out chat. | Log In | `checkSignedOutAndHidden`; unit "Log In opens each AI's own sign-in page"; Founder: real providers (`tools/live-canary.mjs`) |
| The AI tab is in the background while the answer is written | bleib reads the finished answer anyway; the card is there when the tab comes back. | Nothing to do | `checkSignedOutAndHidden` |
| A "Verify you are human" or consent page | Nothing: bleib waits quietly and never says the page changed. | Carries on by itself | `checkPageChange`; unit `challengePage` |
| Site access refused at Continue | The sheet explains what access is for, with Allow Chat Access. | Allow Chat Access | Retired: access is granted at install (0.10.2) |
| No answer yet | "bleib reads ChatGPT's answer when it's ready." with Review the Answer (the paste step). | Wait, or Review the Answer | `checkImportRead` |
| Answer without the list, cut off, an error or rate-limit reply | Once the reply has finished: "bleib couldn't read ChatGPT's answer. You can paste it in bleib." | Copy the answer and paste it into bleib's box (⌘V or Ctrl+V) | `checkImportRead` |
| Continue whose run hasn't started after 10 s | "Your browser hasn't allowed bleib in ChatGPT yet." or "ChatGPT didn't open.", with Try Again as the primary | Try Again | `checkBringSheet` |
| Answer with lines bleib can't read | The reveal's "Show Unread Lines"; a fixed line ticks itself. | Fix it in place | `import-paste.mjs`; Add This Answer in `import-calm.mjs` |
| The AI remembers nothing (every list empty), memory switch off | No reveal and no tick list. bleib looks at the AI's memory switch in the same tab without clicking anything, then: "Claude remembers nothing about you, and its own memory is off.". | The run goes on to the next AI | `checkEmptyAnswer` (off) |
| The AI remembers nothing, memory switch on | "Claude remembers nothing yet, but its own memory is still on." and, at the end of the run, Switch Off Claude’s Memory, which switches Claude’s memory off for you and checks it. | Switch Off Claude’s Memory | `checkEmptyAnswer` (on) |
| The AI remembers nothing, switch not found (page changed, Gemini, signed out of settings) | "Claude remembers nothing about you ✓"; bleib never guesses that memory is on. | The run goes on | `checkEmptyAnswer` (unknown) |
| Every chosen AI remembers nothing | "Your AIs remember nothing about you." then Protect your bleib (skipped while a memory is still on, so the Switch Off button stays in view). | Switch Off {AI}’s Memory, or Done | `checkEmptyAnswer` |
| A very long answer (hundreds of lines; the cap is 1,000) | All lines come in; the reveal groups them by category, shows the first ones and Show All N; rows that need a decision are always shown. | Show All N | `checkImportVolume` (400 lines); unit importItemsLimit |
| AI tab closed mid-import | The bleib window comes forward on Bring your memories. | Continue opens that AI again | `checkImportTabClosed` |
| One AI fails mid-run | Its row stays "Waiting" or shows "Not used" after Not Now; the run goes on to the next AI. | Continue | Retired with the 0.10.2 one-AI import (`import-calm.mjs`) |
| Closing the bleib tab before choosing in the reveal | Nothing is saved. | Bring your memories again | `checkImportRead` (nothing saved while the reveal waits) |

## Switching an AI’s memory off (after Switch Off {AI}’s Memory)

| Fail | What bleib shows | Way forward | Test |
| --- | --- | --- | --- |
| Normal case | After the person's one tap, bleib brings the AI's memory settings to the front (never a background tab), shows "Switching off ChatGPT's memory…", outlines each memory switch that is on and flips it at a person's pace, reads them again and says "ChatGPT's memory is off ✓" for about 2 s, then brings the bleib window back, which says it too. Two switches (Claude, Gemini) are switched together; Claude's question gets Pause memory. Nothing is ever deleted. | — | `checkTourSwitchOff`; `import-tour.mjs` (on → off, verified) |
| The switch doesn't turn off | "Tap this switch to turn ChatGPT's memory off." with the switch outlined; bleib never says it's off unless it read it off, and carries on once the person's own tap shows it off. | Tap the outlined switch | `checkTourSwitchOffFallback`, `checkSwitchOffFails` (EN) |
| Settings page signed out or changed | No switch bleib recognises, so it clicks nothing: "bleib couldn’t switch off ChatGPT’s memory here." with the steps left, and never claims it's off. | The AI's own settings | `checkTourSwitchOffFallback`; Founder: `tools/live-canary.mjs` |
| Gemini Apps Activity | A guide only: bleib links to the activity page and says what to switch; it never clicks there. | The AI's own page | Founder (the activity link is real Google, not in fixtures); `browser.mjs` memory guide for Gemini |
| Deleting what an AI remembers | bleib never deletes; the guide shows where to delete on the AI's own page. | The AI's own page | `browser.mjs` memory guide (no delete control is ever clicked) |

## A Private detail in a chat (founder, 30 Nov: the private ask, one tap, no passkey)

| Fail | What bleib shows | Way forward | Test |
| --- | --- | --- | --- |
| A press as the ask appears, or just after the page moved it | Nothing is shared; the ask glides in again and waits 400 ms. | Press Share again | `checkPrivateClickjack` |
| A page layer over the ask, or a frame drawn see-through, filtered or transformed | Chrome: nothing is shared and the ask shows itself again. Firefox: the same question opens in bleib's own small window. | Close the layer, press Share; or answer in bleib's window | `checkPrivateClickjack`, `browser.mjs` (Firefox) |
| A page focuses bleib's frame, or sends clicks, keys or messages | Nothing: only the person's press in the frame, or Return after their own Tab, counts. | Press Share | `checkPrivateClickjack`, `checkPrivateAskLeaks` |
| The content script asks to share a Private detail | Refused by the worker. | Press Share | `checkPrivateTap` |
| Leave the Private detail out | Its × leaves an everyday ask; Add adds the everyday details alone. | — | `checkDeclinePrivate` |
| bleib is locked | The ask unlocks as any other does; nothing goes in until it is unlocked. | Unlock | `chrome-lock.mjs` |

## Backup and restore

| Fail | What bleib shows | Way forward | Test |
| --- | --- | --- | --- |
| Back Up Now with a passkey refused | Nothing is saved; the button returns. | Back Up Now again, or Other Options in the proof | `chrome-restore.mjs` (success path); Founder: a refused passkey |
| Wrong passphrase (backup, export, kit) | Shake, selected text, the reason under the field; Save stays in the sheet. | Type, Save | `chrome-restore.mjs` (passphrase path) |
| Backup that won't restore | "This backup couldn't be verified, so bleib didn't save it. Try again." | Back Up Now | `chrome-restore.mjs` |
| Restore: wrong file, corrupt file, or a kit that doesn't match | "Check that the backup and recovery kit belong together." in the restore sheet. | Choose the other file | `chrome-restore.mjs`; Founder: a damaged file |
| Folder backup folder gone or refused | Setup Check: "The last backup couldn't be verified. Choose Back Up Now to try again." or the folder's Choose…. | Back Up Now, or Choose… | `chrome-geometry.mjs` backup folder |

## Disconnect and Reconnect

| Fail | What bleib shows | Way forward | Test |
| --- | --- | --- | --- |
| Disconnected AI | The chat: "bleib is off for ChatGPT" with Turn On, which asks in bleib's small window. | Turn On, then Turn On | `chrome-clickjack.mjs`, `chrome-lessons.mjs` |
| Site access removed in Chrome's settings | The popup and Setup Check: "bleib needs access to ChatGPT" with Allow / Fix…. | Allow (the browser's prompt from that click) | `chrome-lessons.mjs` |

## Everywhere

| Fail | What bleib shows | Way forward | Test |
| --- | --- | --- | --- |
| Extension updated mid-session | Open AI tabs keep working, or show "bleib was updated" with Reload. | Reload | `lessons.mjs` (claimTab); Founder: a real store update |
| The AI's page changed | "bleib paused here: the page changed." with Report…, which opens bleib's own window: "What happened?", the editable details (version, browser, system, the AI's host, the step, the page check; no page content or address), and Copy Report. If the clipboard refuses, the report sits selected with how to copy it. | Copy Report, email hello@bleib.dev | `checkPageChange`; `lessons.mjs` page report |
| A provider changed its page under bleib (selectors) | bleib pauses with the page-change line rather than typing into the wrong place. The founder's live canary checks each provider's account control, chat box, temporary chat, reply marks and memory switches read-only. | Report…; founder runs `node extension/tools/live-canary.mjs` | Founder: `tools/live-canary.mjs` (documented in HANDOFF) |
| Storage full | "Storage is full. Check your backup, then free up space." | Open bleib (the message's button) | Founder (filling the disk) |
| Storage missing or IndexedDB blocked | "Your bleib's storage is missing or damaged. Choose your backup and recovery kit to restore it." on the setup panel. | Restore from Backup… | Founder (damaging the profile) |
