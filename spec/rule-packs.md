<!-- SPDX-License-Identifier: Apache-2.0 -->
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

Personal files such as `CLAUDE.md`, `AGENTS.md`, `.cursorrules`, Cursor `.mdc` files, `GEMINI.md` and a skill's `SKILL.md` also use the local import review. Project build commands need a project before they can be saved. In the browser, choose the project in the import sheet. From a terminal, adding `--project <path>` supplies it explicitly.

## Delivery and managed files

The connector returns up to 16 matching rules in a 1,800-byte rule body. The server offers the body in MCP `instructions`, `bleib://working-rules` and `bleib_working_rules`. The first delivery needs approval for that app and any matching project scopes. Each release writes a receipt with the tool, project hint and count before returning the rules. Clients may consume the optional `instructions` field differently. Use the resource, tool or file sync if needed. [MCP initialization lifecycle](https://modelcontextprotocol.io/specification/2025-11-25/basic/lifecycle)

Choose **Keep everyday rules current in the local file** when connecting a coding tool. While your bleib is unlocked, the native host refreshes the managed block when eligible rules change. It checks again on unlock. The automatic copy contains global, everyday personal rules for coding tools. Project rules, team packs and private rules keep their approval paths. The local copy remains readable by the app while your bleib is locked.

For manual updates, use `npx @bleib/wallet sync claude-code|codex|cursor|gemini [--project <path>] [--browser chrome|edge|firefox]`. Unlock your bleib, approve the local file action and review the terminal diff. `--remove` removes the managed block. Turn off automatic file updates for the app first if you want the user-level block to stay removed. Text outside the block is preserved. `npx @bleib/wallet import-rules <file> [--project <path>]` stages an import under Review using an existing coding app connection. The file can also be a `SKILL.md` or a skill `.zip`. The Review card and sheet name the app that sent the file, every row starts unticked, and the trailing button says which app gets the rules. Saved rows carry the app's ID and reach only that app's session rules and local file, never chat AIs or other tools, until the person edits them. Each app can keep two files waiting, and an app's file never replaces a review the person started.

| Tool | User file | Project file |
| --- | --- | --- |
| Claude Code | `~/.claude/CLAUDE.md` | `CLAUDE.md` |
| Codex CLI | `~/.codex/AGENTS.md` | `AGENTS.md` |
| Cursor | `~/.cursor/rules/bleib.mdc` | `.cursor/rules/bleib.mdc` |
| Gemini CLI | `~/.gemini/GEMINI.md` | `GEMINI.md` |

These are the tools' default locations. Editor settings, custom homes and closer project files can affect which rules a tool reads. A new Cursor file gets the front matter required for an always-applied rule. Removing the block leaves that front matter and any existing text in place. [Claude Code memory](https://code.claude.com/docs/en/memory) · [Codex instructions](https://learn.chatgpt.com/docs/agent-configuration/agents-md) · [Cursor rules](https://prod.cursor.com/help/customization/rules) · [Gemini CLI instructions](https://geminicli.com/docs/cli/gemini-md/)

Cursor also has account-wide User Rules in its settings. bleib writes the documented local file. Cursor may find that file only while working in a folder under the home directory. Use `--project` for a workspace elsewhere. [Cursor local rules discovery](https://forum.cursor.com/t/why-can-t-i-see-my-rules-i-have-to-go-into-the-settings-to-find-them-previously-restarting-cursor-would-make-them-load-but-now-they-simply-dont-show-up-at-all/168811/9)

## Skills

bleib also writes one [Agent Skill](https://agentskills.io/specification), `bleib-rules`. Claude Code, Codex CLI and Gemini CLI read the same folder format. Its `SKILL.md` has three frontmatter fields: `name: bleib-rules`, a `description` that tells the agent to apply the rules on every task, and `metadata.bleib-revision`, which increases with each change. The body lists the rules, one per line.

```markdown
---
name: bleib-rules
description: The person's standing working rules, kept in their bleib. Apply them on every task, in every reply and every change, unless the person says otherwise in the conversation.
metadata:
  bleib-revision: "3"
---
# Working rules

Follow these standing rules from the person's bleib on every task. A rule the person gives in the conversation takes precedence.

- Use plain words and write in the active voice.
```

| Tool | User folder | Project folder |
| --- | --- | --- |
| Claude Code | `~/.claude/skills/bleib-rules/` | `.claude/skills/bleib-rules/` |
| Codex CLI and Gemini CLI | `~/.agents/skills/bleib-rules/` | `.agents/skills/bleib-rules/` |

The skill adds to the managed block and does not replace it. An agent loads a skill when its description fits the task, while it reads the block every time. Cursor keeps only its rule file. [Claude Code skills](https://code.claude.com/docs/en/skills) · [Codex skills](https://learn.chatgpt.com/docs/build-skills) · [Gemini CLI skills](https://geminicli.com/docs/cli/skills/)

While **Keep everyday rules current in the local file** is on, the native host updates the skill with the block after a rule change and on unlock. Claude Code's skill holds the same rules as its block. Codex CLI and Gemini CLI both read `~/.agents/skills`, so that folder leaves out rules an app sent for itself. It stays empty while an owner rule blocks either app. Other tools that read `~/.agents/skills` can also see it. The folder belongs to bleib, which rewrites its `SKILL.md` whole and removes the folder when no rules remain. bleib never changes other skills, and it leaves a `bleib-rules` folder alone if bleib did not write its `SKILL.md`.

`sync` shows the skill change below the block diff and applies both after one confirmation. With `--project`, it writes the project folder, which can be committed with the repository. `--remove` removes the block and the skill.

To import, choose a `SKILL.md` in the bleib window, or run `npx @bleib/wallet import-rules <SKILL.md or skill zip>`. `import-rules --skills` reads `~/.claude/skills`, `~/.agents/skills` and `~/.gemini/skills`. With `--project <path>`, it reads the same three folders in that project instead. Several skills enter Review as one combined `SKILL.md` with a section for each skill. A skill needs a valid `name` and `description`, and the name must match its folder. bleib skips its own `bleib-rules` skill and the Claude.ai skills that Claude Code keeps in `~/.claude/skills/synced`. The body goes through the same review, secret and markup checks as any other rules file. A skill zip can be up to 8 MB with up to 500 entries. bleib opens only the top-level `SKILL.md` files, each up to 24 KiB. It refuses archives with unsafe paths, encryption, checksum mismatches or sizes typical of zip bombs.

### Claude, ChatGPT and Gemini apps

Chat AIs already receive the person's rules through bleib's ask at the message box. An export only adds the rules to the vendor app's own settings. bleib can prepare a `bleib-rules.zip` with the single top-level `bleib-rules/` folder. Upload it in Claude under Customize → Skills, in ChatGPT Business, Enterprise or Edu under Skills → Upload, and in the Gemini web or Mac app under Customize → Skills. For personal instructions, bleib prepares text that fits each field, with whole rules in priority order:

| Field | Characters |
| --- | --- |
| ChatGPT custom instructions, Free and Go | 1,500 |
| ChatGPT custom instructions, paid plans | 5,000 |
| Claude, Instructions for Claude | 5,000 |
| Gemini, Your instructions for Gemini | 5,000 |

OpenAI publishes its limits. Anthropic and Google publish none, so bleib uses 5,000 to keep the text easy to review. Both exports contain everyday rules for all apps or chat only. Project rules, team packs, private rules and rules an app sent for itself stay out. [ChatGPT custom instructions](https://help.openai.com/en/articles/8096356-chatgpt-custom-instructions) · [Skills in Claude](https://support.claude.com/en/articles/12512180-use-skills-in-claude) · [Gemini skills](https://support.google.com/gemini/answer/18560919)

## Later

Central distribution, admin policy and organization-wide audit are planned paid capabilities. In chat, company voice rules currently behave like other offered preferences. Automatic work and personal separation and work-account-only pack delivery are reserved for later.
