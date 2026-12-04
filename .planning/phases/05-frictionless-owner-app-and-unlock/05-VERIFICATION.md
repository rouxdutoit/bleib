# Phase 5, step 1 verification

> **Note, 4 December 2026:** these tests describe the recorded run. For current browser first-share and Always Add acceptance, see [founder decision 9](../../PROJECT.md#key-decisions) and the [release checklist](../../../docs/release-checklist.md). The recorded inputs and results are unchanged.

The [Run W verification](05-W-VERIFICATION.md) records the updated first-share Automatic policy, chat cards, provider import and picker measurements. The [Run U verification](05-U-VERIFICATION.md) records the previous implementation and comparison baseline.

## What moved

| Feature | Implementation | Regression coverage |
| --- | --- | --- |
| Writer ownership | `78eb51a` takes a private per-wallet lock before opening transports. It holds the lock through shutdown. | `writer-lock.test.ts` races two starts, checks directory mode, then restarts after concurrent shutdown calls. |
| Unlock and lock | `457c42f` opens the native desktop window after the system passphrase or macOS user-presence flow. The full extension tab has a native-message owner session. | `browser-extension.test.ts`, `desktop-security.test.ts`, `quiet-memory.test.ts` and `owner-app.test.ts` cover caller validation, backoff, admission, expiry and invalidation. Chromium drives the real installed native host. |
| Your bleib | `457c42f` groups memories, marks private entries, supports versioned editing, and removes one entry with Undo. Typed bulk deletion starts an empty generation. | `owner-app.test.ts` checks stale edits/deletes/previews, one-use Undo, correct typing, fresh proof, revoked credentials and the empty receipt chain. Both browser suites exercise owner rendering. Chromium checks literal provider text. |
| Review | `457c42f` moves pending provider imports and suggestions, in-place edits, keep, discard, and weekly acknowledgement to owner commands. | `quiet-memory.test.ts` tests reminder acknowledgement and privacy of replacements. Both browser suites exercise the review path. |
| Approvals and AIs | `457c42f` shows a sharing alert, supports fresh sensitive decisions and per-AI Automatic, disconnect and installed tool setup. Browser connections are approved from desktop. | `owner-app.test.ts`, `quiet-memory.test.ts`, `transports.test.ts` and `phase3-tracer.test.ts` cover fresh proof, exact scope, expiry, tool access and MCP/proxy compatibility. Browser tests check keyboard approval and the drawn yellow tick. |
| Receipts | `457c42f` shows the task, destination, exact shared text, withheld kinds, fingerprints and weekly summary. Live receipts still commit before release. | `receipt-integrity.test.ts`, `tracer.test.ts`, `transports.test.ts`, `phase3-tracer.test.ts` and `owner-app.test.ts` cover old ledgers, exactness, fail-closed writes, filtering and file export. |
| Export everything | `457c42f` saves a Markdown file with the receipt report after fresh proof and saves to a new file chosen in the native picker. | `owner-app.test.ts` checks wrong proof, restrictive permissions, file conflicts and exact receipt fingerprints. The wallet browser suite runs the UI flow against the owner socket with a fixture picker. |
| Backup and restore | `457c42f` verifies an authenticated age backup before success. A new wallet restores from that backup and the recovery kit using the same identity. | `owner-app.test.ts` uses a second wallet directory, rejects a wrong kit and changed ciphertext, checks receipt history and privacy settings, and verifies old tool credentials fail. Native frame tests reject restore over a populated wallet. |
| Settings and Memory guides | `457c42f` brings EN/DE language override, provider Memory guides and browser consent withdrawal to owner Settings. | Extension unit tests check packaged assets and consent registration. Chromium checks both locales, both themes, locale overrides, consent withdrawal and the three provider Memory guides. `owner-app.test.ts` checks daemon revocation. |

## Removed and ported

| Removed file | Source lines |
| --- | ---: |
| `wallet/src/ui.ts` | 550 |
| `wallet/src/ui-style.ts` | 137 |
| `wallet/src/owner-handoff.ts` | 72 |
| `wallet/src/browser-auth.ts` | 49 |
| **Total from retired modules** | **808** |
| `wallet/test/owner-handoff.ts`, retired test helper | 13 |

The deleted UI covered guest unlock, owner cookies and CSRF, the private-file and 16-character code handoffs, the localhost owner pages, and the browser connection fragment. The desktop browser-code dialog, launcher argument, redirect helper, and explicit browser-code redemption were removed from modules that remain. Upgrades clear any abandoned handoff files under the writer lock. The build cleans generated files before compiling.

The private-file handoff, expiry/replay and one-time code tests in `browser-extension.test.ts`, and the two OS code-on-stdin cases in `keyring-process.test.ts`, exercised retired mechanisms. The retired HTTP routes get 404 checks. The old desktop browser-opener cases now check that native unlock opens the owner window with no browser process. The old HTTP test coverage for edits, approvals, rules, review, recovery authentication, session expiry, backoff, receipts and installed tools moved to socket, package and renderer tests. The old private-file and code flows in the wallet browser suite were replaced with four owner renderer workflows. The legacy proof-only CLI receipt export stays compatible. Existing MCP/stdio/proxy URLs and credentials stay usable.

## Security dispositions

| Phase 4 issue or boundary | Step 1 disposition |
| --- | --- |
| **N2 · Browser owner handoff** | Removed the browser code, private handoff files and fragments. Browser connections use an expiring native capability bound to the host and profile, with an independent desktop decision. Browser content and MCP cannot decide. |
| **N5 · Guest guesses and admission** | Removed guest HTTP unlock. The daemon applies a bounded shared backoff and admits one unlock verification at a time. Fresh sensitive actions verify again inside the serialized wallet operation. |
| **N3 · Recovery keys during migration** | New local setup records authenticated provenance. Historical desktop clues or known exposure trigger an owner decision before rotation. Restore validates the records and receipt chain before publishing the new identity envelope. |
| **Scoped credentials, minimum disclosure and receipt integrity** | The browser owner session can only be minted by a successful owner unlock. Derived provider credentials stay separate. Native message schemas distinguish compatibility, owner and provider commands. A changed profile, scope, or release preview fails closed. Existing C1/H1/M1/M2 regression paths remain covered. |
| **Browser consent and privacy** | Owner tab withdrawal unregisters provider scripts and clears active provider bindings. Desktop revokes all browser credentials immediately and each profile clears browser consent on its next wallet contact. The owner tab and native window render provider data as text. No browser permissions were added. |
| **Platform trust boundary** | The owner socket trusts the OS account. A writer records its boot, PID, and start time before publishing the lock. Stale locks are reclaimed and a live owner keeps the lock. A busy transport address can still prevent daemon startup. Native macOS signing and Keychain caller binding remain release checks. |

## Owner-app review dispositions

The independent review of `7ed4459..e1d6350` found no critical or high issues. These dispositions apply to the release-blocker follow-up on `extension`.

| Item | Disposition | Regression coverage |
| --- | --- | --- |
| 1. Writer lock | **Fixed**, `257d82b`, `0c914c2`. A complete owner record is published atomically. Reclamation uses boot, PID and start time. An owner that is still running or cannot be verified keeps the lock. An old empty directory can be recovered when its owner socket has no listener. | `writer-lock.test.ts` exercises a real SIGKILL, concurrent acquirers, previous boot, same-boot PID reuse, a live holder, and an empty legacy lock with and without a listener. |
| 2. Single memory deletion | **Fixed**, `adca98a`, `03e068b`. After ten minutes, owner lock or shutdown, bleib compacts the authenticated journal and deletes all versions of the memory file. The next unlock resumes interrupted cleanup. Exact receipt content and hashes survive. | `owner-app.test.ts` checks expiry, another live Undo, journal scrubbing, all file versions, lock, shutdown, restart, and receipt chain verification. |
| 3. Backup validation | **Fixed**, `9088e33`, `f25a28c`. Restore authenticates the archive and validates every record and the receipt chain before creating a storage generation. Entry IDs, versions, file names and memory sizes are checked. | `backup-records.test.ts` covers invalid path-shaped IDs, versions, kinds, duplicate entries, oversized or malformed memory, invalid rule and review records, and incomplete receipt evidence. `owner-app.test.ts` verifies the supported backup round trip. |
| 4. Recovery key provenance (N3) | **Fixed for identifiable prototype wallets**, `2faa931`, `4d28f59`. New wallets authenticate local key origin in the envelope. The prototype and historical CLI shared an envelope format. When the old launcher or generated passphrase leaves the origin ambiguous, the owner identifies the setup before the separate replacement confirmation. | `desktop-security.test.ts` covers missing prototype keyring items, old and marked CLI recovery, interrupted cleanup, cancellation, and preserving receipt hashes. `keyring-process.test.ts` covers the native choice on both OS paths. |
| 5. Identifying browser connections (N1) | **Fixed**, `bf531a8`. The extension and desktop show the same six-digit code, with the browser and time on desktop. Codes differ across open requests and expire after ten minutes. The desktop still approves the original caller-bound request. | `quiet-memory.test.ts` checks code stability, uniqueness, caller binding, expiry, replay and lock. Both browser suites check what the person sees. |
| 6. Provider Memory wording | **Fixed**, `931919b`. The EN and DE guide describes what the switch looks like and links to the provider’s setting. | The extension browser suite checks both switch observations and the verification link on the three local provider fixtures. |
| 7. About me filtering (N6) | **Fixed for the Q2 cases**, `4bbe390`. The browser admits bounded factual statements when the draft gives a reason to use them. German grouping marks are permitted only inside a validated monetary statement. The Q2 offline replay of 152 drafts kept all 25 correct keyword picks and removed all 28 irrelevant picks from the old filter. It found no additional irrelevant picks. Consent and receipt-before-release are unchanged. | `about-line.test.ts` tests all 25 original picks with their drafts, unrelated drafts, URL-like values, and the existing instruction and residence cases. The browser and wallet suites check consent, stale previews and receipt failure. |
| 8. Receipt wording | **Fixed**, `06de226`. Shared details use the localized pill labels and symbols. Exact text has its own disclosure. New browser receipts identify the provider’s chat. Installed tool receipts distinguish observed destinations from what the tool reported. | `browser-extension.test.ts` checks the receipt provenance. Both browser suites check shared labels, symbols, exact text and destination wording. |

## Run S2 review dispositions

| Finding | Fix and regression coverage |
| --- | --- |
| Deleting a memory left its superseded predecessors | `29bcac1` applies one Undo window to the full chain. Undo creates a new version of the selected memory and restores its predecessors with their links. `owner-app.test.ts` checks expiry, lock, restart, all file versions, and removal of matching journal records. It also checks predecessors left by an older compaction. |
| Old versions of edited memories accumulated | `ac7f046` removes unreferenced entry files after the replacement journal is durable. Recovery retries interrupted cleanup. `owner-app.test.ts` checks current files, a separate unexpired Undo, pending proposal text, and exact receipts and hashes. |
| Decimal sizes looked like domains | `77b0603` requires a letter in the top-level domain and excludes all-numeric labels from hostname matches. Scheme, `www.` and IPv4 checks still apply. `about-line.test.ts` checks `42.5`, `2,5`, and `42.5cm` in relevant sizing facts, unrelated drafts, and links and instructions in the same context. |

| Exact command | Result |
| --- | --- |
| `npm --prefix wallet test -- --maxWorkers=2` | 154 passed in 15 files on Node 24.22.2. |
| `cd wallet && npm exec --offline --yes --package=node@20.0.0 -- node ./node_modules/vitest/vitest.mjs run --maxWorkers=2` | 154 passed in 15 files on Node 20.0.0. Node emitted the experimental X25519 Web Crypto warning. |
| `npm --prefix wallet run lint` and `npm --prefix wallet run typecheck` | Both passed. |

## Owner-app release checks

| Exact command | Result |
| --- | --- |
| `npm --prefix wallet test -- --maxWorkers=2` | 143 passed in 15 files on Node 24.22.2. |
| `cd wallet && npm exec --offline --yes --package=node@20.0.0 -- node ./node_modules/vitest/vitest.mjs run --maxWorkers=2` | 143 passed in 15 files on Node 20.0.0. Node reported its experimental X25519 Web Crypto warning. |
| `npm --prefix extension test` | 20 passed. |
| `cd wallet && node ./node_modules/vitest/vitest.mjs run --maxWorkers=2 test/owner-app.test.ts` | 14 owner socket tests passed on Node 24.22.2. |
| `PLAYWRIGHT_BROWSERS_PATH=/tmp/bleib-playwright node extension/test/browser.mjs owner` | 17 Chromium owner flows and 73 axe scans. Zero violations. |
| `PLAYWRIGHT_BROWSERS_PATH=/tmp/bleib-playwright npm run test:browser --prefix wallet` | 4 desktop renderer workflows and 48 Chromium axe audits. Zero violations. |
| `PLAYWRIGHT_BROWSERS_PATH=/tmp/bleib-playwright npm run test:browser --prefix extension` | 70 Chromium flows, 189 Chromium axe scans, and 46 Firefox axe scans. Zero violations. |
| `npm --prefix wallet run lint`, `npm --prefix wallet run typecheck`, `npm --prefix extension run typecheck` | Passed. |

## Step 1 baseline checks

| Exact command | Result |
| --- | --- |
| `npm --prefix wallet test -- --maxWorkers=2` | 98 passed in 14 files on Node 24.22.2. |
| `cd wallet && npm exec --offline --yes --package=node@20.0.0 -- node ./node_modules/vitest/vitest.mjs run --maxWorkers=2` | 98 passed in 14 files on Node 20.0.0, with Node’s experimental X25519 Web Crypto warning. |
| `npm --prefix extension test` | 20 passed. |
| `PLAYWRIGHT_BROWSERS_PATH=/tmp/bleib-playwright npm run test:browser --prefix wallet` | 4 desktop renderer workflows and 48 Chromium axe audits with zero violations. |
| `PLAYWRIGHT_BROWSERS_PATH=/tmp/bleib-playwright npm run test:browser --prefix extension` | 70 Chromium flows, 155 Chromium axe scans and 46 Firefox axe scans with zero violations. |
| `npm --prefix wallet run lint`, `npm --prefix wallet run typecheck`, `npm --prefix extension run typecheck` | Passed. |
| `npm_config_offline=true npm_config_audit=false npm --prefix wallet run build:desktop` | Built the Linux package offline. Inspected its owner assets, system dependencies and compiled modules. |
| `swiftc -frontend -parse wallet/desktop/owner.swift` and `swiftc -frontend -parse wallet/desktop/keychain.swift` | Syntax passed on Linux. AppKit, Keychain and signing still require macOS. |

The native Linux GTK/WebKit window exchanged requests and replies through both pipe directions on an isolated Broadway display. The wallet browser suite uses the packaged desktop renderer and a fixture bridge to the real owner socket. Chromium tests the real extension tab and registered native host. The Firefox fixture suite tests provider flows with the addon installed and its owner renderer with a socket-backed fixture bridge.

[Synthetic owner screenshots](../../../extension/test/artifacts/owner/) cover unlock, memories and receipts in English and German, in light and dark.

## Deferred

Step 2 adds WebAuthn PRF unlock with passphrase fallback. Step 3 qualifies one-touch approval of exact sensitive actions. Step 4 qualifies recovery on two physical devices. Stock Firefox native messaging, installed desktop OS dialogs, macOS signing and Keychain caller binding, snap/Flatpak integration, and live provider acceptance remain open. The Linux and browser automated checks use only local fixtures. The broader About me selection and the local model are deferred. A historical prototype without its original launcher, generated passphrase, or any matching keyring evidence has no automatic provenance signal. After an interrupted deletion, compaction requires the next unlock so bleib can authenticate and rewrite the encrypted journal. Older receipts without browser provenance use the recorded destination and tool wording.
