# Cross-surface UI rules

Use the macOS 27 Golden Gate patterns in these blueprints with bleib’s site components and `design.css` palette. Values are CSS px at a 16 px root. [macOS 27 release notes](https://support.apple.com/en-us/127257) · [WWDC26, Mac design changes](https://developer.apple.com/videos/play/wwdc2026/102/?time=1405) · [Apple HIG](https://developer.apple.com/design/human-interface-guidelines/)

1. **Window.** Join the 56 px toolbar to the 208 px sidebar. Lead with navigation and one title. Trail with view controls and search. Keep reading surfaces opaque, and give floating material an opaque fallback. Chrome and the OS supply outer frame controls.
2. **Actions.** Use at most one approved primary capsule per view, at the Mac large control size (`--button-height` 36 px, 14/20 label), trailing in a toolbar or footer. 44 px (`--target-large`) is only for a touch-size row such as the toolbar popup's promoted row. Lead with Cancel or Back. Stack in DOM order on narrow screens. Put row-specific Settings commands in the row and rare actions in More.
2a. **Case.** English buttons, menu items, toolbar labels and window or sheet titles are title-style (“Allow Once”, “Merge 2 Duplicates…”, “Backup and Recovery”); body, tips, alerts and notifications stay sentence case; bleib stays lowercase; German is unchanged. `test/title-case.mjs` checks it in the gallery, the geometry gate and the chat moments.
3. **Rows.** Align glyphs, leading labels, secondary lines and trailing values or accessories. Use 40/48 px minimum for one/two lines. Grow with copy and zoom. Use 13/16 body and semibold row titles, 12/15 metadata, 17/22 pane titles and 22/26 sheet titles.
3a. **Corners.** Keep bleib's radii, but nest them concentrically: a rounded child set in from a rounded parent takes the parent's radius less the inset (menus 12 − 6, segments 8 − 4, a sheet's body 16 − 1, the receipt panel takes its card's 14). Capsules and circles keep their shape. The geometry gate fails a drawn corner that is not concentric within 1 px when the inset is even and at most 12 px.
4. **Overlays.** Use menus for choices, anchored popovers for context, sheets for window-scoped tasks and alerts for consequential decisions. Use `dialog.showModal()` and guarded `cancel`. Keep the footer visible and restore focus on close. Chat overlays leave the editor and Send clear. Browser or OS controls handle access and files.
5. **Keys.** Tab follows reading order, arrows move within groups, Return activates focus or a safe form default, and Escape dismisses the innermost layer. Preserve native editing and IME. Give icon actions names and keyboard equivalents. Menus have checkmarks, type-ahead and focus return.
6. **Assistance.** Prefill locally and preselect reversible choices. Ask for private or uncertain saves and disclosures. Scope sharing to the AI, text and purpose, with receipt before disclosure. The person presses Send, grants access, changes provider Memory and confirms deletes.
7. **Feedback.** Keep geometry stable. Write errors where they happened and announce success once from a mounted polite status. Keep a real Undo available while valid. On lock clear private DOM, transient state and pending responses.
8. **Verification.** Reuse `extension/src/ui/`. Put new primitives in the library and gallery. Check EN/DE and light/dark at 360/1280/1440 px, 200% zoom, keyboard, screen reader, reduced motion and forced colors. Exercise the native Chrome popup and the provider fixtures.
9. **No dead ends** (founder, 27 Nov: “You click it and that's all it does? Why would we have that?”). Anything that names a place takes the person there in one click: a setting's row is a navigation row (`navigationRow`: current value, then the chevron) that opens its pane or sheet; a tip carries the action that opens what it mentions; a status line that names a place ends in the button that opens it (`statusPlace`, the background's `open-place` with the places in `bleib-places.ts`). Never a disclosure whose body only says where to go, and never “Change in Settings”. `test/unit.mjs` fails tip and status copy that gives directions, and `test/chrome-geometry.mjs` opens each place in real Chrome.

## Design file additions

Add these shared values to the existing scale and regenerate the token reference.

| Proposed token | Value and use |
| --- | --- |
| `--radius-window` | `1.25rem` (20 px), approved inset site window |
| `--type-section-label` | `var(--weight-semibold) .75rem/1.25 var(--font-ui)` (12/15, 600) |
| `--owner-pane-width` | `calc(var(--memory-list-width) + var(--memory-detail-width))` (1024 px at desktop) |
| `--composer-radius`, `--composer-send-size`, `--composer-gap` | `1.375rem`, `1.75rem`, `.625rem` (22, 28, 10 px), approved composer |
| `--switch-mini-width`, `--switch-mini-height`, `--switch-mini-thumb` | 36, 16, 12 px: macOS mini switch for a single grouped-form row (default `--switch-*`). |
| `--switch-regular-width`, `--switch-regular-height`, `--switch-regular-thumb` | 48, 22, 18 px: macOS regular switch for the one primary setting of a pane. Both keep the site look, `--switch-pad` 2 px and `--switch-checked-fill` as the site’s `--ok` (#34c759 light, #30d158 dark). Measurement in `apple-spec.md`. |
| `--busy-delay` | 200 ms visual progress threshold. |
