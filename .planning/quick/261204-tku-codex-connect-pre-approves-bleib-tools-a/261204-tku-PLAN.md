---
phase: quick-261204-tku
plan: 01
type: execute
wave: 1
depends_on: []
files_modified:
  - wallet/src/client-connect.ts
  - wallet/src/mcp-install.ts
  - wallet/src/cli.ts
  - wallet/test/codex-connect.test.ts
  - wallet/test/codex-wallet-consent.test.ts
  - docs/pilot/mcp-en.md
  - docs/pilot/mcp-de.md
  - docs/architecture/mcp.md
autonomous: true
requirements: [quick-261204-tku]

estimate:
  tokens: 70000
  raw_tokens: 70000
  tasks: 3
  confidence: low

must_haves:
  truths:
    - "After `bleib connect codex`, the Codex config gains bleib's server table plus exactly three tables `[mcp_servers.<server>.tools.<tool>]` with `approval_mode = \"approve\"` for bleib_status, bleib_context_request and bleib_propose_memory. Every other byte is unchanged, and no server-wide or global approval key is written."
    - "A second `bleib connect codex` leaves the Codex config byte-identical."
    - "If the config already has differing tool settings for bleib's server, connect fails with 'Review the existing bleib client configuration first.' and changes nothing."
    - "If Codex can't load the config after bleib appends its approvals, the original bytes are restored and the command fails."
    - "`bleib disconnect codex [--browser chrome|edge|firefox]` removes only bleib's own entry and its three approvals, returning the file to the bytes it had before connect. It leaves entries that are not bleib's alone and prints 'Removed the bleib connector from Codex CLI.' or 'Codex CLI has no matching bleib connector.'"
    - "Connect output for codex includes: Codex won't ask before using bleib; bleib asks you before sharing anything."
    - "The wallet stays the consent boundary for a Codex app. Its first share needs approval and leaves no receipt, private kinds still ask after an Always for everyday kinds, and every release writes a receipt. The connector schema also rejects approval-like fields."
  artifacts:
    - path: "wallet/src/client-connect.ts"
      provides: "Codex approval block, tool-settings classifier, connect with validation and rollback, removeCodexClient"
      exports: ["codexApprovalBlock", "codexToolSettings", "removeCodexClient", "writeExtensionClient", "removeClaudeCodeClient"]
    - path: "wallet/src/mcp-install.ts"
      provides: "disconnectMcp routing claude-code and codex"
      exports: ["disconnectMcp", "installMcp"]
    - path: "wallet/src/cli.ts"
      provides: "disconnect claude-code|codex usage and Codex connect sentence"
      contains: "disconnect claude-code|codex"
    - path: "wallet/test/codex-connect.test.ts"
      provides: "Fake codex on PATH and CLI cases a to g plus classifier unit checks"
      min_lines: 120
    - path: "wallet/test/codex-wallet-consent.test.ts"
      provides: "Wallet consent boundary for a Codex MCP app and strict connector schema"
      min_lines: 40
  key_links:
    - from: "wallet/src/cli.ts"
      to: "wallet/src/mcp-install.ts"
      via: "disconnectMcp(first, values.browser) in the disconnect case"
      pattern: "disconnectMcp\\(first"
    - from: "wallet/src/mcp-install.ts"
      to: "wallet/src/client-connect.ts"
      via: "removeCodexClient(home, extensionServer(browser), connectorArgs(connectorHome(browser), 'codex'))"
      pattern: "removeCodexClient\\("
    - from: "wallet/src/client-connect.ts"
      to: "wallet/test/codex-connect.test.ts"
      via: "execFile of `codex mcp get|add|remove` resolved on PATH; the test puts a fake codex first on PATH with a disposable CODEX_HOME"
      pattern: "'mcp', 'remove'"
---

<objective>
`bleib connect codex` pre-approves exactly bleib's three MCP tools, and only on bleib's own Codex server (`bleib-extension`, or `bleib-edge` for Edge). A new `bleib disconnect codex` removes exactly bleib's entry and those approvals. The change ships with tests through the built CLI (a fake `codex` on PATH), a wallet-level consent test, connect output, and EN/DE docs.

Purpose: Codex 0.173 refuses model-driven bleib calls under `approval_policy = "never"` and prompts at the default. bleib already asks the person before sharing anything, so a second prompt in Codex only adds friction. The pre-approval must stay this narrow so it never widens what Codex can do with other servers, and it must never corrupt the person's Codex config. A bad Codex config breaks every Codex command.

Output: changed `wallet/src/client-connect.ts`, `wallet/src/mcp-install.ts` and `wallet/src/cli.ts`; new `wallet/test/codex-connect.test.ts` and `wallet/test/codex-wallet-consent.test.ts`; one added paragraph each in `docs/pilot/mcp-en.md`, `docs/pilot/mcp-de.md` and `docs/architecture/mcp.md`.
</objective>

