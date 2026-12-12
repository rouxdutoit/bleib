# bleib specifications

- [Import format v2](import-format.md) describes how to bring notes into bleib.
- [Rule packs v1](rule-packs.md) describes how to package and share working rules.

These specifications use the [Apache License, Version 2.0](LICENSE). You can use any licence for your own implementation.

The encrypted wallet and backup format and an SDK will be published here under Apache-2.0. The app in the rest of the repository stays under [AGPL-3.0-or-later](../LICENSE).

The Apache licence does not grant rights to the bleib name or logo.

## bleib-sync/1 Companion notes

The receipt chain rule puts records with working-rule metadata on the local chain. The Companion also uses the local chain when the disclosed kinds include `working-rules` without that metadata, such as a browser projection that includes a working rule. The sync kind allowlist excludes working rules, and the receipt text can contain the rule itself. Keeping the whole receipt local protects that text and its audit trail.
