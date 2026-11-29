import { UserError } from '../../wallet/src/domain';
import { randomBytes } from '../../wallet/src/primitives';
import { actionDigest, credentialId, passkeyAlgorithm, passkeyBytes, passkeyChallengeLifetime, passkeyPublicKey, verifyAssertion, verifyCreation } from './passkey-proof';
import type { RegisteredPasskey } from './vault-crypto';
import type { VaultRoot } from './vault-db';
import { passkeyDomain } from './passkey-rp';

type Challenge = { bytes: number[]; digest: string; id: string; generation?: string; expires: number };
type Pending = Record<string, Challenge>;
const challengeKey = 'vaultPasskeyChallenges';

export class PasskeyActions {
  private queue = Promise.resolve();

  constructor(private readonly storage: Promise<chrome.storage.SessionStorageArea>) {}

  private serial<T>(work: (storage: chrome.storage.SessionStorageArea) => Promise<T>) {
    // Wallet expiry can clear challenges outside the background message queue.
    const run = this.queue.then(async () => work(await this.storage));
    this.queue = run.then(() => {}, () => {});
    return run;
  }

  private async read(storage: chrome.storage.SessionStorageArea): Promise<Pending> {
    return (await storage.get<{ [challengeKey]?: Pending }>(challengeKey))[challengeKey] ?? {};
  }

  private write(storage: chrome.storage.SessionStorageArea, pending: Pending) {
    return Object.keys(pending).length ? storage.set({ [challengeKey]: pending }) : storage.remove(challengeKey);
  }

  clear() {
    return this.serial(storage => storage.remove(challengeKey));
  }

  async start(caller: string, digest: unknown, root: VaultRoot, generation?: string) {
    if (!root.wrappers.passkey?.publicKey || typeof digest !== 'string' || !/^[a-f0-9]{64}$/u.test(digest)) {
      throw new UserError('passkey_failed');
    }
    return this.serial(async storage => {
      const pending = await this.read(storage);
      const now = Date.now();
      for (const [key, challenge] of Object.entries(pending)) if (challenge.expires <= now) delete pending[key];
      if (Object.keys(pending).length >= 32 && !pending[caller]) throw new UserError('unavailable');
      const bytes = [...randomBytes(32)];
      pending[caller] = { bytes, digest, id: root.id, generation, expires: now + passkeyChallengeLifetime };
      await this.write(storage, pending);
      return bytes;
    });
  }

  async consume(caller: string, root: VaultRoot, message: Record<string, unknown>, generation?: string) {
    const ticket = await this.serial(async storage => {
      const pending = await this.read(storage);
      const ticket = pending[caller];
      if (ticket) {
        delete pending[caller];
        await this.write(storage, pending);
      }
      return ticket;
    });
    const { proof, ...action } = message;
    const key = root.wrappers.passkey;
    if (!ticket || !key?.publicKey || ticket.expires <= Date.now() || ticket.id !== root.id ||
        ticket.generation !== generation || ticket.digest !== actionDigest(action)) throw new UserError('passkey_failed');
    return verifyAssertion(key, passkeyBytes(ticket.bytes, 32), proof);
  }
}

export async function registeredPasskey(message: Record<string, unknown>) {
  const data = message.key as Partial<RegisteredPasskey> | undefined;
  if (!credentialId(data?.id) || data.rpId !== passkeyDomain || !passkeyAlgorithm(data.algorithm)) throw new UserError('passkey_failed');
  const key: RegisteredPasskey = { id: data.id, rpId: passkeyDomain, evaluation: [...passkeyBytes(data.evaluation, 32)], algorithm: data.algorithm,
    publicKey: [...passkeyPublicKey(data.publicKey, data.algorithm)] };
  const challenge = passkeyBytes(message.registrationChallenge, 32);
  // One ceremony when the authenticator evaluated PRF during create; otherwise the page's follow-up assertion.
  // A message never carries both, so there is one answer to which output wraps the key.
  if ((message.creation === undefined) === (message.registration === undefined)) throw new UserError('passkey_failed');
  const prf = message.creation !== undefined ? await verifyCreation(key, challenge, message.creation)
    : await verifyAssertion(key, challenge, message.registration);
  return { key, prf };
}

export function clearPasskeyProof(value: unknown) {
  const prf = (value as { prf?: unknown } | undefined)?.prf;
  if (Array.isArray(prf) && prf.length === 32) prf.fill(0);
}
