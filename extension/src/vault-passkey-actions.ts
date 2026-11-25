import { UserError } from '../../wallet/src/domain';
import { randomBytes } from '../../wallet/src/primitives';
import { actionDigest, credentialId, passkeyAlgorithm, passkeyBytes, passkeyPublicKey, verifyAssertion } from './passkey-proof';
import type { RegisteredPasskey } from './vault-crypto';
import type { VaultRoot } from './vault-db';

type Challenge = { bytes: Uint8Array<ArrayBuffer>; digest: string; id: string; generation?: string; expires: number };

export class PasskeyActions {
  private pending = new Map<string, Challenge>();

  clear() { this.pending.clear(); }

  start(caller: string, digest: unknown, root: VaultRoot, generation?: string) {
    if (!root.wrappers.passkey?.publicKey || typeof digest !== 'string' || !/^[a-f0-9]{64}$/u.test(digest)) {
      throw new UserError('passkey_failed');
    }
    const now = Date.now();
    for (const [caller, challenge] of this.pending) if (challenge.expires <= now) this.pending.delete(caller);
    if (this.pending.size >= 32 && !this.pending.has(caller)) throw new UserError('unavailable');
    const bytes = randomBytes(32);
    this.pending.set(caller, { bytes, digest, id: root.id, generation, expires: now + 60_000 });
    return [...bytes];
  }

  consume(caller: string, root: VaultRoot, message: Record<string, unknown>, generation?: string) {
    const ticket = this.pending.get(caller);
    this.pending.delete(caller);
    const { proof, ...action } = message;
    const key = root.wrappers.passkey;
    if (!ticket || !key?.publicKey || ticket.expires <= Date.now() || ticket.id !== root.id ||
        ticket.generation !== generation || ticket.digest !== actionDigest(action)) throw new UserError('passkey_failed');
    return verifyAssertion(key, ticket.bytes, proof);
  }
}

export async function registeredPasskey(message: Record<string, unknown>) {
  const data = message.key as Partial<RegisteredPasskey> | undefined;
  if (FIREFOX || !credentialId(data?.id) || !passkeyAlgorithm(data.algorithm)) throw new UserError('passkey_failed');
  const key = { id: data.id, evaluation: [...passkeyBytes(data.evaluation, 32)], algorithm: data.algorithm,
    publicKey: [...passkeyPublicKey(data.publicKey, data.algorithm)] };
  const prf = await verifyAssertion(key, passkeyBytes(message.registrationChallenge, 32), message.registration);
  return { key, prf };
}

export function clearPasskeyProof(value: unknown) {
  const prf = (value as { prf?: unknown } | undefined)?.prf;
  if (Array.isArray(prf) && prf.length === 32) prf.fill(0);
}
