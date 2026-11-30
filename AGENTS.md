# Working on bleib

Read [the project scope](.planning/PROJECT.md) and the current phase's CONTEXT before changing the wallet or extension.

## UI rules

Every view starts from the Apple app it corresponds to. Only colours, our buttons and pills, and words change.

Every surface has a [blueprint](docs/design/blueprints/README.md). Build from it in the listed order and write a blueprint before adding a new surface. [Founder decisions](docs/design/blueprints/00-founder-decisions.md) take precedence over the surface blueprints. Apply the [cross-surface rules](docs/design/blueprints/00-rules.md) throughout.

> How do we help the user to the maximum, while staying out of their way to make their experience more private, safer and better.

> Anything we want to do, if the answer is 'we can do it for the user' we should basically be doing it.
>
> Least friction to get going, maximum output immediately after having some experience of it.

- Keep every design value in [`extension/src/ui/design.css`](extension/src/ui/design.css). Compose shared components and layout patterns, and regenerate `docs/design/tokens.md` when a token changes.
- Before building a component or screen, look in `extension/src/ui/`, then check browser-native controls, then maintained MIT or Apache-2.0 libraries. Build new only when none fits and record why in `docs/design/apple-spec.md`.
- Use the public Apple HIG and macOS 27 as the desktop reference with bleib colours. Use installed system typography where available. Keep Apple kits, bundled Apple fonts and Apple symbols out of this cross-platform product.
- Every new component belongs in the shared library with a developer gallery entry and automated checks.
- Keep one trailing primary action, aligned rows and stable feedback. Use native sheets and guarded cancellation, return focus, and keep chat overlays clear of the editor and Send. Verify each surface in Chrome in English and German, light and dark, at both desktop sizes and at 360 px. Check keyboard use, zoom, reduced motion and forced colours.
- Do as much as possible for the user, on the device: automate, pre-fill and suggest; the person confirms or corrects with one tap and can undo. Everything else follows Apple.

## Code

- Give each module one job. Keep functions short enough to read on one screen. Add an abstraction when it removes complexity from today's code.
- Remove dead code and commented-out code. Record deferred work in the phase CONTEXT.
- Use names to describe what the code does. Use comments to explain why a choice matters.
- Keep user-facing errors to one plain sentence. Keep extension copy in English and German, using “du” in German.
- Treat provider content as untrusted text. Keep notes and receipts in the encrypted wallet. Select the relevant minimum locally. Ask on the first disclosure to an AI and for each sensitive disclosure, including owner-private kinds and uncertain classifications. Commit receipts before disclosures.
- Each principle has a test or review check that can fail the change. Use lint and static analysis for dead code, type checking for contracts, and focused tests for behavior and trust boundaries. Review module boundaries, function size, comments and copy in the diff.
- Stop every server and browser you start before finishing the run.
- Keep automated tests offline and use dedicated test accounts only for the separately scheduled provider watcher.
- Make one logical change per commit. Include `Co-Authored-By: Codex (gpt-6.2-sol) <noreply@openai.com>` on Codex work.

## Dependencies

| Package | Job |
| --- | --- |
| `@modelcontextprotocol/sdk` | Runs the wallet's MCP stdio and HTTP transports. |
| `age-encryption` | Encrypts wallet notes and its transaction journal in the age format. |
| `yaml` | Reads and writes portable memory frontmatter. |
| `zod` | Validates data at storage and request boundaries. |
| `typescript` | Checks contracts and builds the wallet. |
| `esbuild` | Bundles static extension assets and the local MCP connector runtime. |
| `@types/chrome` | Types the WebExtension APIs used by Chrome and Firefox. |
| `@types/node` | Types the wallet's Node APIs. |
| `eslint`, `typescript-eslint` | Check the wallet's TypeScript for correctness and dead bindings. |
| `vitest` | Runs wallet tests in isolated workers. |
| `vite` override | Keeps Vitest's transform engine compatible with Node 20. |
| `playwright` | Drives offline browser flows and the isolated compatibility watcher. |
| `@axe-core/playwright` | Checks rendered surfaces for accessibility regressions. |

## Desktop runtime

- `libc6`, `libgcc-s1` and `libstdc++6` supply the bundled Linux Node binary’s system runtime.
- `zenity` supplies the Linux desktop confirmation dialog.
- `libsecret-tools` reads and removes prototype keyring items only during an owner-confirmed migration; Linux does not store new unlock or recovery secrets there.
- `xdg-utils` opens the local wallet in the user's Linux browser.
- `dpkg` and `dpkg-deb` produce an installable Linux package with declared runtime dependencies.
- The macOS build uses Apple's Swift compiler, Security, LocalAuthentication, AppKit and AppleScript for the signed companion and system dialogs.

