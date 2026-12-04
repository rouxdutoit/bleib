# Run AX verification

The founder’s final decisions govern all 16 reviewed surfaces. The website’s BleibCard provides the 14 px radius, 10/10/10/12 px inset, 8 px gap, 22 px tile and removable detail pills. The desktop switch keeps the site colours, white knob, shadow and motion on a 36 × 16 px track derived from Apple’s public System Settings image. The contrast adjustment in light mode, source measurements and native-control choices are in the [Apple specification](apple-spec.md). The design gate checks both components and rejects a separate Undo button inside a notification. It also checks selected-row contrast under the pointer, same-line toolbar controls, inset form structure and clear composer placement. [Founder decisions](blueprints/00-founder-decisions.md) · [Generated tokens](tokens.md)

The local [review board](../../extension/test/artifacts/phase07/ax/index.html) has one page per blueprint and links to 1,653 distinct screenshots. Chrome captures use controlled versions of the three provider pages. The native Chrome screenshots show the browser’s own extension popup and its actual content width. Its generator was retired with the lean pass (git history has it).

## Surface review

| Blueprint | Principal commit | Implementation and known differences |
| --- | --- | --- |
| 01 Owner window | `d3fffdf` | Full-height sidebar with Lock at the bottom, one 56 px toolbar band and a shared compact navigation menu. |
| 02 Your bleib | `cf528d4` | Split list and detail, keyboard category rail, selected record, and one editable sentence. The centred Tell bleib sheet, delete actions and pill Undo follow the founder decisions. Historical entries with a separate stored title retain that short title in the index. A concurrent edit preserves the draft and reports the conflict, with manual reopening for the updated record. |
| 03 Review | `384db21` | Split decision queue with explicit conflict choices, safe duplicate previews and pill Undo. Legacy file imports keep their batch view and ask separately before keeping each private item. |
| 04 Activity | `6e77d0b` | Time-grouped receipts by AI and by memory, including historical links. Exact text opens on demand. Selected rows retain their fill on hover in both appearances. The weekly summary distinguishes receipts from verified provider delivery when browser drafts are present. |
| 05 Settings | `b82ab7f` | Overview and grouped detail panes, one desktop switch style, and separate confirmation for reset and deletion. Some advanced tool connection and file actions retain their existing proof sheets. Removing an automatic sharing default uses the existing scoped command. |
| 06 Lock and unlock | `d548712` | One preferred unlock method, Other ways and a recovery sheet that returns focus. The native passkey prompt remains part of the browser’s credential UI. |
| 07 Setup | `410b8f5` | One leading title and one trailing action, with the encrypted backup and recovery kit verified before acknowledgement. The file list shows only the reported basenames. Chrome’s automation gives completed files temporary names in fixtures. |
| 08 First-run import | `58f62a6` | Provider picker, explicit Copy and Paste answer, grouped review, verified Memory-off guidance and preference questions. The user sends the import request and operates the provider’s own settings. |
| 09 Toolbar popup | `2bfff35` | Search first when ready, one setup or unlock action otherwise, provider access on request. Chrome measures the 344 px native popup separately from desktop-size tab fixtures. |
| 10 Add | `94b3e51` | Card and completion stay clear of the editor and Send, with removable pills and a receipt path. The manual picker remains the existing Fill route. Where the viewport has no safe position, the anchored card is hidden. |
| 11 Save | `4ecb223` | Everyday save quietly; sensitive and uncertain details ask. Both save variants use the same BleibCard and scoped pill Undo. |
| 12 Before you send | `556c01a` | Local-only warning with Keep in draft, Replace and a quiet More menu. Placeholder Undo sits on its pill. |
| 13 First share | `2a6bf25` | Exact everyday preview, a one-time action and a separate Always add confirmation. Sensitive text remains behind the owner proof. |
| 14 In-chat receipts | `43c3f2f` | Receipt metadata and exact text require a committed in-scope record. Activity keeps that record if Undo removes the addition from the draft. A separate receipt disposition for Undo remains unavailable. |
| 15 Sheets, alerts and menus | `5c0b022` | Shared native footer, safe default focus, guarded cancellation and focus return. Existing popover placement and browser fallback are reused. |
| 16 Feedback | `caffb23` | Setup, import, chat and the owner window use the shared site card. Popup search shows inline progress after 200 ms. Existing owner lists retain their local loading and error paths. |

