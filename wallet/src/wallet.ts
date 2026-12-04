import { installedClients, writeClientConnection } from './client-connect.js';
import { LocalPicker } from './picker.js';
import { clientName } from './setup.js';
import { recover, recoveryKit, Store, verifyPassphrase } from './store.js';
import { WalletCore, type WalletOptions } from './wallet-core.js';
import { readWorkspace } from './workspace-import.js';

export { proposalTitle, referencePattern, referencePrefix } from './wallet-core.js';

const bundledPicker = new LocalPicker(async () => (await import('./minilm.js')).openMiniLM());

export class Wallet extends WalletCore {
  constructor(home: string, origin: string, options: Omit<WalletOptions, 'picker'> & {
    picker?: LocalPicker;
    beforeCommit?: Parameters<typeof Store.unlock>[2];
  }) {
    super(home, {
      unlock: passphrase => Store.unlock(home, passphrase, options.beforeCommit),
      verify: passphrase => verifyPassphrase(home, passphrase),
      recoveryKit: (passphrase, language) => recoveryKit(home, passphrase, language),
      recover: (identity, passphrase) => recover(home, identity, passphrase),
      migrate: (identity, passphrase, replacement) => Store.rotate(home, passphrase, identity, replacement),
      finishMigration: () => Store.eraseSupersededData(home),
      workspace: readWorkspace,
      clients: installedClients,
      clientName,
      writeClient: (name, digest, credential, cli) => writeClientConnection(clientName(name), digest, {
        home, origin, credential, executable: process.execPath, cli,
      }),
    }, { ...options, picker: options.picker ?? bundledPicker });
  }
}
