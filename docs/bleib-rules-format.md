# bleib rule packs

A rule pack is a local file of working rules, such as a team's writing style or its testing conventions. Review the rules before adding them to your bleib. You can turn each pack rule off. To change it, write a personal rule on the same topic. Your personal rule takes precedence where both rules apply, and the pack rule shows the conflict.

## JSON v1

Name the file `bleib-rules.json`. Start with a name, publisher and positive integer revision. Each rule is one short instruction. `target` defaults to `all`. Coding tools also match `coding`, and ChatGPT, Claude and Gemini also match `chat`. Use a `topic` such as `design` to mark alternatives. A leading `Design:` also establishes that topic. Rules with identical text are offered once. Free-form disagreements without a shared topic need human review.

```json
{
  "format": "bleib-rules",
  "version": 1,
  "name": "Product writing",
  "publisher": "Example Studio",
  "revision": 1,
  "project": { "kind": "remote", "value": "https://example.com/studio/product.git" },
  "rules": [
    { "text": "Use plain words and write in the active voice.", "target": "all", "topic": "copy" },
    { "text": "Testing: Run the focused tests before review.", "target": "coding" }
  ]
}
```

Use an absolute `folder`, a credential-free Git `remote` or a named `workspace`. A pack can declare one shared project. A rule that also declares a project must match it. A coding tool's connector uses its local directory, the containing repository and its locally configured `origin` remote. It can also match a workspace passed in `BLEIB_RULES_WORKSPACE`. A client started from a different directory may need explicit file sync. Browser chats have no coding project to match, so only unscoped rules are offered there today.

A newer accepted revision takes precedence for the same publisher, name, signing key and scope. Each added revision enters review. The connector asks before it delivers a pack that the current app and project approval did not cover. In browser chats, packs stay in the confirmation flow. Secret-like rules are left out of import. Rules with paths or hostnames need review and retain the wallet's sensitive-sharing checks.

## JSON Schema

```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "$id": "https://bleib.dev/schemas/bleib-rules-v1.json",
  "type": "object",
  "additionalProperties": false,
  "required": ["format", "version", "name", "publisher", "revision", "rules"],
  "properties": {
    "format": { "const": "bleib-rules" },
    "version": { "const": 1 },
    "name": { "type": "string", "minLength": 1, "maxLength": 100 },
    "publisher": { "type": "string", "minLength": 1, "maxLength": 100 },
    "revision": { "type": "integer", "minimum": 1, "maximum": 9007199254740991 },
    "project": { "$ref": "#/$defs/project" },
    "rules": { "type": "array", "minItems": 1, "maxItems": 120, "items": { "$ref": "#/$defs/rule" } },
    "signature": {
      "type": "object", "additionalProperties": false, "required": ["key", "value"],
      "properties": {
        "key": { "type": "string", "pattern": "^[A-Za-z0-9_-]{43}$" },
        "value": { "type": "string", "pattern": "^[A-Za-z0-9_-]{86}$" }
      }
    }
  },
  "$defs": {
    "project": {
      "type": "object", "additionalProperties": false, "required": ["kind", "value"],
      "properties": {
        "kind": { "enum": ["folder", "remote", "workspace"] },
        "value": { "type": "string", "minLength": 1, "maxLength": 350 }
      }
    },
    "rule": {
      "type": "object", "additionalProperties": false, "required": ["text"],
      "properties": {
        "text": { "type": "string", "minLength": 1, "maxLength": 500 },
        "target": { "enum": ["all", "coding", "chat"] },
        "topic": { "type": "string", "pattern": "^[a-z0-9][a-z0-9-]{0,47}$" },
        "project": { "$ref": "#/$defs/project" }
      }
    }
  }
}
```

Files can be up to 24 KiB. The reader also checks the text for control characters, markup and secrets, and normalizes project scopes. For signed JSON, sign the UTF-8 bytes of the object without the `signature` field. Sort all object keys in UTF-16 order, leave arrays in order and serialize as compact JSON with JavaScript `JSON.stringify` escaping and number formatting. Encode the raw 32-byte Ed25519 public key and 64-byte signature as unpadded base64url. A signature checks integrity against that key. The person still decides whether to trust the publisher and the rules.

