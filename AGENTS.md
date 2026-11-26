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
