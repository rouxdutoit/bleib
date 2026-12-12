# bleib specifications

- [Import format v2](import-format.md) describes how to bring notes into bleib.
- [Rule packs v1](rule-packs.md) describes how to package and share working rules.

These specifications use the [Apache License, Version 2.0](LICENSE). You can use any licence for your own implementation.

The encrypted wallet and backup format and an SDK will be published here under Apache-2.0. The app in the rest of the repository stays under [AGPL-3.0-or-later](../LICENSE).

The Apache licence does not grant rights to the bleib name or logo.

## bleib-sync/1 Companion notes

The receipt chain rule puts records with working-rule metadata on the local chain. The Companion also uses the local chain when the disclosed kinds include `working-rules` without that metadata, such as a browser projection that includes a working rule. The sync kind allowlist excludes working rules, and the receipt text can contain the rule itself. Keeping the whole receipt local protects that text and its audit trail.

### Replacing several memories

A local replace keeps the logical ID of the new entry (A) and links the old entries to it in local history. In one sync append, write a `revision` for A with A's observed revision parents and other required causal references. For each absorbed logical memory (B and any others), write a `delete` for that memory's own observed revisions with its own tombstone and Undo deadline. Revision parents and tombstones stay within their logical memory. The replace emits no `delete` for A. An absorbed memory that never synced needs no sync operation.

A purge for B scrubs B and its predecessors. The replacement under A stays live. Purging A also scrubs the predecessors kept in A's local replace history.

### Receipt export summary

In `bleib-consent-disclosure/1`, `chain.count` is the total number of verified receipts across the wallet, including the release server chain. `chain.head` is the last receipt recorded in the wallet's non-server journal, or the release server head if the non-server journal is empty. The `chains` array gives the count and head for each individual chain. A single-receipt export retains the wallet-wide verification summary.

### Settling peer deletions

While a device remains enrolled, a pending peer deletion stays encrypted and hidden until a verified purge arrives or a completed catch-up confirms that the memory is still deleted. At catch-up, pass the verified head pin, the full projection and the UTC millisecond time authenticated by that head to `completeRemoteCatchUp`. Peer purge requires that time to be more than 24 hours past `undoUntil`. A head with no authenticated time supplies `null` and leaves the deletion pending. The current protocol headers carry no timestamp. A sync engine must have a verified head-time source before enabling this catch-up purge path.

When the owner turns off sync on the device, or when the device learns of its own verified removal, the sync engine calls `leaveSync` to record the departure and discard its outgoing queue. On the next unlock the wallet purges all still-pending peer deletions, including those whose Undo window is open. It compacts the journal, removes the encrypted memory files and redacts associated v1 receipt text. A device that is merely offline keeps the pending deletion for a possible restore. A disconnected device can act on its removal only after it learns of it. The departed journal refuses further remote applies to that enrollment, so re-enrollment requires a fresh sync enrollment path that preserves the local purge fences.
