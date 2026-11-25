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

export function recoveryText(identity: string, word = '') {
  return ['bleib recovery kit', '',
    'Keep this private and save it outside this device with a backup of your encrypted wallet.',
    `Recovery key: ${identity}`, ...(word ? [`Confirmation word: ${word}`] : []), '',
  ].join('\n');
}
