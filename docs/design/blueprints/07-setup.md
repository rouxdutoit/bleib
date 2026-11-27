# Setup

## Apple original

Use the macOS Setup Assistant’s fixed window, top-aligned content and trailing continuation. Use FileVault recovery for the separate recovery secret. [Apple Setup Assistant](https://support.apple.com/guide/macbook-pro/set-up-your-mac-apd831707cb3/2026/mac/27) · [Apple Setup Assistant examples](https://support.apple.com/en-ie/122216) · [Mac login recovery](https://support.apple.com/en-us/102633)

## Anatomy

Use the 448 × 400 px desktop assistant with a stable footer. Other Options and Back sit leading where needed. The primary remains 208 × 36 px (Mac large capsule) at the trailing edge. On compact or short screens the window fits the viewport and its contents remain scrollable. The mark and page title share a leading line with the text. On initial load the assistant leaves focus on the document. Tab reaches the native controls in reading order.

| Step | Content |
| --- | --- |
| Create with passkey | Continue with passkey goes straight to the browser’s passkey sheet; bleib.dev access is granted at install. Other Options has a key for passphrase and a recovery symbol for Restore. A successful create opens the wallet directly. |
| Create with passphrase | Only this screen asks for the new passphrase. The instruction reads “Use at least 12 characters.” The existing internal input limit remains. |
| Restore | Choose the encrypted archive and matching recovery kit and set a new passphrase. Keep the existing restore checks. |

After creation, import is available in the wallet and toolbar. Recovery and backup share the [Protect your bleib sheet](05-settings.md#protect-your-bleib). See [founder decisions 12 and 13](00-founder-decisions.md) and the [recovery boundary](../../fin-security.md).
