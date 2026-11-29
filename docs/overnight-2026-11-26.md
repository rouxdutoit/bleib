# bleib in the morning · 26 November 2026

The quickest way to see what changed is to bring a few memories from one AI and use them in a chat with another.

**Try this first.** Load `extension/dist/chrome` as an unpacked extension in Chrome. Setup should open a tab. Create your bleib, save the encrypted backup and recovery kit, then choose an AI. bleib writes the import request and puts the cursor at the end. Press Send yourself. Copy the answer and choose **Paste answer** in bleib to review it. This keeps the handoff in your hands. Then ask for a trip or a meal in a new chat, try **Add**, and open **Activity** to see exactly what was shared.

**What changed overnight.** AP built the guided import and an optional set of short questions for preferences the import missed. AQ fixed the Chrome setup tab and native popup and tightened the cards for adding and saving. AR made site access opt-in one AI at a time, added an on-device check for secrets in your draft, and added automatic encrypted folder backups in Chrome. AS polished search, categories, and import review. AT gave Settings its own detail panes and made the draft warning fit beside the composer. AU turned site access into a normal popup row, let categories scroll naturally, shortened the import heading, and made bleib use less memory.

**See it in Chrome**

1. [Passkey setup](../extension/test/artifacts/phase07/au/chrome/en-US-light-passkey-1280.png)
2. [Choose an AI to import from](../extension/test/artifacts/phase07/au/chrome/owner/en-US-light-ap-provider-picker-1280.png)
3. [The draft bleib writes for you](../extension/test/artifacts/phase07/au/chrome/providers/en-US-light-ap-prompt-chatgpt-1280.png)
4. [Review what came over](../extension/test/artifacts/phase07/au/chrome/owner/en-US-light-ap-review-chatgpt-1280.png)
5. [See your details before adding](../extension/test/artifacts/phase07/au/chrome/moments/en-US-dark-claude-1280-offer.png)
6. [An About me line ready to send](../extension/test/artifacts/phase07/au/chrome/moments/en-US-light-gemini-1280-added.png)
7. [A quiet warning about a secret](../extension/test/artifacts/phase07/au/chrome/guard/en-US-dark-chatgpt-1280-warning.png)
8. [Automatic backup in Settings](../extension/test/artifacts/phase07/au/chrome/en-US-light-backup-folder-active-1280.png)
9. [Categories in Your bleib, in German](../extension/test/artifacts/phase07/au/chrome/de-DE-dark-au-pills-start-1280.png)
10. [Ask for access from the toolbar](../extension/test/artifacts/phase07/au/chrome/en-US-dark-popup-site-permission.png)

**Still open.** The passkey works with Chrome’s test device. Check the name a real passkey manager shows on a signed install before deciding whether to give it a bleib domain. The chat and import checks used offline copies of the three sites. Give the real sites a pass with dedicated test accounts before release. Signing and store installation are still release work.
