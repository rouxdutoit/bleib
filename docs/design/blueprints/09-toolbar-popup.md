# Toolbar popup

## Apple original

Use macOS 27 Passwords in the menu bar for a compact search-first window with a path to the full vault. Safari’s extensions UI is the model for showing access in the current site context and letting the actual browser ask. [Apple Support · Show Passwords in the menu bar](https://support.apple.com/guide/passwords/menu-bar-mchldd5eb88d/mac) · [Apple Support · Safari extensions](https://support.apple.com/en-ie/guide/safari/sfri32508/mac) · [HIG · Popovers](https://developer.apple.com/design/human-interface-guidelines/popovers) · [HIG · Search fields](https://developer.apple.com/design/human-interface-guidelines/search-fields)

## Anatomy

Chrome supplies screen position and outer bubble. Inside use `--popup-width` 344 px and `--popup-max-height` 560 px, viewport-clamped. One `--cell` surface with 12 px (group) corners if internally inset, edge rule, 16 px inset and 8 px between related lines. Top: bleib mark 18, 8 gap, “bleib” 13/16 600. Then state content below 12 px. Commands are menu rows, as in Passwords' menu-bar window and a Safari extension popover: the 32 px control height, one 18 px outlined symbol column on the 16 px content edge, 13/16 regular labels, and the menu's full-width highlight (selection fill and ink) inset `--menu-inset` 6 from the popover edge with `--radius-menu-item` corners, on hover and keyboard focus. Distinguish groups with a 1 px rule and 8 px on each side. The search is the toolbar's quiet fill capsule with no edge; its ring shows only when Tab reaches it, never for the focus it gets on open, a click or typing.

| State | Order and action |
| --- | --- |
| Unlocked | 36 px search with 18 px glyph and 32 px Clear. Local results appear directly beneath, title and quiet trailing “Copy”. Empty query gives one 12/15 secondary line for the week or pending Review under the search, then Open bleib (with the bleib mark glyph), Import Memories, Settings and Use bleib with an AI. No filled action unless a one-step decision is pending. Keep shortcut rows reachable below results with body scrolling. |
| Locked | Short state “Your bleib is locked.” 13/16. One 36 px Unlock or Open bleib capsule opening the owner route. Read-only Settings/access command only if it safely opens the relevant locked route. No search field, titles, statistics or import content. |
| Setup unfinished | “Finish setting up your bleib.” 13/16. One 36 px Set up bleib or Resume setup capsule, using the committed setup phase. Remove dead-end shortcuts to flows that require an initialized vault. |
| Site access | Use bleib with an AI reveals ChatGPT, Claude and Gemini as 40 px provider choice rows with status or selected check. When on a supported provider, preselect that provider. Then a 13/16 explanation “Let bleib check your {AI} drafts on this device.”, quiet Back and 44 px Allow access. Use a native per-site request. Already allowed offers Manage access. Denial keeps the current selection and repeats only if clicked. |
| Import waiting/arrived | At the bottom, 1 px divider then source icon and 12/15 status. Pending “Waiting for your {AI} export”; arrived “Your {AI} export is here.” with Add your export as the sole promoted action in unlocked state. Dismiss is quiet. |

Offer Protect your bleib after the first import, third memory or first private memory, whichever comes first. The action opens the sheet. Remind at most weekly in the popup until the kit and backup are both complete. Show at most one automatic protection tip per day across chat, wallet and popup. Dismiss removes it from the current view. [Apple TipKit](https://developer.apple.com/documentation/tipkit/)

## Keyboard and states

Autofocus search when unlocked unless the current popup intent is a provider choice or an import arrival. Tab order follows viewport order, arrows choose results or providers, Return in search copies the first current match only if query has settled, or the focused result if the person selected one. Escape closes a revealed subview or clears search first, then closes the native popup. Use a revision ID so fast typing and early Return do not copy an obsolete match. Cmd/Ctrl+F focuses search when the popup receives it. “Looking for memories…” only after the shared delay, “No matching memories.” below search, “Memory copied.” in the result area, and “Open your bleib to copy.” on a blocked clipboard write. On a lock event clear any pending decrypted results immediately. Wrap long localized labels and keep full accessible result names. Clipboard copy is explicit and has normal system clipboard behavior.

## What bleib does

Use the same local meaning search as the owner, rank results and avoid opening the full window for a simple Copy. Inspect initialization, permission and export status automatically. Preselect the current supported AI and ask only for that site. On permission success, update that row with “Access allowed” and link to Manage access, which supports future revocation.

## Delta to today

The real Chrome capture has a yellow surround, generic “Unlock your bleib and try again” even for unfinished setup, and a pill wrap in the permissions subview. In `panel.ts`, pass explicit setup/locked/unlocked phases to the renderer; move review count and weekly summary out of locked/setup states. In `site-access-view.ts`, use compact rows in a single-column subview, make the selected site and access state visible and restore focus after returning. In `design.css` keep the established 344 px native width (the local preview renders the popup at `--popup-width` by `--popup-max-height`) and remove the extra yellow surround from the popup surface. Keep permission regression coverage in the actual Chrome action popup. [Chrome ready](</home/roux/.cache/bleib-codex-tmp/apple-review/au-captures/chrome/en-US-light-popup-ready.png>) · [Chrome locked](</home/roux/.cache/bleib-codex-tmp/apple-review/au-captures/chrome/en-US-light-popup-locked.png>) · [Chrome setup](</home/roux/.cache/bleib-codex-tmp/apple-review/au-captures/chrome/en-US-light-popup-setup.png>) · [Chrome site access](</home/roux/.cache/bleib-codex-tmp/apple-review/au-captures/chrome/en-US-light-popup-site-permission.png>)