<execution_context>
@~/.claude/gsd-core/workflows/execute-plan.md
@~/.claude/gsd-core/templates/summary.md
</execution_context>

<context>
@.planning/STATE.md
@.claude/CLAUDE.md
@wallet/src/client-connect.ts
@wallet/src/mcp-install.ts
@wallet/src/cli.ts
@wallet/test/mcp-install.test.ts

Read when the task needs them: `wallet/test/skill-cli.test.ts` lines 1-63 (running the built CLI with a disposable HOME); `wallet/test/working-rule-store.test.ts` lines 1-35 (Wallet in a temp home, `connectMcp`); `wallet/test/wallet.test.ts` lines 1-45 and 216-236 (seeding with `importWorkspace(fixture('openclaw'), 'openclaw')`, sensitive approval); `wallet/src/mcp-protocol.ts` (`mcpRequest`); `wallet/src/request-schema.ts` (`askSchema` is `.strict()`); docs/pilot/mcp-en.md, docs/pilot/mcp-de.md, docs/architecture/mcp.md.

## Environment and baseline (measured at 663921f)

- Run from the checkout root. Node 24 must be first on PATH (`node --version` prints v24.x). If `wallet/node_modules` is missing, run `ONNXRUNTIME_NODE_INSTALL=skip npm --prefix wallet ci`.
- Baseline: `npm --prefix wallet test` gives 51 files and 653 tests passing in about 60 s. `npm --prefix wallet run typecheck` and `npm --prefix wallet run lint` are clean. Any new failure is caused by this change.
- `npm test` runs `npm run build` first (pretest). The CLI tests use the built `wallet/dist/cli.js`, so rebuild after source edits. `npm --prefix wallet test -- <files>` does this.
- A real `codex` binary may be on PATH on the dev machine, and CI (ubuntu, Node 24) has none. Tests must put the fake `codex` FIRST on PATH and must always set a disposable `CODEX_HOME`. They must never read or write the real `~/.codex`.

## Verified facts (real Codex CLI, disposable CODEX_HOME)

- Config file: `$CODEX_HOME/config.toml`, default `~/.codex/config.toml`.
- `codex mcp add <name> -- <cmd> <args...>` appends one blank line, then `[mcp_servers.<name>]`, `command = "<cmd>"` and `args = ["a", "b"]` (elements joined by comma + space). It keeps every other byte.
- `codex mcp remove <name>` deletes that table, its `.tools.*` subtables and the blank line before each, which restores the file byte-for-byte.
- `codex mcp get <name> --json` exits 1 when the server is missing ("Error: No MCP server named '<name>' found.") or when the config fails to load. On success it prints JSON whose `transport` holds `command` (string) and `args` (string array). It never shows tool approvals. It may print a WARNING on stderr and still exit 0.
- Per-tool approval key: `[mcp_servers.<server>.tools.<tool>]` with `approval_mode = "approve"`. Valid values are auto, prompt, writes and approve. An unknown value or a table defined twice makes every Codex command fail.

## Verified wallet behaviour (probe at 663921f, Codex MCP agent, openclaw fixture)

The fixture seeds an everyday detail, "My preferred tea is jasmine." (kind preferences), and a private one, "My dentist visit moved to Friday." (kind private). Asks below use `wallet.ask(key, input, generation)`.
1. The first tea ask returns `{state:'approval_required', grant_request_id, fresh:true}` with no detail text, and `receipts()` is empty.
2. A repeat ask returns the same `grant_request_id` with `fresh:false`, and there is still no receipt.
3. After `approve(id,'once',false)`, the ask returns `released` with content "My preferred tea is jasmine." and the receipt count is 1. The next ask is `approval_required` with a new id.
4. After `approve(id,'always',false)` on that id, two more asks are both `released`, and the receipt count goes 2, then 3.
5. The private ask (`kinds:['private']`) is still `approval_required`. `approve(id,'always',false)` rejects with "Allow sensitive information once". After `approve(id,'once',false)` it is released (receipt 4), and the next private ask is `approval_required` again.
6. `mcpRequest.safeParse` accepts `{action:'ask', input}` with a valid input. It rejects the same input plus `approval_mode:'approve'`, and it rejects `{action:'ask', input, approved:true}`.

## Interfaces to create (client-connect.ts)

The exact approval block for a server S, with tables in this order and one blank line between them. The block ends with a newline:

```
[mcp_servers.S.tools.bleib_status]
approval_mode = "approve"

[mcp_servers.S.tools.bleib_context_request]
approval_mode = "approve"

[mcp_servers.S.tools.bleib_propose_memory]
approval_mode = "approve"
```

