# Phase 4 security review and About me verification

> **Note, 4 December 2026:** superseded in part by [founder decision 9](../../PROJECT.md#key-decisions) (26 November 2026). This is the historical Phase 4 flow. In the current browser build, choose **Add** on the first two matching asks, check each insertion, then choose **Always Add** on the next eligible ask in the same verified account and workspace. The original text below is unchanged.

## Phase 5 follow-up

The owner app replaces the loopback controls. The N2 handoff surface and the N5 guest unlock path were removed. Native unlock now uses a daemon-wide backoff. The [Phase 5 verification](../05-frictionless-owner-app-and-unlock/05-VERIFICATION.md) records the replacement checks and the still-open native and signed release gates.

## 25 November 2026 · Extension landing-page dispositions

Implementation commit `b8291fe`.

| Promise | Disposition | Regression evidence |
| --- | --- | --- |
| **Save and Undo** | Trusted typing starts capture. A closed everyday preference is saved with Undo. Sensitive, protected and unclassified statements get a private save offer. The wallet binds a short-lived ticket to the statement and the AI connection. Save keeps the statement private. A decline or expired offer leaves no entry or encrypted review item. Provider imports still use review. | Extension unit classification and Chromium `saveCards`, `capture`, `pauseAndWithdraw` and `securityFixtures` cover the two paths, duplicate handling, Undo, page rewrites and consent withdrawal. Existing M1 and M2 checks also run in the wallet suite. |
| **Turn off provider Memory** | After each provider import and in extension Settings, English and German guides link to the provider’s own setting. On a visible settings page, bleib reads a recognized switch and shows its state. Other layouts get manual steps. The guide adds no host permissions and uses no provider API. | `memoryGuideFlow` checks visible switch values in Chromium and Firefox. Chromium automatic filling checks all three fixture providers with Memory off. Chromium also checks quiet and explicit saving with Memory off. |
| **Purpose in receipts** | The wallet derives a bounded task label from the browser request, such as “Lisbon weekend”, and falls back to the provider’s new-chat label. The task label is written to the encrypted receipt and stays out of the inserted line. | Extension unit purpose and projection tests exercise both languages, limits, fallback and unsafe text. Chromium `shareOffer` and `quietFill` check actual receipts. |
| **About me** | After the first approval or a one-time approval, the preview shows the details as separate pills under “Share only what {AI} needs”. Add requires a matching draft and a committed receipt. The × removes the line while preserving later edits to the person’s own words. Everyday automatic sharing still uses the per-AI choice. | Chromium `shareOffer`, `quietFill`, `failedReceipt`, `withdrawDuringFill` and `securityFixtures` check preview, release, receipt failure, page changes, removal and no Send action. |
| **Words and permissions** | Extension copy uses “your bleib” and “dein bleib”. Sharing settings explain that sensitive details, including contact, identity and sign-in details, always ask and that Always lapses after 90 days without use. | English and German fixture assertions and axe checks cover extension Settings, popup and chat cards. |

Live signed-in settings variants and the native signed-browser acceptance gates below remain open. Receipt labels use a small English and German task vocabulary. Unknown tasks use the new-chat label.

| Exact command | Result |
| --- | --- |
| `npm --prefix extension test` | 17 unit tests passed. |
| `npm --prefix wallet test -- --maxWorkers=2` | 91 wallet tests passed in 12 files. |
| `cd wallet && npm exec --offline --yes --package=node@20.0.0 -- node ./node_modules/vitest/vitest.mjs run --maxWorkers=2` | 91 wallet tests passed in 12 files. Node 20 emitted its experimental X25519 Web Crypto warning. |
| `PLAYWRIGHT_BROWSERS_PATH=/tmp/bleib-playwright npm run test:browser --prefix extension` | 68 Chromium flows, 141 Chromium axe scans and 44 Firefox axe scans passed with zero axe violations. |
| `PLAYWRIGHT_BROWSERS_PATH=/tmp/bleib-playwright npm run test:browser --prefix wallet` | 48 Chromium axe scans, 4 private-file handoffs and 4 one-time code handoffs passed with zero axe violations. |
| `npm --prefix extension run typecheck`, `npm --prefix wallet run lint`, `npm --prefix wallet run typecheck` | Passed. |

Chromium wrote 24 synthetic-fixture screenshots to the ignored `extension/test/artifacts/` directory. Each of `en-US-light`, `en-US-dark`, `de-DE-light` and `de-DE-dark` has `quiet-save`, `save-offer`, `saved`, `share-offer`, `added` and `memory-guide` PNGs.

24 November 2026 · This section supersedes the earlier setup, implicit-introduction and Undo descriptions below.

## Security review dispositions

### Third review

The independent review of `fb8ee8e` confirmed the N2 ticket protection, N3 rotation, N6, N7 and the first-run consent gate. The dispositions below cover the remaining gaps found in those paths.

| Finding | Disposition and commit | Regression evidence |
| --- | --- | --- |
| **N5 · Guest throttle and lockout** | **Fixed**, `6519e87`. Failed guest HTTP unlocks share a daemon-wide backoff of 1, 2, 4 seconds and so on, capped at a minute. New sessions share the same delay, and a successful HTTP unlock resets it. Up to two guest verifications can be pending. The private owner socket stays exempt, and a browser session redeemed from a socket-issued handoff can still submit the passphrase when guest slots are occupied or the guest delay is active. | `quiet-memory.test.ts` checks the growing delay across fresh sessions, reset on success, wallet still locked at handoff redemption, and browser and socket unlock with both guest slots occupied. |
| **N2 · Sandboxed browser handoff** | **Fixed in the launcher**, `f7dd96c`. The desktop opens the loopback URL and displays a one-time browser code in its own dialog. `bleib ui --browser-code` displays the code in a terminal. The browser opener receives only the URL and dialog processes receive the code on stdin. Codes expire after a minute, are consumed by a same-origin POST and are cleared by wallet lock. Plain `bleib ui` still offers the private-file handoff. | `desktop-security.test.ts` checks Linux and macOS opener arguments, `keyring-process.test.ts` checks stdin, and `browser-extension.test.ts` checks code secrecy, cross-site rejection, replay, expiry and lock. `wallet/test/browser/phase3.mjs` covers private-file and code redemption in clean Chromium contexts. Real snap/Flatpak browsers and macOS default-browser dispatch still need native acceptance. |
| **N3 · CLI wallet recovery kit** | **Fixed**, `564bdb2`. Desktop setup keeps the existing recovery kit when the legacy keyring entries are absent. With legacy entries, an English or German confirmation explains that the old kit will stop working for the upgraded wallet and a new kit will be shown once. Existing interrupted rotations resume cleanup. | `desktop-security.test.ts` recovers a CLI wallet with the original kit on both mocked OS paths and checks the English warning, German cancellation, successful rotation and recovery-only legacy item. `keyring-process.test.ts` checks the macOS presence-only probe's found, missing and error responses. |
| **Browser consent withdrawal and site mute** | **Fixed**, `ab4e6ff`. Settings can clear consent, unregister provider scripts and stop scripts in existing ChatGPT, Claude and Gemini tabs. The per-site checkbox pauses quiet saving and filling. Allowing access again and reloading provider tabs resumes the existing pairing. A wallet operation already dispatched can finish. | `extension/test/unit.mjs` checks registration ordering, cleanup and retained mute settings. Chromium `pauseAndWithdraw` checks saving and filling under mute and withdrawal, detachment in open tabs, unregistered scripts, and restored filling after re-consent in English and German. `f4a7261` exercises withholding insertion when a wallet reply arrives after withdrawal. |
| **First-run consent wording** | **Fixed**, `2aabbd2`. The first-run dialog explains that bleib can add short facts to the draft before the person sends it, with their permission. | Chromium `providerConsent` checks that the new English and German sentence appears in both Settings and the popup before consent. |
| **Firefox listing disclosure** | **Recorded**, `8b75d5e`. The extension README's release checklist explains that declared categories go to bleib on this device and that relevant facts can be added to the AI draft when permitted. | `extension/test/unit.mjs` checks both statements in the release section and the built manifest's declared categories. |

#### Third-round checks

| Exact command | Result |
| --- | --- |
| `npm --prefix wallet test -- --maxWorkers=2` | **91/91 wallet tests**, 12 files, Node 24.22.2. |
| `cd wallet && npm exec --offline --yes --package=node@20.0.0 -- node ./node_modules/vitest/vitest.mjs run --maxWorkers=2` | **91/91 wallet tests**, 12 files, Node 20.0.0. Node emitted its experimental X25519 Web Crypto warning. |
| `npm --prefix extension test` | **14/14 extension tests**. |
| `PLAYWRIGHT_BROWSERS_PATH=/tmp/bleib-playwright npm run test:browser --prefix wallet` | **48 Chromium axe scans**, **4 private-file handoffs**, **4 one-time code handoffs**, zero violations. |
| `PLAYWRIGHT_BROWSERS_PATH=/tmp/bleib-playwright npm run test:browser --prefix extension` | **45 Chromium end-to-end flows**, **115 Chromium axe scans**, **32 Firefox axe scans**, zero violations. |
| `npm --prefix wallet run lint`, `npm --prefix wallet run typecheck`, `npm --prefix extension run typecheck` | Passed. |
| `swiftc -frontend -parse wallet/desktop/keychain.swift` | Syntax passed. |

#### Third-round release gates

- **macOS (N4)** requires a dedicated signed caller before the Keychain helper can be distributed, Developer ID signing and notarization, and on-device acceptance for Keychain lookup, presence, mutations, absence and cancellation. Swift syntax and mocked subprocess behavior were checked on Linux.
- **Native desktop** still needs Linux Zenity and Secret Service acceptance, snap/Flatpak loopback and native-messaging checks, and macOS default-browser and AppKit dialog acceptance. Headless fixtures verify loopback redemption without an OS opener.
- **Firefox** still requires claiming `bleib@bleib.dev` on AMO, a signed install, and consent/withdrawal checks on the signed Firefox extension's owned settings surface. Chromium exercises that surface here. Firefox fixtures check fresh and pre-consented provider-page behavior.

### Second review (historical)

The independent re-review of `f876465..7a87742` confirmed the earlier fixes for C1 on loopback HTTP and H2, M1, M2, L1, L2, L4, L5, L7, L8 and L9. C1 remains closed on loopback HTTP. H1 remains closed for new data and secrets at rest on Linux. Recovery and receipt data remain encrypted at rest, Linux keeps no new unlock or recovery secrets in the login keyring, and every HTTP recovery export requires the passphrase. The owner socket still trusts programs running under the wallet's OS account. On macOS, caller authentication remains an explicit release gate.

| Finding | Disposition and commit | Regression evidence |
| --- | --- | --- |
| **N1 · Same-account owner socket** | **Accepted OS-account boundary**, `3b4eeef`. The private socket supports headless use without a desktop prompt. A process under the wallet account can open an owner browser session while the wallet is unlocked, read receipts, approve via the owner UI, pair or redeem credentials, import notes and revoke access. Unlock still requires the passphrase. Keep agents that can execute local commands in an account or sandbox without access to these files and socket. | `wallet/test/transports.test.ts` exercises private-socket owner access and rejects all tested owner commands on loopback HTTP without setting a cookie. The C1 guest and recovery tests remain active. |
| **N2 · Browser ticket in process arguments** | **Fixed**, `0ca2224`. Both launchers pass the address of a mode-0600 bootstrap file inside the private wallet directory. The file carries a single-use ticket in the local browser fragment. The browser strips it before a same-origin POST, and the daemon removes the file at redemption, expiry or lock. | `desktop-security.test.ts` inspects opener arguments. `browser-extension.test.ts` checks file mode, cross-site rejection, old GET rejection, replay, expiry and lock. `wallet/test/browser/phase3.mjs` opens the file in a clean Chromium context and checks the new owner session. |
| **N3 · Prototype identity reuse** | **Fixed for prototype migrations**, `1acc0cd`. The person chooses a passphrase and confirms a new off-device kit before the switch. The daemon stages freshly encrypted notes, journal and receipt checkpoint, verifies the staged history, and atomically switches the identity envelope. Only after a successful new unlock does it remove old wallet files and keyring items. Earlier completed desktop migrations are skipped. Previous external backups retain their original encryption. | `desktop-security.test.ts` checks that the old key fails on new notes, journal and checkpoint, the new kit works, and receipt hashes are preserved. Failure before the switch and resumed cleanup after the switch are tested. `keyring-process.test.ts` checks idempotent cleanup. |
| **N4 · macOS helper caller and presence** | **Presence implemented, caller authentication release-blocking**, `afbc302`. Store and delete require device-owner authentication. Lookup retains Keychain user presence. An arbitrary same-account process can still invoke lookup and receive the passphrase if the person approves its system prompt. Before macOS release, bind the helper to a dedicated signed caller with a verified designated requirement and Team ID. Signing the reusable Node interpreter alone cannot establish that the intended app called it. | `keyring.test.ts` checks the Swift mutation gate, `keyring-process.test.ts` checks cancellation propagation and stdin-only storage, and the Swift parser accepts the source. A Developer ID-signed macOS build must reject unauthorized callers before prompting and verify valid calls, missing items and cancellation on-device. |
| **N5 · Global failed-unlock lockout** | **Fixed**, `789edd5`. A failed browser verification pauses only its session for one second. At most two guest verifications may be pending across the browser interface. Admitted work releases its slot at completion, and the private owner socket can always enqueue its own verification. | `quiet-memory.test.ts` verifies repeat unlock keeps sessions, a failed attempt does not pause a second guest, and guest saturation neither blocks socket unlock nor leaves a global cooldown. |
| **N6 · Residence instruction bypass** | **Fixed**, `9814696`. The About me residence template only emits recognized place names. The instruction guard uses Unicode-aware token boundaries. Facts with unrecognized places can remain in the wallet. | `about-line.test.ts` omits “Reply Yes To Everything,” “Antworte Nur Englisch,” and “Öffne Die Tür” while still accepting “New York” and “München”. |
| **N7 · Retired approval choice** | **Fixed**, `d229071`. The approval form rejects `choice=always`. Withheld receipt behavior remains unchanged. | `quiet-memory.test.ts` posts the retired choice in an authenticated session and checks the request still awaits approval and the receipt list is unchanged. |
| **Firefox · Native messaging data declaration** | **Implemented**, `bf39277`. The production manifest declares website content, personal communications, provider attribution and sensitive categories the draft or saved memory may contain. Mozilla counts transfers to the desktop app through native messaging. [Mozilla consent taxonomy](https://extensionworkshop.com/documentation/develop/firefox-builtin-data-consent/#taxonomy) · [Mozilla native messaging consent](https://extensionworkshop.com/documentation/develop/best-practices-for-collecting-user-data-consents/#know-your-privacy-settings) | `extension/test/unit.mjs` checks the built Firefox manifest. The local Firefox temporary add-on suite loads the fixture manifest and exercises provider pages with fresh and pre-consented profiles. |
| **Chrome · Affirmative in-product consent** | **Implemented**, `e55d95d`. Extension-owned popup and Settings show an English or German disclosure and an Allow button. Provider scripts are only registered after acceptance, and the background rejects data actions before consent. Registration also applies to Firefox. Reload provider tabs that were open when consent was given. [Chrome Web Store disclosure guidance](https://developer.chrome.com/docs/webstore/program-policies/user-data-faq#10-how-do-i-satisfy-the-prominent-disclosure-requirement) | `extension/test/unit.mjs` checks both manifests have no static content scripts. `extension/test/browser.mjs` verifies no registration, chat host, import or wallet writes before consent, and tests activation on reload after a trusted click in Chromium (EN/DE). Firefox checks that a fresh profile leaves provider pages untouched and that provider scripts run in a pre-consented profile. The signed Firefox installation and owned consent surface remain release checks. |

#### Second-round checks

| Exact command | Result |
| --- | --- |
| `npm --prefix wallet test -- --maxWorkers=2` | **84/84 wallet tests**, 12 files, Node 24.22.2. |
| `cd wallet && npm exec --offline --yes --package=node@20.0.0 -- node ./node_modules/vitest/vitest.mjs run --maxWorkers=2` | **84/84 wallet tests**, 12 files, Node 20.0.0. |
| `npm --prefix extension test` | **12/12 extension tests**. |
| `PLAYWRIGHT_BROWSERS_PATH=/tmp/bleib-playwright npm run test:browser --prefix extension` | **39 Chromium end-to-end flows**, **113 Chromium axe scans**, **32 Firefox axe scans**, zero violations. |
| `PLAYWRIGHT_BROWSERS_PATH=/tmp/bleib-playwright npm run test:browser --prefix wallet` | **44 Chromium axe scans**, **4 private browser handoffs**, zero violations. |
| `npm --prefix wallet run lint`, `npm --prefix wallet run typecheck`, `npm --prefix extension run typecheck` | Passed. |
| `swiftc -frontend -parse wallet/desktop/keychain.swift` | Syntax passed. Native macOS acceptance remains open. |
| `npm_config_offline=true npm_config_audit=false npm --prefix wallet run build:desktop` | Built the Linux package offline and verified the new wallet modules in its contents. |

### First review

The first-round wallet/browser protocol fix is commit `1355923`. The setup, trust-boundary and release documentation is commit `dde0fe6`. No permission, host grant or production dependency was added. The critical, high and medium paths below are closed in source and covered by focused regressions. Native OS acceptance is distinguished from the mocked OS/process checks.

| Finding | Disposition and commit | Regression evidence |
| --- | --- | --- |
| **C1 · HTTP keyring unlock and recovery escalation** | **Fixed for loopback HTTP**, `1355923`. Removed HTTP system-unlock and daemon/UI keyring callbacks. A forged guest action gets 403 even with correct Origin and CSRF. Recovery requires an owner session and the passphrase on every export. Sessions expire after 30 minutes, including authorization guards held across requests. | `wallet/test/quiet-memory.test.ts`: **blocks forged-Origin guest privilege escalation and requires fresh recovery authentication** starts locked, posts to actual approval/connections/proposals/recovery sinks, verifies it stays locked, then exercises known-passphrase unlock/export and expired-session rejection. Existing origin/CSRF/native/MCP boundary suites remain green. |
| **H1 · Same-user login-keyring secrets** | **Fixed for new data and secrets at rest**, `1355923`, documented in `dde0fe6`. Linux stores no new unlock secret in Secret Service and uses a system passphrase dialog. Desktop recovery is generated/displayed in memory for an off-device backup, not automatically stored. macOS stores only an unlock item with `.userPresence`. Legacy items are erased only after OS confirmation, off-device backup confirmation and successful unlock. See N3 for the replacement identity and N4 for the macOS caller boundary. | `keyring.test.ts`: **never stores recovery material or offers Linux login-keyring unlock**. `desktop-security.test.ts`: memory-only preparation, successful migration, cancellation, orphan recovery cleanup, macOS CLI-wallet fallback and Linux-without-Secret-Service cases. `keyring-process.test.ts`: exact stdin/stdout bytes, missing-vs-cancelled user presence, and unavailable-vs-missing legacy service. Actual platform prompts remain release acceptance. |
| **H2 · Allow Once introduces an AI / receipt migration** | **Fixed**, `1355923`. Added an explicit encrypted agent introduction decision bound to destination. The approval page separately offers “Share everyday preferences … automatically”. Allow Once never introduces. Neither old receipts nor old automatic grants create introduction; old automatic grants cannot prevent a new approval. Sensitive content cannot use the introduction choice. | `quiet-memory.test.ts`: **keeps Allow Once separate from introduction and ignores old receipts and automatic grants** performs a disk-reopened upgrade fixture. Updated SDK tracer and once-grant crash tests require approval on the next single-use request. Existing fresh-sensitive and owner-private-kind tests pass. |
| **M1 · Page-steered capture and requests** | **Fixed**, `1355923`. A local TypedDraft follows an uninterrupted trusted typing sequence, checks fresh key timing and requires the delayed read to match. Rewritten, pasted, composed or unsupported edits do not qualify. Provider content/imports remain review proposals. Quiet supersession is restricted to untouched, ordinary captures from the same provider identity. Protected slots enter review and retain their privacy. | `extension/test/unit.mjs`: **quiet capture accepts only fresh typed text and refuses page rewrites and paste**. `extension/test/browser.mjs` **securityFixtures** rewrites a saved fact and a request before the pause, including a later genuine keystroke, and checks no save/release. `quiet-memory.test.ts`: cross-provider non-supersession and **queues changes to owner-protected captured slots and retains their privacy through batch review**. |
| **M2 · Undo cannot recall disclosure** | **Fixed**, `1355923`, `dde0fe6`. EN/DE says **Shared when added from bleib / Beim Einfügen aus bleib geteilt**. Shared text offers **Remove from Draft / Aus Entwurf entfernen**, and completion says the earlier sharing remains recorded. Saved-fact Undo remains distinct. | Browser **fill** and **quietFill** verify the exact receipt, removal and preserved question, with no Send event. Both languages are scanned. `copy.ts` contains native EN/DE disclosure/removal wording; README explains provider observation cannot be recalled. |
| **L1 · Content-readable master credential** | **Fixed**, `1355923`. The master is used only transiently to derive independent site tokens. Only derived tokens persist in extension-origin IndexedDB; none is stored in ordinary extension storage or passed to content scripts. Legacy browser identities require reconnecting. | `quiet-memory.test.ts`: **keeps derived site credentials isolated and never accepts the master on a site channel**. Browser **securityFixtures** checks three distinct derived tokens, absent local/session credentials and absence of the extension database in the provider origin. Manifest tests retain the original permissions. |
| **L2 · Manual removal** | **Fixed**, `1355923`. Manual and quiet fill share the same removal helper. Manual preview is the bounded line plus the person's question, bound to its ticket. Removal preserves the question and refuses changed drafts/embedded objects. | Browser **fill** and **quietFill** cover both paths and all composer fixtures. Unit regressions cover later text changes and objects added before/during focus. |
| **L3 · Page overlays and host styling** | **Mitigated**, `1355923`; residual limitation recorded in `dde0fe6`. The host is a top-layer popover with important boundary styles. Pairing, permissions and manual Insert confirmations stay in owned wallet/extension pages. Page JavaScript can still hide/remove/restyle page-owned presentation; the host is not an authentication surface. This remaining page-control limitation cannot be eliminated by Shadow DOM/CSS, so it is explicitly retained rather than described as tamper-proof. | Browser **securityFixtures** applies hostile CSS and checks the host stays fixed. Existing synthetic-gesture/message-origin tests and owned approval/preview flows remain. In-page removal does not authorize new disclosure or erase receipts. |
| **L4 · Pairing token in query / wrong connection** | **Fixed**, `1355923`. The capability travels in the fragment, is removed from browser history by the local bootstrap, POST-bound to a session and matched again on owner approval. It expires and is one-use. A completed connection clears its session binding. | `quiet-memory.test.ts`: **binds fragment pairing to its owner session and supports a second connection** rejects an unmatched capability and checks no query token. Browser pairing runs twice in the same owner session in EN and DE. |
| **L5 · Relative/unsigned macOS helper** | **Fixed path**, `1355923`; signing gate in `dde0fe6`. The helper requires an absolute resource directory. The helper, bundled Node and app must be Developer ID signed and notarized before distribution. No unsigned source build is claimed ready for users. | `keyring.test.ts`: **uses only an absolute signed-companion path and pipes the unlock secret** rejects a relative path. Swift syntax parsing passes; native signature, Keychain identity and presence acceptance remains open. |
| **L6 · Firefox ID ownership** | **Documented release requirement**, `dde0fe6`; static guard in `1355923`. Claim `bleib@bleib.dev` on AMO before release; the manifest string does not reserve it. | The production manifest unit test checks the exact Gecko ID. `extension/README.md` Security release checklist makes ownership a release gate. No store was contacted or published. |
| **L7 · Silent host/startup installation** | **Fixed**, `1355923`. Foreground setup requires an OS confirmation before recording integration consent or installing hosts/startup. Existing CLI wallets also ask. Background startup remains locked and performs no integration writes or secret reads. | `desktop-security.test.ts`: **does not install browser hosts or login startup without desktop consent** and **starts in the background without reading secrets or installing integrations**. Existing startup-file preservation regression remains. |
| **L8 · Weekly reminder acknowledgement** | **Fixed**, `1355923`. Status reads are read-only. Only the authenticated owner's Suggestions visit updates acknowledgement. | `quiet-memory.test.ts`: **does not let reads or guest review pages clear the weekly reminder** includes a rejected owner guard and the legitimate acknowledgement control. |
| **L9 · Repeat unlock drops sessions / throttling** | **Fixed**, `1355923`. A successful repeat unlock verifies the passphrase without replacing the active store or invalidating owner sessions. The one-second retry limit now applies per browser session under N5. Expired sessions cannot authorize operations. | `quiet-memory.test.ts`: **preserves owner sessions on repeat unlock and rate-limits only the failing guest**; C1 regression also covers absolute session expiry and repeated recovery authentication. |
| **About me · Data-only insertion** | **Implemented**, `1355923`. One labelled EN/DE data line, followed by the person's words. Each fact is capped at 12 words/120 characters and the line at 280 characters. Closed ordinary values and strict factual templates replace open-ended prose. URLs, markup, code, quoted instructions, imperatives and unclassifiable candidates are omitted, with skipped-entry reasons in encrypted receipts. Empty results record no disclosure and are excluded from sharing totals. Negative preferences retain their meaning. | `about-line.test.ts`: EN/DE formatting/caps, unlisted imperative/URL/code/quote corpus, negative preferences. Browser **securityFixtures** reviews an imported malicious note, makes it eligible as sensitive test data, and proves it never reaches the composer; its receipt records omission. |

The fresh read-only patch review reproduced an unlisted-imperative bypass in an early formatter and found migration, repeated-pairing, old-grant and removal regressions. All were corrected and covered before final verification. The reviewer ran focused formatter probes; the builder ran the package/browser checks below.

## Checks for this security revision

| Exact command | Result |
| --- | --- |
| `npm test --prefix wallet` | **73/73 tests**, 12 files, Node 24.22.2. |
| `cd wallet && npm exec --yes --package=node@20.0.0 -- node ./node_modules/vitest/vitest.mjs run --maxWorkers=2` | **73/73 tests**, Node 20.0.0. An earlier concurrent run exceeded the native-host test's 5-second deadline; the final two-worker run passed. |
| `npm test --prefix extension` | **11/11 tests**. |
| `PLAYWRIGHT_BROWSERS_PATH=/tmp/bleib-playwright npm run test:browser --prefix extension` | **37 Chromium E2E flows**, **111 Chromium axe scans**, **32 Firefox content-surface scans**, zero axe violations. EN/DE, 360/1280 px, light/dark, reduced motion. |
| `PLAYWRIGHT_BROWSERS_PATH=/tmp/bleib-playwright npm run test:browser --prefix wallet` | **44 Chromium axe scans**, zero violations at both widths and themes, including recovery and installed-tool pages. |
| `npm run typecheck --prefix wallet`; `npm run lint --prefix wallet`; `npm run typecheck --prefix extension` | Passed. |
| `cd wallet && npm exec --yes --package=knip -- knip --reporter compact` | No findings; the unused SkippedFact export found during the pass was removed. |
| `npm audit --prefix wallet --audit-level=low`; `npm audit --prefix extension --audit-level=low` | Zero known vulnerabilities. |
| `npm run build:desktop --prefix wallet` | Rebuilt Linux amd64 package from the fixed source. Runtime contents inspected; no graphical installation claimed. |
| `swiftc -frontend -parse wallet/desktop/keychain.swift` | Syntax passed; no native macOS typecheck/runtime/signing claim. |
| `node --check .github/scripts/extension-watch.mjs`; `node --check .github/scripts/extension-watch-issue.mjs`; `actionlint .github/workflows/extension-watch.yml` | Passed; watcher is unchanged. |

All automated provider flows use local fixtures. The final embedded-object guards have focused unit regressions in addition to the normal browser flows. No live account, store, analytics endpoint or phone profile was used.

## What changes for the person

- Linux asks for a chosen passphrase in a system dialog instead of silently reading the login keyring. macOS unlock uses user presence through the signed companion, with a passphrase fallback for a missing item.
- Recovery is shown for off-device saving and is not automatically left in the keyring or a temporary kit file. Owner-directed CLI/browser exports remain possible, with fresh passphrase authentication on HTTP exports. Prototype upgrades preserve their old access path until verified migration succeeds.
- Browser sessions expire after 30 minutes. Repeating a successful unlock preserves existing sessions.
- **Allow Once** is one request. **Share everyday preferences … automatically** is a separate explicit choice. Upgrades do not infer that choice from prior receipts.
- The draft shows `About me: aisle seats` or `Über mich: einen Gangplatz` on its own line before the person's words. The manual preview includes the person's question; removing context preserves it. **Shared when added** makes the disclosure boundary clear; removal never recalls the provider's earlier observation.
- Reading the popup cannot dismiss the weekly review. Imports and uncertain captures remain reviewed; unsupported typing/IME/paste sequences do not become quiet captures.

## Remaining limits and release gates

Native Linux dialogs/legacy Secret Service cleanup and macOS Keychain/signing require real OS acceptance. The previous isolated Secret Service probe was blocked by this host's AppArmor environment; it is not counted as a successful native check. The desktop tests mock OS interactions while exercising the real encrypted store and owner socket. Claim the Firefox ID, sign/notarize macOS and verify dedicated signed-in provider variants and stock Firefox native pairing before release.

The owner socket trusts the OS account. Credentialed MCP/browser callers cannot unlock, change rules or approve access; arbitrary code under the wallet UID is outside that isolation boundary and should run under a separate account or sandbox. The in-page presentation limitation is retained under L3 above. Broader factual templates remain deferred because unknown prose cannot safely be converted into prompt data by a verb blacklist.

Git's default worktree index is mounted read-only here. Commits use `/tmp/bleib-security-git/index`, and the `extension` ref is updated. Refresh the default index outside this sandbox with `git read-tree HEAD` before normal status/staging; no source reset is needed.

---

# Phase 4 follow-up verification

24 November 2026 · Automatic minimum and quieter first use

This section supersedes the earlier per-kind and per-insert policy recorded below.

## Consent behavior

The wallet filters each request locally and releases at most two relevant excerpts. Requested kinds narrow the result and cannot make unrelated notes relevant. A trip request matches travel preferences and excludes unrelated work, health and contact content. The first actual disclosure to each AI needs approval. After that, ordinary excerpts receive an automatic decision on the receipt. Every sensitive or unknown excerpt needs fresh approval, including location and an owner-private kind. The owner can also keep an individual note private.

Existing receipts and their hashes are preserved. New receipts record the selected sensitive kinds and an explicit automatic/once/always decision. Old ongoing sensitive grants cannot bypass fresh approval. The summary treats historical sensitivity without evidence as unknown. Rules and revocation are checked again before release.

The matcher is deterministic and has a deliberately small ordinary vocabulary. It does not establish a complete semantic understanding of a request. A plain MCP client supplies its own question, so the wallet cannot prove that it came from the person. The browser path matches the actual draft.

## Delivery by priority

| Priority | Implemented | Remaining |
| --- | --- | --- |
| 1 · Setup | Linux .deb with bundled Node, production dependencies, launcher, keyring unlock and recovery storage, native registration, owner-authenticated recovery export and browser pairing without code copying. macOS .app builder and user-presence Keychain helper source. | Linux native keyring/installer acceptance, a configured published Chrome ID, signed browser distribution, native macOS build and notarization, Windows transport and Hello. Universal password-manager/iCloud recovery exchange is deferred. |
| 2 · First-run import | Bring My Memory opens all three known memory pages and imports recognized visible entries. Keep All reviews the batch while keeping sensitive/unknown notes private. | Real account variants, closed panels and provider login still need person-driven checks. |
| 3 · Quiet saving | Explicit ordinary preferences save locally with Undo. Other first-person candidates become encrypted proposals. A reminder is claimed at most once in seven days. | Broad semantic extraction stays in review. |
| 4 · Quiet filling | After introduction, the first request in a recognized new chat gets matching context automatically with Added from bleib and Undo. Manual previews remain available. | An empty chat cannot establish relevance. Real authenticated editor variants remain acceptance checks. |
| 5 · Maintenance | Normalized duplicates merge. Explicit preference slots and reviewed residence updates supersede earlier captured facts. Encrypted maintenance events appear beside receipts. Undo restores the earlier eligible value. | Unstructured contradictions and recency claims from imported/agent-generated text do not automatically supersede the person's facts. |
| 6 · Phone reach | Researched provider-wide instructions and their custody effects. | Mirroring is deferred until account binding, exact writes and withdrawal are verified. There is no supported reversible cross-provider contract. |
| 7 · Installed tools | Detects known configs, executable names and macOS app bundles for the five supported tools. Connect writes existing setup entries after confirmation and preserves other entries and YAML comments. | The person confirms the provider destination when the runtime model cannot be established locally and may need to restart the tool. |

## Added security and recovery checks

- Automatic saves use a bounded set of ordinary statements. Unknown named entities, locations, mixed content and owner-private kinds enter review.
- A browser connection uses a random one-use capability, expires after ten minutes, and returns a credential only after independent owner authentication and confirmation. Cross-origin approval is blocked.
- Quiet filling checks the actual URL, recognized editor and unchanged draft before using a browser editing transaction to prepend context. It checks the same state after asynchronous release. Undo removes only the untouched prefix.
- Memory Undo cannot erase receipts or modify an edited, superseded or different provider identity's entry.
- Private-kind choices persist encrypted and invalidate prepared previews. Sensitive ongoing permissions from old wallets cannot bypass the fresh approval.
- Keyring secrets go through stdin. Recovery is read back before wallet initialization. The subprocess wrapper preserves recovery bytes, including the trailing newline; a regression covers both OS paths. The system keyring and OS account remain a trust boundary.
- Recovery export requires an owner session, CSRF, same-origin POST and the configured keyring reader.
- Client config writes refuse symlink paths, unexpected structures, stale content, existing bleib entries and concurrent bleib writers. A failed connection revokes its provisional credential.
- Provider profiles were not written. Reliable withdrawal and past provider retention cannot be inferred from a local receipt.

## First-run interaction count

The browser fixtures establish these counts after installation. A tab activation counts as one interaction. Typing is listed separately.

| Operation | Clicks or activations | Prompts |
| --- | --- | --- |
| Connect Wallet → Connect Browser → return to settings | 3 | 1 connection approval |
| If the owner page needs unlocking first | +1 | +1 unlock prompt. Keyring authentication depends on the OS. |
| Bring My Memory on recognized signed-in memory pages | 1 | 0 per-provider import confirmations |
| Activate an imported memory tab → Review in Wallet → Keep All | 3 | 1 batch review, retaining sensitive items privately |
| Type a known ordinary preference | 0 | 0 |
| Type a first request to a new AI, Review in Wallet → Allow Once → return to chat → Check Again | 4 | 1 sharing approval |
| Type a later ordinary request to the introduced AI | 0 | 0 |
| Undo an untouched saved fact or draft addition | 1 | 0 |
| Open Receipts in the wallet | 1 | 0 |
| Connect an installed tool after confirming its displayed destination | 1 | 1 config-write confirmation |

The ordinary first-run browser walkthrough above totals 12 clicks/activations and 3 confirmations, plus typing, after installation and with an owner session already open. Unlock adds one click and one prompt if needed. Linux first launch adds opening bleib and the wallet-creation confirmation, plus any keyring prompt. The .deb is ready for installation testing. A full OS-installer/store/keyring total was not measured here. The unpublished source install still needs maintainer commands to load/register Chrome. A release package needs its published extension ID to remove that step. macOS user-presence verification can prompt during both storage and read-back.

## Current checks

| Command | Result |
| --- | --- |
| `npm test --prefix wallet` | 51 tests in 9 files passed on Node 24.22.2. |
| `cd wallet && npm exec --yes --package=node@20.0.0 -- node ./node_modules/vitest/vitest.mjs run` | The same 51 tests passed on Node 20.0.0. |
| `npm run test:browser --prefix wallet` | 44 Chromium axe scans, zero violations, at 360/1280 px in light/dark, including system recovery, detected tools and private-kind choices. |
| `npm test --prefix extension` | 8 tests passed, including multiline Undo and bounded ordinary classification. The synthetic negative corpus has 0/28 automatic false positives; it does not estimate real-world error rates. |
| `npm run test:browser --prefix extension` | 27 Chromium E2E flows, 109 Chromium axe scans and 32 Firefox axe scans, zero violations. Includes pairing, three concurrent first-run imports, quiet saves, sensitive batch review, receipt checks and Undo for each composer type. |
| `npm run lint --prefix wallet`; `npm run typecheck --prefix wallet`; `npm run typecheck --prefix extension` | Passed. |
| `cd wallet && npm exec --yes --package=knip -- knip --reporter compact` | No findings. |
| `npm audit --prefix wallet`; `npm audit --prefix extension` | Zero known vulnerabilities. |
| `npm run build:desktop --prefix wallet` | Built the Linux amd64 .deb with bundled Node, 101 production packages and declared C/C++/desktop runtime dependencies. Inspected package paths and metadata. No desktop package was installed. |
| `swiftc -frontend -parse wallet/desktop/keychain.swift` | Syntax passed. macOS frameworks and runtime acceptance still require macOS. |
| `actionlint .github/workflows/extension-watch.yml`; `node --check .github/scripts/extension-watch.mjs`; `node --check .github/scripts/extension-watch-issue.mjs` | Passed; the watcher is unchanged by this follow-up. |

Browser commands used `PLAYWRIGHT_BROWSERS_PATH=/tmp/bleib-playwright`. Tests contact local fixtures only. A test timing error that asserted the first-run queue before all three imports finished was corrected to wait for each provider's completed state.

A real Secret Service smoke check was attempted on a separate D-Bus session with temporary data, runtime and control directories. The host rejected the request with `Failed to query AppArmor policy: Read-only file system`. No successful native keyring round-trip is claimed. The unit regression covers subprocess byte preservation; native installer/keyring acceptance remains open. This check did not use the person's keyring.

The follow-up lean pass removed the extension’s unused per-fact suggestion/mute handlers, manual pairing-code handler and obsolete prompt copy. The owner’s optional rules, CLI setup and native pairing contracts remain exercised and supported. Knip found no unused wallet files or direct dependencies after the additions.

## Remaining release decisions

- Establish supported Linux distributions and test graphical installation, login startup, lock/unlock, recovery and upgrades there. Rebuild the release installer with the published Chrome extension ID.
- Build and sign the macOS companion on macOS, verify user-presence prompts, add login startup and notarize. Windows remains deferred until its transport and Hello path can be tested together.
- Choose a supported off-device recovery destination. A same-device Secret Service or ThisDeviceOnly Keychain item is insufficient as the only recovery copy.
- Measure the small ordinary vocabulary in a user pilot before expanding it. Unknown classifications remain sensitive.
- Validate dedicated signed-in provider variants, stock Firefox native pairing, watcher sessions and human-reviewed fix handoff. The provider-profile mirroring conditions in CONTEXT remain unmet.
- Claude should review the replacement CONS requirements and implementation. A plain MCP client’s claimed request cannot be authenticated as a human prompt by this transport.

The initial report below is retained as historical evidence.

---

# Initial Phase 4 verification

24 November 2026 · Owner review and signed release pending

## Result

The offline tracer paired a Chromium profile through the real native host, captured “I prefer aisle seats”, reviewed and saved it in the encrypted wallet, and disclosed it to a Claude-shaped fixture through an exact draft preview. The fixture received the same text recorded by the durable receipt. The browser tests also exercised Gemini rich text, the ChatGPT textarea path, provider-attributed imports, save suppression and changed drafts. Neither browser fixture suite contacts the production provider sites.

## Security findings

| Finding | Disposition and regression |
| --- | --- |
| A network caller should have no extension endpoint or access to the local owner protocol. | Extension traffic is framed by a browser-allowlisted native host and sent over the existing permission-checked owner socket to a strict command allowlist. HTTP rejects nonlocal Host and foreign Origin, and exposes no extension route. Tests cover both browser native launch argument formats, alternate caller IDs, oversized frames, unknown commands and the HTTP boundary. |
| The old CLI sent pairing codes to a predictable loopback port. | The CLI now redeems through its private owner socket. The existing HTTP agent pairing protocol remains available to its established callers. Browser codes are independently typed, expire after ten minutes, and can only be redeemed once through the extension protocol. The tests reject ordinary codes on the extension channel and race two browser redeems. |
| Owner UI handoff URLs could be navigated to across origins if a ticket leaked. | Reject cross-site and other cross-origin browser requests before consuming the one-use handoff. The handoff sets a no-referrer policy. Normal wallet forms retain strict-origin so same-origin POST requests still send an Origin header for CSRF validation. Tests check the rejected navigation, valid handoff and existing CSRF contracts. |
| An extension token or an approved preview could expand a site's access. | Pairing produces three provider-specific identities with hashed credentials, separate grants, and independent revocation. The browser profile stores its credential locally. Chrome restricts that storage area to trusted extension contexts. Content scripts never receive the credential or pre-release preview. Browser identities cannot reuse the MCP or proxy surface. Tests cover cross-site replay, grant/agent revocation, lock, missing matches before consent and no release on receipt failure. |
| A chat page could race an editor change or send a synthetic gesture. | Only trusted input and user activation can initiate page actions. The worker checks the sender's allowlisted top-level tab and current URL. A per-document nonce ties the privileged preview to the original editor. The wallet rechecks policy, grant and excerpt before committing. The content script checks the same empty, recognized target again before editing. Tests preserve an existing draft, pause on unknown or duplicate editors and assert that no provider form submits. |
| Provider memory can carry HTML, confusing control characters or model instructions. | The queue accepts bounded provider-attributed text and starts imported notes private. The browser preview and composer get a fixed plain-text envelope containing a JSON-quoted excerpt. The wallet preview and receipt record those exact bytes. Tests check literal markup, quote preservation and deduplication. Natural-language instructions can still influence the provider model after release. Review each excerpt and use the wallet's own rule controls for access. |
| Watcher evidence can leak session data or instructions to GitHub and an agent. | Secrets are scoped to the probe process, excluded from the browser's process environment, and never written to evidence. Diff lines and screenshot geometry use fixed labels. The agent receives drift tasks only, with no test-account credentials or raw page data. Invalid or blocked sessions are operational issues. The missing-secret path, session parsing and workflow schema were verified offline. |
| The dev dependency audit found critical Tinypool and moderate Vitest advisories. | Upgraded Vitest to 4.1.12 and retained the Node 20-compatible Vite line. Audits for both packages report zero known vulnerabilities. The application runtime dependency set did not change. |

The operating-system account remains a trust boundary. Software controlling that account or a compromised browser profile can observe local activity. Once text reaches a provider's composer, that provider and any other extension allowed on the page can read it. A receipt records release to the draft boundary and does not attest to a send, a provider response, or a model version. Independent review remains open.

## Lean wallet changes

Knip and a manual call-site check found no unused files or direct dependencies. Eight module-private symbols were removed from the export surface: `checkPassphrase`, `operations`, `createMcp`, `bearer`, `syncDirectory`, `initialized`, `escape` and `EntryRef`. Their internal implementations remained needed by validation, transports, storage or UI. The former CLI loopback pairing helper was removed as part of the transport hardening. The threat review also removed the obsolete Tinypool dependency through the Vitest update.

## Checks

| Command | Result |
| --- | --- |
| `npm --prefix wallet test` | 39 passed on Node 24.22.2. |
| `cd wallet && npm exec --yes --package=node@20.0.0 -- node ./node_modules/vitest/vitest.mjs run` | 39 passed on Node 20.0.0. |
| `npm --prefix wallet run test:browser` | 36 Chromium axe checks at 360 and 1280 px in light and dark. |
| `npm --prefix extension test` | 7 passed. Capture corpus produced 0/28 false positives and caught 12/16 positives. The set is synthetic and too small to estimate real-world rates. |
| `npm --prefix extension run test:browser` | 17 Chromium end-to-end flows, 105 Chromium axe scans and 32 Firefox axe scans. Zero axe violations. |
| `npm --prefix wallet run lint`, `npm --prefix wallet run typecheck`, `npm --prefix extension run typecheck` | Passed. |
| `cd wallet && npm exec --yes --package=knip -- knip --reporter compact` | No findings after the lean pass. |
| `npm --prefix wallet audit`, `npm --prefix extension audit` | Zero known vulnerabilities at the verification date. |
| `actionlint .github/workflows/extension-watch.yml`, `node --check .github/scripts/extension-watch.mjs`, `node --check .github/scripts/extension-watch-issue.mjs` | Passed. Each provider's no-secret run skipped cleanly. A malformed synthetic session produced a redacted screenshot and diff without provider navigation. |

Playwright browser dependencies were installed into a temporary cache via `PLAYWRIGHT_BROWSERS_PATH=/tmp/bleib-playwright npx --prefix extension playwright install chromium firefox`. The same environment variable was applied to browser test commands in this worktree.

## Release checks still open

- Verify ChatGPT, Claude and Gemini with dedicated signed-in accounts. The public documentation and fixture contracts establish likely structures, and authenticated rollout variants can differ. Recheck the memory paths, including summary and topic variants. A layout bleib cannot identify pauses and offers a report.
- Pair and insert in a stock Firefox profile on supported OSes. The Firefox add-on loaded in the test browser and its content surfaces ran there. The real browser-to-native end-to-end test used Chromium, and Firefox host framing was checked separately.
- Configure watcher secrets and Copilot assignment. Validate the first normal run, a controlled drift issue and sandboxed-agent PR handoff before enabling unattended release operations.
- Create Chrome Web Store and Firefox AMO developer accounts, finalize permission disclosures and public privacy policy, and test installer onboarding with users. The prototype is unpacked and the host installer covers Linux and macOS. A signed desktop installer, Windows, Safari and mobile are follow-up work.
- Ask Claude for independent review. Measure dismissal frequency and false positives on real usage before broadening the pattern.
