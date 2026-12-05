import { utf8 } from '../primitives.js';
import { as64, check, decode, from64, limits, protocol, shape, suite, version } from './codec.js';
import { attach, authenticate, checkIdentity, hash, identitySeed, openAt, requireRecipient, same, sealAt } from './crypto.js';
import { established, scoped, validateInstall } from './ops.js';
import type { AgeIdentity, Base64url, Challenge, Install, JournalState, Kit, Pin, RecoveryProof, Scope } from './types.js';

export type KitLanguage = 'en' | 'de';
export type TrustedKitState = Scope & { anchor: Pin; recipient: string; recovery: Base64url };

const kitTitles: Record<KitLanguage, readonly [string, string, string]> = {
  en: ['bleib sync recovery kit', 'Sync age identity', 'Sealed sync recovery data'],
  de: ['bleib Sync-Wiederherstellungspaket', 'Sync-Age-Identität', 'Verschlüsselte Sync-Wiederherstellungsdaten'],
};

// Eight lines: title, protocol, blank, identity label, identity, blank, sealed-data label, sealed data.
export function kitText(language: KitLanguage, identity: AgeIdentity, sealed: Uint8Array) {
  const [title, key, box] = kitTitles[language];
  return [title, protocol, '', key, identity, '', box, as64(sealed), ''].join('\n');
}

const pkcs8Prefix = Uint8Array.from([48, 46, 2, 1, 0, 48, 5, 6, 3, 43, 101, 112, 4, 34, 4, 32]);

// The kit carries the raw recovery seed, so recovery imports it as a signing key. The key is non-extractable by default.
export function recoveryPrivate(seed: Base64url, extractable = false) {
  const bytes = from64(seed);
  check(bytes.length === 32, 'RECOVERY_KEY');
  const pkcs8 = new Uint8Array(48);
  pkcs8.set(pkcs8Prefix);
  pkcs8.set(bytes, 16);
  return crypto.subtle.importKey('pkcs8', pkcs8, 'Ed25519', extractable, ['sign']);
}

// The roster's recovery public key for a seed.
export async function recoveryPublic(seed: Base64url): Promise<Base64url> {
  const { x } = await crypto.subtle.exportKey('jwk', await recoveryPrivate(seed, true));
  check(typeof x === 'string', 'RECOVERY_KEY');
  return x;
}

export async function makeKit(language: KitLanguage, identity: AgeIdentity, clear: unknown) {
  version(clear);
  requireRecipient((clear as { recipient?: unknown }).recipient);
  shape('kit', clear);
  await checkIdentity(identity, clear.recipient);
  check(await recoveryPublic(clear.seed) === clear.recovery, 'RECOVERY_KEY');
  const text = kitText(language, identity, await sealAt('recovery-kit', clear.recipient, clear));
  check(utf8(text).length <= limits.kit, 'PAYLOAD_LIMIT');
  return text;
}

// Parses either locale, with LF or CRLF line ends, and opens the sealed data with the identity printed in the kit.
export async function readKit(text: string): Promise<{ identity: AgeIdentity; clear: Kit }> {
  check(utf8(text).length <= limits.kit, 'PAYLOAD_LIMIT');
  check(!/\r(?!\n)/u.test(text), 'KIT');
  const lines = text.replaceAll('\r\n', '\n').split('\n');
  if (lines.at(-1) === '') lines.pop();
  check(lines.length === 8 && lines[2] === '' && lines[5] === '' &&
    Object.values(kitTitles).some(([title, key, box]) => lines[0] === title && lines[3] === key && lines[6] === box), 'KIT');
  check(lines[1] === protocol, 'UPDATE_REQUIRED');
  const identity = lines[4] ?? '';
  identitySeed(identity);
  const clear = decode(await openAt('recovery-kit', identity, from64(lines[7] ?? '')));
  version(clear);
  shape('kit', clear, 'DECODED_SHAPE');
  await checkIdentity(identity, clear.recipient);
  check(await recoveryPublic(clear.seed) === clear.recovery, 'RECOVERY_KEY');
  return { identity, clear };
}

// Opens a kit against the relay's authenticated head and roster.
export async function openKit(text: string, trusted: TrustedKitState) {
  const { identity, clear } = await readKit(text);
  scoped(trusted, clear);
  check(same(clear.anchor, trusted.anchor), 'RECOVERY_ANCHOR');
  check(trusted.recipient === clear.recipient && clear.recovery === trusted.recovery, 'RECOVERY_KEY');
  return { identity, clear };
}

export const challengeHash = (challenge: Challenge) => hash('recovery-challenge-id', challenge);

export function createChallenge(state: JournalState, nonce: Base64url, expires: number, replacement: Install): Challenge {
  const { pin } = established(state);
  const challenge: unknown = { v: protocol, suite, ...state.scope, epoch: pin.epoch, nonce, anchor: pin, replacement, expires };
  shape('challenge', challenge);
  validateInstall(replacement);
  check(replacement.status === 'active', 'TRANSITION');
  return challenge;
}

export const proveRecovery = (challenge: Challenge, key: CryptoKey): Promise<RecoveryProof> =>
  attach('recovery-challenge-proof', key, { challenge });

// Checks a recovery proof against the current head, the pending challenge and the roster's recovery key.
export async function checkRecovery(state: JournalState, proof: unknown, now: number, pending: Challenge | null | undefined) {
  version((proof as { challenge?: unknown } | null | undefined)?.challenge);
  shape('recoveryProof', proof);
  const { challenge } = proof;
  const { pin, roster } = established(state);
  scoped(state.scope, challenge);
  check(challenge.epoch === pin.epoch, 'EPOCH');
  check(same(challenge.anchor, pin), 'STALE_HEAD', pin);
  check(pending && same(pending, challenge), 'RECOVERY_CHALLENGE');
  check(now < challenge.expires, 'RECOVERY_EXPIRED');
  await authenticate('recovery-challenge-proof', roster.recovery, proof);
}
