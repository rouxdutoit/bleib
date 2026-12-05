# Phase 6 context

> **Note, 4 December 2026:** under [founder decision 9](../../PROJECT.md#key-decisions) (26 November 2026), the in-chat **Add** is one-time everyday consent, including for an unfamiliar recipient. **Always Add** is offered later in chat for a stable verified recipient and the chosen kind, after two confirmed one-time Adds of that kind. The recorded text below is unchanged.

Chrome MV3 and Firefox MV3 own the v1 wallet. Keep the full extension tab for setup, approvals, review and files. Use a passphrase on both browsers. Phase 5's desktop wallet remains a migration source and a separate tool for existing users.

## Carry forward

- Port the pure classification, minimal factual projection, consent, review, summary and receipt rules from the wallet. Keep the age backup format, fingerprint canonicalization and existing backup test vectors. Replace the Node storage and crypto adapters with IndexedDB and Web Crypto.
- Keep the encrypted vault in privileged extension IndexedDB. A bounded unlock session belongs in trusted memory-only extension storage. Recheck expiry and generation on each wake and immediately before release. Provider messages cannot extend unlock. Lock and expiry clear sensitive views and stale approvals.
- Write receipts and consume approvals in the same durable transaction before releasing text. If the worker dies or storage fills, release nothing until the current request has been revalidated. Keep receipt integrity and reserved write capacity under test.
- Bind provider consent to the browser profile, site, recognized account or workspace, draft and exact choice. Ask again when identity changes or cannot be confirmed. Owner-only and sensitive details get exact previews in the extension tab. The chat gets a generic privacy line and lock pill.
- Keep manual Add. The later founder decision in PROJECT.md permits explicit per-AI Automatic for a recognized recipient and owner-selected everyday entries. Model-selected Automatic requires independent evidence above the fixed lower confidence bound for each need and language.
- Keep clear everyday saves with Undo, in-place confirmation for sensitive or uncertain saves, and local import from the person's exports or pasted text. Review offers Keep and Discard. Verify each declared provider file format with dedicated exports before release.
- Offer a sample and establish recovery before storing personal details. Verify that a backup decrypts and show when it was made. Restore in a fresh profile using only the encrypted backup and matching recovery kit. Migrate desktop data explicitly, renew credentials, and verify counts and receipt fingerprints.
- Keep free encrypted backup, open-format export, deletion and receipts. Qualify the three-site permission set, signed identities, update, uninstall, reinstall, eviction and low storage. Use packaged classification and a responsive local fallback.

## Acceptance and next decision

Verify a first useful share within three minutes in an unassisted walkthrough. Cover stale approvals, worker restart, storage errors, recipient changes, backup verification and restoring without the original device. Use the bilingual pilot kit for the 20-person gate. Record privacy surprises, actual second-provider use and week-four use.

Chromium passkeys await physical-device qualification. Firefox keeps the passphrase under the three-site permission limit. Phase 6 leaves sync, phone and connectors to their evidence gates. Update the dedicated-account compatibility watcher to check chat and the recognized Memory switches rather than sample saved-memory rows.

[Run T extension-only research](../../../../bleib-spike-extonly/docs/research/extension-only.md)

Production qualification still covers signed store installs, device passkeys, provider account and export variants, full-disk and power-loss behavior, manual accessibility, the pilot, and opt-in heavier model tiers. See [verification](06-VERIFICATION.md).

## Run AR follow-up

- Qualify physical passkey managers and a separately controlled web RP before revisiting cross-browser enrollment. Existing Chrome passkeys keep their extension RP.
- Desktop Chrome picks the backup folder. Automatic writes use the normal unlocked wallet and retry after unlock when a scheduled check falls outside that window. Firefox uses Save As.

## Run MCP follow-up

- Keep the first connector local to the browser wallet. Chrome establishes native messaging after owner enrollment and local tools use stdio. Use a separate recipient and revoke it under AIs and tools. [Architecture](../../../docs/architecture/mcp.md).
- Verify native launch and client-specific acceptance for macOS, Windows, stock Firefox and the five named tools before widening the pilot. Defer signed store registration, a Claude Desktop MCP bundle and a ChatGPT Desktop local plugin.