When appended to a non-empty file, it goes after the existing text (add a newline first if the text does not end with one), then one blank line, then the block. After `codex mcp add`, the file is `<B1>` and becomes `<B1>\n<block>`.

Signatures:

```ts
type ExtensionServer = 'bleib-extension' | 'bleib-edge';          // existing, may be exported
export const codexTools = ['bleib_status', 'bleib_context_request', 'bleib_propose_memory'] as const;
export function codexApprovalBlock(server: ExtensionServer): string;
export function codexToolSettings(text: string, server: ExtensionServer): 'absent' | 'present' | 'conflict';
export async function removeCodexClient(home: string, server: ExtensionServer, args: string[]): Promise<boolean>;
// mcp-install.ts
export async function disconnectMcp(clientInput: string | undefined, browserInput?: string, home = homedir()): Promise<boolean>;
```
</context>

<tasks>

<task type="tracer">
  <name>Task 1: End-to-end Codex pre-approval on connect and exact removal on disconnect (tracer: cases a-c through the built CLI)</name>
  <files>wallet/src/client-connect.ts, wallet/src/mcp-install.ts, wallet/src/cli.ts, wallet/test/codex-connect.test.ts</files>
  <action>
Implement the whole connect/disconnect path for Codex, then prove the happy path end-to-end through `wallet/dist/cli.js` with a fake `codex`. Keep every other client byte-for-byte unchanged in behaviour. Native Messaging frames and the MCP tool schemas must not change, and no new dependencies may be added (there is no TOML library; work line by line on the text).

client-connect.ts:
1. Codex config location helper (private). The config root is `resolve(process.env.CODEX_HOME)` when that variable is set and non-empty, otherwise `join(await realpath(home), '.codex')`. The path is `join(root, 'config.toml')`. Before any change, if the root exists and `realpath(root) !== root`, throw `UserError('The client configuration contains a symbolic link.')`. Fail closed before Codex is touched, because `writeConfig` would otherwise refuse only after `codex mcp add` had already run.
2. `codexTools`, and `codexApprovalBlock(server)` returning the exact block from the interfaces section.
3. `codexToolSettings(text, server)`, a pure classifier with no parser:
   - Find the exact block only where it starts at index 0 or right after a newline. More than one occurrence returns `'conflict'`.
   - Remove the one occurrence, if any, then scan the remainder line by line. Skip blank lines and lines whose first non-space character is `#`. Track the current table header, normalised by stripping `[`/`[[`, `]`/`]]` and all whitespace.
   - A line returns `'conflict'` if any of these hold: (R1) it contains the server name in double or single quotes. (R2) Its path segment-exactly starts with `mcp_servers.<server>.tools`, meaning the path equals that or continues with a dot; the path is the normalised header for header lines, or the current header plus `.` plus the whitespace-stripped key (text before `=`) for key lines. (R2) also covers a path equal to `mcp_servers.<server>.default_tools_approval_mode`. (R3) It is a key line whose path is exactly `mcp_servers.<server>` (an inline-table server) and whose value contains `tools`.
   - Segment-exact matching means `bleib-extension-old` or another server's tools never match.
   - Otherwise return `'present'` if the block was found, else `'absent'`.
4. Widen the private `writeConfig` `after` parameter to `string | Uint8Array`, so a rollback can restore the exact earlier bytes. Do not change its checks.
5. Replace the codex branch of `writeExtensionClient` with a private connect routine, called with (command, args, home root, server), in this order:
   a. Resolve the config and `snapshot` it as B0 (existing symlink and size checks). If `codexToolSettings(B0 text, server)` is `'conflict'`, throw `UserError('Review the existing bleib client configuration first.')` before running any codex command.
   b. Keep the existing `codex mcp get <server> --json` comparison. A match means no add; a mismatch throws the same Review message. If it is missing, run `codex mcp add <server> -- <command> <args...>` with the existing failure message. Do NOT return early here, because the approvals step must still run for an existing matching entry.
   c. If B0 was `'present'`, stop: the whole connect is a no-op and the file stays byte-identical.
   d. Snapshot again as B1. If its classification is not `'absent'`, throw the Review message. Write `B1 + separator + block` with `writeConfig(path, root, B1.digest, after)`. The separator is one blank line, with a newline added first if B1 lacks a trailing one.
   e. Validate with `codex mcp get <server> --json`: it must exit 0, and `transport.command`/`transport.args` must equal command/args. On ANY failure, roll back to B0. When B0 had bytes, use `writeConfig(path, root, sha256(after), B0.bytes)`. When B0 had no file, re-snapshot, require the digest to equal `sha256(after)`, and remove the file. Then throw `UserError('Codex could not load the bleib settings, so bleib restored your Codex configuration.')`.
   Never write a server-wide approval key, never write a global setting, and never touch the top-level approval policy key. Only the three per-tool tables, and only on the given server, are ever written.
