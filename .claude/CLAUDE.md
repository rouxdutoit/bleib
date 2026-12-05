## UI rules

Every view starts from the Apple app it corresponds to. Only colours, our buttons and pills, and words change.

> How do we help the user to the maximum, while staying out of their way to make their experience more private, safer and better.

> Anything we want to do, if the answer is 'we can do it for the user' we should basically be doing it.
>
> Least friction to get going, maximum output immediately after having some experience of it.

- Keep every design value in [`extension/src/ui/design.css`](../extension/src/ui/design.css). Compose shared components and layout patterns, and regenerate `docs/design/tokens.md` when a token changes.
- Before building a component or screen, look in `extension/src/ui/`, then check browser-native controls, then maintained MIT or Apache-2.0 libraries. Build new only when none fits and record why in `docs/design/apple-spec.md`.
- Use the public Apple HIG and macOS 27 as the desktop reference with bleib colours. Use installed system typography where available. Keep Apple kits, bundled Apple fonts and Apple symbols out of this cross-platform product.
- Every new component belongs in the shared library with a developer gallery entry and automated checks.
- Do as much as possible for the user, on the device: automate, pre-fill and suggest; the person confirms or corrects with one tap and can undo. Everything else follows Apple.
- bleib's own surfaces use the neutral-glass palette in both themes, on the website and in the product. On AI pages bleib shows only permission asks and prompts the person must act on (founder decision 17). Switches are on in Apple's accessible green `#248A3D` (decision 18). The full spec is in `AGENTS.md` and [the founder decisions](../docs/design/blueprints/00-founder-decisions.md).

<!-- GSD:project-start source:PROJECT.md -->

## Project

**bleib**

bleib is the open source wallet for your AI context: your memory, rules and permissions, kept encrypted on your side, used by any agent you choose, with a receipt every time something is shared. It's for ordinary people who use several AI assistants, for developers running agents like OpenClaw, Hermes or Claude Code, and later for organisations that have to show what their AI saw. "bleib" is German for "stay": your context stays with you when you change AI.

**Core Value:** You can change AI without losing who you are to it, and you can always see exactly what each AI was given, because your context lives in a wallet you hold the keys to, not with the provider.

### Constraints

- **Open source**: all wallet code public; free tier never limits privacy — positioning against closed funded rivals
- **Build on established pieces**: HCP grants/logs, OpenClaw workspace format, age + SQLCipher, W3C DPV, ISO 27560, official MCP SDK — speed and credibility
- **Privacy**: local first, no telemetry, we never hold keys that let us read data, fail closed
- **Language**: plain words in the interface; German and English written natively
- **Accessibility**: WCAG 2.2 AA / BITV 2.0 from day one
- **Hosting**: Cloudflare Pages (existing project `bleib`) for the site
- **Brand**: keep the bleib name, the monochrome mark with transparent cutouts and the neutral-glass visual design across the site and extension. Trademark still to be checked.
- **Website licensing**: follow Roze's structure and feel, but no copying of its text, images, code or assets

<!-- GSD:project-end -->

<!-- GSD:stack-start source:STACK.md -->

## Technology Stack

Technology stack not yet documented. Will populate after codebase mapping or first phase.
<!-- GSD:stack-end -->

<!-- GSD:conventions-start source:CONVENTIONS.md -->

## Conventions

Conventions not yet established. Will populate as patterns emerge during development.
<!-- GSD:conventions-end -->

<!-- GSD:architecture-start source:ARCHITECTURE.md -->

## Architecture

Architecture not yet mapped. Follow existing patterns found in the codebase.
<!-- GSD:architecture-end -->

<!-- GSD:skills-start source:skills/ -->

## Project Skills

No project skills found. Add skills to any of: `.claude/skills/`, `.agents/skills/`, `.cursor/skills/`, `.github/skills/`, or `.codex/skills/` with a `SKILL.md` index file.
<!-- GSD:skills-end -->

<!-- GSD:workflow-start source:GSD defaults -->

## GSD Workflow Enforcement

Before using Edit, Write, or other file-changing tools, start work through a GSD command so planning artifacts and execution context stay in sync.

Use these entry points:
- `/gsd-fast` for a trivial task inline, with no subagents and no PLAN.md
- `/gsd-quick` for small fixes, doc updates, and ad-hoc tasks
- `/gsd-debug` for investigation and bug fixing
- `/gsd-execute-phase` for planned phase work

Do not make direct repo edits outside a GSD workflow unless the user explicitly asks to bypass it.
<!-- GSD:workflow-end -->

<!-- GSD:profile-start -->

## Developer Profile

> Profile not yet configured. Run `/gsd-profile-user` to generate your developer profile.
> This section is managed by `generate-claude-profile` -- do not edit manually.
<!-- GSD:profile-end -->

## Build workflow

- Follow the [shared engineering workflow](../docs/engineering-workflow.md). Claude coordinates by default. Codex and Claude can each implement or independently review. Record ownership, the exact commit, verification and the next step on the pull request so either can take over.
- Give each implementer a self-contained brief with scope, files and acceptance criteria. Use one writer per overlapping file set. The reviewer checks the diff and relevant acceptance evidence, including desktop, 360 px, reduced motion, keyboard and contrast for website UI changes.
- Website: follow roze.ai's structure and pacing closely, but never copy its text, images, code or brand assets. Use bleib's own mark (`_archive/bleib-v0/bleib-landing/dist/images/bleib-symbol.svg`), Inter (OFL) and licensed imagery with credits recorded.
- `_archive/` holds the parked October 2026 site and is not tracked; copy assets out of it, never edit it.