Static checks, offline trust-boundary tests, dependency audits and browser fixtures enforce the rules above. Native keyring prompts, OS distribution and store installation also require platform acceptance checks recorded in the phase verification.

## Website and product: bleib notifications are always bleib yellow (founder instruction, 26 Nov 2026)

Every notification bleib shows is bleib yellow with black ink, in light mode and dark mode alike, except a private ask, which is its black inverse (below). That covers banners, "Saved to your bleib" and "Added" cards, "{AI} used {group}" notices and receipts, on the website and in the extension. The colours never follow the theme.

| Part | Value |
| --- | --- |
| Card background | `#f6e79a` (bleib yellow), both themes |
| Primary text | `#0a0a0a` |
| Secondary text (card title, purpose, time, "Automatic") | `rgb(10 10 10 / 0.72)` for titles, `rgb(10 10 10 / 0.64)` for metadata; both pass 4.5:1 |
| Text | Like an iPhone notification, always two lines beside the tile, neither ever wrapping: line one says what is happening, in Footnote semibold `#0a0a0a` ("Share with Claude?", "Saved to your bleib", "Added"); line two says why or where, in the title grey ("For your running plan", "Encrypted on this device"). The details follow below as pills ("Health notes"). An ask's answer is a black capsule button on the right of line one that repeats the verb ("Share"). Both lines must fit at 320px in German too; anything longer belongs in a pill or nowhere |
| bleib's app icon | black tile `#0a0a0a`, 36px, radius 9px (as tall as the two text lines), with the bleib mark in `#f6e79a` at 18px. Always black tile and yellow mark, never a plain or washed-out mark |
| Another app's icon (for example Claude in a receipt) | that app's logo on a cream tile `#fffbea`, 42px, radius 10px (50px, radius 12px beside two lines of text) |
| Detail pills | capsule, `rgb(255 255 255 / 0.85)` background, no border, `#0a0a0a` text at weight 500, Footnote 13/18; leading symbol 14px in `rgb(10 10 10 / 0.62)`. The same in both themes |
| Private ask | an ask that carries a private detail (health, money, IDs, an exact address, relationships, contact and sign-in details) is the one notice in black `#0a0a0a` (with a 1px `rgb(246 231 154 / 0.18)` edge): words in bleib yellow (line two at 0.72), bleib's tile inverted (yellow tile, black mark), the answer button white with black text, pills mirroring the white pills on yellow: Apple's dark grey fill `#2c2c2e` with yellow text, their × circle `rgb(255 255 255 / 0.14)`. The private pill shows a lock, its category in semibold and exactly what would be shared ("Health · Mild asthma"), so the person knows what they agree to; in the extension it must be drawn where the AI's page can't read it (bleib's own window or a closed shadow root), since the page would otherwise see it even on Not Now. Everyday pills in the same ask keep their own symbol. Line two says "Needs your OK" ("Braucht dein OK") and, once shared, "Just this once" ("Nur dieses Mal"); the black and the lock already say it's private, so line two stays short and clear of the button. One tap on Share is the consent, with no passkey. Never red or orange, which read as an error |
| Remove × on a pill | 18px circle in `rgb(10 10 10 / 0.14)` (hover 0.20, pressed 0.26), geometric close glyph in `rgb(10 10 10 / 0.85)`. Keep circle and glyph sizes an even difference apart so the × lands on whole pixels and sits dead centre |
| Corner radius | 14px for a card inside a chat window; 22px for a card in a tray (concentric with the tray) |
| Motion | drops in from above (opacity 0 and `translateY(-14px)` to rest) into space it already holds, so nothing around it moves; no movement with reduced motion |

Marketing site exception (founder, 26 Nov 2026): the site's light theme already has a yellow page and yellow trays, so there the notices and receipts shown as product mock-ups on a tray ("Claude used Travel", "Shared with Claude") are ordinary white cards in light mode and bleib yellow only in dark mode. bleib's card inside a chat window (hero, scene 2) is yellow in both themes, because the window itself is white or dark. In the product itself the rule above has no exception.

Asks are notifications too (founder, 29 Nov 2026): a permission prompt such as sharing health notes is bleib's yellow notice above the message box, like every other, with the question on top ("Share with Claude?"), the detail as a pill and the answer as the button on the right. Each pill's remove × appears only once the detail is added.

Pitfall: never write theme overrides as global selectors that can reach into the notification (for example a dark-mode rule on every `.app` tile). One such rule turned bleib's tile cream on the live site. Give the notification's parts their own class names and keep their colours fixed.

Reference implementation: `site/src/components/BleibCard.astro` (the card in a chat) and the `.note` styles in `site/src/components/StoryVisual.astro` (notices and receipts on a tray, with the site's light-theme exception).