6. `removeCodexClient(home, server, args)`:
   a. Run `codex mcp get <server> --json`. A failure (missing server, config won't load, or no Codex installed) or unparsable JSON returns false.
   b. It is bleib's entry only if `transport.command` is a string that `isAbsolute` accepts and `JSON.stringify(transport.args) === JSON.stringify(args)`. Otherwise return false and change nothing.
   c. Snapshot the config. If the exact block is present verbatim (starting the file, or as `\n` + block), remove that one occurrence, including the preceding blank-line separator, with `writeConfig` using the snapshot digest.
   d. Run `codex mcp remove <server>`. On failure, throw `UserError('Codex could not remove the bleib connector.')`.
   e. Run `codex mcp get <server> --json` again. If it still succeeds, throw `UserError('Codex still lists the bleib connector.')`. Otherwise return true.
   Reuse the existing `binary` choice (`codex.exe` on win32) and the promisified `execFile`. A small shared helper for the codex calls is fine.

mcp-install.ts: change `disconnectMcp` to `(clientInput, browserInput?, home = homedir())`. Accept only `claude-code` or `codex`; anything else throws `UserError('Usage: bleib disconnect claude-code|codex [--browser chrome|edge|firefox]')`. Compute `browser = mcpBrowser(browserInput)` and `args = connectorArgs(connectorHome(browser), client)`. Route codex to `removeCodexClient(home, extensionServer(browser), args)` and claude-code to the unchanged `removeClaudeCodeClient` call.

cli.ts:
- Help text: the line becomes `  disconnect claude-code|codex [--browser chrome|edge|firefox]`, and its description line becomes `Remove the browser connector from Claude Code or Codex CLI`, keeping the existing column alignment.
- The `disconnect` case accepts `claude-code` or `codex` (same usage error otherwise) and calls `disconnectMcp(first, values.browser)`. Print `Removed the bleib connector from Codex CLI.` or `Codex CLI has no matching bleib connector.` for codex. The claude-code messages stay exactly as they are.
- In the `connect <client>` branch, right after the line with the connection code, print this line when `first === 'codex'`, with an ASCII apostrophe, exactly as written: Codex won't ask before using bleib; bleib asks you before sharing anything.

wallet/test/codex-connect.test.ts (new; this task adds the harness plus cases a-c):
- Wrap the CLI cases in `describe.skipIf(process.platform !== 'linux')`.
- Per test, create a root with `mkdtemp(join(tmpdir(), 'bleib-codex-'))` and remove it in `finally`/`afterEach`. Under that root: `home`, `codex` (CODEX_HOME, pre-created), `bin`, and XDG config/data/state/cache dirs.
- Fake codex. Write `bin/codex` as a POSIX sh wrapper with mode 0o755 that execs `process.execPath` on `<root>/fake-codex.cjs` with `"$@"`. The fake source is a plain string constant in the test file, with no template interpolation inside it, written to `<root>/fake-codex.cjs`. The fake behaves like this:
  - Exit 2 if `CODEX_HOME` is unset or empty, so the real config can never be touched.
  - If `FAKE_CODEX_LOG` is set, append the joined argv and a newline to it.
  - Load-check on every command: any trimmed header line (starting with `[`) that appears twice, any `approval_mode = "<v>"` with v outside auto/prompt/writes/approve, or (when `FAKE_CODEX_REJECT_TOOLS=1`) any header containing `.tools.bleib_` prints "Error: failed to load bootstrap configuration" and exits 1. The switch targets only bleib's tool tables, so the unrelated `[mcp_servers.other.tools.read]` in the case (a) original still loads, and the first `get`/`add` succeed before the append.
  - `mcp get <name> --json`: missing `[mcp_servers.<name>]` exits 1. Otherwise read that section's `command =` and `args =` values with JSON.parse and print `{name, enabled:true, transport:{type:'stdio', command, args, env:null, env_vars:[], cwd:null}}`.
  - `mcp add <name> -- <cmd> [args...]`: exit 1 if the header exists. Otherwise append (newline-fix, then a blank line if the file is non-empty) `[mcp_servers.<name>]`, `command = <JSON string>` and `args = [<JSON strings joined by ", ">]`, each line newline-terminated, creating CODEX_HOME if needed.
  - `mcp remove <name>`: exit 1 if missing. Otherwise work on lines (remember the trailing newline). A section is a header plus its lines up to the blank-line run directly above the next header, and a header owns the blank-line run directly above it. Delete every section whose normalised header is `mcp_servers.<name>` or starts with `mcp_servers.<name>.`, together with its leading blank run. Rejoin, and restore the trailing newline when the result is non-empty.
  - Any other argv exits 2.
- Environment for each CLI run: `{...process.env, HOME, XDG_CONFIG_HOME, XDG_DATA_HOME, XDG_STATE_HOME, XDG_CACHE_HOME, CODEX_HOME, FAKE_CODEX_LOG, PATH: bin + delimiter + process.env.PATH}` with `CLAUDE_CONFIG_DIR` removed. Assert that CODEX_HOME is inside the temp root. A `run(args, extraEnv?)` helper resolves `{stdout, stderr, code}` without throwing, like skill-cli's `run`.
- Build the expected text in the test independently, using literal strings rather than importing `codexApprovalBlock`. The added server table is `\n[mcp_servers.bleib-extension]\ncommand = ${JSON.stringify(process.execPath)}\nargs = [...]\n`, with args `[join(home,'.bleib-mcp','connector.cjs'), 'stdio', join(home,'.bleib-mcp'), 'codex']`. The block follows after one more blank line.
- Case (a): the original config has a comment line, `approval_policy = "never"`, a `[profiles.work]` table, and an unrelated `[mcp_servers.other]` with `[mcp_servers.other.tools.read]` / `approval_mode = "prompt"`. After `connect codex`: exit 0. The file equals original + server table + blank line + block exactly. It contains exactly three `approval_mode = "approve"`, no `default_tools_approval_mode`, and the `approval_policy = "never"` line exactly once. Stdout contains the Codex sentence.
- Case (b): a second `connect codex` exits 0, its stdout equals the first run's, the file is byte-identical, and the fake log shows `mcp add` only once.
- Case (c): `disconnect codex` prints `Removed the bleib connector from Codex CLI.` and the file equals the original bytes. A second `disconnect codex` prints `Codex CLI has no matching bleib connector.` and the file is unchanged.
  </action>
  <verify>
    <automated>npm --prefix wallet run typecheck && npm --prefix wallet test -- test/codex-connect.test.ts test/mcp-install.test.ts</automated>
  </verify>
  <acceptance_criteria>
- `grep -c 'disconnect claude-code|codex' wallet/src/cli.ts` -ge 1 [HEAD=0 EXPECT>=1 @663921f]
- `grep -cF "Codex won't ask before using bleib; bleib asks you before sharing anything." wallet/src/cli.ts` -eq 1 [HEAD=0 EXPECT==1 @663921f]
- `grep -c 'removeCodexClient' wallet/src/client-connect.ts` -ge 1 [HEAD=0 EXPECT>=1 @663921f]
  </acceptance_criteria>
  <done>
- Cases a, b and c pass through the built CLI with the fake codex. The existing Claude Code connect/disconnect cases in `wallet/test/mcp-install.test.ts` still pass unchanged.
- Commit (conventional, configured git identity, not pushed): `feat(wallet): pre-approve bleib's Codex tools and add disconnect codex`, with the message ending in the trailer line `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
  </done>
</task>

<task type="auto">
  <name>Task 2: Expand coverage with refusals, rollback, entries that aren't bleib's, Edge, classifier variants, and the wallet consent boundary</name>
  <files>wallet/test/codex-connect.test.ts, wallet/test/codex-wallet-consent.test.ts</files>
  <action>
Add to wallet/test/codex-connect.test.ts, reusing the Task 1 harness. Each case gets a fresh temp root.
- Case (d), refused differing tool settings, as one test per variant (or `it.each`). Starting from the case (a) original, append one of:
  - `\n[mcp_servers.bleib-extension.tools.bleib_status]\napproval_mode = "prompt"\n`
  - `\n[mcp_servers]\nbleib-extension.tools.bleib_context_request.approval_mode = "approve"\n`
  - `\n[mcp_servers."bleib-extension".tools.bleib_status]\napproval_mode = "approve"\n`
  For each, `connect codex` exits 1, stderr contains `Review the existing bleib client configuration first.`, and the file bytes are unchanged. The fake log is absent or empty, because the refusal happens before any codex command runs, so no server was added.
- Case (e), entries that aren't bleib's:
  - Original plus `\n[mcp_servers.bleib-extension]\ncommand = "/owner/tool"\nargs = []\n`: `connect codex` exits 1 with the Review message and leaves the bytes unchanged. `disconnect codex` prints `Codex CLI has no matching bleib connector.` and leaves the bytes unchanged.
  - Same check for an entry with a relative `command = "node"` and bleib's exact args: disconnect reports no match and the bytes are unchanged.
- Case (f), rollback: from the case (a) original, run `connect codex` with `FAKE_CODEX_REJECT_TOOLS=1`. The fake then accepts the first `get` (missing) and the `add`, and rejects the `get` after bleib's append. The command exits 1, stderr contains `Codex could not load the bleib settings, so bleib restored your Codex configuration.`, the file equals the original bytes, and the CODEX_HOME directory listing is exactly `['config.toml']` (no leftover lock or temp files).
- Case (g), Edge:
  - Connect Chrome first (`connect codex`) and keep those bytes as afterChrome.
  - Run `connect codex --browser edge --extension-id abcdefghijklmnopabcdefghijklmnop`. The file equals afterChrome + `\n[mcp_servers.bleib-edge]` table (args from `join(home,'.bleib-mcp-edge',...)` with client `codex`) + blank line + the bleib-edge block. That makes six `approval_mode = "approve"` lines, each table on its own server.
  - `disconnect codex --browser edge` restores afterChrome exactly. `disconnect codex` then restores the original.
- Classifier unit checks: import `codexToolSettings` and `codexApprovalBlock` from `../src/client-connect.js`, outside the Linux-only describe.
  - Empty text is absent. The case (a) original (another server's tools) is absent. `[mcp_servers.bleib-extension-old.tools.x]` is absent.
  - The original plus the exact block is present for `bleib-extension` and absent for `bleib-edge`.
  - These are conflicts: the block twice; each case (d) variant; a dotted `tools.bleib_status.approval_mode = "approve"` under `[mcp_servers.bleib-extension]`; a root-level `mcp_servers.bleib-extension.tools.bleib_status.approval_mode = "approve"`; and `default_tools_approval_mode = "approve"` under `[mcp_servers.bleib-extension]`.

Create wallet/test/codex-wallet-consent.test.ts. It needs no Linux guard, because it is pure wallet code.
- Setup follows the working-rule-store.test.ts pattern: `prepareKit`, confirm the word from the kit, `new Wallet(home, 'http://127.0.0.1', { idleMs: 60_000 })`, `unlock`. Then `wallet.importWorkspace(fixture('openclaw'), 'openclaw')`, where `fixture` resolves `fixtures/<name>` like wallet.test.ts, and `key = secret()`, `wallet.connectMcp('bleib:codex:' + key, () => true)`, with a constant generation string. Lock and remove the temp root in `afterEach`.
- Test 1, the first share needs approval and leaves no trace until the owner decides. This asserts verified behaviours 1-3 from the context. Tea ask: `approval_required` with `fresh: true`, `JSON.stringify(reply)` does not contain `jasmine`, and `receipts()` is empty. The repeat returns the same id with no receipt. After `approve(id, 'once', false)` exactly one `released` follows, with that content, and the receipt count is 1. `receipts()[0].receipt_id` equals the released `receipt_id`, and the receipt names the Codex CLI agent (check the Receipt type in `wallet/src/domain.ts` for the field). The next ask is `approval_required` again with a new id and still 1 receipt.
- Test 2, private kinds still ask after Always, and every release adds a receipt (behaviours 4-5). `approve(id, 'always', false)` for tea is followed by two releases with distinct receipt ids, and the receipt count rises by one each time. The private ask (`{ purpose: 'Find a visit date', kinds: ['private'], question: 'When is the dentist visit?' }`) is `approval_required` and its reply has no `dentist` text. `approve(id, 'always', false)` rejects with /Allow sensitive information once/. After `approve(id, 'once', false)` it is released and adds a receipt. The next private ask is `approval_required` again.
- Test 3, the connector forwards only the ask fields (behaviour 6). `mcpRequest.safeParse({ action: 'ask', input: tea }).success` is true. These are all false: input plus `approval_mode: 'approve'`, input plus `approved: true`, and a top-level `approved: true` or `grant: 'always'` beside a valid input. Also check `askSchema` directly: it accepts purpose/kinds/question(/language) and rejects an extra field.
- Use `type Ask` from `../src/domain.js` for typed inputs. Every assertion targets the wallet, never Codex. The point is that Codex-side pre-approval can't release anything.
  </action>
  <verify>
    <automated>npm --prefix wallet run typecheck && npm --prefix wallet run lint && npm --prefix wallet test -- test/codex-connect.test.ts test/codex-wallet-consent.test.ts</automated>
  </verify>
  <acceptance_criteria>
- `test -f wallet/test/codex-wallet-consent.test.ts` succeeds [HEAD=absent EXPECT==present @663921f]
  </acceptance_criteria>
  <done>
- All cases a to g, the classifier checks and the three wallet consent tests pass.
- The full suite `npm --prefix wallet test` passes with at least 53 files (baseline 51 + 2 new) and no previously passing test failing.
- Commit (not pushed): `test(wallet): cover Codex refusals, rollback, Edge and wallet consent`, with the message ending in the trailer line `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
  </done>
</task>

<task type="auto">
  <name>Task 3: EN/DE pilot docs and architecture note</name>
  <files>docs/pilot/mcp-en.md, docs/pilot/mcp-de.md, docs/architecture/mcp.md</files>
  <action>
Only add new paragraphs. Change no existing wording, and do not touch docs/pilot/mcp-en.md line 20 (step 4) or docs/architecture/mcp.md line 27 (the consent paragraph): a separate open PR rewords them. Use the files' typographic apostrophes and quotes.

docs/pilot/mcp-en.md: insert one new paragraph, with blank lines around it, between the current line 22 (starts "**Activity** shows") and line 24 (starts "If the app says bleib is locked"). Text: "With Codex CLI, the install command also allows bleib’s three tools in Codex. Codex won’t ask before using bleib. bleib asks you before sharing anything. To remove the connector and this setting, run `bleib disconnect codex` the same way you ran the install command. For Edge, add `--browser edge`."

docs/pilot/mcp-de.md: insert at the matching place, between line 22 (starts "Unter **Aktivität**") and line 24 (starts "Wenn die App meldet"). The German must read natively: "Bei Codex CLI erlaubt der Installationsbefehl außerdem die drei Werkzeuge von bleib in Codex. Codex fragt nicht nach, bevor es bleib verwendet. bleib fragt dich, bevor etwas geteilt wird. Um die Verbindung und diese Einstellung zu entfernen, führe `bleib disconnect codex` genauso aus wie den Installationsbefehl. Für Edge ergänze `--browser edge`."

docs/architecture/mcp.md: insert one new paragraph at the end of the "Install and identity" section, after line 21 (the Edge `--browser-profile` line) and before "## Tool and consent contract". Text: "For Codex CLI, `connect codex` also writes the three per-tool keys `[mcp_servers.<server>.tools.bleib_status]`, `[mcp_servers.<server>.tools.bleib_context_request]` and `[mcp_servers.<server>.tools.bleib_propose_memory]` with `approval_mode = "approve"` to `$CODEX_HOME/config.toml` (default `~/.codex/config.toml`), where `<server>` is `bleib-extension` or `bleib-edge`. It sets no server-wide or global approval. It refuses to change differing tool settings for bleib’s server, checks that Codex still loads the file, and restores the previous bytes if it doesn’t. The wallet’s consent decision still governs every release. `bleib disconnect codex [--browser chrome|edge|firefox]` removes only bleib’s own entry and these three keys."

Do not add local machine paths, internal job or evidence names, or personal data. This repository is public.
  </action>
  <verify>
    <automated>grep -q 'bleib disconnect codex' docs/pilot/mcp-en.md && grep -q 'bleib disconnect codex' docs/pilot/mcp-de.md && grep -qF 'Codex fragt nicht nach, bevor es bleib verwendet. bleib fragt dich, bevor etwas geteilt wird.' docs/pilot/mcp-de.md && grep -q 'tools.bleib_propose_memory' docs/architecture/mcp.md && DOCDIFF="$(git diff -U0 663921f -- docs/pilot/mcp-en.md docs/pilot/mcp-de.md docs/architecture/mcp.md)" && test "$(printf '%s\n' "$DOCDIFF" | grep -c '^-[^-]')" = 0</automated>
  </verify>
  <acceptance_criteria>
- `grep -c 'bleib disconnect codex' docs/pilot/mcp-en.md` -eq 1 [HEAD=0 EXPECT==1 @663921f]
- `grep -c 'bleib disconnect codex' docs/pilot/mcp-de.md` -eq 1 [HEAD=0 EXPECT==1 @663921f]
- `grep -cF 'Codex won’t ask before using bleib' docs/pilot/mcp-en.md` -eq 1 [HEAD=0 EXPECT==1 @663921f]
- `grep -cF 'Codex fragt nicht nach, bevor es bleib verwendet. bleib fragt dich, bevor etwas geteilt wird.' docs/pilot/mcp-de.md` -eq 1 [HEAD=0 EXPECT==1 @663921f]
- `grep -c 'tools.bleib_propose_memory' docs/architecture/mcp.md` -eq 1 [HEAD=0 EXPECT==1 @663921f]
- Deleted-line count in `git diff -U0 663921f -- docs/pilot/mcp-en.md docs/pilot/mcp-de.md docs/architecture/mcp.md` (lines matching `^-[^-]`) -eq 0 [HEAD=0 EXPECT==0 @663921f GUARD MUTATION: editing or deleting any existing line in the three docs, including mcp-en.md line 20 or architecture/mcp.md line 27]
  </acceptance_criteria>
  <done>
- The three new paragraphs are in place, and no existing line in the three docs has changed.
- Commit (not pushed): `docs: explain Codex tool pre-approval and disconnect codex`, with the message ending in the trailer line `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
  </done>
</task>

</tasks>

<threat_model>
## Trust Boundaries

| Boundary | Description |
|----------|-------------|
| bleib CLI → person's Codex config file | bleib edits a file it does not own. A bad write breaks every Codex command. |
| Codex (model-driven tool calls) → bleib connector → extension wallet | Tool input is untrusted. Codex-side pre-approval must not count as wallet consent. |
| Other local processes → Codex config | Concurrent edits or symlink swaps while bleib reads and writes. |
| Repository → public | Code, tests, docs and commit messages are published. |

## STRIDE Threat Register

| Threat ID | Category | Component | Severity | Disposition | Mitigation Plan |
|-----------|----------|-----------|----------|-------------|-----------------|
| T-tku-01 | Tampering | connect routine in wallet/src/client-connect.ts | high | mitigate | Snapshot with symlink and size checks, a symlinked config root refused before any codex call, a digest-checked atomic `writeConfig`, validation via `codex mcp get`, and a byte-exact rollback to B0. Covered by cases (a) and (f). |
| T-tku-02 | Elevation of privilege | approval scope | high | mitigate | Only the three per-tool tables on bleib's own server. No server-wide or global key, and the top-level approval policy is untouched. Case (a) asserts the exact resulting bytes. |
| T-tku-03 | Elevation of privilege | wallet consent | high | mitigate | The wallet stays the consent boundary: the first share needs approval, private kinds always ask, and every release writes a receipt. `mcpRequest`/`askSchema` are strict, so approval-like fields are rejected. Covered by wallet/test/codex-wallet-consent.test.ts. |
| T-tku-04 | Tampering | removeCodexClient | medium | mitigate | Removes only when the command is absolute and the args exactly match `connectorArgs(connectorHome(browser), 'codex')`. Only the exact block is removed, then `codex mcp remove` runs and `get` confirms it is gone. Cases (c) and (e). |
| T-tku-05 | Tampering | existing owner tool settings for bleib's server | medium | mitigate | `codexToolSettings` reports a conflict for any differing form (subtable, dotted key, quoted name, default_tools_approval_mode), and connect refuses before any change. Case (d) and the classifier checks. |
| T-tku-06 | Denial of service | Codex config validity | medium | mitigate | Rollback when Codex can't load the file after the append. The command fails with a plain message. Case (f). |
| T-tku-07 | Information disclosure | public repo content | low | mitigate | No local machine paths, internal job names or personal data in code, tests, docs or commits. Checked by the verification grep below. |
| T-tku-SC | Tampering | npm installs | low | accept | No new dependencies. `npm ci` installs only from the existing lockfile. |
</threat_model>

<verification>
From the checkout root, with Node 24 on PATH (install with `ONNXRUNTIME_NODE_INSTALL=skip npm --prefix wallet ci` only if node_modules is missing):
- `npm --prefix wallet run typecheck` is clean.
- `npm --prefix wallet run lint` is clean.
- `npm --prefix wallet test` passes in full, with at least 53 files (baseline 51 files / 653 tests).
- The diff of `wallet` and `docs` contains no local machine paths [GUARD MUTATION: a local path pasted into code, tests or docs].
- `git log 663921f..HEAD --format=%B | grep -c 'Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>'` prints at least 3 [HEAD=0 EXPECT>=3 @663921f].
- `git status --short` shows no stray files (no leftover probe tests or temp configs), and nothing is pushed.
</verification>

<success_criteria>
- `bleib connect codex` writes exactly bleib's server table and the three per-tool approval tables on bleib's server, and nothing else. Running it again is a byte-identical no-op. It refuses when differing tool settings exist, and it restores the original bytes if Codex can't load the result.
- `bleib disconnect codex [--browser ...]` restores the pre-connect bytes and never touches an entry that isn't bleib's. The output uses the two specified sentences, and the claude-code path is unchanged.
- Connect output for codex contains the specified sentence.
- The wallet consent boundary for a Codex app is proven by tests.
- The EN/DE pilot docs and the architecture doc carry the new paragraphs, and no existing line has changed.
- Typecheck, lint and the full wallet suite pass, and three conventional commits carry the trailer, none of them pushed.
</success_criteria>

<output>
Create `.planning/quick/261204-tku-codex-connect-pre-approves-bleib-tools-a/261204-tku-SUMMARY.md` when done, with `status: complete` in its frontmatter.
</output>
