# Founder decisions and Claude's corrections (these override the blueprints where they differ)

Claude reviewed every blueprint against its Apple original. The Apple models are right. These corrections bring them in line with decisions the founder has already made:

1. **New memory is the centred "Tell bleib" chat sheet** that run AV builds: a blurred backdrop, the site's composer, a small conversation, and Done. It is **not** the staged form in the detail column that `02-your-bleib.md` describes. "+" and ⌘N open that sheet everywhere.
2. **A memory is one sentence. There's no separate Title.** The list row and the detail heading show the memory sentence itself ("I'm vegetarian."), and Edit has one text field for it, plus Category and Private. Never show the same thing twice; the founder has rejected "Vegetarian / I am vegetarian" before. The detail heading uses the title style and wraps; the list row ellipsizes.
3. **Delete: fewer controls.** Delete appears at the bottom of the edit form as a destructive button (as in Passwords edit), in the context menu, and with the Delete key on a selected row. All go through the delete alert. Don't add a "More" button to the detail header.
4. **Success moments use the founder's human voice,** never flat status text. These are the approved starting points (EN; write the DE natively, never translate):
   - **Setup:** "That's it. Your bleib is yours, and only yours."
   - **Import:** "Welcome home, {n} memories. They're with you now, not {AI}."
   - **Provider Memory off:** "{AI} doesn't keep your memories anymore. Your bleib does, so do you."
   - **First Added:** "{AI} knows just enough. Nothing more."
   - **Backup:** "Backed up. Lose the laptop, keep the memories."
   - **Passkey:** "Just your face or fingerprint from now on."
   - **Before-you-send:** "Your API key stayed with you."
   - **Saved from Tell bleib or a chat:** "Saved. It's yours now." with the detail pills and Undo.
   - **Deleted:** "Gone from your bleib." with Undo.

   Each is a drawn yellow tick, one short headline and one line, at most.
5. **Already decided, so keep:**
   - **Navigation:** four sidebar items (Your bleib, Review, Activity, Settings), with Lock at the bottom of the sidebar.
   - **Brand components from bleib.dev:** buttons, pills, the toggle, the composer and the window.
   - **Import:** bleib fills the prompt, the person presses Send and copies the answer, then "Paste answer". bleib never reads AI output by itself and never sends.
   - **Provider settings:** the person flips the provider's Memory switch themselves.
   - **Consent:** the first share with each AI asks, and sensitive kinds always ask.
   - **Permissions:** each AI's site access is requested when it's needed.
   - **Firefox:** passphrase first.
