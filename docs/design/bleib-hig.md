# bleib design system

Use the iOS 27 and macOS 27 Human Interface Guidelines for the interaction patterns. The extension pages, composer shadow root and desktop renderer use the same design tokens and controls in [design.css](../../extension/src/design.css). [owner.css](../../extension/src/owner.css) lays out Settings, list rows, setup and dialogs using those tokens.

## Foundations

| Role | CSS | Use |
| --- | --- | --- |
| Typography | --font-ui, --type-* | Use iOS default styles in CSS rem. Large Title is 34/41, Title 1 is 28/34, Title 2 is 22/28, Headline and Body are 17/22, Callout is 16/21, Subhead is 15/20 and Footnote is 13/18. Use emphasis on headings. macOS defaults to 13 pt with a 10 pt minimum. Shared compact labels use 13 px at default browser text size. |
| Layout | --space-*, --target, --target-large, --readable, --sheet-width | Use a 4 px rhythm, 12–24 px page insets, safe-area insets for floating material, regular 44 px and large 52 px actions, and a bounded reading column. |
| Shape | --radius-control, --radius-group, --radius-panel, --capsule | Use the smaller radius within the larger one and continuous corners where CSS supports them. |
| Materials | --glass, --glass-edge, --glass-filter, --shadow | Blur and tint floating controls with a defined edge. Use opaque grouped material under sustained reading. |
| Interaction | --ease, --fade, --press, --focus | Use brief visual completion and pressure feedback with an explicit keyboard focus ring. |

## Colour

Apple’s guidelines set the interaction patterns. The palette comes from the bleib.dev stylesheet. All product renderers use [design.css](../../extension/src/design.css) as their single source for colour tokens.

| Role | Tokens | Use |
| --- | --- | --- |
| Surfaces | `--page`, `--tray`, `--card`, `--cell` | Yellow or near-black page, inset groups and distinct cards and cells. Cards inside a chat use the opaque card surface. |
| Labels and symbols | `--ink`, `--muted`, `--label`, `--label-2`, `--on-card-muted` | Ink for links, plain actions and feature symbols. Use muted ink for supporting text on the yellow page. Use the website’s HIG label tokens for pills and accessory symbols. Underline links and plain actions on hover. |
| Controls | `--btn`, `--btn-ink`, `--focus`, `--fill`, `--hairline` | Primary actions and enabled switches use near-black in light mode and yellow in dark mode. Use the website focus colour and distinguish selection with an outline. |
| Feedback | `--bleib`, `--brand-ink`, `--health`, `--danger` | The pressed action turns yellow with dark text and a drawn tick. Health keeps the site’s pink heart in each appearance. Destructive actions stay red. |

Use the 17 px body style for instructions in setup, backup and recovery. Keep form labels and secondary controls on their existing type scale.

