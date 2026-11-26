# Owner window frame

## Apple original

Use macOS 27 Finder in column/list browsing and the Passwords main window. The sidebar changes collection, the middle list changes the selected record, and the inspection area changes while navigation stays put. Golden Gate returns the sidebar to the window edge and unifies the toolbar at the scroll edge. Use that documented structure with bleib's own symbols, typography stack and window treatment. [Apple Support · Finder views](https://support.apple.com/en-hk/guide/mac-help/mchldaafb302/27/mac/27) · [Apple Support · Passwords](https://support.apple.com/guide/passwords/the-passwords-app-mchl901b1b95/mac) · [HIG · Windows](https://developer.apple.com/design/human-interface-guidelines/windows) · [HIG · Sidebars](https://developer.apple.com/design/human-interface-guidelines/sidebars) · [HIG · Toolbars](https://developer.apple.com/design/human-interface-guidelines/toolbars) · [WWDC26, 23:25](https://developer.apple.com/videos/play/wwdc2026/102/?time=1405)

## Anatomy

| From top and leading | Control, alignment and measure |
| --- | --- |
| Window | Chrome content fills 100dvh. Use `ownerFrame` in `ui/layout.ts`. Use `--card` for content and `--owner-sidebar` for the rail. In an inset bleib window, use the approved site `Window.astro` shell treatment, `--radius-window` 20, `--cell` and `--shadow`. Browser chrome owns tabs and traffic lights in a browser tab. |
| Sidebar | Full-height, flush to the leading and top edges. `--nav-width` 208, `--space-3` 12 horizontal, 1 px `--rule` trailing separator. Start the four destinations after the shared 56 px top band. Your bleib, Review, Activity, Settings, then Lock at the bottom inset 12. Shared nav row, minimum `--row-height-single` 40, `--radius-control` 8, 18 px glyph, 12 gap, title 13/16 600. Selection uses `--selection-fill` and `--selection-ink`; counts appear trailing in `--type-footnote` only where actionable. Lock has an 18 px glyph and the same alignment. |
| Toolbar | **New: add to library** a unified owner toolbar composed from `detailHeading`, `searchField`, buttons and `menuButton`. Sticky, `--toolbar-height` 56, `--window-gutter` 32 leading/trailing, `--action-gap` 8. Start with a 32×32 Back control where there is a previous pane, then the sole title at `--type-title-2` (17/22 700). Align the title to the content leading edge on overview routes. For Your bleib at desktop, put the sole view title in the sidebar’s top band, then give the two content segments to their tools. On compact, the first toolbar line holds destinations and title and the list’s control strip below uses the same 56 px height. Trailing order is view controls, search if applicable, one primary if applicable. Keep list and detail commands in their respective toolbar segments. On scroll add a 1 px `--line` rule to the shared bottom edge. |
| Panes | After the sidebar, cap the working span at `--owner-pane-width` 1024 where helpful; allow reading surfaces to fill wider windows independently. Your bleib has a `--memory-list-width` 352 middle column and a flexible detail, separated by a 1 px rule. Detail text max `--memory-detail-width` 672. Settings and reading panes start 24 below the toolbar, at the 32 px inset. Use independent vertical scrolling per active pane. |
| Compact | Below 960 (`60em`), show one library pane at a time and put Back in the detail toolbar. Below 720 (`45em`), expose the same four destinations and Lock in an owner-toolbar navigation menu with one 44 px hit target, common leading title and no second navigation strip. At 360 use 16 px content gutters and a 12 px menu gutter. |

## Actions and states

No frame-wide primary. The current surface supplies it. Routes are links when they have a URL, with `aria-current="page"`; Lock is a button. Tab goes through navigation, leading toolbar and trailing actions, list, then details. Return activates the focused route or control. Escape closes the active overlay first, then goes back from a compact detail where valid. Browser shortcuts stay browser-owned when Chrome reserves them. Use Back for actual route history, and restore focus to the row that opened a detail.

First load keeps one frame and a pane-local “Opening your bleib…” status. An empty destination retains the toolbar and its real action. A route failure shows “This didn’t open. Try again.” in that pane with Retry. Successful navigation uses the selected sidebar item and updated heading as feedback. Lock clears private regions and overlays immediately and replaces the frame with the unlock screen. Let long labels grow to two lines before opening a compact route menu.

## What bleib does

Restore the last local, valid section and scroll position for the same unlocked session, including the selected record if it still exists. Deep links take precedence. Resize keeps that selection. If a load finishes after Lock or navigation, discard the late response before it changes UI.

## Delta to today

The real-Chrome owner capture places the four destinations directly at the top and has a toolbar inside the memory column only. Settings starts its Back/title inside the content flow. In `owner.ts` and `ui/layout.ts`, lift that route chrome into the common 56 px band, align all sidebar rows under it and keep Lock at the foot. Move the title and leading Back out of each pane body. In `design.css`, replace the narrow multi-button nav strip with the compact route menu and keep one active scroll container per pane. Bring the approved site's 20 px shell only to inset windows. [Chrome owner](</home/roux/.cache/bleib-codex-tmp/apple-review/au-captures/chrome/en-US-light-owner-1440.png>) · [Chrome Settings](</home/roux/.cache/bleib-codex-tmp/apple-review/au-captures/chrome/en-US-light-settings-overview-1440.png>)
