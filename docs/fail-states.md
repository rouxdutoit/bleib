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
| Signed out in the AI tab | "Sign in, and bleib will pick up from here." with Log In (the AI's known sign-in address); bleib carries on when the chat box appears. | Log In | unit "Log In opens each AI's own sign-in page"; Founder: real providers |
| A "Verify you are human" or consent page | Nothing: bleib waits quietly and never says the page changed. | Carries on by itself | `checkPageChange`; unit `challengePage` |
| Site access refused at Continue | The sheet explains what access is for, with Allow Chat Access. | Allow Chat Access | `import-tour.mjs` consent |
| No answer yet | "bleib reads ChatGPT's answer when it's ready." with Review the Answer (the paste step). | Wait, or Review the Answer | `checkImportRead` |
| Answer without the list, cut off, an error or rate-limit reply | Once the reply has finished: "bleib couldn't find the list in ChatGPT's answer." with Paste Answer. | Copy the answer, Paste Answer | `checkImportRead` |
| Answer with lines bleib can't read | The reveal's "Show Unread Lines"; a fixed line ticks itself. | Fix it in place | `import-tour.mjs`, `import-paste.mjs` |
| AI tab closed mid-import | The bleib window comes forward on Bring your memories. | Continue opens that AI again | `checkImportTabClosed` |
| One AI fails mid-run | Its row stays "Waiting" or shows "Not used" after Not Now; the run goes on to the next AI. | Continue | `import-tour.mjs` (Not Now carries on) |
| Closing the bleib tab before choosing in the reveal | Nothing is saved. | Bring your memories again | `checkImportRead` (nothing saved while the reveal waits) |

## Approval window (a Private detail from a chat)

| Fail | What bleib shows | Way forward | Test |
| --- | --- | --- | --- |
| Window closed | The chat row waits: "Confirm in the bleib window." with Show Window and Not Now; a waiting request from another chat opens next. | Show Window | `checkApprovalQueue` |
| Second request while one is open | The open window stays; the second opens after it, starting nothing by itself. | Decide the first | `checkApprovalQueue` |
| Verification failed (passkey) | "bleib couldn't confirm your passkey." with Allow Once to retry and Use a Passphrase Instead where there is one. | Allow Once, or the passphrase | `checkDualApproval` |
| Wrong passphrase | Shake, selected text, the reason under the field. | Type, Allow Once | `checkDualApproval`, `checkUnlockFailStates` (same control) |
| Request timed out (10 minutes) | "This request is no longer active." | Not Now closes; Add again in the chat | Founder (10-minute wait) |
| Not Now | Only the Private detail is declined; the everyday details go in. | — | `checkDeclinePrivate` |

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
| Storage full | "Storage is full. Check your backup, then free up space." | Open bleib (the message's button) | Founder (filling the disk) |
| Storage missing or IndexedDB blocked | "Your bleib's storage is missing or damaged. Choose your backup and recovery kit to restore it." on the setup panel. | Restore from Backup… | Founder (damaging the profile) |