## Markdown

Use `bleib-rules.md` for an unsigned pack. Start with these three lines. Headings and list items below supply the individual rules. The project can be chosen during import.

```markdown
# Product writing
Publisher: Example Studio
Version: 1

## Copy
- Use plain words and write in the active voice.
```

Personal files such as `CLAUDE.md`, `AGENTS.md`, `.cursorrules`, Cursor `.mdc` files and `GEMINI.md` also use the local import review. Project build commands need a project before they can be saved. In the browser, choose the project in the import sheet. From a terminal, adding `--project <path>` supplies it explicitly.

## Delivery and managed files

The connector returns up to 16 matching rules in a 1,800-byte rule body. The server offers the body in MCP `instructions`, `bleib://working-rules` and `bleib_working_rules`. The first delivery needs approval for that app and any matching project scopes. Each release writes a receipt with the tool, project hint and count before returning the rules. Clients may consume the optional `instructions` field differently. Use the resource, tool or file sync if needed. [MCP initialization lifecycle](https://modelcontextprotocol.io/specification/2025-11-25/basic/lifecycle)

Choose **Keep everyday rules current in the local file** when connecting a coding tool. While your bleib is unlocked, the native host refreshes the managed block when eligible rules change. It checks again on unlock. The automatic copy contains global, everyday personal rules for coding tools. Project rules, team packs and private rules keep their approval paths. The local copy remains readable by the app while your bleib is locked.

For manual updates, use `npx @bleib/wallet sync claude-code|codex|cursor|gemini [--project <path>] [--browser chrome|edge|firefox]`. Unlock your bleib, approve the local file action and review the terminal diff. `--remove` removes the managed block. Turn off automatic file updates for the app first if you want the user-level block to stay removed. Text outside the block is preserved. `npx @bleib/wallet import-rules <file> [--project <path>]` stages an import under Review using an existing coding app connection. The Review card and sheet name the app that sent the file, every row starts unticked, and the trailing button says which app gets the rules. Saved rows carry the app's ID and reach only that app's session rules and local file, never chat AIs or other tools, until the person edits them. Each app can keep two files waiting, and an app's file never replaces a review the person started.

| Tool | User file | Project file |
| --- | --- | --- |
| Claude Code | `~/.claude/CLAUDE.md` | `CLAUDE.md` |
| Codex CLI | `~/.codex/AGENTS.md` | `AGENTS.md` |
| Cursor | `~/.cursor/rules/bleib.mdc` | `.cursor/rules/bleib.mdc` |
| Gemini CLI | `~/.gemini/GEMINI.md` | `GEMINI.md` |

These are the tools' default locations. Editor settings, custom homes and closer project files can affect which rules a tool reads. A new Cursor file gets the front matter required for an always-applied rule. Removing the block leaves that front matter and any existing text in place. [Claude Code memory](https://code.claude.com/docs/en/memory) · [Codex instructions](https://learn.chatgpt.com/docs/agent-configuration/agents-md) · [Cursor rules](https://prod.cursor.com/help/customization/rules) · [Gemini CLI instructions](https://geminicli.com/docs/cli/gemini-md/)

Cursor also has account-wide User Rules in its settings. bleib writes the documented local file. Cursor may find that file only while working in a folder under the home directory. Use `--project` for a workspace elsewhere. [Cursor local rules discovery](https://forum.cursor.com/t/why-can-t-i-see-my-rules-i-have-to-go-into-the-settings-to-find-them-previously-restarting-cursor-would-make-them-load-but-now-they-simply-dont-show-up-at-all/168811/9)

## Later

Central distribution, admin policy and organization-wide audit are planned paid capabilities. In chat, company voice rules currently behave like other offered preferences. Automatic work and personal separation and work-account-only pack delivery are reserved for later.
