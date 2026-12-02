# bleib design tokens

Generated from [design.css](../../extension/src/ui/design.css). Run `npm --prefix extension run design:tokens` after changing it.
Additional values are appearance and accessibility overrides in stylesheet order.

| Token | Values |
| --- | --- |
| `--font-ui` | `-apple-system, BlinkMacSystemFont, "bleib Inter", system-ui, sans-serif` |
| `--font-mono` | `ui-monospace, monospace` |
| `--weight-regular` | `400` |
| `--weight-medium` | `500` |
| `--weight-semibold` | `600` |
| `--weight-bold` | `700` |
| `--type-large-title` | `var(--weight-bold) 1.625rem/1.2307693 var(--font-ui)` |
| `--type-title` | `var(--weight-bold) 1.375rem/1.1818182 var(--font-ui)` |
| `--type-title-2` | `var(--weight-bold) 1.0625rem/1.294118 var(--font-ui)` |
| `--type-title-3` | `var(--weight-semibold) .9375rem/1.3333334 var(--font-ui)` |
| `--type-instructions` | `var(--weight-regular) .9375rem/1.3333334 var(--font-ui)` |
| `--type-body` | `var(--weight-regular) .8125rem/1.2307693 var(--font-ui)` |
| `--type-headline` | `var(--weight-semibold) .8125rem/1.2307693 var(--font-ui)` |
| `--type-callout` | `var(--type-body)` |
| `--type-subhead` | `var(--type-body)` |
| `--type-display-number` | `var(--type-large-title)` |
| `--type-hero-number` | `var(--weight-bold) 3.5rem/1.0714286 var(--font-ui)`, `var(--weight-bold) 2.5rem/1.1 var(--font-ui)` |
| `--type-footnote` | `var(--weight-regular) .75rem/1.25 var(--font-ui)` |
| `--type-section-label` | `var(--weight-semibold) .75rem/1.25 var(--font-ui)` |
| `--type-site-body` | `var(--weight-regular) 17px/22px var(--font-ui)` |
| `--type-site-foot` | `var(--weight-regular) 13px/18px var(--font-ui)` |
| `--type-button` | `var(--weight-medium) .875rem/1.4285715 var(--font-ui)` |
| `--type-control` | `var(--weight-medium) .8125rem/1.2307693 var(--font-ui)` |
| `--type-control-small` | `var(--weight-medium) .75rem/1.3333334 var(--font-ui)` |
| `--type-code` | `var(--weight-regular) .8125rem/1.2307693 var(--font-mono)` |
| `--track-large-title` | `.008em` |
| `--track-title` | `-.012em` |
| `--track-title-2` | `-.026em` |
| `--track-title-3` | `var(--track-instructions)` |
| `--track-instructions` | `-.016em` |
| `--track-body` | `-.006em` |
| `--track-headline` | `var(--track-body)` |
| `--track-callout` | `var(--track-body)` |
| `--track-subhead` | `var(--track-body)` |
| `--track-display-number` | `var(--track-large-title)` |
| `--track-hero-number` | `-.024em` |
| `--track-footnote` | `0` |
| `--track-section-label` | `var(--track-footnote)` |
| `--track-site-body` | `-.025em` |
| `--track-site-foot` | `-.006em` |
| `--track-button` | `-.01em` |
| `--track-control` | `var(--track-body)` |
| `--space-1` | `.25rem` |
| `--space-2` | `.5rem` |
| `--space-3` | `.75rem` |
| `--space-4` | `1rem` |
| `--space-5` | `1.25rem` |
| `--space-6` | `1.5rem` |
| `--space-8` | `2rem` |
| `--space-10` | `2.5rem` |
| `--space-16` | `4rem` |
| `--space-12` | `3rem` |
| `--target` | `2rem` |
| `--target-large` | `2.75rem` |
| `--target-capsule` | `2.25rem` |
| `--target-accessory` | `1.5rem` |
| `--control-height` | `var(--target)` |
| `--control-inline-inset` | `var(--space-3)` |
| `--control-small-inset` | `.625rem` |
| `--radius-control` | `.5rem` |
| `--radius-group` | `.75rem` |
| `--radius-panel` | `1rem` |
| `--radius-window` | `1.25rem` |
| `--radius-sheet-body` | `calc(var(--radius-panel) - var(--rule))` |
| `--radius-segment` | `calc(var(--radius-control) - var(--space-1))` |
| `--radius-menu-item` | `calc(var(--radius-group) - var(--menu-inset))` |
| `--capsule` | `999px` |
| `--rule` | `1px` |
| `--guide-block` | `0px` |
| `--guide-inline` | `0px` |
| `--focus-width` | `2px` |
| `--focus-ring-width` | `.09375rem` |
| `--focus-ring-offset` | `var(--rule)` |
| `--focus-row-inset` | `var(--space-1)` |
| `--readable` | `43rem` |
| `--form-width` | `48rem` |
| `--settings-width` | `var(--memory-detail-width)` |
| `--search-width` | `30rem` |
| `--sheet-width` | `32rem` |
| `--reveal-width` | `39rem` |
| `--floating-width` | `23rem` |
| `--composer-search-width` | `20rem` |
| `--composer-search-height` | `16rem` |
| `--popup-width` | `21.5rem` |
| `--popup-max-height` | `35rem` |
| `--window-width` | `78rem` |
| `--nav-width` | `13rem` |
| `--alert-width` | `25rem` |
| `--alert-compact-width` | `16.25rem` |
| `--alert-glyph` | `var(--space-8)` |
| `--reveal-mark` | `var(--space-5)` |
| `--scroll-edge` | `var(--space-6)` |
| `--scroll-edge-top` | `0%` |
| `--reveal-figure-gap` | `var(--space-2)`, `var(--space-1)` |
| `--reveal-statement-gap` | `var(--space-4)`, `var(--space-3)` |
| `--reveal-list-gap` | `var(--space-2)`, `0px` |
| `--scroll-edge-bottom` | `0%` |
| `--proof-width` | `28rem` |
| `--setup-height` | `31rem` |
| `--setup-footer-primary` | `13rem` |
| `--setup-mark` | `calc(var(--space-16) * 80 / 90)` |
| `--setup-content-gap` | `var(--section-gap)` |
| `--menu-width` | `9rem` |
| `--app-icon` | `4.5rem` |
| `--row-height` | `3rem` |
| `--row-height-single` | `2.5rem` |
| `--toolbar-height` | `3.5rem` |
| `--window-gutter` | `var(--space-8)` |
| `--z-toolbar` | `2` |
| `--memory-list-width` | `22rem` |
| `--memory-row-height` | `var(--row-height-single)` |
| `--memory-search-height` | `var(--control-height)` |
| `--memory-detail-width` | `42rem` |
| `--split-compact` | `0`, `1` |
| `--search-glyph` | `var(--owner-glyph)` |
| `--form-popup-height` | `var(--control-height)` |
| `--form-popup-inset` | `var(--space-2)` |
| `--checkbox-glyph` | `var(--space-4)` |
| `--memory-pill-gap` | `.3125rem` |
| `--memory-pill-max` | `12rem` |
| `--pill-detail-width` | `20rem` |
| `--pill-detail-max-height` | `15rem` |
| `--pill-preview-delay` | `200ms` |
| `--pill-preview-leave` | `120ms` |
| `--memory-pill-inline-end` | `.625rem` |
| `--memory-pill-icon` | `var(--button-icon-size)` |
| `--memory-toolbar-icon-target` | `var(--control-height)` |
| `--sidebar-indent` | `var(--space-4)` |
| `--owner-glyph` | `1.125rem` |
| `--row-inset` | `var(--space-4)` |
| `--row-gap` | `var(--space-3)` |
| `--row-text-inset` | `calc(var(--row-inset) + var(--owner-glyph) + var(--row-gap))` |
| `--compact-glyph` | `.875rem` |
| `--removable-inset` | `calc(var(--target-accessory) + var(--space-1))` |
| `--field-inset` | `var(--space-3)` |
| `--field-block-inset` | `var(--space-1)` |
| `--text-view-block-inset` | `calc((var(--target) - 1lh) / 2 - var(--rule))` |
| `--paste-field-line` | `1.25rem` |
| `--paste-field-height` | `calc(6 * var(--paste-field-line) + 2 * var(--space-2))` |
| `--symbol-size` | `1em`, `var(--tip-glyph)`, `var(--setup-mark)` |
| `--one-line` | `1lh` |
| `--disclosure-open-angle` | `135deg` |
| `--disclosure-angle` | `45deg` |
| `--reading-length` | `67ch` |
| `--identity-pill-max` | `45%` |
| `--settings-control-max` | `60%` |
| `--dialog-max-height` | `90dvh` |
| `--window-gutter-responsive` | `4vw` |
| `--divider-inset` | `.625rem` |
| `--action-gap` | `var(--space-2)` |
| `--import-privacy-before` | `var(--space-4)` |
| `--import-privacy-after` | `var(--space-5)` |
| `--import-tile-logo` | `2rem` |
| `--import-tile-badge` | `1.25rem` |
| `--section-gap` | `var(--space-4)` |
| `--panel-inset` | `var(--space-6)` |
| `--menu-inset` | `.375rem` |
| `--menu-trigger-width` | `var(--menu-width)` |
| `--menu-check-column` | `0` |
| `--menu-item-inset` | `var(--space-2)` |
| `--menu-item-height` | `var(--target-accessory)` |
| `--switch-mini-width` | `36px` |
| `--switch-mini-height` | `16px` |
| `--switch-mini-thumb` | `12px` |
| `--switch-regular-width` | `48px` |
| `--switch-regular-height` | `22px` |
| `--switch-regular-thumb` | `18px` |
| `--switch-width` | `var(--switch-mini-width)`, `var(--switch-regular-width)` |
| `--switch-height` | `var(--switch-mini-height)`, `var(--switch-regular-height)` |
| `--switch-thumb` | `var(--switch-mini-thumb)`, `var(--switch-regular-thumb)` |
| `--switch-knob` | `var(--switch-thumb)` |
| `--switch-pad` | `2px` |
| `--switch-travel` | `calc(var(--switch-width) - var(--switch-thumb) - 2 * var(--switch-pad))` |
| `--switch-checked-fill` | `var(--system-green)`, `var(--notice-ink)` |
| `--switch-checked-knob` | `var(--switch-knob-color)` |
| `--switch-edge` | `rgb(0 0 0 / .12)`, `rgb(255 255 255 / .16)` |
| `--switch-knob-color` | `#fff` |
| `--switch-shadow` | `0 3px 8px rgb(0 0 0 / .15), 0 1px 1px rgb(0 0 0 / .16)` |
| `--switch-time` | `700ms` |
| `--switch-pressed-scale` | `.92` |
| `--chat-window-width` | `38rem` |
| `--radius-chat-window` | `var(--radius-window)` |
| `--chat-window-shadow` | `0 30px 80px -30px rgb(10 10 10 / .32), 0 2px 6px rgb(10 10 10 / .06)`, `none` |
| `--chat-zoom-start` | `.96` |
| `--radius-chat-bubble` | `18px` |
| `--chat-bubble-width` | `80%` |
| `--composer-radius` | `1.375rem` |
| `--radius-composer` | `var(--composer-radius)` |
| `--radius-round` | `50%` |
| `--composer-gap` | `.625rem` |
| `--composer-send-size` | `1.75rem` |
| `--composer-send` | `var(--composer-send-size)` |
| `--composer-icon` | `18px` |
| `--composer-draft-max` | `9rem` |
| `--composer-backdrop` | `blur(8px)`, `none` |
| `--composer-fade` | `400ms` |
| `--composer-focus` | `color-mix(in srgb, var(--focus) 40%, transparent)` |
| `--radius-chat-card` | `14px` |
| `--chat-facts-gap` | `6px` |
| `--bleib-card-gap` | `var(--space-2)` |
| `--bleib-card-inset` | `var(--divider-inset)` |
| `--bleib-card-leading` | `var(--space-3)` |
| `--bleib-card-radius` | `var(--button-icon-size)` |
| `--bleib-card-tile` | `var(--notice-tile)`, `var(--notice-header-tile)` |
| `--bleib-card-tile-radius` | `var(--notice-tile-radius)`, `var(--notice-header-tile-radius)` |
| `--bleib-card-mark` | `var(--space-3)`, `var(--notice-header-mark)` |
| `--bleib-card-remove-gap` | `var(--rule)` |
| `--tick-lag` | `120ms` |
| `--chat-sheet-motion` | `280ms` |
| `--notification-time` | `8000ms` |
| `--notification-tip-time` | `10000ms` |
| `--chat-ask-height` | `var(--space-10)` |
| `--chat-ask-button-height` | `var(--target-accessory)` |
| `--chat-ask-mark` | `var(--space-4)` |
| `--chat-ask-radius` | `var(--radius-group)` |
| `--chat-ask-inset` | `calc((var(--chat-ask-height) - var(--chat-ask-button-height)) / 2)` |
| `--chat-ask-close-inset` | `calc((var(--chat-ask-height) - var(--notice-x)) / 2)` |
| `--chat-ask-gap` | `var(--space-1)` |
| `--chat-anchor-gap` | `var(--space-2)` |
| `--chat-tell-inset` | `var(--space-3)` |
| `--tour-card-inset` | `4.5rem` |
| `--window-tell-inset` | `var(--space-3)` |
| `--window-tell-narrow-inset` | `var(--space-2)` |
| `--tell-fill` | `var(--bleib)` |
| `--tell-ink` | `var(--brand-ink)` |
| `--hover-ink-mix` | `6%` |
| `--tell-fill-hover` | `color-mix(in srgb, var(--tell-fill), var(--tell-ink) var(--hover-ink-mix))` |
| `--notice-ink` | `#0a0a0a` |
| `--notice-title` | `rgb(10 10 10 / .72)` |
| `--notice-secondary` | `var(--notice-title)` |
| `--notice-symbol` | `rgb(10 10 10 / .62)` |
| `--notice-symbol-size` | `14px` |
| `--notice-tile` | `22px` |
| `--notice-tile-radius` | `6px` |
| `--notice-header-tile` | `36px` |
| `--notice-header-tile-radius` | `9px` |
| `--notice-header-mark` | `18px` |
| `--notice-header-primary-inline` | `10px` |
| `--notice-pill` | `rgb(255 255 255 / .85)` |
| `--notice-pill-block` | `4px` |
| `--notice-pill-start` | `8px` |
| `--notice-pill-end` | `10px` |
| `--notice-pill-end-removable` | `4px` |
| `--notice-control` | `rgb(10 10 10 / .08)` |
| `--notice-x` | `18px` |
| `--notice-x-glyph` | `12px` |
| `--notice-x-fill` | `rgb(10 10 10 / .14)` |
| `--notice-x-hover` | `rgb(10 10 10 / .20)` |
| `--notice-x-active` | `rgb(10 10 10 / .26)` |
| `--notice-x-ink` | `rgb(10 10 10 / .85)` |
| `--notice-x-target` | `28px` |
| `--notice-primary-block` | `3px` |
| `--notice-primary-inline` | `12px` |
| `--notice-action` | `var(--notice-ink)` |
| `--notice-hairline` | `rgb(10 10 10 / .14)` |
| `--tip-inset` | `var(--space-3)` |
| `--tip-glyph` | `var(--space-4)` |
| `--tip-title-line` | `var(--space-4)` |
| `--notice-edit-max` | `20rem` |
| `--private-fill` | `#0a0a0a` |
| `--private-ink` | `#f6e79a` |
| `--private-secondary` | `rgb(246 231 154 / .72)` |
| `--private-words` | `rgb(246 231 154 / .82)` |
| `--private-pill` | `#2c2c2e` |
| `--private-x-fill` | `rgb(255 255 255 / .14)` |
| `--private-x-hover` | `rgb(255 255 255 / .20)` |
| `--private-x-active` | `rgb(255 255 255 / .26)` |
| `--private-button` | `#ffffff` |
| `--private-button-ink` | `#0a0a0a` |
| `--private-button-hover` | `#ebebeb` |
| `--private-tile` | `var(--notice-header-tile)` |
| `--private-tile-radius` | `var(--notice-header-tile-radius)` |
| `--private-mark` | `var(--notice-header-mark)` |
| `--private-inset` | `10px` |
| `--private-leading` | `12px` |
| `--private-gap` | `8px` |
| `--private-pill-gap` | `5px` |
| `--private-arrive` | `translateY(-14px)` |
| `--private-ease` | `cubic-bezier(0.45, 0, 0.25, 1)` |
| `--private-motion` | `360ms` |
| `--typeahead-time` | `500ms` |
| `--progress-diameter` | `var(--space-4)` |
| `--progress-period` | `800ms` |
| `--busy-delay` | `200ms` |
| `--comparison-column` | `calc(var(--sheet-width) / 2)` |
| `--full-turn` | `1turn` |
| `--composer-bottom` | `0px` |
| `--composer-width` | `100vw` |
| `--composer-inline` | `auto` |
| `--ask-height` | `0px` |
| `--held-height` | `0px` |
| `--anchor-block` | `auto` |
| `--anchor-inline` | `auto` |
| `--tip-arrow` | `50%` |
| `--tip-arrow-angle` | `45deg` |
| `--chevron-size` | `.45rem` |
| `--chevron-optical-inset` | `calc(var(--button-icon-size) / 4)` |
| `--pop-up-chevron-inset` | `calc(var(--button-icon-size) * 7.5 / 24)` |
| `--pop-up-chevron-image` | `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%230a0a0a' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M7.5 9 12 4.5 16.5 9M7.5 15 12 19.5 16.5 15'/%3E%3C/svg%3E")`, `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%23f5f1e6' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M7.5 9 12 4.5 16.5 9M7.5 15 12 19.5 16.5 15'/%3E%3C/svg%3E")` |
| `--dimmed-opacity` | `.64` |
| `--button-radius` | `var(--capsule)` |
| `--button-height` | `var(--target-capsule)` |
| `--button-block-inset` | `var(--space-2)` |
| `--button-inline-inset` | `var(--space-5)` |
| `--button-gap` | `var(--space-2)` |
| `--button-icon-size` | `var(--compact-glyph)` |
| `--button-icon-stroke` | `2px` |
| `--button-font-features` | `"ss01", "cv11"` |
| `--button-icon-align` | `calc(.5ex + .04em - var(--button-icon-size) / 2)`, `calc((1cap + 1ex) / 4 - var(--button-icon-size) / 2)` |
| `--button-plain-hover` | `color-mix(in srgb, var(--ink) 7%, transparent)`, `var(--notice-control)` |
| `--button-primary-mix` | `84%` |
| `--button-primary-lift` | `#fff` |
| `--button-primary-hover` | `color-mix(in srgb, var(--btn) var(--button-primary-mix), var(--button-primary-lift))`, `color-mix(in srgb, var(--notice-ink) var(--button-primary-mix), var(--button-primary-lift))` |
| `--button-secondary-hover` | `color-mix(in srgb, var(--btn2), var(--btn2-ink) 7%)` |
| `--button-colour-time` | `200ms` |
| `--button-opacity-time` | `100ms` |
| `--button-pressed-opacity` | `.8` |
| `--button-material` | `blur(12px)`, `none` |
| `--z-menu` | `1` |
| `--z-provider` | `2147483647` |
| `--ease` | `cubic-bezier(.2, .8, .2, 1)` |
| `--shake-distance` | `var(--space-2)` |
| `--shake-time` | `320ms` |
| `--spring` | `cubic-bezier(.34, 1.56, .64, 1)` |
| `--fade` | `220ms` |
| `--press` | `120ms` |
| `--glass-filter` | `blur(22px) saturate(1.25)`, `none` |
| `--page` | `#f6e79a`, `#0a0a0a` |
| `--tray` | `#efdc7e`, `#121212` |
| `--card` | `#ffffff`, `#181818` |
| `--cell` | `#ffffff`, `#1c1c1e`, `var(--notice-pill)` |
| `--ink` | `#0a0a0a`, `#f5f1e6`, `var(--notice-ink)`, `var(--window-ink)` |
| `--ink-rgb` | `10 10 10`, `245 241 230` |
| `--muted` | `rgb(var(--ink-rgb) / 0.68)` |
| `--on-card-muted` | `rgb(10 10 10 / 0.6)`, `rgb(245 241 230 / 0.66)`, `var(--window-on-card-muted)` |
| `--label` | `#000000`, `#ffffff` |
| `--label-2` | `rgb(60 60 67 / 0.6)`, `rgb(235 235 245 / 0.6)`, `var(--notice-symbol)` |
| `--label-3` | `rgb(60 60 67 / 0.3)`, `rgb(235 235 245 / 0.3)` |
| `--hairline` | `rgb(60 60 67 / 0.16)`, `rgb(84 84 88 / 0.45)` |
| `--fill-rgb` | `118 118 128` |
| `--fill-weight` | `12%`, `24%` |
| `--fill` | `rgb(var(--fill-rgb) / var(--fill-weight))`, `var(--window-fill)` |
| `--fill-hover-weight` | `16%`, `32%` |
| `--fill-hover` | `rgb(var(--fill-rgb) / var(--fill-hover-weight))` |
| `--fill-pressed-weight` | `20%`, `36%` |
| `--fill-pressed` | `rgb(var(--fill-rgb) / var(--fill-pressed-weight))` |
| `--bleib-card-fill` | `var(--tell-fill)` |
| `--system-green` | `#34c759`, `#30d158` |
| `--ok` | `var(--system-green)` |
| `--check-ok` | `#248a3d`, `#30d158` |
| `--caution` | `#c93400`, `#ff9f0a` |
| `--btn` | `#0a0a0a`, `#f6e79a`, `var(--notice-ink)` |
| `--btn-ink` | `#ffffff`, `#0a0a0a` |
| `--btn2` | `rgb(0 0 0 / .06)`, `rgb(255 255 255 / .12)`, `var(--cell)` |
| `--btn2-ink` | `#0a0a0a`, `#f5f1e6` |
| `--selection-fill` | `var(--bleib)`, `var(--window-selection-fill)` |
| `--selection-ink` | `var(--brand-ink)` |
| `--selection-fill-hover` | `color-mix(in srgb, var(--selection-fill), var(--selection-ink) var(--hover-ink-mix))` |
| `--selection-fill-pressed` | `color-mix(in srgb, var(--selection-fill), var(--selection-ink) calc(2 * var(--hover-ink-mix)))` |
| `--sidebar-glyph` | `#806600`, `var(--bleib)` |
| `--focus` | `#0a0a0a`, `#f6e79a`, `var(--notice-ink)` |
| `--bleib` | `#f6e79a` |
| `--brand-ink` | `#0a0a0a` |
| `--brand-color` | `var(--brand-ink)`, `var(--bleib)`, `var(--window-brand-color)` |
| `--brand-lockup-height` | `var(--space-6)` |
| `--brand-lockup-width` | `calc(var(--space-16) + var(--space-3))` |
| `--control` | `var(--fill)` |
| `--line` | `var(--hairline)`, `var(--owner-border)` |
| `--owner-border` | `var(--on-card-muted)` |
| `--owner-sidebar` | `color-mix(in srgb, var(--cell) 94%, var(--ink))` |
| `--owner-group` | `color-mix(in srgb, var(--cell) 95%, var(--ink))` |
| `--danger` | `#b21b28`, `#ff9b9e` |
| `--glass` | `color-mix(in srgb, var(--cell) 96%, transparent)`, `var(--cell)` |
| `--glass-edge` | `var(--hairline)`, `var(--owner-border)` |
| `--backdrop` | `rgb(0 0 0 / .38)`, `rgb(0 0 0 / .57)` |
| `--shadow` | `0 8px 32px rgb(10 10 10 / .15)`, `0 8px 32px rgb(0 0 0 / .4)` |
| `--control-shadow` | `0 .5px 1px rgb(10 10 10 / .14)`, `0 .5px 1px rgb(0 0 0 / .4)` |
| `--window-ink` | `var(--ink)` |
| `--window-label` | `var(--label)` |
| `--window-label-2` | `var(--label-2)` |
| `--window-muted` | `var(--muted)` |
| `--window-fill` | `var(--fill)` |
| `--window-cell` | `var(--cell)` |
| `--window-line` | `var(--line)` |
| `--window-hairline` | `var(--hairline)` |
| `--window-selection-fill` | `var(--selection-fill)` |
| `--window-selection-ink` | `var(--selection-ink)` |
| `--window-focus` | `var(--focus)` |
| `--window-brand-color` | `var(--brand-color)` |
| `--window-btn2` | `var(--btn2)` |
| `--window-btn2-ink` | `var(--btn2-ink)` |
| `--window-on-card-muted` | `var(--on-card-muted)` |
