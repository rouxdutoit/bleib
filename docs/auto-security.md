# 0.9.1 working-rule security review

Reviewed the developer working-rule changes in `c7a6cf7..0ba8ecf` on 26 November 2026. This is a source review and offline regression check of the browser, wallet, native connector and file boundaries.

| Boundary | Checked |
| --- | --- |
| MCP delivery | Strict authenticated request, expiry and replay checks, paired recipient and exact project and pack grant scope, separate manual file approval, capped output and receipt before release. Generic memory lookups exclude working rules. |
| Local file updates | A separate owner choice, the unlocked wallet and the browser-owned native stdin path. The socket accepts sealed request envelopes only. The writer restricts paths to known per-app locations, preserves text outside its markers and rejects conflicting updates. Project, private and pack rules stay off this automatic path. |
| Rules from files | Bounded parsing of owner-selected input, exact review tickets, signed pack content checks, explicit selection and secret filtering. The review found two gaps, now covered by tests in `wallet/test/working-rules.test.ts`. |
| Repetition and hooks | Browser origin and draft matching, own typed prompts, paired opt-in status check before reading hook stdin, a second authorization before recording, encrypted matching features and expiring in-memory suggestions. Saving and undoing use tickets. |

Markdown import now redacts whole armored PGP private key blocks, including an unfinished block, before separating lines. The old split could put a key’s body in an ordinary review row. Project values now reject credentials across folder, Git remote and workspace scopes before they can be stored or exported as rule metadata.

The automatic file is a deliberate local copy readable by other software with access to the user’s files. A connected app can retain approved instructions. A project hint and a configured app name are scope hints from the local OS account. Release acceptance still covers real accounts, actual app installations and signed browsers. [Connector boundary](architecture/mcp.md) · [Earlier security checks](fin-security.md)
