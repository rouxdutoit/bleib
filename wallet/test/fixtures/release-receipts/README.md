# Synthetic release wallet

This fixture was generated with the Node wallet at `06604e6bd2b0995b7495e57eea66fdcfa5de2733`, the pre-sync base from the SYNC-03 review. The passphrase `synthetic compat fixture`, the recovery kit, identifiers, notes and receipt contents are public test data. The generator made a fresh wallet without using an existing wallet, pairing or account.

To regenerate, run the following procedure with that revision's `prepareKit` and `Store` APIs. Random keys, file names and IDs will differ.

1. Run `prepareKit` in an empty scratch directory, confirm with the word from the new kit and open the wallet with the test passphrase.
2. Call `putEntry` and `commit` for two revisions of the fictional lighthouse, a fictional kite note and a fictional note to delete. Set `supersededBy` from the first lighthouse entry to the second.
3. Write two release receipts with `chain` omitted, then one release receipt with `chain: 'device'`. Set each `prev_hash` to `lastReceipt`, and set the receipt hash to `sha256(canonical(body))`. Write one independent `chain: 'server'` receipt with `prev_hash: null` using `serverReceipts`. The four bodies and exact computed hashes from this run are in `expected.json`.
4. Save the bytes from `store.backup()` as `backup-v2.age`. Commit a release-format deletion for the fictional note with a future expiry and close the `Store`, leaving the pending deletion in the wallet journal.
5. Save the wallet, the synthetic kit and the expected receipt arrays, chain heads, `verifyReceipts()` proof and four note IDs. The compatibility test copies the wallet before opening it and restores the original encrypted v2 backup to a separate directory.
