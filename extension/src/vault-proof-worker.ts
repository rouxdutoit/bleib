import { argon2id } from './vault-argon2';

globalThis.addEventListener('message', async ({ data }: MessageEvent<{
  proof: Uint8Array<ArrayBuffer>; salt: Uint8Array<ArrayBuffer>;
}>) => {
  const { proof, salt } = data;
  let key: Uint8Array<ArrayBuffer> | null = null;
  try { key = await argon2id(proof, salt); }
  catch { /* The caller handles a failed derivation. */ }
  finally { proof.fill(0); }
  globalThis.postMessage(key, { transfer: key ? [key.buffer] : [] });
  globalThis.close();
}, { once: true });
