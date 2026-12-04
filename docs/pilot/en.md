# bleib pilot

## Recruiting post

I’m making bleib so you can take the details you’ve already explained to one AI into a chat with another. I’m looking for 20 people who already use at least two of ChatGPT, Claude and Gemini each week. We’ll try it on a task you already do, then talk briefly in weeks 1, 2 and 4. If that sounds like your week, send me a message with the two AIs you use.

## Direct message

Hey, I’m trying out bleib with a small group. It lets you add details you choose to a new AI chat. If you use two AIs each week, would you try it on a real task and tell me whether it helped? We’ll set it up together and check in in weeks 1, 2 and 4. You can stop whenever you like.

## Before we start

bleib has no tracking. Your memories and receipts stay encrypted on your device. When you add an About me line, the chat site can read it even before you send. I’ll record which task you tried, which result you preferred, whether you used bleib on your own, and what helped or surprised you. I’ll use a participant code and keep contact details separately for arranging the calls. You can show local counts if you choose. Please keep chat text, exports and recovery details to yourself. You can skip any question, stop, or ask me to remove your interview notes. Are you happy to take part on that basis?

## Setup together

1. **Chrome on a computer.** Unzip `bleib-0.9.0-chrome-pilot.zip` into a folder you can keep. Open `chrome://extensions`, switch on **Developer mode**, click **Load unpacked**, and pick the folder containing `manifest.json`. To update within the pilot, make a backup first, replace the files in that folder, then click **Reload** on the installed bleib card. The pilot ID is `nnipflgljfkimiemoooapbdcldpidiep`.
2. **Firefox on a computer (140 or later).** Unzip `bleib-0.9.0-firefox-amo.xpi` as a ZIP. Open `about:debugging#/runtime/this-firefox`, click **Load Temporary Add-on**, and choose the extracted `manifest.json`. Keep the extracted files. Firefox removes the temporary add-on at restart. Use a sample wallet for temporary testing and keep both backup files before closing Firefox.
3. **Stores later.** Chrome Web Store `[link after approval]`. Firefox Add-ons `[link after approval]`. First make and verify a backup and recovery kit in the pilot. Install from the store and restore using both files if the store install opens a new wallet. Remove the pilot only after checking your memories and receipts in the store version.
4. **Open bleib from the toolbar.** Start with a passphrase, or use a supported passkey on Chrome. Download the encrypted backup and recovery kit separately and confirm you have both. Keep both somewhere safe outside the browser profile. Under **Settings → AIs and tools**, allow access to each supported AI you want to try and enable draft checks there.

[Connect bleib to your AI apps](mcp-en.md)

## Five things to try

1. **Import.** Try the guided import, or open **Review** and choose an export you downloaded. You can also copy a provider’s answer and paste it yourself. Check what bleib offers to keep, review any private details and try **Undo import** after a file import.
2. **Add to a chat.** Start a new chat in your other AI for a task you already do. Remove a suggestion you do not need, add the rest and check the receipt under **Activity**. Compare the result to how you normally do the task. For the first everyday detail, choose **Add** to put it in this draft once. After two confirmed one-time additions of the same eligible kind, **Always Add** can appear on the next matching suggestion if bleib can still verify the same account. If you choose it, bleib can add the selected details when they fit a later draft in that account. If bleib cannot verify the account, choose **Add** each time. Private details always ask. Use **Settings → AIs and Tools** to pause or resume an existing choice.
3. **Save.** In **Your bleib**, use **+** to tell bleib a preference. Then send a different everyday preference in a supported chat. If **Save to bleib?** asks, choose **Save**. Nothing appears on the page after the save. Open bleib from the toolbar, choose **Undo** on the preference under **Recently Saved** and confirm it disappeared from your bleib.
4. **Before you send.** In a test draft, type the made-up key `ghp_0123456789abcdef0123456789abcdef0123`. Wait for the warning and try replacing it with a placeholder. Leave the draft unsent.
5. **Back up.** Open **Settings → Backup and recovery**, save the encrypted backup and recovery kit and restore them into a fresh browser profile. Check a memory and the last receipt fingerprint against the original.

## Known limitations

- Desktop Chrome and Firefox support recognised chat pages on ChatGPT, Claude and Gemini. Site updates, sign-in state and an unfamiliar chat layout can make a control unavailable.
- The draft check can miss a secret or flag ordinary text. Review your draft before you send it.
- The AI site can read details as soon as they enter the draft. Removing a detail from the draft or revoking access cannot delete copies the AI already has.
- Passkeys depend on Chrome and a compatible authenticator. Firefox uses a passphrase and manual backup. Wallets live in one browser profile and you move them with backup and recovery files.

## Feedback and help

Use the [short feedback form](feedback-en.md) after trying the five steps. If you want to help us understand how suggestions work on real drafts, see the separate [optional draft questions](real-drafts-en.md).

For help during the pilot, email [support@bleib.dev](mailto:support@bleib.dev).

## Interview prompts

**Week 1.** Which answer would you use and why? Where did you hesitate? Was anything saved or shared that you hadn’t expected?

**Week 2.** Before I got in touch, did you use bleib on your own this week? Tell me about the last time. Did you use it with your other AI? What did you do when you needed a detail and bleib didn’t help?

**Week 4.** When did you last use bleib? Which task made you come back? Did you need your memories on another device? What would you miss if you stopped using it?
