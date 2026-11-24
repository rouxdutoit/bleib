# Phase 4 verification

24 November 2026 · Owner review and signed release pending

## Result

The offline tracer paired a Chromium profile through the real native host, captured “I prefer aisle seats”, reviewed and saved it in the encrypted wallet, and disclosed it to a Claude-shaped fixture through an exact draft preview. The fixture received the same text recorded by the durable receipt. The browser tests also exercised Gemini rich text, the ChatGPT textarea path, provider-attributed imports, save suppression and changed drafts. Neither browser fixture suite contacts the production provider sites.

## Security findings

| Finding | Disposition and regression |
| --- | --- |
| A network caller should have no extension endpoint or access to the local owner protocol. | Extension traffic is framed by a browser-allowlisted native host and sent over the existing permission-checked owner socket to a strict command allowlist. HTTP rejects nonlocal Host and foreign Origin, and exposes no extension route. Tests cover both browser native launch argument formats, alternate caller IDs, oversized frames, unknown commands and the HTTP boundary. |
| The old CLI sent pairing codes to a predictable loopback port. | The CLI now redeems through its private owner socket. The existing HTTP agent pairing protocol remains available to its established callers. Browser codes are independently typed, expire after ten minutes, and can only be redeemed once through the extension protocol. The tests reject ordinary codes on the extension channel and race two browser redeems. |
| Owner UI handoff URLs could be navigated to across origins if a ticket leaked. | Reject cross-site and other cross-origin browser requests before consuming the one-use handoff. The handoff sets a no-referrer policy. Normal wallet forms retain strict-origin so same-origin POST requests still send an Origin header for CSRF validation. Tests check the rejected navigation, valid handoff and existing CSRF contracts. |
| An extension token or an approved preview could expand a site's access. | Pairing produces three provider-specific identities with hashed credentials, separate grants, and independent revocation. The browser profile stores its credential locally. Chrome restricts that storage area to trusted extension contexts. Content scripts never receive the credential or pre-release preview. Browser identities cannot reuse the MCP or proxy surface. Tests cover cross-site replay, grant/agent revocation, lock, missing matches before consent and no release on receipt failure. |
| A chat page could race an editor change or send a synthetic gesture. | Only trusted input and user activation can initiate page actions. The worker checks the sender's allowlisted top-level tab and current URL. A per-document nonce ties the privileged preview to the original editor. The wallet rechecks policy, grant and excerpt before committing. The content script checks the same empty, recognized target again before editing. Tests preserve an existing draft, pause on unknown or duplicate editors and assert that no provider form submits. |
| Provider memory can carry HTML, confusing control characters or model instructions. | The queue accepts bounded provider-attributed text and starts imported notes private. The browser preview and composer get a fixed plain-text envelope containing a JSON-quoted excerpt. The wallet preview and receipt record those exact bytes. Tests check literal markup, quote preservation and deduplication. Natural-language instructions can still influence the provider model after release. Review each excerpt and use the wallet's own rule controls for access. |
| Watcher evidence can leak session data or instructions to GitHub and an agent. | Secrets are scoped to the probe process, excluded from the browser's process environment, and never written to evidence. Diff lines and screenshot geometry use fixed labels. The agent receives drift tasks only, with no test-account credentials or raw page data. Invalid or blocked sessions are operational issues. The missing-secret path, session parsing and workflow schema were verified offline. |
| The dev dependency audit found critical Tinypool and moderate Vitest advisories. | Upgraded Vitest to 4.1.12 and retained the Node 20-compatible Vite line. Audits for both packages report zero known vulnerabilities. The application runtime dependency set did not change. |

The operating-system account remains a trust boundary. Software controlling that account or a compromised browser profile can observe local activity. Once text reaches a provider's composer, that provider and any other extension allowed on the page can read it. A receipt records release to the draft boundary and does not attest to a send, a provider response, or a model version. Independent review remains open.

## Lean wallet changes

Knip and a manual call-site check found no unused files or direct dependencies. Eight module-private symbols were removed from the export surface: `checkPassphrase`, `operations`, `createMcp`, `bearer`, `syncDirectory`, `initialized`, `escape` and `EntryRef`. Their internal implementations remained needed by validation, transports, storage or UI. The former CLI loopback pairing helper was removed as part of the transport hardening. The threat review also removed the obsolete Tinypool dependency through the Vitest update.

## Checks

| Command | Result |
| --- | --- |
| `npm --prefix wallet test` | 39 passed on Node 24.22.2. |
| `cd wallet && npm exec --yes --package=node@20.0.0 -- node ./node_modules/vitest/vitest.mjs run` | 39 passed on Node 20.0.0. |
| `npm --prefix wallet run test:browser` | 36 Chromium axe checks at 360 and 1280 px in light and dark. |
| `npm --prefix extension test` | 7 passed. Capture corpus produced 0/28 false positives and caught 12/16 positives. The set is synthetic and too small to estimate real-world rates. |
| `npm --prefix extension run test:browser` | 17 Chromium end-to-end flows, 105 Chromium axe scans and 32 Firefox axe scans. Zero axe violations. |
| `npm --prefix wallet run lint`, `npm --prefix wallet run typecheck`, `npm --prefix extension run typecheck` | Passed. |
| `cd wallet && npm exec --yes --package=knip -- knip --reporter compact` | No findings after the lean pass. |
| `npm --prefix wallet audit`, `npm --prefix extension audit` | Zero known vulnerabilities at the verification date. |
| `actionlint .github/workflows/extension-watch.yml`, `node --check .github/scripts/extension-watch.mjs`, `node --check .github/scripts/extension-watch-issue.mjs` | Passed. Each provider's no-secret run skipped cleanly. A malformed synthetic session produced a redacted screenshot and diff without provider navigation. |

Playwright browser dependencies were installed into a temporary cache via `PLAYWRIGHT_BROWSERS_PATH=/tmp/bleib-playwright npx --prefix extension playwright install chromium firefox`. The same environment variable was applied to browser test commands in this worktree.

## Release checks still open

- Verify ChatGPT, Claude and Gemini with dedicated signed-in accounts. The public documentation and fixture contracts establish likely structures, and authenticated rollout variants can differ. Recheck the memory paths, including summary and topic variants. A layout bleib cannot identify pauses and offers a report.
- Pair and insert in a stock Firefox profile on supported OSes. The Firefox add-on loaded in the test browser and its content surfaces ran there. The real browser-to-native end-to-end test used Chromium, and Firefox host framing was checked separately.
- Configure watcher secrets and Copilot assignment. Validate the first normal run, a controlled drift issue and sandboxed-agent PR handoff before enabling unattended release operations.
- Create Chrome Web Store and Firefox AMO developer accounts, finalize permission disclosures and public privacy policy, and test installer onboarding with users. The prototype is unpacked and the host installer covers Linux and macOS. A signed desktop installer, Windows, Safari and mobile are follow-up work.
- Ask Claude for independent review. Measure dismissal frequency and false positives on real usage before broadening the pattern.
