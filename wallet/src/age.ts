import { Decrypter, Encrypter } from 'age-encryption';
export { generateIdentity, identityToRecipient } from 'age-encryption';

export async function seal(recipient: string, plaintext: string) {
  const encrypt = new Encrypter();
  encrypt.addRecipient(recipient);
  return encrypt.encrypt(plaintext);
}

export async function unseal(identity: string, ciphertext: Uint8Array) {
  const decrypt = new Decrypter();
  decrypt.addIdentity(identity);
  return decrypt.decrypt(ciphertext, 'text');
}

const kitText = {
  en: { title: 'bleib recovery kit', keep: 'Keep this file private and outside this device, together with an encrypted backup of your bleib.',
    use: 'With this file and your backup you get your memories back, even without your passkey or passphrase.',
    key: 'Recovery key', word: 'Confirmation word' },
  de: { title: 'Wiederherstellungspaket für bleib',
    keep: 'Bewahre diese Datei privat und außerhalb dieses Geräts auf, zusammen mit einer verschlüsselten Sicherung deines bleib.',
    use: 'Mit dieser Datei und deiner Sicherung bekommst du deine Erinnerungen zurück, auch ohne Passkey oder Passphrase.',
    key: 'Wiederherstellungsschlüssel', word: 'Bestätigungswort' },
} as const;

// The kit is written in the person's language. Its key line keeps a fixed label per language, so every reader below
// finds the key in a kit saved in either language.
export function recoveryText(identity: string, word = '', language: 'en' | 'de' = 'en') {
  const text = kitText[language];
  return [text.title, '', text.keep, text.use, '',
    `${text.key}: ${identity}`, ...(word ? [`${text.word}: ${word}`] : []), '',
  ].join('\n');
}

export const recoveryKeyLine = /^(?:Recovery key|Wiederherstellungsschlüssel): (AGE-SECRET-KEY-1[A-Z0-9]{58})\r?$/mu;
