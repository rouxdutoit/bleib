import { bech32 } from '@scure/base';
import { Decrypter, Encrypter, generateHybridIdentity, identityToRecipient as ageRecipient } from 'age-encryption';
import { UserError } from './domain.js';

export class HybridFormatError extends UserError {}
export class OldTestFormatError extends HybridFormatError {}
export const oldTestWallet = 'This wallet was made by an older test version of bleib and cannot be opened here; start a new wallet in a different folder and your old files will be left untouched.';
export const oldTestBackup = {
  en: 'This backup was made by an older test version of bleib and cannot be opened here; start a new wallet in a different folder and your old files will be left untouched.',
  de: 'Diese Sicherung wurde mit einer älteren Testversion von bleib erstellt und kann hier nicht geöffnet werden; erstelle ein neues bleib in einem anderen Ordner, deine alten Dateien bleiben unverändert.',
} as const;
export const hybridRecipientRequired = 'Use a bleib encryption recipient that starts with age1pq1.';
export const hybridFileRequired = 'Choose a bleib encrypted file with one hybrid recipient.';
export const hybridWalletRequired = 'Open a bleib wallet that uses hybrid encryption.';
export const hybridIdentityRequired = {
  en: 'Use a bleib recovery key that starts with AGE-SECRET-KEY-PQ-1.',
  de: 'Verwende einen bleib-Wiederherstellungsschlüssel, der mit AGE-SECRET-KEY-PQ-1 beginnt.',
} as const;

// Keep the generator name used by the extension while making the upstream choice explicit.
export { generateHybridIdentity, generateHybridIdentity as generateIdentity };
export const hybridIdentityLength = 77;

function bech32Size(value: string, prefix: string, length: number, bytes: number) {
  if (value.length !== length || !value.startsWith(prefix)) return false;
  try {
    const { words } = bech32.decode(value, length);
    // fromWords checks that the trailing conversion bits are canonical.
    return bech32.fromWords(words).length === bytes;
  } catch {
    return false;
  }
}

export function isHybridIdentity(value: string) {
  return /^[A-Z0-9-]{77}$/u.test(value) && bech32Size(value, 'AGE-SECRET-KEY-PQ-1', hybridIdentityLength, 32);
}

export function isHybridRecipient(value: string) {
  return /^[a-z0-9]{1959}$/u.test(value) && bech32Size(value, 'age1pq1', 1959, 1216);
}

export function requireHybridIdentity(identity: string) {
  if (!isHybridIdentity(identity)) throw new HybridFormatError(hybridIdentityRequired.en);
}

export async function identityToRecipient(identity: string) {
  requireHybridIdentity(identity);
  return ageRecipient(identity);
}

// Read at most 2 KiB. A binary age v1 header for this recipient has one stanza line,
// a 32-byte stanza body, and then the MAC. The immediate MAC excludes every extra stanza.
const headerLimit = 2048;
const hybridHeader = /^age-encryption\.org\/v1\n-> mlkem768x25519 [A-Za-z0-9+/]{1494}\n[A-Za-z0-9+/]{43}\n--- [A-Za-z0-9+/]{43}\n/u;
const headerDecoder = new TextDecoder('utf-8', { ignoreBOM: true });
const classicalHeader = /^age-encryption\.org\/v1\n-> X25519 [A-Za-z0-9+/]{43}\n[A-Za-z0-9+/]{43}\n--- [A-Za-z0-9+/]{43}\n/u;

// Only recognize the old single-recipient format; mixed or malformed files retain the normal refusal.
export function rejectOldTestBackup(ciphertext: Uint8Array, language: 'en' | 'de' = 'en') {
  if (classicalHeader.test(headerDecoder.decode(ciphertext.subarray(0, headerLimit)))) {
    throw new OldTestFormatError(oldTestBackup[language]);
  }
}

export function requireHybridAgeHeader(ciphertext: Uint8Array) {
  if (!hybridHeader.test(headerDecoder.decode(ciphertext.subarray(0, headerLimit)))) {
    throw new HybridFormatError(hybridFileRequired);
  }
}

export async function seal(recipient: string, plaintext: string) {
  if (!isHybridRecipient(recipient)) throw new HybridFormatError(hybridRecipientRequired);
  const encrypt = new Encrypter();
  encrypt.addRecipient(recipient);
  return encrypt.encrypt(plaintext);
}

export async function unseal(identity: string, ciphertext: Uint8Array) {
  requireHybridIdentity(identity);
  requireHybridAgeHeader(ciphertext);
  const decrypt = new Decrypter();
  decrypt.addIdentity(identity);
  return decrypt.decrypt(ciphertext, 'text');
}

const kitText = {
  en: { title: 'bleib recovery kit', keep: 'Keep this key private. Save this file outside this device with your encrypted backup.',
    use: 'To get your memories back, select your encrypted backup and this file in bleib.',
    key: 'Recovery key', word: 'Confirmation word' },
  de: { title: 'Wiederherstellungspaket für bleib', keep: 'Halte diesen Schlüssel geheim. Bewahre diese Datei zusammen mit deiner verschlüsselten Sicherung außerhalb dieses Geräts auf.',
    use: 'Wähle deine verschlüsselte Sicherung und diese Datei in bleib aus, um deine Erinnerungen wiederherzustellen.',
    key: 'Wiederherstellungsschlüssel', word: 'Bestätigungswort' },
} as const;

export function recoveryText(identity: string, word = '', language: 'en' | 'de' = 'en') {
  requireHybridIdentity(identity);
  const text = kitText[language];
  return [text.title, '', text.keep, text.use, '', text.key, identity,
    ...(word ? ['', `${text.word}: ${word}`] : []), '',
  ].join('\n');
}

// Retain the match shape for the extension until it switches to the complete parser.
export const recoveryKeyLine = /^(?:Recovery key|Wiederherstellungsschlüssel)\r?\n(AGE-SECRET-KEY-PQ-1[02-9AC-HJ-NP-Z]{58})(?=\r?\n|(?![\s\S]))/mu;
export const recoveryKitLimit = 8192;

export function parseRecoveryKit(kit: string) {
  if (kit.length > recoveryKitLimit || /\r(?!\n)/u.test(kit)) return;
  const identity = recoveryKeyLine.exec(kit)?.[1];
  // Count key markers independently so a second key, even a partial or classical one, fails closed.
  if (identity && kit.match(/AGE-(?:SECRET-KEY-|PLUGIN-)/giu)?.length === 1 && isHybridIdentity(identity)) return identity;
}