The font stack uses Apple’s installed system font, then packaged Inter and system-ui. SF Pro and SF Symbols assets are subject to Apple platform licensing. bleib ships Material Symbols Rounded under Apache 2.0 and draws them on text-sized optical frames. [Apple Fonts and license](https://developer.apple.com/fonts/), [SF Symbols](https://developer.apple.com/design/human-interface-guidelines/sf-symbols), [Google Material Symbols](https://developers.google.com/fonts/docs/material_symbols).

Test both appearances with translated strings. Relative type and spacing support browser zoom and font preferences. Let prose reflow while actions retain short labels. Reduced motion removes transitions. Reduced transparency and increased contrast use an opaque control surface. Forced colors use the browser’s focus and selection cues. Native buttons, radios, fields, disclosures and dialogs provide keyboard operation. [Typography](https://developer.apple.com/design/human-interface-guidelines/typography), [Accessibility](https://developer.apple.com/design/human-interface-guidelines/accessibility), [Layout](https://developer.apple.com/design/human-interface-guidelines/layout), [System accessibility settings](https://developer.apple.com/documentation/accessibility/testing-system-accessibility-features-in-your-app).

## Mark

Use the standalone bleib mark from the bleib.dev closer throughout the product. Draw it in `--ink`, black in light mode and light ink in dark mode, on the surrounding surface without a tile, square or circle. Scale its width to the adjacent text and preserve its proportions. Keep the solid shape for the browser action and store icons (16–128 px).

## Components

| Apple pattern | Prefer | Avoid |
| --- | --- | --- |
| QuickType suggestions, AutoFill and attachments | Put the composer suggestion near the draft when it fits. Show only suggested details, one prominent action, and a removable, single-line About me chip. Keep Undo after completion. | Covering the composer when there’s usable space above it. |
| Control Center and menu-bar extras | Place status and labeled shortcuts in one material, with a leading symbol and trailing disclosure. | Multiple competing prominent pills. |
| Sidebar and compact navigation | Use a leading sidebar on wider windows, compact navigation on phones, clear selection and leading large titles. | Using the same heading size for page titles and content labels. |
| Inset grouped lists | Group related rows. Use separators, trailing accessories, switches for Boolean state and checkmarks for selected menu choices. | Putting a disclosure symbol on an immediate destructive action. |
| Segmented controls, search and menus | Keep filter choices as accessible radios. Use local search for the displayed memories and a checkmarked menu for language choices in Settings. | Hiding the selected value or requiring the pointer. |
| Prominent, glass, bordered and plain buttons | Use one tinted primary action, bordered or filled secondary choices and plain dismiss actions. Continue fills the setup column. | Using larger size alone to establish priority among competing choices. |
| Sheets and action sheets | Use named dialogs for focused editing and explicit confirmations. Keep Escape and a visible dismissal. Use disclosures for secondary information people can inspect in place. | Nesting dialogs for incidental choices. |
| Alerts | Use a short, descriptive title, purpose, preferred action, hairlines and a red destructive label. Put the preferred action first in a vertical stack. Keep the exact share preview and delete confirmation. | Assigning a destructive default or removing a required proof. |
| Widgets, progress and empty states | Lead with the weekly count. Give the current step a clear heading and use a finished label and tick. Explain an empty list in one sentence. | Guessing a percentage or using an icon as the only status. |
| Onboarding and recovery | Lead with the mark, useful feature rows and Continue. Use separate steps for the vault proof, encrypted backup, recovery kit and confirmation. Explain where to store each file. | Bundling a recovery kit with the encrypted backup. |

[Materials](https://developer.apple.com/design/human-interface-guidelines/materials), [Color](https://developer.apple.com/design/human-interface-guidelines/color), [Buttons](https://developer.apple.com/design/human-interface-guidelines/buttons), [Lists and tables](https://developer.apple.com/design/human-interface-guidelines/lists-and-tables), [Sidebars](https://developer.apple.com/design/human-interface-guidelines/sidebars), [Sheets](https://developer.apple.com/design/human-interface-guidelines/sheets), [Action sheets](https://developer.apple.com/design/human-interface-guidelines/action-sheets), [Alerts](https://developer.apple.com/design/human-interface-guidelines/alerts).

[Toggles](https://developer.apple.com/design/human-interface-guidelines/toggles), [Segmented controls](https://developer.apple.com/design/human-interface-guidelines/segmented-controls), [Pickers](https://developer.apple.com/design/human-interface-guidelines/pickers), [Menus](https://developer.apple.com/design/human-interface-guidelines/menus), [Search fields](https://developer.apple.com/design/human-interface-guidelines/search-fields), [Notifications](https://developer.apple.com/design/human-interface-guidelines/notifications), [Progress indicators](https://developer.apple.com/design/human-interface-guidelines/progress-indicators), [Widgets](https://developer.apple.com/design/human-interface-guidelines/widgets), [Onboarding](https://developer.apple.com/design/human-interface-guidelines/onboarding), [Privacy](https://developer.apple.com/design/human-interface-guidelines/privacy).

## Dated references

- WWDC25, June 9, 2025. The new design brings adaptive glass to controls and navigation, concentric shapes, semantic system colors and stronger leading-aligned type in onboarding and alerts. [WWDC25 macOS guide](https://developer.apple.com/news/?id=uf3qdaoe), [Meet Liquid Glass](https://developer.apple.com/videos/play/wwdc2025/219/), [Get to know the new design system](https://developer.apple.com/videos/play/wwdc2025/356/).
- WWDC26, June 8, 2026. Apple improved foreground readability, diffusion and edge definition across Liquid Glass, extended accessibility settings and brought sidebars to the window edges on Mac and iPad. [Platforms State of the Union](https://developer.apple.com/videos/play/wwdc2026/102/), [WWDC26 design guide](https://developer.apple.com/wwdc26/guides/design/).
- September 16, 2026. Apple’s Account recovery flow separates saving recovery material from confirming it. The iOS 27 guide describes collecting platform proof to create a passkey, and configuring a recovery method before enabling Advanced Data Protection. [Account recovery key](https://support.apple.com/en-gb/109345), [Advanced Data Protection](https://support.apple.com/guide/iphone/use-advanced-data-protection-iph584ea27f5/27/ios/27), [Passkeys on iOS 27](https://support.apple.com/guide/iphone/use-passkeys-to-sign-in-to-websites-and-apps-iphf538ea8d0/27/ios/27).

CSS approximates the material using blur, tint and a thin edge. Browsers supply file selection, download and system authentication. The vault uses a passphrase for first setup. Chrome offers the existing optional passkey enrollment in Settings. Firefox uses the passphrase. The iOS-size components and shorter narrow-width navigation share one responsive browser renderer.
