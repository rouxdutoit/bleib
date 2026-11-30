# Run AP · Import as the first experience

The person confirms the backup and recovery kit, picks an AI, sends the draft bleib placed in a fresh chat, copies the answer and reviews it locally. The saved memories stay in the encrypted wallet. bleib then offers to guide the person to the provider's Memory switch, followed by a practice draft. The normal Add path writes a receipt before inserting the person's details. The next provider uses the shorter import flow. The five questions appear only for gaps.

The [import format](../bleib-import-format.md) and [provider boundaries](../provider-import-boundaries.md) document the format, portability path, and provider terms. The [design spec](apple-spec.md#import-as-setup-practice) documents component reuse.

## Action counts

These counts treat typing or pasting into one field as one action. They use the passphrase path on a supported fixture with a signed-in provider and everyday material. Chrome's Other Options and Use a passphrase instead add two actions to both versions. The AO comparison follows the same copy-and-review import by its existing Review entry point.

| First-run path | AO | AP |
| --- | ---: | ---: |
| Passphrase, create, backup, kit and confirmation | 5 | 5 |
| After confirmation to saved imports, with chat access initially off | 10 | 8 |
| Install to saved imports | 15 | 13 |
| After import to the first Added, with the Memory-off option deferred | 3 | 4 |
| Install to the first Added with their own memory | 18 | 17 |

AO's import count includes opening the provider, writing the request, Send, Copy, returning to bleib, Review, Paste, submitting the paste and keeping the import. AP includes picking the provider, allowing chat access, Send, Copy, opening review, pasting, reviewing and saving. AP's optional Memory-off branch takes two more actions if the settings are detected and the person chooses to switch it off now. The ordinary first share stays an explicit choice. A sensitive selection still requires its own confirmation.

A complete gap questionnaire uses up to 16 actions with one option per field group and the device language prefilled. That count includes opening it, nine selections, five Continue actions and Save. The 45–60 second target is an estimate for that sequence. The board measures actions rather than human reading time.

## Reused pieces

- Existing setup panel, provider marks, capsule buttons, About me pills, sheets, form rows and completion tick.
- Existing consent, editor insertion, provider Memory guide, file chooser, official export importer and encrypted Undo. The file chooser also accepts a direct drop.
- Existing first-share authorization, local picker and receipt path for the practice draft.
- Browser download metadata and toolbar pin settings. There are no new runtime dependencies or manifest permissions.

## Differences from the proposed automatic path

The provider's Copy action and local paste keep automatic reply extraction outside the tour. The file picker grants access to an export after the browser reports that it arrived. Gemini's Google Takeout steps appear as numbered guidance because Takeout is a separate origin under the existing permissions. The picker starts with no AI selected because sign-in cannot be determined reliably without additional access.

The board contains 576 captures across 59 states. It was generated locally at [phase07/ap/index.html](../../extension/test/artifacts/phase07/ap/index.html); its generator was retired with the lean pass (git history has it). The test suite uses synthetic provider pages and never enters a real account.

## Verification

| Command | Result |
| --- | --- |
| `npm --prefix extension test` | 41 unit tests |
| `npm --prefix extension run typecheck` | Passed |
| `npm --prefix wallet run typecheck` and `npm --prefix wallet run lint` | Passed |
| `npm --prefix wallet test` | 179 tests across 19 files |
| `npm --prefix extension run test:tour` | 16 Chromium workflows, 416 desktop checks and 416 axe scans |
| `BLEIB_AP_PRIMARY=claude npm --prefix extension run test:tour` and the Gemini equivalent | 4 first-use workflows, 32 desktop checks and 32 axe scans |
| `BLEIB_AP_REFLOW=1 BLEIB_AP_QUICK=1 npm --prefix extension run test:tour` | 16 workflows and 104 reflow and axe checks at 360 px |
| `BLEIB_AP_CAPTURE=ap-turn-off,ap-popup-arrived npm --prefix extension run test:tour` | 48 desktop checks and 48 axe scans on Memory and export arrival |
| `BLEIB_AP_CAPTURE=ap-question,ap-custom,ap-edit-pill,ap-import-prefilled npm --prefix extension run test:tour` | Compact summary refresh covered 80 desktop checks and 80 axe scans, plus 20 at 360 px |
| `npm --prefix extension run test:tour -- firefox` | 3 provider workflows and 6 axe scans |
| `npm --prefix extension run test:browser -- en-US` | 42 workflows, 240 desktop checks and 253 axe scans |
| `npm --prefix extension run test:browser -- de-DE` | 41 workflows, 240 desktop checks and 253 axe scans |
| `npm --prefix extension run test:firefox` | 6 vault workflows, 1 isolated-world check, 28 provider surface checks, 16 desktop checks and 34 axe scans |
| `npm --prefix extension run test:owner` | 51 cases, 144 desktop checks and 218 axe scans |
| `npm --prefix extension run test:design` | 48 desktop checks and 72 axe and reflow checks |
| `npm --prefix wallet run test:browser` | 6 desktop renderer workflows, 92 desktop checks and 138 axe scans |
| `npm --prefix extension run test:model` | Local MiniLM package loaded in 2.03 s, returned 51 categories and passed its setup smoke workflow |

The vault benchmark measured 131.0 MiB of extension memory with the worker active and 18.5 MiB after it suspended, with a 467 ms first run and a 210 ms card. The provider browser coverage used offline fixtures. Firefox restricts test automation in extension-owned pages, so the Firefox tour fixture drives owner commands there and exercises provider controls in ordinary Playwright tabs.
