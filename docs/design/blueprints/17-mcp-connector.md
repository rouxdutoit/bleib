# AI apps

Use the bleib toolbar button for attention, the existing popup for a quick view, and a macOS-style sheet in the owner window for the decision. The four owner sections keep their existing places.

- When a connected app first has matching details, put a quiet request indicator on the browser toolbar. Keep the pending request in the popup when the browser next receives focus. A BleibCard names the app and offers Review. Keep the task and preview inside the unlocked owner window.
- In the owner window, show an Ask action trailing in the toolbar while there are pending app requests. Review opens a native sheet with the app name, its stated task and the exact details in BleibCard pills. Keep all app text inert. Allow once is the default. Offer Always add for the shown everyday kinds only. For a private detail, use the existing owner verification before approval. Closing the sheet preserves the pending request. Not now declines it.
- The app retries after a decision. Activity uses the connected app's name and shows the committed details. When bleib is locked, keep previews out of the popup and owner window.
- Put Connect an app in Settings → AIs. Show a row for each supported app with its browser-specific command in a copyable Pilot pill. The install command prints a connection code for that app. Confirm in the sheet before requesting the browser's optional native messaging permission. List connected apps beside AI sites and use the existing Disconnect action.
- Reuse the existing BleibCard, pills, buttons, rows, status and dialog. No new primitive or token is needed. Verify keyboard dismissal, focus, and legibility in the popup and owner sheet in English and German.

[Architecture and trust boundary](../../architecture/mcp.md)

## Working rules

Use the Passwords detail layout in [Your bleib](02-your-bleib.md) for rules, the grouped file-review sheet in [Import](08-first-run-import.md), and the existing exact-consent sheet for coding apps and local file changes.

- Show **Working Rules** (Arbeitsregeln) as its own category pill. Use the existing Edit action for a personal rule. The form contains its text, a pop-up for who gets it, and an optional project. Pack detail shows the publisher, name, version and enabled switch. It explains when a personal rule takes precedence.
- Put **Import working rules…** in Review’s Import menu and in Tell bleib’s More menu. Accept a single supported file dropped onto the sheet: a rules file, a `SKILL.md` or a skill `.zip` (up to 8 MB; the worker reads it, leaves bleib's own skill out, combines the rest into one review and names skills that did not fit). Use the same labeled file picker for keyboard users. The review preselects ordinary rules, shows scope and source, flags paths and hosts, and shows a hidden-value row for rejected secrets. Cancel and Save to bleib are the only confirmation actions. Use the existing import Undo notification.
- In the app setup sheet offer a separate checkbox for learning from the person's prompts, off by default. Selecting it adds the hook option to the existing command pill. Ask together with connection consent whether to keep a copy of everyday rules in the tool's local file. Explain that the tool can read the copy while bleib is locked. Existing connections can change both choices here. The approval sheet still shows the exact session rules, app and project. Activity records deliveries. Show a BleibCard naming the tools only after the host confirms a file changed.
- When a tool's prompt hook finds a rule worth keeping, use the same working-rule ask in the toolbar popup. The editable pill contains the suggested rule. Save and Not now are its actions. Saving shows the rule on the usual confirmation card, with Undo on the pill.
