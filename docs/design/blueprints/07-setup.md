# Setup

## Apple original

Use macOS 27 Setup Assistant for one decision per page and a stable leading reading line and trailing Continue. Use Touch ID & Password when the device can verify a passkey, FileVault recovery for the distinct recovery secret, and Time Machine’s backup confirmation for files. [Apple Support · Set up your Mac](https://support.apple.com/guide/macbook-pro/set-up-your-mac-apd831707cb3/2026/mac/27) · [Apple Support · Mac login recovery](https://support.apple.com/en-us/102633) · [Apple Support · Time Machine](https://support.apple.com/en-us/104984) · [HIG · Onboarding](https://developer.apple.com/design/human-interface-guidelines/onboarding) · [HIG · Progress indicators](https://developer.apple.com/design/human-interface-guidelines/progress-indicators)

## Anatomy

Reuse `setupPanel` as an assistant page in the approved window treatment, centered with 24 px surrounding viewport margin at desktop, 16 px at compact. Max `--proof-width` 448, 24 px padding, `--radius-window` 20. Top leading 32×32 bleib mark, 12 px gap then the 26/32 700 page title. Body 15/20 400, 8 px below title. Within the body, 13/16 controls/labels, 12/15 auxiliary copy and 12/16 px gaps. Footer starts 24 px after body. Use one right-aligned 44 px capsule, with Back or Other Options leading. On short screens scroll the body and keep footer reachable, on 360 wrap long controls to full-width in the same order. On each transition move programmatic focus to the heading and preserve the window's width.

| Step | Top to bottom and left to right |
| --- | --- |
| Passkey | “Open your bleib with a passkey”, one sentence on PIN/face/fingerprint, footer Other Options / Continue with passkey. Other Options opens Use a passphrase instead or Restore your bleib. Use native credential creation and proof. |
| Passphrase | “Choose a passphrase”, `--type-body` length instructions, labeled 32 px masked field, inline error, Back / Create your bleib. Require at least 12 characters and enforce the existing 1,024-byte maximum. No setup copy suggests bleib can recover a passphrase remotely. |
| Backup | “Save your backup”, short rationale including the upcoming kit, “Storage on this device” row if persistence is known or needs explanation, then Save Backup. Verify safe encrypted output and actual download, then carry the successful state in the next step. |
| Recovery kit | “Save your recovery kit”, one reason to keep it separately, a 13/16 check line “Backup verified”, then Save Recovery Kit. If resuming without an in-memory kit, insert the existing owner-proof control before the footer. |
| Confirm | “Confirm your files”, two 40 px file rows with check, 13/16 name and 12/15 verification text, one sentence to keep both outside this browser. “I saved both files” commits only while the existing ticket and both browser download IDs remain eligible. Expiry offers “Save a fresh backup” and returns to the correct step. |
| Ready | Show “Your bleib is ready.” with a 24 px check and “It’s here on this device, and only you can open it.” after the vault and required files are verified. The next page is the provider picker with one clear “Skip for now” escape and a direct provider row, so going to Your bleib takes one choice. Preserve any existing starter content and never create a memory from a demonstration. |
| Restore | “Restore your bleib”, separate Choose Encrypted Backup… and Choose Recovery Kit… rows, then new passphrase and trailing Restore your bleib. Use the existing file pickers, show names only, and enable restore when both inputs and passphrase are valid. Use “Check that the backup and recovery kit belong together.” on mismatch. Existing vault proof governs replacement. |

## Actions and states

Tab goes through each field and footer from leading to trailing. Return activates the focused control or submits a valid passphrase form. Explicit gesture opens native passkey and file pickers. Escape cancels the current menu or native overlay, then returns to the previous clean setup choice if available. Once storage exists, Escape leaves the current unfinished step available. “Setting up your bleib…” or “Checking your backup…” appears within its step after the shared delay. On canceled native passkey prompt remain on the method step. On unsupported or failed passkey, supply the passphrase page and a short reason. Don’t create a second vault after a lost reply. Empty restores show the two file placeholders. Locked/closed mid-setup shows Resume setup from the toolbar popup and re-verifies before accessing the kit. Success updates the step in place. Long instructions and filenames wrap. No Undo for creating a vault or registering an authenticator. Replace credentials through Settings.

## What bleib does

Offer the available path immediately, request browser persistence when creating the vault, pre-name both downloads, verify backup and keep the person out of the byte/file details. Reconcile actual persisted phase and download evidence on resume. Preselect the next unfinished step. Treat “I saved both files” as the single confirmation after both downloads.

## Delta to today

The real-Chrome passkey run goes directly to backup, then recovery, then provider picker. The vault fixture supplies the intermediate confirm and restore variants. In `vault-onboarding.ts` keep existing committed phases and verification checks, normalize footer and alignment across all states, show names/proof in the confirmation page, and distinguish cancelled passkey prompts from a failed method. Keep the provider picker after readiness. Use shared branded window geometry instead of the current centered generic card with variable mark/text placement. [Chrome backup step](</home/roux/.cache/bleib-codex-tmp/apple-review/au-captures/chrome/en-US-light-passkey-1440.png>) · [Chrome recovery step](</home/roux/.cache/bleib-codex-tmp/apple-review/au-captures/chrome/en-US-light-backup-saved-1440.png>) · [Chrome ready](</home/roux/.cache/bleib-codex-tmp/apple-review/au-captures/chrome/en-US-light-ready-1440.png>) · [Vault confirm fixture](</home/roux/.cache/bleib-codex-tmp/apple-review/au-captures/vault/en-US-light-first-confirmation-1440.png>)
