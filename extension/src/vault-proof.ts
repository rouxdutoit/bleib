import type { Reply } from './messages';

export const proofChannel = 'vault-passphrase';
export type DeriveKey = (proof: Uint8Array<ArrayBuffer>, salt: Uint8Array<ArrayBuffer>) => Promise<Uint8Array<ArrayBuffer>>;
export type ToOwner = { proof: number[]; salt: number[] } | { reply: Reply };
export type ToVault = { request: Record<string, unknown> } | { key: number[] | null };

export function deriveInWorker(proof: Uint8Array<ArrayBuffer>, salt: Uint8Array<ArrayBuffer>, signal?: AbortSignal) {
  return new Promise<Uint8Array<ArrayBuffer>>((resolve, reject) => {
    if (signal?.aborted) { reject(new Error('Passphrase derivation cancelled')); return; }
    const worker = new Worker(chrome.runtime.getURL('vault-proof-worker.js'));
    const finish = (key?: Uint8Array<ArrayBuffer>) => {
      worker.terminate();
      clearTimeout(timer);
      signal?.removeEventListener('abort', failed);
      if (key?.length === 32) resolve(key);
      else reject(new Error('Passphrase derivation failed'));
    };
    const failed = () => finish();
    const timer = setTimeout(failed, 10_000);
    signal?.addEventListener('abort', failed, { once: true });
    worker.onerror = failed;
    worker.onmessage = ({ data }: MessageEvent<Uint8Array<ArrayBuffer> | null>) => finish(data ?? undefined);
    const bytes = proof.slice();
    try { worker.postMessage({ proof: bytes, salt }, [bytes.buffer]); }
    catch { bytes.fill(0); failed(); }
  });
}
