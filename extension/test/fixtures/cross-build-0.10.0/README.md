# bleib 0.10.0 browser fixtures

Build `8bfe4e3d8df2b0a155b8a26592cc73de15709894` (0.10.0) makes these fixtures in fresh, disposable Chrome profiles. The capture uses the extension’s normal setup, a local ChatGPT page fixture and the downloads in Settings → Backup and Recovery. Each vault contains the everyday memory “I prefer aisle seats.”, the Private memory “I prefer quiet hotels.”, and a manual ChatGPT receipt for sending the everyday memory. The passphrase used for testing is `synthetic cross build 0.10.0 passphrase`.

- `vault.json` contains the encrypted `bleib-vault` IndexedDB records. Base64 preserves each byte array for seeding Chrome’s extension storage before unlock.
- `backup.age` and `kit.txt` are the encrypted backup and recovery kit downloaded through the old build’s UI. Restore reads these files in a separate, empty profile.
- `expected.json` records the synthetic memories, Private flags and receipt as read from the unlocked old build.
- `passkey/authenticator.json` contains the throwaway CDP credential and the PRF result returned by the old vault’s virtual authenticator. Chrome’s CDP export carries the signing key and omits the PRF state. The upgraded vault receives a fresh Chrome-signed assertion with the captured PRF result for the original credential, relying party and salt. The credential and recovery kits are public test material for these fixtures only.

To regenerate, build the exact old revision with `npm run build` in `extension/`. Set `BLEIB_CHROME` to the cached Chrome for Testing executable. From the current `extension/` directory, run the following under the browser lock with a temporary output directory, then review the resulting files before replacing the fixtures.

```sh
node test/chrome-cross-build.mjs --capture "$OLD_DIST_CHROME" "$OUTPUT"
```
