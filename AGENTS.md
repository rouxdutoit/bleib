# Working on bleib

Read [the project scope](.planning/PROJECT.md) and the current phase's CONTEXT before changing the wallet or extension.

Use the [engineering workflow](docs/engineering-workflow.md) for branch ownership, agent handoffs, independent review, CI and release acceptance.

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
- Follow the approved Neutral, Graphite or Slate accent for selected controls. A switch's on state is Apple's accessible systemGreen `#248A3D` in both appearances, with a white knob; a switch inside a notice keeps its ink track (founder, 4 Dec). Keep success and warning states semantic, with labels or symbols as well as colour. Notification and attachment palettes stay neutral across accents; a health treatment never replaces the lock, exact preview or fresh sharing consent.
- Every new component belongs in the shared library with a developer gallery entry and automated checks.
- Keep one trailing primary action, aligned rows and stable feedback. Use native sheets and guarded cancellation, return focus, and keep chat overlays clear of the editor and Send. Verify each surface in Chrome in English and German, light and dark, at both desktop sizes and at 360 px. Check keyboard use, zoom, reduced motion and forced colours.
- Do as much as possible for the user, on the device: automate, pre-fill and suggest; the person confirms or corrects with one tap and can undo. Everything else follows Apple.

## Code

- Give each module one job. Keep functions short enough to read on one screen. Add an abstraction when it removes complexity from today's code.
- Remove dead code and commented-out code. Record deferred work in the phase CONTEXT.
- Use names to describe what the code does. Use comments to explain why a choice matters.
- Keep user-facing errors to one plain sentence. Keep extension copy in English and German, using “du” in German.
- Treat provider content as untrusted text. Keep notes and receipts in the encrypted wallet. Select the relevant minimum locally. In manual mode, the person’s Add tap is the consent for an everyday detail, including the first time. A Private detail asks every time in the private ask (founder, 30 Nov): bleib's own extension-origin frame on the page (`private-ask-view.ts`), which alone gets the detail's words, from the worker, never the page. One tap on its Share is the consent: only the browser's trusted press in that frame counts, once Share has sat still and visible for 400 ms (or Return after the person's own Tab), never the content script, a page event, a focus the page moved or a key sent to the composer; the receipt records the tap and the words. Private details never get Always Add. In manual mode, the next matching ask can offer Always Add after two confirmed one-time draft insertions of the same eligible kind; automatic insertion needs a stable, verified account and follows the person’s choices ([decision 9](docs/design/blueprints/00-founder-decisions.md)). Ask in the approval window for each sensitive disclosure outside a chat's ask (the fill window), and on the first disclosure to an AI with no Add tap (MCP tools). Commit receipts before disclosures.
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
- `python3-gi`, `gir1.2-gtk-3.0` and `gir1.2-webkit2-4.1` show the Linux owner window (`wallet/desktop/owner.py`) in an ephemeral WebKitGTK view. Linux keeps no unlock or recovery secrets in the system keyring.
- `xdg-utils` opens the local wallet in the user's Linux browser.
- `dpkg` and `dpkg-deb` produce an installable Linux package with declared runtime dependencies.
- The macOS build uses Apple's Swift compiler, Security, LocalAuthentication, AppKit and AppleScript for the signed companion and system dialogs.

Static checks, offline trust-boundary tests, dependency audits and browser fixtures enforce the rules above. Native keyring prompts, OS distribution and store installation also require platform acceptance checks recorded in the phase verification.

## Website and extension design (2 Dec 2026)

Use the live marketing site as the reference for neutral glass in both themes. Notifications use frosted gray with ink text, and the dark “About me” attachment is darker than the notification. The import summary uses subdued, borderless glass. Keep the existing bleib mark with its transparent cutouts. Its tile is white with a black mark in light mode and `#191919` with a white mark in dark mode. Primary buttons and the wordmark are monochrome. The dark hero reveals a restrained light from the upper left and returns to black as it scrolls away. [Live site](https://bleib.dev/) · [Neutral-glass release](https://github.com/rouxdutoit/bleib/commit/fa9308c18c74e16b836e1effa1fb27f98d5b86fc)

The extension follows the browser’s light or dark appearance. Neutral is the default accent, with Graphite and Slate available for selections and controls. Notification and attachment colors use the shared neutral palette in every accent. Use the lock and approval copy to identify private sharing. Keep private details inside the extension-owned approval flow.

## Current design precedence

The founder approved the neutral-glass pilot released in `736ab7c` on 2 December. That replaces the earlier yellow-only notification and black/yellow Private-ask directions. Switches are the exception: since 4 December their on state is Apple's accessible systemGreen `#248A3D` ([founder decision 18](docs/design/blueprints/00-founder-decisions.md)). Neutral is the default accent; Graphite and Slate remain optional. Follow the operating system's light or dark appearance. The previous colours remain in Git history, not as implementation instructions.

**Quiet on AI pages (founder, 4 and 11 Dec, [decision 17](docs/design/blueprints/00-founder-decisions.md)).** bleib works in the background. Confident everyday details join the first draft automatically. Closed templates cover home and work cities, plain diets and family facts without names. Exact addresses and sensitive details always ask. Manual Add is available in Settings → Suggestions. Private details always ask. In default Icon feedback, the existing compact mark shows while automatic context is in the draft and opens one band of exact-preview pills and a More menu. Quiet hides the mark and Details opens the compact row. Delete the inserted line from the composer to remove it. Activity keeps the receipt, and Settings → Suggestions can restore a detail bleib stops adding after two removals on the same AI. Routine saves, import results and receipts stay in bleib’s window, Activity or the toolbar. On the page keep permission asks and prompts that need an action in that tab. With no access to an AI, render nothing on its page. An ask is AutoFill-bar sized, with its question, short approval line and trailing answer, then one band of exact-preview pills and +N.

Keep the 0.9.11 placement and behavior while applying that palette: anchored at the composer’s leading edge with the exact 8 px gap, sized to its content up to the composer width, with capped pills and full previews. When a persistent control blocks the band above, try the band 8 px below. Use the named fallback when the ask cannot fit. Its size follows the quiet rule above, not the older card that grew as its pills wrapped, and the top-right tells are gone. Retain the extension-origin sealed Private frame, lock/approval wording, explicit trusted Share consent and click guards. Private and health details never become automatic because their colour changes. The compact automatic mark may expand only inside its existing composer band; manual Add continues to show its full preview.
