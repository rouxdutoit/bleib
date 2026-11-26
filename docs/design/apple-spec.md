# Desktop interface measurements

The [dated macOS research](macos-research.md) records the shipped baseline. The contract combines public Apple documentation, browser measurements and derived values for native metrics that Apple does not publish.

Run AK uses macOS 27 and Apple’s desktop web apps as references for bleib. The owner tab is reviewed at 1280 × 800 and 1440 × 900. Review the toolbar at its rendered popup width and the chat controls on each of the three provider fixtures. At 360 px, check reflow and accessibility. Product colours, symbols, wording and workflows are bleib’s.

## Sources and measurement

| Source | Observation |
| --- | --- |
| [Apple HIG Typography](https://developer.apple.com/design/human-interface-guidelines/typography) | macOS Large Title 26/32, Title 1 22/26, Title 2 17/22, Title 3 15/20, Body 13/16, Callout 12/15, Subheadline 11/14 and Caption 10/13. Titles use the emphasized Bold weight. |
| [Apple Account](https://account.apple.com/) | Chromium at 1440 × 900, English, light, 100% zoom. The public Sign In control computes to 17/20, weight 400, tracking −0.374 px, 44 px high, padding 11 × 21 px, fully rounded (CSS radius 980 px). The landing heading is 48/52, weight 600, tracking −0.144 px. This is a marketing heading. |
| [iCloud](https://www.icloud.com/) | Same Playwright configuration. Public section headings compute to 28/32 at weight 600 and normal tracking. The opening 140/167 wordmark and 40/44 marketing subhead are specific to the landing page. |
| [iCloud sign-in entry](https://www.icloud.com/) | The public Sign In control computes to 19/20, weight 600, 146 × 44 px at 1440 × 900. The Apple authentication frame did not expose visible field metrics in the Playwright run. |

To repeat the public web measurements, load the page in Playwright, wait for the visible heading or control, then record `getBoundingClientRect()` and computed `fontSize`, `fontWeight`, `lineHeight`, `letterSpacing`, `padding`, and `borderRadius`. Apple sites may vary by locale, rollout and browser. Sign-in contents depend on Apple’s auth frame. Reproduce without entering an account.

## Typography

All values are CSS px at the browser default of 16 px (implemented in rem). Use platform SF on Mac and packaged Inter elsewhere. Use Apple's size-specific macOS tracking for Inter. Use 400 for ordinary copy, 500 for button labels, 600 for emphasis and 700 for headings. The approved bleib button has its own typography, shared with the site.

| Role | Size / line | Weights | Tracking (em) | Reference |
| --- | --- | --- | --- | --- |
| Window heading and weekly figure | 26/32 | 700 | +.008 | [HIG, Large Title and macOS tracking](https://developer.apple.com/design/human-interface-guidelines/typography) |
| Setup and lock heading | 22/26 | 700 | −.012 | [HIG, emphasized Title 1](https://developer.apple.com/design/human-interface-guidelines/typography) |
| Sheet heading | 17/22 | 700 | −.026 | [HIG, emphasized Title 2](https://developer.apple.com/design/human-interface-guidelines/typography) |
| Group heading, form copy | 15/20 | 400, 600, 700 | −.016 | [HIG, Title 3](https://developer.apple.com/design/human-interface-guidelines/typography) |
| Body, menu, alert and popover labels | 13/16 | 400, 500, 600, 700 | −.006 | [HIG, Body and Headline](https://developer.apple.com/design/human-interface-guidelines/typography) |
| Caption and secondary label | 12/15 | 400, 500, 600, 700 | 0 | [HIG, Callout](https://developer.apple.com/design/human-interface-guidelines/typography) |
| bleib push button | 15/22.5 | 500 | −.01 | Site `site/src/styles/global.css` at `8182907`, `.btn` and inherited 1.5 line height. |

The 10 and 11 pt native secondary styles become 12/15 in the browser. Apple Account’s local navigation uses 12 px at desktop width. Ten and eleven are too small for secondary instructions and provider names on mixed-density displays. Keep the browser root size user-controlled.

## Components

“Derived” identifies a bleib implementation value inferred from these public references. The source describes the pattern but does not expose a platform constant. CSS pixel values are design targets at 100% zoom. Text may grow and controls may wrap at larger zoom or in German.

| Component | Numeric contract and pattern | Source |
| --- | --- | --- |
| Window and inset grouped form | Derived 40 px single-line row, 48 px richer row, 20 px group inset, 10 px separator inset and 12 px group corners. The public System Settings guide illustrates grouped rows and trailing accessories. It does not provide pixel metrics. A row with a leading symbol indents the separator to the text. Browser window gutter 24–32 px and 208 px sidebar are derived values for the six destinations. | [System Settings](https://support.apple.com/en-za/guide/mac-help/mh15217/27/mac/27), [Passwords sidebar and details](https://support.apple.com/guide/passwords/welcome/mac) |
| Button and link button | Use a 999 px capsule with a 44 px minimum, 10 × 20 px padding, 8 px gap and 14 px glyphs. The primary uses the site’s ink or yellow. The secondary uses the site’s translucent fill and 12 px blur, with an opaque fallback for reduced transparency and increased contrast. Hover eases background colour over 200 ms. Pressing eases opacity to 0.8 over 100 ms. Both states retain their geometry. Keep 8 px between actions. Preferred action trails the secondary. | Site `site/src/styles/global.css` at `8182907`, `.btn`, `.btn-primary`, `.btn-secondary`. [Buttons](https://developer.apple.com/design/human-interface-guidelines/buttons) |
| Text, secure and search fields | Use a derived 32 px minimum, 12 px horizontal inset and 8 px radius. Each field retains native editing and autofill. | [AppKit ControlSize](https://developer.apple.com/documentation/appkit/nscontrol/controlsize-swift.enum), [Search fields](https://developer.apple.com/design/human-interface-guidelines/search-fields) |
| Toggle, checkbox, radio and segmented control | Use a 36 × 16 px visual switch with its containing 40 px row as the target. Checkbox and radio target 24 px. A segment is at least 32 × 32 px, with 4 px group inset and 4 px gap. These are web derived values. Preserve native checked state, individual focus indicators and radio arrow keys. | [Toggles](https://developer.apple.com/design/human-interface-guidelines/toggles), [Segmented controls](https://developer.apple.com/design/human-interface-guidelines/segmented-controls) |
| Pop-up, pull-down and context menu | 24 px rows, 4 px outer inset, 8 px row padding and 1 px separators inset 8 px. Use a dedicated checkmark column. Menu radius 8 px. HIG does not publish these AppKit values. Chosen to fit 13/16 labels, maintain a 24 × 24 CSS px hit target and mirror grouped menu geometry. Arrow keys, Home/End, Escape, Enter/Space, localized prefix matching and trigger focus return. A context menu also supports the keyboard Menu key and Shift+F10. | [Menus](https://developer.apple.com/design/human-interface-guidelines/menus), [Context menus](https://developer.apple.com/design/human-interface-guidelines/context-menus), [NSMenu](https://developer.apple.com/documentation/appkit/nsmenu) |
| Setup, lock, recovery and file chooser | 448 px maximum for a focused setup or lock column, 24–32 px inset, 16 px content spacing, 24 px before the action row and 8 px within it. Use these derived values to fit the German instructions and retain Setup Assistant’s discrete steps. One secondary opens Other Options. The native browser file picker provides its own geometry and accessibility. Show the selected filename inside bleib. | [macOS Setup Assistant](https://support.apple.com/guide/macbook-pro/set-up-your-mac-apd831707cb3/2026/mac/27), [Apple Account](https://account.apple.com/), [HIG File management](https://developer.apple.com/design/human-interface-guidelines/file-management) |
| Sheet and alert | 512 px sheet, 400 px alert maximum, 24 px inner padding, 12–16 px content gaps, 8 px action gap and 16 px corners. These are derived values around Apple’s floating window-modal layout. Confirmation actions follow readable text and exact previews. Destructive actions have an explicit red label and require the existing proof. Hex fingerprint text uses a monospace font at its surrounding caption size. | [Sheets](https://developer.apple.com/design/human-interface-guidelines/sheets), [Alerts](https://developer.apple.com/design/human-interface-guidelines/alerts) |
| Popover, toolbar popup, token and notification | Floating width 368 px maximum, 12 px padding, 8 px detail/action gap, 16 px radius. A token uses 4 × 8 px inset and a 24 px removable target. Notifications stay near the draft so keyboard users can reach Undo. These are web derived values. Native materials have no public CSS equivalent. Use the existing 22 px blur, 1.25 saturation, 96% surface tint and 1 px edge; use opaque material in reduced transparency and higher contrast. | [Popovers](https://developer.apple.com/design/human-interface-guidelines/popovers), [Materials](https://developer.apple.com/design/human-interface-guidelines/materials), [Passwords in the menu bar](https://support.apple.com/guide/passwords/menu-bar-mchldd5eb88d/mac), [Mac notifications](https://support.apple.com/guide/mac-help/get-notifications-mchle7f8a9b0/mac) |
| Disclosure, progress and empty state | A disclosure uses a 32 px target and 8 px vertical padding. Progress uses a native progress indicator with a visible label; indeterminate state has no guessed value. Empty states use the same heading and body roles, 8 px apart. The mark uses a 1 em frame, a bleib-specific measure. | [Disclosure controls](https://developer.apple.com/design/human-interface-guidelines/disclosure-controls), [Progress indicators](https://developer.apple.com/design/human-interface-guidelines/progress-indicators), [Layout](https://developer.apple.com/design/human-interface-guidelines/layout) |

Framing uses increments of 4 CSS px, plus 1 px rules, 2 px focus indicators and the derived 10 px separator inset. Header/footer and viewport fitting can use responsive gaps limited by these tokens. Exception cases include the browser’s native file picker, ordinary text links in prose, outlined switches inside clickable labels, and disclosure content that wraps. The gallery is a local fixture and product CSS stays self-contained for the browser and shadow root. The browser owns file-dialog chrome and native select picker metrics where customizable select is unavailable. Content-script anchors use measured provider geometry. Compact chips reserve 28 px for the 24 px removal accessory and its 4 px inset. Navigation rows, inset-list command rows and menu items retain their structural geometry. The 24 px token-removal and 32 px import-row removal accessories are derived hit targets that fit their containing rows. Full text actions in composer cards and toasts use the same 44 px button as setup and sheets. At narrow widths, sheet actions can wrap while preserving their order and full targets. Apparent zoom and wrapped labels may increase a control’s size.

A labelled button’s icon aligns to the midpoint between the typeface’s cap-height and x-height centres above the baseline. A symmetric SVG supplies the pop-up and pull-down chevron. The desktop design check measures icon boxes, validates the 8 px gap and fails if an icon’s vertical centre drifts more than 0.5 CSS px. The gallery also checks a deliberate 1 px shift and verifies that hover and press preserve button geometry. Engines without the CSS cap-height unit use a derived x-height offset. The site’s `BleibCard.astro` and `Composer.astro` render the simulated card, tokens and send affordance. Button comparison uses the site's approved global classes with matching localized Add, Always add and Undo labels.

## Reuse and compatibility

The values labelled derived in this spec are derived from public guidance. Editable kit metrics and artwork are out of scope. The `design.css` file owns the web values and the generated [token reference](tokens.md) lists them.

| Component group | Decision |
| --- | --- |
| Buttons, links, done state, tokens, icons | Move the existing trusted activation, completion animation and mark into the library. Reuse HTML buttons and links and local Material Symbols Rounded (Apache-2.0), with zero new runtime dependencies. |
| Fields, selectors, toggles, checkboxes, radios, search, progress and disclosures | Reuse native HTML inputs, select, progress, and details. Style customizable select when the engine supports it. Keep the native select picker elsewhere so browser keyboard interaction stays available. |
| Window, toolbar, lists, notifications, empty and loading states | Reuse the owner layout and existing chat cards. Browser landmarks and local live regions provide semantics. |
| File chooser, sheets and alerts | Move the existing run AJ file chooser and shared owner dialog. Native file input and dialog provide activation, keyboard dismissal, focus trapping and modality. Preserve existing proof and receipt code at the call sites. |
| Menus and popovers | Reuse the browser Popover API, native light dismissal and CSS anchor positioning where supported. Provide a colocated fallback for older releases. The remaining interaction code handles only menu navigation, type-ahead and context-menu invokers. [Chrome’s menu guidance](https://developer.chrome.com/docs/modern-web-guidance/guides/ui-components/menu), [HTML Standard](https://html.spec.whatwg.org/multipage/popover.html). |
| Floating UI DOM | Evaluated the MIT [Floating UI DOM package](https://github.com/floating-ui/floating-ui/tree/master/packages/dom). The positioning-only implementation duplicates the native anchors and does not supply menu navigation without a framework integration. Added bytes in bleib: 0. |
| Zag and Spectrum | Evaluated MIT [Zag menu](https://zagjs.com/components/menu) and Apache-2.0 [Spectrum Web Components menu](https://opensource.adobe.com/spectrum-web-components/components/menu/). Zag brings a state machine and supporting packages. Spectrum needs Lit and includes Adobe-specific styling. Native primitives meet the majority of the requirements. Added bytes in bleib: 0. |
| Optical effects | No additional rendering library. CSS tint, blur and a defined edge cover the documented material hierarchy. More complex simulated refraction would duplicate the compositing path and consume budget in the chat overlay. |

Chromium 159 and Firefox 159 fixture probes support native dialogs, popovers, command invokers and CSS anchor positioning. Chromium supports customizable select. Firefox falls back to its native select UI. Chrome 116 and Firefox 140 keep the script positioning fallback for menu anchors. Dialogs use native `showModal()` because shared modal flows insert a trusted proof-specific form and markup before opening it.

## Verification

Run `npm --prefix extension run test:design` to build the development-only gallery and check it. It writes its captures under `extension/test/artifacts/phase07/ak/after/gallery`. Run `BLEIB_UI_GALLERY=1 npm --prefix extension run build` to open `dist/ui-dev/ui-gallery.html` without running the suite. The store package build omits the gallery page and script.

The same computed checks run in the provider, vault and desktop fixtures. They read type, tracking, spacings, colours, control and radius tokens from the stylesheet, then inspect the rendered extension surface. The provider audit scopes itself to bleib's shadow root. Native control internals, transient anchor coordinates, browser prose links, and layout-driven growth for wrapped copy are handled as described by the component contracts. At 360 px, check accessibility and overflow. Generated screenshots show states exercised by the fixtures, including keyboard focus and visible proof errors.

## Owner window and symbols

Run AL uses the System Settings and Passwords patterns for the desktop window. The toolbar’s leading title aligns with the content pane, and Lock is a trailing toolbar item. The pane fills the window beside the sidebar. Memory and receipt lists use the pane width. Settings forms cap at the derived 768 px `--form-width`, and the search field caps at 480 px. [Toolbars](https://developer.apple.com/design/human-interface-guidelines/toolbars), [System Settings](https://support.apple.com/en-za/guide/mac-help/mh15217/27/mac/27), [Passwords](https://support.apple.com/guide/passwords/welcome/mac).

In a list grouped by kind, the heading supplies the category. The row shows its title and any distinct details, such as privacy. A row without additional details uses a single line. Search results use one ungrouped list with the kind in each row.

Each row has a bare 18 px symbol frame, leading label and optional trailing accessory. At desktop widths the row inset is 16 px and the glyph-to-label gap is 12 px. The separator starts at 46 px from the group edge, aligned to the label. The 12/15 semibold heading sits above the rounded group. These are derived values. Suggestions and Chat access use one primary action in a sheet. Completion is shown after a successful action. [Lists and tables](https://developer.apple.com/design/human-interface-guidelines/lists-and-tables), [Sheets](https://developer.apple.com/design/human-interface-guidelines/sheets).

Sidebar selection is a tint fill with a distinct keyboard outline on focus. Menus use a checkmark for the stored choice and tint only the hovered or keyboard-active row. Reduced appearance settings continue to use the shared palette or the browser’s system highlight in forced-colours mode. [Sidebars](https://developer.apple.com/design/human-interface-guidelines/sidebars), [Menus](https://developer.apple.com/design/human-interface-guidelines/menus).

| Meaning | Material Symbols Rounded glyph |
| --- | --- |
| Your bleib | `collections_bookmark` |
| Review | `checklist` |
| Sharing requests | `inbox` |
| AIs and tools | `forum` |
| Receipts | `receipt_long` |
| Settings | `settings` |
| Language | `language` |
| Suggestions | `lightbulb` |
| Backup and recovery | `settings_backup_restore` |
| Export | `ios_share` |
| Turn off provider Memory | `history_toggle_off` |
| How your bleib opens | `key` |
| Chat access | `visibility_off` |
| Delete everything | `delete` |
| Lock | `lock` |

New command glyphs use Material Symbols Rounded’s regular, unfilled 24 px source geometry, displayed in the shared 18 px optical frame. The existing lock and health heart retain their recognizable filled shapes. Fallback AI logos use `smart_toy`. Symbols have transparent backgrounds. The semantic map is maintained in [owner-symbols.ts](../../extension/src/ui/owner-symbols.ts) and checked against rendered roles. [Apache-2.0 glyph sources](https://github.com/google/material-design-icons/tree/10ecc14790612ca8fd164e3f4ffe9c16fc50d5b7/symbols/web).

## Run AO · Your bleib

| Pattern | Reference and decision |
| --- | --- |
| Columns, row height and selection | The macOS 27 Passwords guide shows a leading sidebar, a shorter middle list and a larger detail surface. Icons lead one or two lines, and the selected row is filled. In the public 1144 × 676 illustration, the two dividers sit around x = 285 and 590. The middle pane is about 27% of that illustration. The 1001 × 633 Bitwarden desktop image has a roughly 205 px middle pane. Image pixels are reference proportions. Keep bleib's 208 px sidebar and derive a 352 px list and 44 px minimum row. The detail fills the rest with a bounded reading width. |
| Search and sort | Passwords puts search at the top and uses a separate up/down sort control. WWDC26 places search by the collection it affects. bleib uses filter-scoped, immediate search with a clear action, then the same local picker for matching meaning. |
| Filters and lists | Bitwarden's desktop vault separates scope, item list and detail. Its web guide shows a wide table beneath a fixed search and filter bar. The type, folder and vault selectors scope the search. Use the existing bleib pill with a count for each category and combine the sort and view choices in one contextual menu. |
| Details and editing | Passwords keeps the selected item visible beside the list with an Edit action. Bitwarden desktop also opens an editor beside the list. Use macOS reading and toolbar layout, then edit inline. Show a blank selection state and name the query when a search yields no results. The guides do not give exact empty-state dimensions. |
| Add, menu and keyboard | Bitwarden desktop exposes Add from the list and item actions from the detail pane. Its vault documents right-click and menu invokers. Reuse bleib's native sheet, popup menu, clear search and buttons with explicit keyboard shortcuts. The arrow-key and Return behaviours are bleib's desktop equivalents, and collapsed windows navigate from list to detail. |

Sources: [Apple Passwords on macOS 27](https://support.apple.com/en-au/guide/passwords/mchl901b1b95/3.0/mac/27), [Passwords search and sorting](https://support.apple.com/guide/passwords/find-a-password-mchl9e425295/3.0/mac/27), [Apple Split views](https://developer.apple.com/design/human-interface-guidelines/split-views), [WWDC26 search](https://developer.apple.com/videos/play/wwdc2026/292/), [Bitwarden desktop](https://bitwarden.com/help/getting-started-desktop/), [Bitwarden web vault](https://bitwarden.com/help/getting-started-webvault/), [Bitwarden filtering](https://bitwarden.com/help/filter-your-vault/), [Bitwarden search](https://bitwarden.com/help/searching-vault/) and [Bitwarden item actions](https://bitwarden.com/help/managing-items/).

The list uses the bleib.dev pill anatomy from `site/src/components/BleibCard.astro` for filter buttons. The search clear action and native pop-up menus reuse the shared inputs, buttons and anchored overlays. The split view collapses below 960 CSS px. A 36 px search field, 44 px minimum row and a maximum 672 px detail reading width are derived browser values.

New memory uses the existing browser capture assessment and local slot classifier. Ambiguity defaults to Private. A display category such as Food or Travel refines Preferences without changing its permission kind. A per-AI choice applies within that AI's already-established Automatic consent, receipt and sensitivity checks. An accepted category default acts on relevant candidates. Explicit memory choices take precedence. The last three distinct choices in one direction support an offer; no default changes until accepted. Settings can remove a default.

Review checks up to 200 recent active entries and shows up to 12 suggestions at a time. Details longer than 480 characters stay outside these quick comparisons. It can group exact duplicates, point out explicit seat or diet contradictions and ask about entries with no known update or use within a year. Batch merge requires matching text and category and excludes private and manually configured entries. Review decisions are bound to the displayed items and versions and can be undone while the vault stays open. Older records use their journal order when the index has no added date.

### Import as setup practice

The provider picker extends the existing setup panel and grouped form rows. Provider marks use the existing local site assets. Guides compose the existing composer card, field, capsule buttons, status, list and yellow completion tick. The outline follows the existing popover positioner and focus tokens and sits in bleib's shadow root. It has no pointer hit area. Preferences reuse the pill, grouped form and native sheet. The summary uses text-only rows with shared Edit and Remove icon buttons. Its separator starts at the text inset. The pencil comes from the same pinned Material Symbols source. The design gate checks the accessible name and centres icon-only actions in the hit target to within 0.5 px. A file drop extends the existing native file chooser. The pin guide uses the browser's toolbar status and existing Apache-2.0 Material Symbols, adding the extension and push_pin glyphs from the pinned symbol source. These additions use the browser controls and the library, with zero new runtime dependencies. [Apple onboarding](https://developer.apple.com/design/human-interface-guidelines/onboarding), [Apple feedback](https://developer.apple.com/design/human-interface-guidelines/feedback), [Chrome toolbar API](https://developer.chrome.com/docs/extensions/reference/api/action#method-getUserSettings), [Material Symbols Rounded source](https://github.com/google/material-design-icons/tree/10ecc14790612ca8fd164e3f4ffe9c16fc50d5b7/symbols/web).

## AQ desktop window and browser moments

The Passwords window establishes the three panes. The sidebar reaches the top and bottom of the content window. Search and Add sit above the list. Edit sits above the detail at the same vertical centre. The item starts with a symbol and title. Inset groups use the System Settings row component for Details, Shared with and History. Delete sits below the groups and in the item's context menu. A browser tab already supplies the window title and window controls. The sidebar footer gives a keyboard-accessible route to lock without adding a toolbar control. [Passwords for Mac](https://support.apple.com/guide/passwords/welcome/3.0/mac/27), [System Settings](https://support.apple.com/guide/mac-help/mh15217/mac), [Apple toolbars](https://developer.apple.com/design/human-interface-guidelines/toolbars).

| Area | Derived desktop value and rationale |
| --- | --- |
| Sidebar and list | 208 px sidebar and 352 px list retain the AO list width. Detail takes the remaining width. Selected labels use the same weight and a clean bleib-yellow fill. Their symbols sit directly on the surface. |
| Columns and rows | The 56 px shared toolbar centers the 36 px search, 44 px Add and 44 px Edit controls. The measured tolerance between centres is 0.5 px. The grouped rows have a 48 px minimum and the existing separator starts at the row text. Accessories can grow if copy needs more room. |
| Popup | 344 px gives the longer German labels room in Chrome’s content-sized action popup. The title uses the existing 13 px headline and body copy uses the existing body style. The internal scroll limit is 560 px inside Chrome’s 600 px ceiling. The guide does not publish a universal macOS popover width. [Chrome action popup](https://developer.chrome.com/docs/extensions/reference/api/action#popup), [Apple popovers](https://developer.apple.com/design/human-interface-guidelines/popovers) |
| Menus | Pointer opening keeps focus on the menu container. Keyboard opening moves to the first enabled item. The checked item retains its checkmark. Keep separators for actual groups, such as Sort by and Show. [Apple menus](https://developer.apple.com/design/human-interface-guidelines/menus) |
| In-chat placement | Place the overlay beside the active field, above or below if there is space. The browser keeps the composer and Send in its own layout. Hide the card if no unobstructed location fits. Keep focus in the composer until the person moves it explicitly. [Apple AutoFill](https://support.apple.com/guide/safari/autofill-ibrwa005/mac), [Bitwarden inline AutoFill and shortcut](https://bitwarden.com/help/auto-fill-browser/) |
| Save and Undo | A completion stays where the action appeared. Check and Undo stay visible long enough to use from the keyboard. Explicit saves ask in the same surface. The wallet composer uses the same local capture classification, confirmation ticket, write and Undo as chat capture. [Apple feedback](https://developer.apple.com/design/human-interface-guidelines/feedback), [Bitwarden inline save](https://bitwarden.com/blog/easily-add-a-new-account-to-bitwarden-using-inline-autofill/) |

The sidebar uses four destinations. Review brings the existing Requests screen into the place that already handles decisions. Activity holds receipts and accepts an AI, kind or single-memory filter. Settings links to the existing AI controls. Existing `#approvals`, `#approvals/<request>`, `#ais`, `#receipts` and `#settings` links resolve directly. `#activity` also points to Activity.

| Task from another wallet section | AO/AP | AQ |
| --- | ---: | ---: |
| Find a memory with search | 1 click, then type | 1 click, then type or use Ctrl/⌘+F |
| Edit a visible memory | 2 clicks starting from the list | 2 clicks or select and press Return |
| Write a memory from the list | 1 click, type, then Save | 1 click, type, then Return |
| Open Review | 1 | 1 |
| Open a sharing request | 2 | 3 via Review, 1 if already on Requests |
| Open AI settings | 1 | 2 via Settings |
| Open receipts by AI | 2 | 2 |
| Read receipts for a particular memory | Open Activity and inspect entries | 1 from that memory's History |
| Lock | 1 | 1 |

Differences from the native reference are intentional where bleib needs them. Browser chrome supplies the title and window controls. The list has bleib's category pills and an explicit Sort and view menu. The split becomes list-to-detail navigation on narrow browser windows. Hosted AI pages keep their own composer and send logic. bleib's receipt rules and private-save confirmation remain visible. The popup uses a small web scroll region supported by Chrome. Public screenshots are reference material only and stay out of both store packages.

Bitwarden’s inline AutoFill places an eligible choice by its field and provides an independent shortcut. Safari’s AutoFill waits for the relevant field or an explicit suggestion. bleib waits for a locally relevant result, leaves the provider’s Return behavior intact, and supports Alt+Shift+U or explicit focus into its card with Alt+Shift+Down. Escape dismisses. Dismissed kinds are remembered by route and recipient for the life of the current document, including same-document navigation. A page reload ends that session. Automatic insertion retains the visible removal chip and always passes the existing receipt gate.

Import uses a new active tab adjacent to the wallet and focuses the normal composer as soon as it is ready. Slow pages retry for 15 seconds. An occupied draft can cause one bounded fresh-tab retry. Signed-out guidance stays on the provider tab and resumes on the matching provider. The prompt remains a draft for the person to send. Provider replies still use the copy-and-paste review flow and official exports use browser file selection. [Provider import boundaries](../provider-import-boundaries.md).

The web implementation reuses the existing owner frame primitives, shadow root, buttons, pills, menus, popovers and the browser’s native keyboard, input, clipboard and Chrome action APIs. The active popup uses the same local meaning search as the owner list and explicit Copy. In-chat Add remains the path for inserting with preview and a receipt. There are no new runtime dependencies.

The public Passwords capture illustrates native traffic-light controls, category tiles with provider artwork and a compact middle list. bleib uses a text-and-symbol sidebar without tiles, with the browser supplying the window frame. The public macOS 27 Time Allowance pane illustrates group contrast and settings accessories. bleib applies the same separation with its neutral ink and surface tokens, and reserves yellow for selection. Reference images are cached for local review. The public System Settings support image returned HTTP 429 during the run, so the board uses Apple’s macOS 27 product-page image. [macOS 27 System Settings](https://www.apple.com/os/macos/).

## Run AR · Draft check, per-site access, and folder backup

The draft warning and replacement confirmation reuse the composer popover and shared actions, alongside the native editor. It never opens a modal or takes focus while someone types. The site permission explanation appears next to its action. Chrome and Firefox provide the actual browser confirmation. Folder backups use the existing Settings group and owner verification sheet, with the browser's directory chooser and the shared done tick. These surfaces use the existing design tokens. [Apple HIG · Popovers](https://developer.apple.com/design/human-interface-guidelines/popovers), [Apple HIG · Alerts](https://developer.apple.com/design/human-interface-guidelines/alerts).


## Run AS · Popup, import, and memory list

The toolbar popover uses the shared 18 px search glyph, and its action rows use one surface material. The memory category rail keeps partial pills out of view, fades the trailing edge when more categories are available, and scrolls the focused pill fully into view with the arrow keys, Home, or End. The rail also has previous and next buttons. The compact View menu sits next to Add in the list toolbar. The detail pane reuses the menu trigger with the 32 px form height and 14 px chevron.

The import review uses the native sheet, a 22 px title, and the existing grouped row components. Each row has its choice, text and trailing category. The native checkbox uses the 16 px glyph and the entire label is a hit target. The footer stays available while items scroll. The provider coach has one primary action and a More menu for the other choices. The inactive review action uses a soft surface until the draft is sent. [Apple HIG · Sheets](https://developer.apple.com/design/human-interface-guidelines/sheets), [Apple HIG · Popovers](https://developer.apple.com/design/human-interface-guidelines/popovers).

## Run AT · Settings panes and draft warnings

Settings keeps the sidebar selection and tab title while the right pane shows the current section. Back uses browser history after an in-app drill-down and returns directly to Settings from a deep link. The row that opened the pane receives focus on return. Groups reuse the existing form width, mini switch, 32 px accessory control and shared chevron. The folder action opens the system folder chooser. The File System Access API supplies a folder name for display. Restore directs the person to the existing protected setup flow in a fresh profile. [Apple Support · Back and Forward in System Settings](https://support.apple.com/en-kw/guide/mac-help/mchldfdf4f86/mac), [Apple HIG · Toggles](https://developer.apple.com/design/human-interface-guidelines/toggles).

The draft warning keeps its short title and two buttons together. The quiet text action has its own 32 px target. The desktop popover width combines the existing 23 rem floating width and 4 rem scale step so the German action labels fit on one line at desktop widths. At compact widths the action row can wrap. Placement reuses the composer and Send avoidance check. [Apple HIG · Popovers](https://developer.apple.com/design/human-interface-guidelines/popovers).

## Run AU · Popover, category rail and import sheet

The toolbar popover uses the existing button row for provider access. Enter or Space shows the provider choices, then selecting a provider shows the explanation before the browser asks for access. The import review uses its existing native sheet with a short source heading and a separate description announced with it. [Apple HIG · Popovers](https://developer.apple.com/design/human-interface-guidelines/popovers), [Apple HIG · Sheets](https://developer.apple.com/design/human-interface-guidelines/sheets).

Music surfaces categories as visible choices, and Photos puts its larger filter set in a toolbar menu. bleib keeps its existing category pills and follows the HIG's scroll-view guidance. The partial pill indicates that more choices are available. The existing 12 px spacing token sets the fade width and scroll padding. Native horizontal input scrolls the row, and keyboard focus brings the entire pill into view. [Apple Music categories](https://support.apple.com/en-euro/guide/music/mus896f20db7/mac), [Apple Photos filters](https://support.apple.com/en-ie/guide/photos/pht5f5daeb1b/mac), [Apple HIG · Scroll views](https://developer.apple.com/design/human-interface-guidelines/scroll-views).

## Run AV · Site controls and Tell bleib

| Component | Source and implementation |
| --- | --- |
| Switch | The site’s `src/styles/global.css` supplies a 51 × 31 px capsule, 27 px white knob, 2 px inset, 20 px travel, two drop shadows, and the 700 ms `--ease` slide and track transition. Off uses `--fill`. On uses `--ok` (`#34c759` in light mode and `#30d158` in dark mode). The native checkbox exposes the switch state, with Space, disabled behaviour, forced-colour rendering and a visible focus outline. The site’s spring curve releases the pressed knob. The design gate checks that every switch uses the shared control and geometry. |
| Sheet | The macOS centred sheet supplies the overlay, dimming, single task and close control. The derived width is 608 px at desktop sizes, with 24 px shell padding and an 8 px backdrop blur. `Window.astro` supplies the 20 px radius, `--cell` and the light two-layer shadow. The native modal owns focus and Escape. A dirty draft or pending save opens a discard confirmation. CSS scales from 0.96 with the site's spring and fades in and out. Reduced motion keeps the fade, and increased contrast removes the blur. At 360 px the sheet fills the viewport. |
| Composer and bubble | `Composer.astro` supplies the 22 px radius, inset 1 px hairline, 44 px minimum, 8/8/8/16 px padding, 10 px gap, 28 px send circle and 18 px arrow. The text uses the site’s 17/22 regular style with −0.025 em tracking. The message bubble inherits the 18 px radius, 8/14 px padding and 80% width limit of `StoryVisual.astro`. A native textarea supplies the caret and multiline editing. The design gate checks the composer and send button geometry. |
| Cards and pills | `BleibCard.astro` supplies the 14 px surface radius, 10/10/10/12 px insets, 8 px card gap and 6 px gaps between facts. Pills use 13/18 medium, −0.006 em tracking, a 5 px label-to-symbol gap, 4/10/4/8 px padding and a 14 px symbol. Live cards keep the bare mark, stronger text contrast, keyboard-sized action targets and wrapping for real content. The notification surface and selected category tint remain distinct. The website has no equivalent live checkbox, so grouped choices keep the existing native checkbox. AN’s site button tokens continue to cover the capsule buttons. |
| Completion | `DrawTick.astro` supplies the 14 px tick vector and 3 px stroke, with the site's 400 ms draw and 120 ms delay. The chat sheet shows the yellow tick with the saved pills. Undo uses the existing capture transaction, including restoring the previous memory when one was replaced. |

The modal reuses the library’s native dialog and the wallet’s existing local capture and undo commands. No new runtime dependencies or permissions are needed. Playwright exercises the actual product, and the site parity board compares computed styles against the local website source. [Apple HIG · Sheets](https://developer.apple.com/design/human-interface-guidelines/sheets).

### AX website cards and desktop switches

The website’s BleibCard defines the two rows and their values. The outer fill has 14 px corners, 10 px top, right and bottom inset, 12 px leading inset and an 8 px gap. The 22 px app tile holds the 12 px mark. The heading uses the site’s 13/18 footnote. The 500-weight cell pills have a 14 px symbol, 6 px between pills, and a 16 px removal disc with an 11 px ×. The whole pill accepts pointer activation to preserve a 24 px minimum target. Each accessible removal name identifies the action. The card composites the site’s fill over its cell colour so contrast holds on every host page. Light-mode secondary text uses a 27% mix of the site’s label ink with its secondary ink to bring the 13 px heading above WCAG AA contrast. [BleibCard.astro](</home/roux/Documents/bleib/site/src/components/BleibCard.astro>)

On 26 November 2026 the public macOS 27 Screen Time Schedule image measured approximately 39 × 18 image pixels for the blue track and 11 image pixels for the Schedule label’s ink height. Normalized to roughly 10 px of ink in a 13/16 desktop row, the derived track is 36 × 16 px. The site supplies the white knob, 2 px inset, green and neutral fills, shadow and easing. The resulting 12 px knob travels 20 px. The label keeps the 32 px minimum target. The extension uses the same 13/16 row at narrow widths and keeps the desktop switch there. [Apple macOS 27 · Screen Time Schedule](https://www.apple.com/os/macos/) · [Apple HIG · Toggles](https://developer.apple.com/design/human-interface-guidelines/toggles)
