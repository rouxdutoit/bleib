# Phase 4 context

> **Note, 4 December 2026:** superseded in part by [founder decision 9](../../PROJECT.md#key-decisions) (26 November 2026). This is the historical Phase 4 flow. In the current browser build, choose **Add** on the first two matching asks, check each insertion, then choose **Always Add** on the next eligible ask in the same verified account and workspace. The original text below is unchanged.

**Locked by founder.** The browser extension is the ordinary way to use bleib on ChatGPT, Claude and Gemini. Chrome and Firefox MV3 come first. Keep processing local, notes encrypted, permissions bounded by AI and destination, and receipts durable before release. The follow-up replaces per-fact and per-insert approval with quiet ordinary capture and automatic minimum sharing after each AI is introduced. Sensitive and uncertain content requires fresh approval.

**Transport and UI.** Use an allowlisted native messaging host and the wallet’s private Unix socket. A short-lived browser connection capability completes only after independent owner approval. Browser profiles hold revocable credentials, with separate provider identities. Content scripts use a closed shadow root and trusted input. Quiet fill uses the actual request in a recognized new chat, preserves the existing draft and offers Undo. Manual previews remain on a browser-owned extension page. No action presses Send. Unknown layouts pause and offer a manual report.

**Import and maintenance.** Bring My Memory opens the three known provider memory paths. Recognized visible entries enter the encrypted review queue with provider attribution. Keep All keeps uncertain and sensitive content private. Local matching and capture use a small explainable vocabulary. Duplicate and explicit-slot changes have owner-visible maintenance events. Reminders are limited to once per week.

**Distribution and monitoring.** Build a bundled Linux desktop package and macOS companion source, with native OS acceptance recorded separately. Store distribution remains founder-controlled. The daily watcher uses dedicated synthetic accounts and stops at authentication challenges. Reports contain structural diagnostics and redacted evidence. See [dependencies](../../../AGENTS.md).

## Founder revision · automatic minimum

The follow-up replaces per-kind/per-insert approval as the ordinary default. bleib selects up to two relevant excerpts locally using request topics and exact matching. The AI's requested kinds form an upper bound and cannot make an unrelated note relevant. The first actual disclosure needs approval. Allow Once remains one request. Automatic ordinary sharing requires a separate, explicit introduced decision stored for the AI and destination; old receipts and automatic grants cannot create that decision. Sensitive kinds, owner-private kinds, owner-private notes and classifications the wallet cannot establish need a fresh single-request approval. This applies to both local and hosted agents. Old ongoing sensitive grants cannot bypass the new check. Optional rules and explicit revocations still take effect before release.

A plain MCP request supplies its own purpose and question. The wallet can limit content with local rules but cannot authenticate that those words came from a human prompt. The browser path uses the actual draft. This is a boundary of the transport that packaging cannot solve.

Quiet capture accepts a deliberately small vocabulary of ordinary first-person preferences. Other first-person candidates are encrypted proposals. A weekly review stays pending until the authenticated owner opens it; status reads cannot clear it. Keep All retains sensitive or uncertain notes privately. Known preference slots and an explicitly reviewed residence slot supersede older values. Arbitrary natural-language contradictions remain uncertain. Memory-change events are encrypted and appear alongside disclosure receipts.

Quiet fill waits for the first draft of a recognized new chat because an empty chat does not establish relevance. After the AI is introduced, bleib prepends only its receipted excerpt, shows Shared when added from bleib and offers Remove from Draft. The About me / Über mich line precedes the person’s unchanged words. Removal cannot recall sharing. It preserves the user's existing draft and never presses Send. An asynchronous page change can still leave a receipt with no successful edit.

## Setup and distribution revision

Build the Linux .deb first with a bundled runtime, local daemon and native host. Recovery is generated in memory and shown in an OS dialog for an off-device backup; it is never automatically persisted. Linux uses an OS passphrase dialog and does not offer login-keyring unlock. macOS stores only its unlock secret, with user-presence controls through an absolute, signed companion. HTTP cannot trigger OS unlock. Every HTTP recovery export requires the passphrase, and owner sessions expire after 30 minutes. Login startup and host installation need a separate desktop confirmation; background startup remains locked.

Prototype migration asks in a system dialog, verifies the old wallet, then shows a replacement recovery kit for off-device backup with a chosen passphrase. The daemon re-encrypts the notes, journal and receipt checkpoint, verifies the staged history and switches the identity envelope atomically. It verifies the new unlock before removing old wallet files and keyring items. An interrupted cleanup can resume with the new passphrase. Earlier completed desktop upgrades are outside this migration, and external copies retain their original encryption. New/v2 Linux wallets do not need Secret Service. The macOS app/helper still require signing, notarization and native acceptance.

Chrome requires a published extension ID to register the release host without asking for an ID. The package builder accepts BLEIB_CHROME_EXTENSION_ID. Browser installation approval remains part of the store flow. Store releases remain founder-controlled. The Linux GUI and real keyring need desktop acceptance. No recovery kit is automatically kept in the keyring, Apple Passwords or iCloud. Universal one-step export to external credential stores is deferred pending a supported destination protocol.

One Bring My Memory action opens the three known provider memory paths and imports recognized visible entries. Login, a collapsed memory panel or an unrecognized page still needs user action. No hidden provider APIs or account tokens are used.

## Phone reach decision

Provider custom instructions can personalize phone apps, but putting a bleib profile there copies that profile into the provider's account. Current public documentation supplies user-facing settings, not a supported cross-provider write-and-revoke protocol. Automatic withdrawal cannot retract prior chats or provider retention. Defer background profile mirroring until signed-in UI contracts, account identity binding, exact-value conflict checks and verified deletion are established. A local receipt alone cannot establish provider-side deletion. No profile is mirrored by this phase.

## Deferred work

- Signed Chrome and Firefox distribution, a configured release ID, native OS acceptance and live provider account variants. macOS Keychain caller binding needs a dedicated signed caller and acceptance with a Developer ID build. The current helper gates operations on user presence.
- Windows packaged runtime and Hello integration, macOS notarized installer and credential-exchange destination support.
- Full-history or closed-panel imports, arbitrary semantic extraction and contradiction resolution. These stay in review.
- Persistent provider profiles for mobile under the conditions above.
- Automatic config discovery covers known config paths, macOS app bundles and binaries in PATH. It cannot prove which hosted model every tool will use. Connections therefore expose a destination for confirmation and preserve existing config entries.

## Independent security review revision

The listed C1/H1/H2/M1/M2 boundaries supersede earlier setup and consent descriptions. Browser pairing uses a fragment capability, POST binding and an independently authenticated owner session. Derived site credentials persist only in extension-origin IndexedDB; the master never persists. Legacy browser profiles reconnect once. Quiet capture follows trusted typed characters, verifies a fresh matching draft after the pause, and never learns from pasted/AI/page text automatically. Quiet replacement cannot overwrite another provider’s capture or lower owner-chosen privacy on a protected slot.

Browser output uses closed ordinary values and a few strict factual templates, with 12 words and 120 characters per fact and 280 characters for the line. Unknown text, URLs, code, markup and instructions are omitted, with skipped-entry reasons in encrypted receipts. Sensitive permitted factual templates still need fresh approval. A request containing only omitted facts records a no-disclosure receipt, excluded from sharing totals.

The in-page host uses a top-layer popover and important styles against CSS interference. Page JavaScript can still hide or restyle page-owned UI; treat it as presentation, not an authorization boundary. Pairing, permissions and manual Insert are confirmed on wallet/extension-owned surfaces. Context removal is deliberately not described as un-sharing. Broader arbitrary-language facts, automatic IME/paste capture and an unforgeable page-owned host remain outside the supported contracts.

The owner socket trusts the OS account. Credentialed MCP/browser agents cannot unlock, alter rules or approve access; arbitrary code under the wallet UID is outside that isolation boundary. Native signing/keychain behavior, OS installer UX and live provider layouts remain release checks. Claim the Firefox ID on AMO before release.

## Second security review revision

The private owner socket continues to trust software running under the wallet's OS account, including headless CLI workflows. An unlocked wallet's browser handoff uses a one-minute, one-use ticket in a private file. The public unlock path limits failed attempts per session and admits up to two guest verifications at a time. A private-socket unlock can still proceed.

Browser projection permits residence only for a small list of recognized place names. An unfamiliar place can stay in the wallet for review. The extension registers provider scripts only after affirmative consent in extension-owned Settings or popup. Firefox declares data transmitted to the native wallet, including draft and visible memory content.

## Third security review revision

The daemon applies one bounded exponential backoff across failed guest HTTP unlocks. A successful browser unlock clears that delay. The private owner socket and socket-issued browser handoffs have their own admission path. A handoff redeemed while locked still requires the passphrase. Desktop opens a loopback page and shows a one-time code in a private dialog. `bleib ui --browser-code` provides the same fallback in a terminal, and plain `bleib ui` keeps the private-file path. Native acceptance of desktop code dialogs and sandboxed browser packages remains open.

Unmarked wallets with no legacy keyring items keep their existing recovery kit. Before a legacy rotation, warn in English or German that the old kit will stop working for the upgraded wallet and the replacement will be shown once. An interrupted rotation still resumes its cleanup.

Settings can withdraw browser consent. This stops provider scripts in open tabs and unregisters them for future tabs. Re-consent resumes after a reload. Per-site mute pauses quiet saving and quiet filling. First-run copy explains the addition of allowed facts to drafts. Native signed Firefox consent and withdrawal, the AMO ID claim and the macOS caller authentication gate remain release checks.
