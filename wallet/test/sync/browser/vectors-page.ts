// Browser entry for the real-browser vector replay. run-vectors.mjs bundles it for the browser and passes the corpus in.
import { from64 } from '../../../src/sync/codec.js';
import { readCctv, verifyVectors, type Corpus } from '../support/vectors.js';

async function runBleibSyncVectors(files: Corpus, cctv: Record<string, string>) {
  const started = performance.now();
  const parsed = Object.fromEntries(Object.entries(cctv).map(([name, bytes]) => [name, readCctv(from64(bytes))]));
  const counts = await verifyVectors(files, parsed);
  return { ...counts, milliseconds: Math.round(performance.now() - started), userAgent: navigator.userAgent,
    secureContext: isSecureContext };
}

(globalThis as unknown as Record<string, unknown>).runBleibSyncVectors = runBleibSyncVectors;
