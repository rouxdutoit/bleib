# bleib on the Chrome Web Store

Updated 26 November 2026. Package version 0.1.0.

## Listing

**Name** bleib
**Category** Productivity
**Language** English and German
**Single purpose** Save memories you choose on this device and add relevant details to drafts in ChatGPT, Claude and Gemini.
**Short description** Save and use approved AI memory from your local bleib wallet.

Save everyday preferences with Undo and review private details before keeping them. Choose what each AI can use and see a receipt for each share. Bring memories from a provider export or copy a provider's reply into bleib for local review. Save an encrypted backup and recovery kit to keep your memories when you move devices.

## Permissions

| Manifest entry | Type | Justification |
| --- | --- | --- |
| `storage` | Permission | Keeps local preferences, consent, the backup marker and temporary review state across extension pages and service-worker restarts. |
| `scripting` | Permission | Registers draft controls only for supported sites the person has allowed. Removes a site from registration when access is withdrawn. |
| `unlimitedStorage` | Permission | Lets the encrypted wallet and its receipts grow without a small extension-storage quota interrupting a save, backup, or restore. |
| `downloads` | Permission | Saves explicitly requested backup, recovery and export files, verifies both setup downloads completed, and recognizes completed matching provider archives after the person requests an export. |
| `alarms` | Permission | Checks whether a configured encrypted folder backup is due while the wallet is unlocked. |
| `https://chatgpt.com/*` | Optional host permission | Reads permitted drafts and inserts approved details into ChatGPT. A person can also use the import and Memory controls there. |
| `https://claude.ai/*` | Optional host permission | Reads permitted drafts and inserts approved details into Claude. A person can also use the import and Memory controls there. |
| `https://gemini.google.com/*` | Optional host permission | Reads permitted drafts and inserts approved details into Gemini. A person can also use the import and Memory controls there. |

## Privacy and assets

The encrypted wallet, private items, search and receipts stay on the device. The person can send a draft through their AI site and choose where to save their exports. Provider pages can read a detail once it is inserted in their composer. Draft access is opt-in for each site. The draft check runs in the browser. It keeps no detected values in the wallet, receipts, or logs. An explicit exception is remembered as a salted hash for the browser session. Optional folder backups write encrypted copies only to the folder the person chooses. The first disclosure to each AI and sensitive disclosures require a decision. bleib has no analytics or hosted wallet.

Store artwork is the transparent bleib mark in `assets/128.png`. The 96 px art area is centred within the 128 px PNG. Toolbar artwork also includes a light-ink variant. Store screenshots should be refreshed with the verified AR popup, owner, and in-chat captures. Submission, listing and privacy-policy publication are separate release work. [Chrome Web Store image requirements](https://developer.chrome.com/docs/webstore/images).

## Version history

- 0.1.0 work in progress, Run AR. Ask for AI sites separately, offer local draft checks and verified folder backups, and prefer a local authenticator for passkeys.

- 0.1.0 work in progress, Run AQ. Fix the native popup layout and setup entry, refine everyday controls, and use the bleib mark throughout the extension.
