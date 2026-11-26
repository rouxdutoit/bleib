# Setup

## Apple original

Use the macOS Setup Assistant’s fixed window, top-aligned content and trailing continuation. Use FileVault recovery for the separate recovery secret. [Apple Setup Assistant](https://support.apple.com/guide/macbook-pro/set-up-your-mac-apd831707cb3/2026/mac/27) · [Apple Setup Assistant examples](https://support.apple.com/en-ie/122216) · [Mac login recovery](https://support.apple.com/en-us/102633)

## Anatomy

Use the 448 × 400 px desktop assistant with a stable footer. Other Options and Back sit leading where needed. The primary remains 208 × 44 px at the trailing edge. On compact or short screens the window fits the viewport and its contents remain scrollable. The mark and page title share a leading line with the text. On initial load the assistant leaves focus on the document. Tab reaches the native controls in reading order.

| Step | Content |
| --- | --- |
| Create with passkey | One sentence of explanation and Continue with passkey. Other Options has a key for passphrase and a recovery symbol for Restore. |
| Create with passphrase | Only this screen asks for the new passphrase. The instruction reads “Use at least 12 characters.” The existing internal input limit remains. |
| Save your recovery kit | A drawn tick and a short explanation. Save Recovery Kit opens the browser download. The assistant proceeds after it completes. If the tab was closed and reopened, the existing proof is required to get a fresh copy. |
| Ready | The optional AI checklist opens here. Skip goes straight to the wallet. Backup is offered after the first memory. |
| Restore | Choose the encrypted archive and matching recovery kit and set a new passphrase. Keep the existing restore checks. |

See [founder decision 10](00-founder-decisions.md) and the [recovery boundary](../../fin-security.md).
