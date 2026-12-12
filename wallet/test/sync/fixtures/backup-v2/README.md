# v2 backup fixture

`backup.json` is the plaintext of a real v2 backup (`formatVersion: 2`), as bleib 0.10.0 writes it. It was made at
commit `b80fef9d` by driving the wallet's own code paths on a synthetic wallet, and then decrypting the backup file:

- a browser save from ChatGPT, owner saves of an everyday and a Private memory, an edited memory and a sensitive one;
- one working rule;
- one ChatGPT browser release, inserted and sent, and two Claude Code working-rules reads.

Its three receipts are release receipts with no `chain` field (the legacy chain). The working-rules receipts keep the
plain `project` field, as v2 does. Every value is fictional. Do not regenerate it with later code: it pins the v2 format.
