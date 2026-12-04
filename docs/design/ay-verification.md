# Run AY

[Founder decision 8](blueprints/00-founder-decisions.md) places decisions above the editor and confirmations at the upper right of the page. The offline fixtures use the existing provider composer signatures in a centred column, a scrolling conversation, and a growing composer docked to the bottom. Public references are [ChatGPT](https://chatgpt.com/), [Claude](https://claude.ai/new), and [Gemini](https://gemini.google.com/app). Claude and Gemini exposed their signed-out pages during research.

## Placement

The composer frame supplies a rectangle to the shared UI library. The anchor proxy sits in bleib’s shadow tree, which gives Chrome a CSS anchor in the same tree as the card. Firefox and other engines can use the same rectangle through fixed insets. The gap is 8 px, with the leading edges aligned and the card width capped by the editor. Scroll and resize observations move the anchor without changing page layout. [Chrome CSS anchor positioning](https://developer.chrome.com/docs/css-ui/anchor-positioning-api)

Added, Saved, replacement confirmations and background events use the existing BleibCard in one upper-right slot. Saves within the visible interval append individual Undo pills to the same card. A six-second timer pauses while a card is hovered or focused. The native action badge shows a brief tick on the originating tab. The page can position a card relative to its viewport. The browser owns the toolbar icon’s location. The tests read the native tick via the Action API, and the board shows the page content. [Chrome action badge API](https://developer.chrome.com/docs/extensions/reference/api/action)

A receipt opens at the upper right after the person activates its link. The receipt lookup still checks the document and destination scope. Exact text is fetched only on expansion. Export-arrival feedback follows the existing watcher’s provider match and persisted arrival flag. The browser fixture sets the arrival flag after the watcher boundary to exercise presentation without contacting a provider.

## Task rules and existing slots

| Family | Slots used |
| --- | --- |
| Trips and travel bookings | `travel.seat` and `food.diet` for applicable trips, `travel.hotel_budget` for stays, and `location.home` for nearby departures. |
| Meals and recipes | `food.diet`, `food.allergy`, `food.cuisine`, and `food.servings`. |
| Job applications and interviews | `work.role`, `work.experience`, `work.stack`, and `location.home` for application materials. |
| Work email and messages | `work.writing_style` and `work.role` for a work audience. |
| Gifts | `money.budget`, `shopping.host_gift`, and the applicable `people.child`, `people.sibling`, `people.parent`, or `people.partner` slot. |
| Fitness and training | `activities.sport`, `health.injury`, and `activities.home_equipment` for at-home training. |
| Shopping and comparisons | `money.budget`, then the applicable `shopping.laptop`, `shopping.headphones`, `shopping.shoe_size`, or `shopping.fabric`. |
| Going out | `food.diet` for dining and `location.home` for nearby venues. |
| Learning | `education.course` and `format.language`. |
| Health questions | `health.condition`, with `health.medication` and `health.injury` when relevant. |

The 51-slot taxonomy stays intact. Existing slots cover only part of what a person might mean by skills, fitness goals, learning level, airport, product brand or dislikes. The rules use the closest relevant existing slots for these requests.

The rules recognise English and German requests and common forms such as “CV”, “5k”, “Kurztrip” and “Fligth”. Literal editing requests such as “copyedit exactly” or “übersetze … wortgetreu” stop suggestions. The exclusions also recognise “everything you need is below”, “no details added”, “using placeholders”, “alles Nötige steht unten”, “keine Angaben ergänzen”, and “mit Platzhaltern”. Explicit opt-outs also stop the model suggestions. Existing draft and privacy filters still apply.

Rule suggestions and picker suggestions are deduplicated by slot. Restricted, stale, ambiguous and unrelated existing facts stay behind the existing filters. Rule confidence orders the proposals. It cannot qualify a detail for automatic adding. A matching model score can independently qualify under the existing policy after consent. The receipt explains the task and the slots actually released using fixed labels. It keeps the existing origin checks, encrypted storage and receipt-before-release ordering.

**Current rule, 5 December 2026.** A rule or model match decides only relevance. Automatic adding first needs the person's Always Add choice, which a later eligible ask offers after two confirmed one-time insertions of the same eligible kind, for a stable, verified account ([founder decision 9](blueprints/00-founder-decisions.md)). Under [founder decision 17](blueprints/00-founder-decisions.md), the default Quiet page shows nothing after an add or save: an add's receipt is in Activity, and Remove added details in the toolbar popup takes it back out while the draft still holds it; a save's Undo is under Recently Saved in the toolbar popup and in Activity.

The six website drafts are tested through the projection with a matching wallet and an unrelated memory. Location still requires approval on the cover-letter example. Authored tests cover each family in both languages. The held-out model comparison keeps its own evaluation path and data.

## Development evidence

The spike’s `data/drafts.tsv` has 24 rows labelled `dev`, each with an English and a German draft. With those 48 drafts, the spike’s 40 memories, existing memory classification and rule picks alone, the rules returned six labelled matches and one extra diet detail. The development labels contained 50 relevant facts across the full set, including requests outside these ten families. The median rule evaluation was 0.010 ms per draft on the development machine. No held-out draft was used to choose rules.

## Evidence and tests

[Chrome captures and review board](../../extension/test/artifacts/phase07/ay/index.html)

| Command | Result |
| --- | --- |
| `BLEIB_AP_QUICK=1 npm --prefix extension run test:chrome` | Chrome 158.0.8127.88 passed 19 onboarding workflows, 36 chat timing cases, 12 task-rule captures, 214 axe scans and 154 desktop checks. |
| `npm --prefix wallet test` | 204 tests across 20 files, including all six website examples. |
| `npm --prefix extension test` | 50 tests. |
| `npm --prefix extension run test:browser -- en-US` | 42 workflows, 259 axe scans, 246 desktop checks. |
| `npm --prefix extension run test:browser -- de-DE` | 41 workflows, 259 axe scans, 246 desktop checks. |
| `npm --prefix extension run test:firefox` | Six vault workflows, one session isolation check, 28 provider checks, 34 axe scans, 16 desktop checks. |
| `npm --prefix extension run test:design` | 56 desktop checks, 84 axe and reflow checks. |
| `npm --prefix extension run test:owner` | 96 cases, 218 axe scans, 144 desktop checks. |
| `npm --prefix wallet run test:browser` | Six desktop renderer workflows, 138 axe audits, 92 desktop checks. |

The low-end owner gate measured 87.64 MiB of incremental idle PSS with the worker active and 9.54 MiB with it suspended. The low-end card median was 196.4 ms.

The separate 360 px Chrome warning check covered each provider in both locales and both appearances, with 12 axe scans and the composer-width cap enforced.

The Chrome gate used the existing quick setting for older onboarding captures. The AY checks still covered all three providers in English and German, light and dark, at 360, 1280 and 1440 px. I reviewed the captures across the matrix. Cards appeared in 130.5–145.1 ms, inserts took 13.4–19.9 ms, and measured composer layout shift was 0 throughout. At 4× CPU throttling, median rule evaluation was 0.017 ms per English draft and 0.018 ms per German draft. The [timing samples](../../extension/test/artifacts/phase07/ay/chrome-complete/moment-timings.json) include each provider, appearance and width. Wallet lint and extension type checking passed.