**Current rule, 5 December 2026.** Row 13 records the AX build. The first everyday ask now offers Add once, with no separate Always add confirmation; a later eligible ask offers Always Add in its … menu after two confirmed one-time insertions of the same eligible kind, for a stable, verified account ([founder decision 9](blueprints/00-founder-decisions.md)). Under [founder decision 17](blueprints/00-founder-decisions.md), the default Quiet page shows nothing after an add or save: an add's receipt is in Activity, and Remove added details in the toolbar popup takes it back out while the draft still holds it; a save's Undo is under Recently Saved in the toolbar popup and in Activity.

The virtual authenticator exercised Chrome passkey creation and credential use. The vault suite separately exercised the two WebAuthn errors for cancellation and unsupported setup. Chrome’s password manager did not list this virtual credential. Its display on a physical authenticator remains to be verified. Provider permissions, first-share consent and receipts before release were exercised in offline fixtures.

## Chrome benchmarks

Branded Chrome 158.0.8127.88 completed four fresh locale and appearance profiles, including installation, virtual passkey setup, backup, the native toolbar popup and owner controls. The native popup held at 344 px. It became interactive in 17–52 ms when ready and 11–79 ms when locked. The 24 everyday chat fixtures covered all three providers at 1280 and 1440 in English and German and both appearances. The card took 134–209 ms, insertion took 17–84 ms, and the composer shift was zero. The isolated run measured 131–147 ms for the card and 13–37 ms for insertion. The latest import became ready in 135–167 ms, with one action before Send after permission had already been granted.

| Command | Result |
| --- | --- |
| `npm --prefix extension run test:chrome` | Passed. Four native profiles, 19 workflows, 520 axe scans and 496 design checks. |
| `BLEIB_REAL_CHROME=1 BLEIB_AX_OWNER=8 node extension/test/import-tour.mjs` | Passed with the AX capture-state filter. Sixteen workflows, 300 axe scans and 200 desktop checks, including 360 px reflow. |
| `npm --prefix extension test` and `npm --prefix extension run typecheck` | 50 unit tests passed and type checking passed. |
| `npm --prefix extension run test:design` | 56 desktop checks and 84 axe and reflow checks. |
| `npm --prefix wallet run test:browser` | Six desktop renderer workflows, 138 axe audits and 92 desktop design checks. |
| `npm --prefix extension run test:browser -- owner` | Sixteen workflows, 380 axe scans and 280 desktop design checks. |
| `npm --prefix extension run test:owner` | 96 checks, 218 axe scans and 144 desktop design checks. |
| `npm --prefix extension run test:browser -- en-US` and `-- de-DE` | 42 English workflows and 41 German workflows. Each locale passed 259 axe scans and 244 desktop design checks. |
| `npm --prefix extension run test:tour -- en-US` and `-- de-DE` | Eight onboarding workflows, 224 axe scans and 224 desktop design checks per locale. |
| `BLEIB_REAL_CHROME=1 BLEIB_AX_OWNER=3 node extension/test/import-tour.mjs` | Review passed 48 axe scans and 32 desktop checks. The selected private file item stayed pending until the explicit Save privately action. |
| `npm --prefix extension run test:firefox` and `npm --prefix extension run test:tour -- firefox` | Six vault workflows, one isolated-world check, 28 provider checks, three onboarding workflows, 40 total axe scans and 16 desktop checks. |
| `npm --prefix extension run test:model` | Passed the opt-in MiniLM workflow and 51 categories. Warm-up took 2.55 seconds on this machine. The local lightweight picker remains the default. |
| `npm --prefix wallet test -- --maxWorkers=1`, wallet lint and type checking | 184 tests in 19 files passed. Lint and type checking passed. |

The low-end vault benchmark used three fresh Chromium profiles. The median was 84.47 MiB with the extension worker active and 11.18 MiB after suspension, above the bare-browser baseline. The three active readings were 86.54, 84.47, 83.96 MiB. Median first-run interactivity was 290 ms, the card took 174 ms on the throttled profile, and the Argon2id benchmark was 649 ms. [Raw measurements](../../extension/test/artifacts/phase07/ax/vault-complete/memory-budget.json)
