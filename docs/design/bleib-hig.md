# bleib design system

Use the [macOS 27 desktop spec](apple-spec.md) and [dated research](macos-research.md) for interaction patterns. The extension pages, composer shadow root and desktop renderer share one [design file](../../extension/src/ui/design.css) and the [generated token reference](tokens.md).

## Foundations

| Role | CSS | Use |
| --- | --- | --- |
| Typography | --font-ui, --type-* | Use macOS styles in CSS rem. Large Title is 26/32, Title 1 is 22/26, Title 2 is 17/22 and Body is 13/16. Emphasize headings, and use 12/15 for secondary copy in the browser. |
| Layout | --space-*, --target, --target-large, --readable, --sheet-width | Use a 4 px rhythm, 12–24 px page insets, safe-area insets for floating material, 32 px input controls and 44 px push buttons, and a bounded reading column. |
| Shape | --radius-control, --radius-group, --radius-panel, --capsule | Use the smaller radius within the larger one and continuous corners where CSS supports them. |
| Materials | --glass, --glass-edge, --glass-filter, --shadow | Blur and tint floating controls with a defined edge. Use opaque grouped material under sustained reading. |
| Interaction | --ease, --fade, --press, --focus | Use brief visual completion and pressure feedback with an explicit keyboard focus ring. |

## Colour

Apple’s guidelines set the interaction patterns. The palette comes from the bleib.dev stylesheet. All product renderers use [design.css](../../extension/src/ui/design.css) as their single source for colour tokens.

