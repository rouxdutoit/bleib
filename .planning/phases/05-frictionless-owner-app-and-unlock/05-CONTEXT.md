# Phase 5 context

The 25 November 2026 landing-page spec and passkey research guide this phase. The product is bleib. Memories live in **your bleib** or **dein bleib**. The browser inserts an **About me** or **Über mich** line. **Memory** names the provider’s feature.

## Step 1 owner app

- Use the same packaged renderer in a full extension-owned Chrome or Firefox tab and the GTK or AppKit desktop window. Native messaging validates the browser caller and routes owner commands separately from provider messages. Desktop and CLI use the private Unix socket.
- The desktop passphrase dialog or configured macOS user-presence path opens the owner window. The extension tab unlocks with a passphrase and keeps its short-lived owner session in memory. A lock clears all tab sessions and pending browser connections. Desktop can withdraw every browser’s wallet access. Each browser clears its own consent and scripts when it next contacts the wallet. New browser profiles need independent approval in the desktop window.
- Retire the HTTP owner UI, guest admission, cookies, CSRF, handoff tickets, code and connection fragment. Keep the MCP, stdio, credential redemption and proxy endpoints at their original addresses. Take a private per-wallet writer lock before starting transports.
- Share no data before the durable receipt. Every sensitive approval, export, backup, tool connection or bulk erase requires a fresh passphrase or supported OS presence. Owner commands cannot come from provider scripts or MCP clients. Sensitive or uncertain capture asks before saving. Quiet ordinary capture keeps Undo.
- Single deletion removes the memory from active use. Undo lasts up to ten minutes in an unlocked wallet and restores the memory with a new version. When Undo ends, bleib removes the encrypted files for that memory and rewrites the journal without its copies. Lock and shutdown end Undo. After a crash, bleib finishes the deletion at the next unlock. Receipts preserve the exact text already shared and their original fingerprints. Bulk deletion switches to a new empty encrypted storage generation, revokes credentials, clears owner sessions and removes superseded local files.
- An age backup uses the same identity and verifies decryption before success. Archives are capped at 32 MiB. Restore uses the recovery kit and backup on a fresh wallet. It preserves active memories, receipts, privacy choices, rules and pending review. Tool and browser credentials are issued anew.
- EN and DE follow the browser or desktop locale with an override. Use clear labels, visible focus, text-only handling for provider data, responsive cards and reduced motion.

## Suggest first

- The wallet daemon loads the Q2 MiniLM encoder and its two int8 classifiers from bundled files on first use. The keyword picker covers startup and inference failures. The narrow weekend and dinner examples have deterministic rules.
- A memory gets a slot from a template or from the save classifier. A statement without a clear match stays unclassified. The wider categories used for suggestions are separate from the existing replacement rules for a captured preference.
- A new chat offers up to two details. A protected detail shows its kind and asks first. The owner app shows the exact text when asking for approval. The person can remove either pill, decline the offer, or add the selection after any required approval.
- The encrypted wallet keeps counts of added, removed and declined suggestions. Only explicit choices at a model score can qualify that score for automatic use. An offer can be added automatically when every pill qualifies and the person has enabled Automatic for that AI. Reset clears the counts and compacts the journal. The existing Undo removes the line from the draft after a quiet addition.

## Deferred

Passkey enrollment and fallback are step 2. A passkey confirmation tied to the exact sensitive action is step 3. Two-device recovery qualification, lost-device recovery and credential revocation are step 4. Release acceptance also includes Developer ID signing, Keychain caller binding, native Firefox on each supported platform, sandboxed browser packages and live provider layouts. Windows packaging and Safari remain outside step 1. Browser profile names are unavailable to the shipped extension, so connection requests use the browser name and a matching code.
