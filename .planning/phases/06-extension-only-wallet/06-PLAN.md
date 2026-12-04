# Phase 6 plan

> **Note, 4 December 2026:** under [founder decision 9](../../PROJECT.md#key-decisions) (26 November 2026), the in-chat **Add** is one-time everyday consent, including for an unfamiliar recipient. **Always Add** is offered later in chat for a stable verified recipient and the chosen kind, after two confirmed one-time Adds of that kind. The recorded text below is unchanged.

The Chrome and Firefox add-ons own the vault, user approval and recovery. The desktop wallet stays an independent adapter and a source of encrypted backups.

1. Extract the shared wallet session, owner and provider dispatch, journal application, cryptography and archive format. Keep Node-specific file durability, process verification and transports in the desktop adapter. Run the existing Node suites on both supported runtimes.
2. Use extension-origin IndexedDB for age-encrypted entries, an authenticated journal and a receipt checkpoint. Compare revisions and wait for one strict IndexedDB commit before returning any shared detail. Reserve application capacity for receipts. Keep the unlock session in trusted browser memory with a fixed expiry. Test abort, reopen and loss.
3. Route provider traffic by browser-verified sender and current document. Match the draft, selection and recipient before returning a result. Ask on unfamiliar recipients, keep private details in the owner preview and require fresh proof where the existing policy does. Verify all three providers with offline fixtures.
4. Add first-run setup, passphrase, Chrome PRF passkey, encrypted backup with recovery kit, weekly reminder, verified restore and open-format exports. Preserve the existing erase confirmation and versioned Undo. Verify fresh-profile restore and desktop archive interchange.
5. Bundle the two Run V hashed-subword classifier tables. Reuse the wallet’s constrained projections and evidence gate. Test the local floor under Chromium CPU throttling. Keep Chrome's built-in picker off pending results. Revisit MiniLM once a packaged runtime meets its warm-up and device budgets.
6. Remove native transport and connection codes from both store builds. Keep the optional desktop bridge in its own build. Document the remaining browser, security and distribution checks in verification.

The founder’s later Automatic decision in PROJECT.md takes precedence over the older Phase 6 CONTEXT line. A recognized recipient can opt in to Automatic. The independent evidence table stays empty for model-selected unattended additions.