| Role | Tokens | Use |
| --- | --- | --- |
| Surfaces | `--page`, `--tray`, `--card`, `--cell` | Neutral-glass page (light grey or near-black), inset groups and distinct cards and cells. Cards inside a chat use the opaque card surface. |
| Labels and symbols | `--ink`, `--muted`, `--label`, `--label-2`, `--on-card-muted` | Ink for links, plain actions and feature symbols. Use muted ink for supporting text on the page. Use the website’s HIG label tokens for pills and accessory symbols. Use underlines for prose links and a subtle colour change for plain buttons on hover. |
| Controls | `--btn`, `--btn-ink`, `--focus`, `--fill`, `--hairline` | Primary actions use near-black in light mode and white in dark mode; a switch that is on is Apple green (Apple's accessible systemGreen, `#248A3D`) with a white knob in every accent and theme; a frosted notice keeps its ink with a light knob. Use a rounded tint fill for the selected sidebar row and reserve the focus ring for keyboard focus. In menus, a checkmark identifies the saved choice and the active row alone receives a fill. |
| Feedback | `--bleib`, `--brand-ink`, `--danger` | The pressed action shows a drawn tick in its own ink. Health's heart takes the same category ink as every other category glyph (loop 1 P2-22). Destructive actions stay red. |

Use the 15/20 instruction role in setup, backup and recovery. Use the shared 15 px, 500-weight button label for setup and recovery actions.

The font stack uses Apple’s installed system font, then packaged Inter and system-ui. SF Pro and SF Symbols assets are subject to Apple platform licensing. bleib ships Material Symbols Rounded under Apache 2.0 and draws them on text-sized optical frames. [Apple Fonts and license](https://developer.apple.com/fonts/), [SF Symbols](https://developer.apple.com/design/human-interface-guidelines/sf-symbols), [Google Material Symbols](https://developers.google.com/fonts/docs/material_symbols).

Test both appearances with translated strings. Relative type and spacing support browser zoom and font preferences. Let prose reflow while actions retain short labels. Reduced motion removes transitions. Reduced transparency and increased contrast use an opaque control surface. Forced colors use the browser’s focus and selection cues. Native buttons, radios, fields, disclosures and dialogs provide keyboard operation. [Typography](https://developer.apple.com/design/human-interface-guidelines/typography), [Accessibility](https://developer.apple.com/design/human-interface-guidelines/accessibility), [Layout](https://developer.apple.com/design/human-interface-guidelines/layout), [System accessibility settings](https://developer.apple.com/documentation/accessibility/testing-system-accessibility-features-in-your-app).

## Mark

Use the standalone bleib mark from the bleib.dev closer throughout the product. Draw it in `--ink`, black in light mode and light ink in dark mode, on the surrounding surface without a tile, square or circle. Scale its width to the adjacent text and preserve its proportions. Keep the solid shape for the browser action and store icons (16–128 px). Interface symbols sit directly on their surface. Place no square, circle or tile behind a symbol, including the Health heart, provider logos and destructive symbols.

## Components

| Apple pattern | Prefer | Avoid |
| --- | --- | --- |
| QuickType suggestions, AutoFill and attachments | Put the composer suggestion near the draft when it fits. Show only suggested details, one prominent action, and a removable, single-line About me chip. Keep Undo after completion. | Covering the composer when there’s usable space above it. |
| Control Center and menu-bar extras | Place status and labeled shortcuts in one material, as capsule buttons with leading symbols. | Multiple competing prominent pills. |
| Sidebar and compact navigation | Use a leading sidebar at desktop widths, visible selection and leading window titles. Reflow the same destinations at narrow widths. | Using the same heading size for page titles and content labels. |
| Inset grouped lists | Place section headings above rounded groups. Align leading symbols and row text across the group. Start separators at the text, and place values or disclosures at the trailing edge. | Putting a disclosure symbol on an immediate destructive action. |
| Segmented controls, search and menus | Keep filter choices as accessible radios. Use local search for the displayed memories and a checkmarked menu for language choices in Settings. | Hiding the selected value or requiring the pointer. |
| Primary, secondary and plain buttons | Reuse the site’s 44 px capsule, medium label and 8 px gap. The secondary uses site glass. Setup places the primary last. | Moving a button on hover or press. |
| Sheets and action sheets | Use named dialogs for focused editing and explicit confirmations. Keep Escape and a visible dismissal. Show a focused sheet when a Settings row leads to a single action. Use disclosures for secondary information people can inspect in place. | Nesting dialogs for incidental choices. |
| Alerts | Use a short, descriptive title, purpose, preferred action, hairlines and a red destructive label. Place the preferred action last in a row or first in a stack. Keep the exact share preview and delete confirmation. | Assigning a destructive default or removing a required proof. |
| Widgets, progress and empty states | Lead with the weekly count. Give the current step a clear heading and use a finished label and tick. Explain an empty list in one sentence. | Guessing a percentage or using an icon as the only status. |
| Onboarding and recovery | Lead with the mark, one explanation and the available unlock method. Use separate steps for the vault proof, encrypted backup, recovery kit and confirmation. Explain where to store each file. | Bundling a recovery kit with the encrypted backup. |

[Materials](https://developer.apple.com/design/human-interface-guidelines/materials), [Color](https://developer.apple.com/design/human-interface-guidelines/color), [Buttons](https://developer.apple.com/design/human-interface-guidelines/buttons), [Lists and tables](https://developer.apple.com/design/human-interface-guidelines/lists-and-tables), [Sidebars](https://developer.apple.com/design/human-interface-guidelines/sidebars), [Sheets](https://developer.apple.com/design/human-interface-guidelines/sheets), [Action sheets](https://developer.apple.com/design/human-interface-guidelines/action-sheets), [Alerts](https://developer.apple.com/design/human-interface-guidelines/alerts).

[Toggles](https://developer.apple.com/design/human-interface-guidelines/toggles), [Segmented controls](https://developer.apple.com/design/human-interface-guidelines/segmented-controls), [Pickers](https://developer.apple.com/design/human-interface-guidelines/pickers), [Menus](https://developer.apple.com/design/human-interface-guidelines/menus), [Search fields](https://developer.apple.com/design/human-interface-guidelines/search-fields), [Notifications](https://developer.apple.com/design/human-interface-guidelines/notifications), [Progress indicators](https://developer.apple.com/design/human-interface-guidelines/progress-indicators), [Widgets](https://developer.apple.com/design/human-interface-guidelines/widgets), [Onboarding](https://developer.apple.com/design/human-interface-guidelines/onboarding), [Privacy](https://developer.apple.com/design/human-interface-guidelines/privacy).

## Dated references

- WWDC25, June 9, 2025. The new design brings adaptive glass to controls and navigation, concentric shapes, semantic system colors and stronger leading-aligned type in onboarding and alerts. [WWDC25 macOS guide](https://developer.apple.com/news/?id=uf3qdaoe), [Meet Liquid Glass](https://developer.apple.com/videos/play/wwdc2025/219/), [Get to know the new design system](https://developer.apple.com/videos/play/wwdc2025/356/).
- WWDC26, June 8, 2026. Apple improved foreground readability, diffusion and edge definition across Liquid Glass, extended accessibility settings and brought sidebars to the window edges on Mac and iPad. [Platforms State of the Union](https://developer.apple.com/videos/play/wwdc2026/102/), [WWDC26 design guide](https://developer.apple.com/wwdc26/guides/design/).
- September 16, 2026. Apple’s Account recovery flow separates saving recovery material from confirming it. The iOS 27 guide describes collecting platform proof to create a passkey, and configuring a recovery method before enabling Advanced Data Protection. [Account recovery key](https://support.apple.com/en-gb/109345), [Advanced Data Protection](https://support.apple.com/guide/iphone/use-advanced-data-protection-iph584ea27f5/27/ios/27), [Passkeys on iOS 27](https://support.apple.com/guide/iphone/use-passkeys-to-sign-in-to-websites-and-apps-iphf538ea8d0/27/ios/27).

CSS approximates the material using blur, tint and a thin edge. Browsers supply file selection, download and system authentication. Chrome offers a passkey when available. Firefox starts with a passphrase. One responsive renderer supports the desktop owner tab and narrow browser windows.
