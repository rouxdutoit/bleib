# Phase 6 verification

> **Note, 4 December 2026:** under [founder decision 9](../../PROJECT.md#key-decisions) (26 November 2026), the in-chat **Add** is one-time everyday consent, including for an unfamiliar recipient. **Always Add** is offered later in chat for a stable verified recipient and the chosen kind, after two confirmed one-time Adds of that kind. The recorded text below is unchanged.

**Run AI.** Chromium virtual WebAuthn verified unlock and signed export across worker restarts, refused replay, expiry and use after lock, and exercised the recovery dialog. Challenges use trusted session storage with a two-minute expiry and a 32-caller limit. Extension typecheck and 33 unit tests passed. The owner suite passed 45 cases and 122 axe scans, including the low-end gate at 381 ms to setup, 200 ms to the suggestion and 119.9 MiB added idle memory with the worker running (22.9 MiB after suspension). The [Phase 7 board](../../../extension/test/artifacts/phase07/index.html) shows the revised copy and both lock and recovery flows in English and German, light and dark.

## Run AH passkey-first setup

`b0aba4f` starts eligible Chrome setup with a passkey and a passphrase link. A new passkey root is committed only after a user-verified assertion returns 32 PRF bytes. A missing PRF result or a dismissal leads to the passphrase form before a vault exists. Chrome can ask for device verification during creation and again during the first assertion. Firefox still opens the passphrase form.

### Vault and proof checks

- Root v2 records which identity wrappers exist. A passkey-only root has no passphrase wrapper. New passkeys use envelope v3 with a versioned HKDF context, fresh AES-GCM nonce and authenticated vault ID, recipient, RP, credential ID, PRF input and public key metadata. Existing passphrase and dual-method roots normalize on read and write the new root shape on a subsequent commit. Both existing envelope formats still open, and PBKDF2 passphrase envelopes still upgrade to Argon2id on successful passphrase unlock.
- New passkeys pin the signing key. The background verifies the assertion type, challenge, origin, RP hash, credential, user presence, verification flags and signature. Owner re-checks use a challenge tied to the requesting document, action and unlock generation. The challenge expires after a minute and is consumed once. Recovery kit export, backups, plaintext exports, sensitive approval and deletion use the current unlock method. Proof bytes are cleared after use. The unlock throttle also covers recovery kit submissions.
- The first backup confirmation requires completed browser downloads for both the encrypted archive and its recovery kit, with both tied to the same ticket and unlock generation. The lock screen can open a local vault with its recovery kit. Settings permits a fresh kit proof for changing access after recovery and prevents removal of the last unlock method.
- Legacy fixtures seed passphrase-only and dual roots in the old format and preserve the existing receipt head after migration. `4e839cc` verifies private sharing in a passkey-only vault, including rejection before verification and receipt contents matching the inserted text. The passkey-first fixture exercises real Chromium WebAuthn with virtual USB authenticator PRF, removal and replacement, action substitution and replay. The cancellation fixture injects Chromium's `NotAllowedError` because headless Chromium has no native picker to dismiss.

### Commands and results

Run from the repository root with `TMPDIR=/home/roux/.cache/bleib-codex-tmp` and `PLAYWRIGHT_BROWSERS_PATH=/tmp/bleib-playwright`. The browser suites use only loopback and packaged extension assets.

| Exact command | Result |
| --- | --- |
| `npm --prefix wallet test -- --testTimeout=15000 --maxWorkers=4` | Node 24.22.2 · 171 tests across 18 files |
| `PATH=/tmp/bleib-y-node20/node_modules/.bin:$PATH npm --prefix wallet test -- --testTimeout=15000 --maxWorkers=4` | Node 20.19.5 · 171 tests across 18 files |
| `npm --prefix wallet run lint` and `npm --prefix wallet run typecheck` | Passed |
| `npm --prefix extension run typecheck` | Passed |
| `npm --prefix extension test` | 32 unit tests passed |
| `BLEIB_ARTIFACTS="$TMPDIR/ah-en" npm --prefix extension run test:browser -- en-US` | Chromium 159.0.8154.6 · 39 flows, 109 axe scans |
| `BLEIB_ARTIFACTS="$TMPDIR/ah-de" npm --prefix extension run test:browser -- de-DE` | Chromium 159.0.8154.6 · 38 flows, 109 axe scans |
| `BLEIB_ARTIFACTS="$TMPDIR/ah-firefox" npm --prefix extension run test:firefox` | Firefox 159.0 · 6 vault workflows, 1 isolated-world session check, 28 provider surface checks and 34 axe scans |
| `BLEIB_ARTIFACTS="$PWD/extension/test/artifacts/phase07/after/vault" npm --prefix extension run test:owner` | Chromium 159.0.8154.6 · 40 cases, 122 axe scans |
| `BLEIB_ARTIFACTS="$TMPDIR/ah-desktop" npm --prefix wallet run test:browser` | 4 desktop renderer workflows, 56 axe scans |
| `node extension/test/design-board.mjs extension/test/artifacts/phase07` | Phase 7 board with 32 new passkey and recovery screenshots |

The owner run passed the low-end budget. At 4× CPU throttling, the first screen became usable in 389 ms, median Argon2id took 555 ms, and the suggestion appeared after 201 ms. Added Chromium idle memory was 114.2 MiB with the service worker running and 18.2 MiB after suspension.

Open the [Phase 7 screenshot board](../../../extension/test/artifacts/phase07/index.html) and choose **Passkey setup and recovery**. The files in [after/vault](../../../extension/test/artifacts/phase07/after/vault) cover `first-passkey`, `passkey-fallback`, `passkey-lock` and `recovery-unlock` in English and German, light and dark, at 360 and 1280 pixels.

### Real-device checks

Qualify native Chrome pickers, the user verification prompts and provider saves on signed installs. Start with a PRF-capable USB key and then check Google Password Manager, iCloud Keychain, Windows Hello, 1Password, Bitwarden and both phone platforms. Check plain unlock after a restart and a second signed installation for any provider that claims sync. Firefox passkeys would require Firefox to support the extension-origin RP or a separately qualified HTTPS RP with a narrow host permission, signed add-on identity and verified client origin. The [provider research](../../../docs/research/passkey-first-setup.md) records the evidence and the RP decision.

## Run AD pilot integration

Merge `cbb0a2c` joins Phase 7 `879a5e0` and Run AB `b0709f1`. The Phase 7 setup presents the encrypted backup, recovery kit and confirmation as separate steps. Setup requests storage protection before vault creation. The owner must finish both Save As downloads to reach confirmation. The background verifies the backup ticket, calling document, unlock generation and completed browser download before recording the backup date. The combined fixture covers file contents, stale confirmation, history cleanup and restore.

`cf25e23` adds the browser’s storage protection status to the backup screen in English and German. The Settings recovery-kit action shows its yellow tick after the browser completes the download. Its regression holds the save open, checks the button, then checks the downloaded recovery key and the completed action.

`f9b8150` moves Argon2id into a packaged worker that closes after each derivation. Chromium relays the proof over a port restricted to the requesting top-level owner tab. Firefox starts the worker from the extension background page. The background owns proof backoff, envelope validation and vault writes. The known-answer test verifies the 48 MiB, two-pass parameters. The browser suites verify rejection from other pages, migration, receipt continuity, backoff across wake and Firefox session isolation. Manifest tests verify the three provider hosts and four extension permissions recorded below.

Two isolated low-end runs measured 127.88–134.05 MiB of additional idle Chromium memory with the service worker running. Both passed the 150,000,000-byte gate. The [Phase 7 verification](../07-apple-grade-design/07-VERIFICATION.md) records the exact commands, test counts, timings and opt-in MiniLM measurements.

## Run AB pilot hardening

| Item | Commit and evidence |
| --- | --- |
| Passphrase wrapping | `47e2ffe` uses Argon2id v1.3 with 48 MiB, two passes, one lane and a 256-bit key. Envelope v2 authenticates its version and recipient. On the next successful passphrase unlock, bleib commits the replacement envelope atomically. The migration fixture starts with a PBKDF2 envelope, checks that a later journal write retains v2, and reopens the vault with its existing receipt head and passkey. The bundled SIMD binary is pinned to `argon2-browser@1.18.0`. Least Authority verified use of the package in Taho's vault remediation. The bleib adapter is covered by an independent known-answer test. [Taho review](https://leastauthority.com/wp-content/uploads/2023/07/Thesis_Taho_Wallet_Extension_Final_Audit_Report_Least-Authority.pdf), [extension CSP](https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/Content_Security_Policy) |
| Storage | `13b8faf` requests `unlimitedStorage` for extension-origin IndexedDB eviction protection. A fresh Chromium 159 profile without it returned false from both `navigator.storage.persist()` and `persisted()`. Firefox's permission enables persistent IndexedDB without a separate prompt. The `vault-status` reply exposes `storagePersistence` for the backup screen. The 16 MiB application budget still reserves 2 MiB for receipts. Deleting IndexedDB in the fixture leaves the recovery marker intact, clears unlock and blocks creating an empty replacement. [Chrome eviction behavior](https://developer.chrome.com/docs/extensions/develop/concepts/storage-and-cookies), [Firefox permission behavior](https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/manifest.json/permissions#unlimited_storage) |
| Firefox session privacy | `d4b8895` verifies that the Playwright Firefox 159 owner can access the session and an isolated content script cannot read the session area. Firefox keeps its trusted default. Chrome explicitly sets `TRUSTED_CONTEXTS`. [Firefox session storage](https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/API/storage/session), [Chrome storage](https://developer.chrome.com/docs/extensions/reference/api/storage/) |
| Files and backup confirmation | `622f588` uses browser Save As for recovery kits, encrypted backups and plaintext exports. Backup confirmation requires a completed file whose browser download record matches the URL bound to the owner's ticket and unlock generation. Confirmed saves erase the corresponding history record. Chromium verifies real file bytes and history cleanup. Firefox uses the real downloads API with the native chooser bypassed for the headless fixture. `91d653b` guards searches and deletion against a missing download ID. Unit tests cover interruption, a mismatched record and completion before the listener starts. [Chrome downloads](https://developer.chrome.com/docs/extensions/reference/api/downloads), [Firefox Save As](https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/API/downloads/download) |
| Recipient signals | `e359af4` recognizes additional profile controls and accepts bounded workspace or explicit personal signals. `ffdcd2b` requires the active account control to corroborate a numbered Google slot and an explicit marker for a personal workspace. Missing, contradictory and duplicate signals continue to require per-share approval. Tests cover workspace changes, profile and team links, reused Google account slots and contradictory hints. [Redacted provider checks and research](../../../extension/tools/scope-check.md) |
| Unlock backoff | `d4b8895` records each proof attempt in session storage before deriving a key. Chromium stops the worker after a failed phrase, checks the retained delay and attempt count, and verifies that a successful proof resets both. |

### Run AB tests

Run the commands from the repository root with `TMPDIR=/home/roux/.cache/bleib-codex-tmp` and `PLAYWRIGHT_BROWSERS_PATH=/tmp/bleib-playwright`. Browser fixtures use loopback or extension assets. The run used Node 24.22.2, Chromium 159.0.8154.6 and Firefox 159.0.

| Exact command | Result |
| --- | --- |
| `npm --prefix extension run typecheck` | Passed |
| `npm --prefix extension test` | 30 unit tests passed |
| `npm --prefix extension run test:owner` | 17 cases and 4 axe scans passed |
| `npm --prefix extension run test:browser -- en-US` | 39 flows and 87 axe scans passed |
| `npm --prefix extension run test:browser -- de-DE` | 38 flows and 87 axe scans passed |
| `npm --prefix extension run test:firefox` | 5 vault workflows, 1 isolated-world session check, 28 provider-surface checks and 33 axe scans passed |
| `npm --prefix wallet run lint`, `npm --prefix wallet run typecheck` | Both passed |
| `npm --prefix wallet test -- --testTimeout=15000 --maxWorkers=4` | 171 tests passed across 18 files |
| `npm --prefix wallet run test:browser` | 4 desktop renderer workflows and 48 axe scans passed |
| `npm --prefix extension audit`, `npm --prefix wallet audit` | Both reported zero known vulnerabilities |
| `npm --prefix extension run test:model` | Optional MiniLM worker returned 51 bounded scores with 3,686 ms warm-up, outside its 2,500 ms warm-up budget |
| `node --check extension/tools/scope-check.js` | Passed |

In two passing owner runs, the median Argon2id derivation was 841–874 ms across three samples per run at 4× Chrome DevTools CPU throttling. Chromium's throttling command applies to pages, so the timed code ran in an extension page. Separate Chromium and Firefox cases exercised the production background unlock. The owner suite measured 640–1,145 ms to first-run readiness and 219–269 ms from the last trusted keystroke to the suggestion card.

Chromium used 165.6–168.7 MiB of additional proportional memory with the worker still running, above the earlier 150 MB short-idle limit. After explicitly suspending the service worker to simulate MV3 idle, the additional memory was 12.0–23.7 MiB. Natural suspension and short-idle memory on a pilot machine remain open.

No provider accounts were used. Native Firefox Save As, signed store installs, physical storage failure and signed-in layout validation remain pilot or release checks.

## Architecture as built

The Chrome MV3 worker and Firefox MV3 event page run the same TypeScript wallet core as the optional Node daemon. The core owns privacy rules, bounded factual projections, provider saving and review, approvals, one-time grants, receipt hashes, weekly summaries and portable files. The owner tab starts and locks the wallet, handles user proof, exposes exact protected previews and handles downloads and restore. Provider pages use their existing isolated content scripts and only reach the chat routes.

The browser writes three private IndexedDB stores. The root holds its enabled identity wrappers and an encrypted authenticated checkpoint. Chrome supports a passkey, a passphrase or both. Firefox setup uses a passphrase. The journal holds immutable age-encrypted transactions. Entries hold immutable age-encrypted Markdown versions. A writer compares its current revision and encrypted checkpoint, then writes the journal, entry versions and next checkpoint in one strict-durability transaction. Receipt appends and one-use grant consumption share that commit. Compaction and erase replace the journal and remove retired entries atomically. Browser erasure creates a new recovery identity.

The passphrase wraps the age identity with Argon2id and AES-GCM. A successful unlock of a legacy PBKDF2-SHA-256 envelope upgrades it. Chrome supports WebAuthn PRF and HKDF for passkey wrapping. The unlock expires after 15 minutes. Active contexts discard the identity on lock. A suspended context checks the expiry in trusted browser session memory on its next wake and clears an expired identity before opening the vault. A valid wake preserves the approval generation and replays the authenticated journal. A browser restart locks the wallet. Chat activity leaves the deadline alone. Explicit locks, expiry and runtime faults clear the active wallet and stale choices. No unlock key or memory is written to local or sync settings. The local recovery marker tracks the vault lineage, the confirmed backup date and the current chat-consent generation.

The chat bridge verifies extension sender, top-level frame, provider origin, live tab and document, recipient, draft and exact choice. It checks consent, document and session again after committing the receipt. An approval in one manual fill tab cannot authorize a second fill tab with an identical question. Recipient markers are hashed locally. An unfamiliar account requires a one-time owner decision. Automatic requires an explicit introduction and a recognized recipient. Owner-selected everyday details can use it. The empty independent evidence table keeps model-ranked picks out of unattended sharing.

The default picker uses packaged Run V tables and the shared closed factual rules. The optional Chromium MiniLM build runs inference in a dedicated worker owned by the extension tab. It requires reported memory of at least 8 GB and at least eight logical processors, warms in the background, and falls back on a 2.5-second warm-up or 50 ms response deadline. The worker closes on lock, tab departure or inactivity. Chrome’s built-in model uses the same typed category-only result channel behind a separate off-by-default flag. Neither host receives saved facts or decides authorization.

## Changes by request

| Item | Implementation | Regression coverage |
| --- | --- | --- |
| Shared core | `aa661d4` extracts wallet, journal, age, Markdown, owner and provider dispatch. `7de53d0` connects both browser runtimes and the optional desktop adapter. | Node transport, owner, backup and receipt suites. Chromium and Firefox drive the browser routes against real extension storage. |
| Storage and lifecycle | `7de53d0` adds strict IndexedDB appends, revision checks, a 16 MiB application budget with 2 MiB reserved for receipts, and independent recovery metadata. | Forced transaction abort, loss of IndexedDB, worker stop/wake, browser restart, expiry, sender rejection and browser receipt verification. Browser or disk quota can still refuse a write and release fails closed. |
| Unlock | `7de53d0` wires passphrase on both browsers and optional Chrome PRF. `f67e4f1` preserves the unlock generation across worker wake. | Both browsers lock and unlock. Chromium creates and uses a virtual PRF authenticator. Repeat proof preserves a pending decision. |
| Backups and files | `7de53d0` adds the first-run files, acknowledgement, last-backup age, weekly reminder, verified private export, clean-profile restore and desktop interchange. | Browser archive opens in desktop Store with the same receipt head. Desktop archive restores into a fresh German browser profile with fresh connections. |
| Picker and performance | `7de53d0` packages the shared floor and optional local models. `c3c0141` exercises the packaged MiniLM worker offline. | Static bilingual vectors, invalid model table, draft abstention, Chromium low-end gate and optional bundle build. |
| Permissions and desktop removal | `7de53d0` removes native messaging, browser-pairing token storage and desktop connection controls. The separately built desktop renderer still uses the optional Node adapter. | Manifest and bundle inspection. Owned UI routes tested in both browsers. Desktop renderer workflow retained. |
| Contacts | `7de53d0` uses hello@bleib.dev for product and desktop package help and documents privacy@bleib.dev and security@bleib.dev. | Scoped source and documentation review. The root README and legal docs are under separate ownership. |
| Security dispositions | `7de53d0` ports the provider and owner integration harnesses and adds browser-only vault checks. | `469ac3a` binds browser owner regression fixtures to the active recipient and waits for owner hydration. Existing Node checks still cover the optional adapter. Browser tests exercise chat policy, import/review, receipt, Undo, withdrawal, trusted typing and changed-page gates. |

## Source movement

Counts are source lines against `00ad3d9`. The original entry points now hold their platform adapters. The portable modules include the moved behavior and the browser hooks it needs.

| Original source | Before | After | Shared module |
| --- | ---: | ---: | --- |
| `wallet/src/wallet.ts` | 1,465 | 32 | `wallet-core.ts` (1,540 lines) |
| `wallet/src/store.ts` | 643 | 431 | `journal.ts` (244 lines) and the age helpers |
| `wallet/src/owner-commands.ts` | 218 | 80 | `owner-core.ts` (158 lines) |
| `wallet/src/memory.ts` | 220 | 140 | Markdown and projection stay here. Filesystem import moved to `workspace-import.ts` (85 lines). |
| `wallet/src/minilm.ts` | 78 | 16 | `minilm-engine.ts` (75 lines) |
| `extension/src/credentials.ts` | 29 | 0 | Browser token persistence and pairing removed |
| `extension/src/owner-transport.ts` | 45 | 8 | The 45-line desktop bridge moved to the desktop-only bundle |
| `extension/src/background.ts` | 262 | 295 | Native transport replaced by browser routing and owner dispatch |

## Security review dispositions

| Phase 4/5 IDs | v1 disposition |
| --- | --- |
| C1, N1, N2, L1, L4 | The socket, HTTP guest, handoff and native token paths are outside the browser distribution. Only exact extension origin and a top-level owner document reach wallet controls. Provider scripts have no vault or owner route. |
| N5, L9 | An owner-only serial queue bounds browser verification. Failed proof backs off. Repeat proof preserves the active generation. Expiry is checked on wake and immediately before returning shared text. |
| H1, N3, N4, L5, L7 | Browser v1 uses the encrypted envelope and imported archives. Desktop keyring, helper signing, other OS accounts, host installation and login startup remain desktop adapter concerns. |
| H2, N7 | Allow Once stays separate from Automatic. Old receipts and restored grants confer no introduction. Private kinds, owner-private entries and uncertain classifications stay protected. |
| M1, N6, L3 | Trusted typing, closed factual rendering, unsafe-text exclusions and page-change pause carry forward. Sensitive offers stay generic in the chat, with exact wording in the extension-owned preview. Page code retains control of its own styling and renderer. |
| M2, L2 | One transaction records the receipt before any insertion. Undo removes the line and keeps the person’s draft. A draft can change after the commit, so a receipt can record an approved release attempt without a successful edit. A site can read a detail as soon as it appears in the draft. |
| L8 | Public status reads leave reminders alone. Review acknowledgement, grant changes and recovery are restricted to the owner. Chat access withdrawal and site mute interrupt pending release. |
| L6 | The manifest pins the Firefox ID, forbids private browsing and requests storage, scripting, unlimitedStorage, downloads and the three site hosts. Signed store identity and install/update/uninstall behavior remain release gates. |

The browser profile, extension renderer, packaged dependencies and signed updates form the new trust boundary. A compromised bleib renderer can access unlocked data. A provider renderer or another extension with access to that chat can see the approved line after insertion. IndexedDB eviction, profile reset and uninstallation can remove the vault. An independently retained backup or receipt fingerprint is necessary to distinguish a complete rollback to a previously valid history. A simultaneous loss of the vault and recovery marker appears as a fresh installation.

## Offline verification

The browser suites used Playwright Chromium 159.0.8154.6 and Firefox 159.0 with disposable profiles and loopback fixtures. The model test opened packaged files offline. For these runs, `PLAYWRIGHT_BROWSERS_PATH=/tmp/bleib-playwright` pointed to the installed browsers. `TMPDIR` pointed to the absolute path of `extension/dist/y-tmp`, keeping socket names within the operating-system limit.

| Suite | Directory and exact command | Result |
| --- | --- | --- |
| Wallet static checks | `wallet/` · `npm run lint`, `npm run typecheck` | Both passed |
| Core and Node adapter, Node 24.22.2 | `wallet/` · `npm test -- --testTimeout=15000 --maxWorkers=4` | 171 passed across 18 files |
| Core and Node adapter, Node 20.19.5 | `wallet/` · `PATH=/tmp/bleib-y-node20/node_modules/.bin:$PATH npm test -- --testTimeout=15000 --maxWorkers=4` | 171 passed across 18 files |
| Extension type check and units | `extension/` · `npm run typecheck`, `npm test` | Type check and all 27 tests passed |
| Chromium English | `extension/` · `npm run test:browser -- en-US` | 39 flows, 87 axe scans |
| Chromium German | `extension/` · `npm run test:browser -- de-DE` | 38 flows, 87 axe scans |
| Firefox | `extension/` · `npm run test:firefox` | 5 vault flows, 28 provider-surface checks, 33 axe scans |
| Browser owner, passkey, archive and low-end suite | `extension/` · `npm run test:owner` | 13 cases, 4 axe scans |
| Desktop owner regression | `wallet/` · `npm run test:browser` | 4 workflows, 48 axe scans |
| Packaged MiniLM smoke | `extension/` · `npm run test:model` | 1 worker smoke, 51 bounded category scores, 2,007 ms warm-up |

The automated accessibility scans passed in the tested states. Desktop ONNX Runtime logged an in-memory telemetry-device-ID warning when its local settings path was read-only. This was the optional Node runtime in the offline fixture.

At Run Y, the manifests contained `storage`, `scripting` and the three provider hosts. The app-level cap and the separate receipt budget used regular IndexedDB quota. The fixtures covered a rejected receipt transaction and loss of the underlying vault. Physical disk exhaustion remains a release check.

## Low-end Chromium gate

The default Chromium bundle passed all three automated limits. The fixture disabled GPU use, applied 4× DevTools CPU throttling to the measured renderer and exposed an 8 GB device-memory hint. It measures first-run readiness from navigation and card latency from the last trusted keystroke. Idle RAM is the median summed Linux proportional set size of browser processes, compared against a warm browser profile without bleib. The device-memory hint simulates the browser report and the host RAM itself was unchanged.

| Metric | Limit | Result |
| --- | ---: | ---: |
| First run usable | < 3,000 ms | 426 ms |
| Suggestion card after pause | < 300 ms | 240 ms |
| Added idle RAM | < 150 MB | 131.3 MiB (137.7 MB) |

## Screenshots

`cec9495` records the plan and first-run captures. The final owner suite reproduced all four screenshots byte for byte.

| Flow | English | Deutsch |
| --- | --- | --- |
| First run | [Create your bleib](screenshots/en-US-first-run.png) | [Dein bleib erstellen](screenshots/de-DE-first-run.png) |
| First backup | [Save backup and recovery kit](screenshots/en-US-first-backup.png) | [Sicherung und Wiederherstellungspaket speichern](screenshots/de-DE-first-backup.png) |

## Run AR permission verification · 26 November 2026

Branded Google Chrome Stable 158.0.8127.88 returned these English installation warnings through its [manifest warning API](https://developer.chrome.com/docs/extensions/reference/api/management#method-getPermissionWarningsByManifest). The before manifest uses the three required hosts from AQ.

| Before | After |
| --- | --- |
| Read and change your data on chatgpt.com, claude.ai, and gemini.google.com | |
| Manage your downloads | Manage your downloads |

Fresh production profiles started with zero provider grants and zero provider scripts. The native Chrome prompt was denied once, then accepted once per provider. The test checked the browser grants and the persisted registration after each choice. Updating an unpacked copy from the required-host manifest to the optional-host manifest kept the three existing browser grants and consent. Removing one grant removed that origin from the registration and removed bleib's controls from the open fixture. Removing all grants removed the registration. The wallet still checks the live top-level tab, composer, provider, consent, and recipient scope before release. The [Chrome permissions API](https://developer.chrome.com/docs/extensions/reference/api/permissions) owns the browser grant.

## Run AR draft and folder verification

The draft check follows trusted edit ranges and validates clipboard edits against the native payload. It excludes provider rewrites and generated text. Before capture or suggestion requests, the local rules also suppress drafts containing recognized values. The warning, exact replacement and Undo use the existing card with no network. The test corpus exercises 20 labelled positives and 36 negatives in English and German, with 20 matches and zero false alarms. That measures this corpus. Reference rules and identifiers were checked against [Gitleaks, MIT](https://github.com/gitleaks/gitleaks), [Swift's IBAN Registry](https://www.swift.com/standards/data-standards/iban-international-bank-account-number), [Germany's insurance-number ordinance](https://www.gesetze-im-internet.de/vkvv/__2.html) and the [BZSt technical handbook](https://www.bzst.de/SharedDocs/Downloads/DE/KiStA/KISTA_KommHandb_Teil_II_Vers_01_01_04_2_Stand_20191203.pdf?__blob=publicationFile&v=7). The browser bundles a bounded TypeScript detector with no new dependency.

Chrome's owner sheet pairs the native folder handle with fresh wallet proof. It reuses the encrypted age backup, checks the bytes after closing the write, and advances the verified backup marker before rotating only files from its local ledger. The writer debounces changed versions at three minutes and checks daily when the wallet is unlocked. A locked wallet catches up after the next unlock. The Chrome test uses a real origin-private folder handle in place of OS picker interaction and exercises permission lapse in the worker. Unit cases cover quota, corrupted write and preservation of untracked files. Save As, the recovery kit and explicit restore remain available. [Chrome File System Access API](https://developer.chrome.com/docs/capabilities/web-apis/file-system-access), [Chrome persistent folder permissions](https://developer.chrome.com/blog/persistent-permissions-for-the-file-system-access-api).

### Run AR low-end profile

| Check | Budget | Measured |
| --- | ---: | ---: |
| Draft detector, branded Chrome at 4× CPU throttling | < 20 ms | 3.4 ms p95 and 3.9 ms peak across the bounded samples |
| First run usable | < 3,000 ms | 564 ms |
| Suggestion card | < 300 ms | 162 ms |
| Added idle memory | < 150 MiB | 118.7 MiB with the worker retained and 15.1 MiB after suspension |

The Chrome suite uses a fresh profile, CDP unpacked installation, a virtual authenticator, and offline provider fixtures. Set `BLEIB_NATIVE_PERMISSION_DRIVER` to a local OS input driver on an isolated test display for the browser-owned permission dialog cases. The driver receives `allow` or `deny`. The default headless suite covers the production manifest, fresh grants, browser upgrade, revocation and registered scripts. The review board lives under `extension/test/artifacts/phase07/ar/index.html`.

## Deferred release qualification

- Signed Chrome Web Store and Firefox Add-ons installation, upgrade, browser reset, eviction, true disk exhaustion and abrupt browser or power loss.
- Physical PRF authenticators and a second-device recovery walkthrough. The fixture proves virtual Chrome PRF plus a fresh profile restored using files from the optional desktop wallet.
- Dedicated-account checks for provider workspace markers, chat and Memory switches, and current export file variants. Unknown or changed recipient markup falls back to explicit approval. The dedicated watcher and release/store files have separate ownership.
- Independent bilingual picker precision gates, hardware qualification of the optional MiniLM tier, and the benchmark for Chrome’s built-in model. The default package ships the hashed-subword floor. The MiniLM experiment uses a dedicated worker hosted by the owner page, preserving the requested manifest permissions. Signed store policy review and full performance qualification precede enabling the larger package by default.
- Manual assistive-technology qualification and the 20-person pilot. Automated axe scans cover a subset of WCAG 2.2 AA.
