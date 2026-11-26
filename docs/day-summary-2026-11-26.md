# bleib · 26 November 2026

The browser pilot is together on the `extension` branch. Set up bleib, then bring a few memories from ChatGPT, Claude or Gemini. On the AI page, bleib writes the import prompt and you press Send. Copy the answer and choose **Paste answer** in bleib to review it. The next useful moment is **Add to your message?**. The card shows what can go into that draft. You can remove an added detail and see the receipt in Activity.

Three branches came together today:

- **Granite** brings an optional on-device picker. The built-in picker and the everyday task rules are still the default. The store archives use that default.
- **Release** brings Chrome and Firefox archives, English and German listings, artwork, pilot instructions, and the release checklist.
- **AI apps** brings local connections for Claude Desktop, Claude Code, Codex CLI, Cursor and Gemini CLI. In **Settings → AIs and tools**, choose an app to copy its Pilot command. It includes this browser’s extension ID. For now, use the supplied local package as described in the pilot guide. [AI app pilot](pilot/mcp-en.md)

We closed seven security findings. Browser drafts ask each time until bleib can verify who will receive them. The final insert checks that it’s still the same chat and unlock. If bleib writes a receipt but can’t confirm the insert, Activity says so. Private previews clear when you leave the tab or lock bleib. The shipped standalone connector now uses a private local socket. [Security review and regressions](fin-security.md)

## A quick look in Chrome

[Setup ready](../extension/test/artifacts/phase07/fin/chrome/en-US-light-ready-1280.png) · [Claude import](../extension/test/artifacts/phase07/fin/chrome/providers/en-US-dark-ap-prompt-claude-1280.png) · [Import review](../extension/test/artifacts/phase07/fin/chrome/owner/en-US-light-ap-review-chatgpt-1280.png) · [First Added](../extension/test/artifacts/phase07/fin/chrome/providers/en-US-light-ap-first-added-1280.png)

[Toolbar popup](../extension/test/artifacts/phase07/fin/chrome/en-US-light-popup-ready.png) · [Tell bleib](../extension/test/artifacts/phase07/fin/chrome/en-US-dark-av-chat-saved-1280.png) · [Connect an app](../extension/test/artifacts/phase07/fin/chrome/en-US-light-connect-app-1280.png) · [Connect an app in German](../extension/test/artifacts/phase07/fin/chrome/de-DE-dark-connect-app-1280.png)

## What needs your decision

Choose what goes live and when to merge to main. Publish `@bleib/wallet` to npm before asking people to use the Pilot command as shown. Sign and submit the store builds, then use the issued Chrome extension ID on bleib.dev to switch the site button to **Open bleib**. Try the signed builds and the real AI sites with test accounts. The physical passkey label and connections in the five named apps still need a hands-on check. [Release checklist](release-checklist.md)
