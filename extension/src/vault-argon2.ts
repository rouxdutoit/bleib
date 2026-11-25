import binary from 'argon2-browser/dist/argon2-simd.wasm';

const memoryKiB = 48 * 1024;
const iterations = 2;
type Argon2Exports = {
  c: WebAssembly.Memory;
  d: () => void;
  e: (time: number, memory: number, lanes: number, password: number, passwordLength: number,
    salt: number, saltLength: number, hash: number, hashLength: number, encoded: number,
    encodedLength: number, type: number, version: number) => number;
  f: (size: number) => number;
};
let compiled: Promise<WebAssembly.Module> | undefined;

export async function argon2id(proof: Uint8Array<ArrayBuffer>, salt: Uint8Array<ArrayBuffer>) {
  // These imports and exports are the ABI of the pinned reference-C build.
  // A fresh instance keeps the passphrase and Argon2 working memory out of a cached heap.
  let wasm: Argon2Exports;
  const instance = await WebAssembly.instantiate(await (compiled ??= WebAssembly.compile(binary)), { a: {
    a: (target: number, source: number, size: number) => {
      new Uint8Array(wasm.c.buffer).copyWithin(target, source, source + size);
    },
    b: (size: number) => {
      if (size > (memoryKiB + 32 * 1024) * 1024) return 0;
      try {
        wasm.c.grow(Math.ceil((size - wasm.c.buffer.byteLength) / 65536));
        return 1;
      } catch { return 0; }
    },
  } });
  wasm = instance.exports as unknown as Argon2Exports;
  try {
    wasm.d();
    const hashLength = 32;
    const password = wasm.f(proof.length);
    const saltPtr = wasm.f(salt.length);
    const hash = wasm.f(hashLength);
    if (!password || !saltPtr || !hash) throw new Error('Argon2 allocation failed');
    const heap = new Uint8Array(wasm.c.buffer);
    heap.set(proof, password);
    heap.set(salt, saltPtr);
    if (wasm.e(iterations, memoryKiB, 1, password, proof.length, saltPtr, salt.length, hash, hashLength, 0, 0, 2, 0x13) !== 0) {
      throw new Error('Argon2 derivation failed');
    }
    return new Uint8Array(wasm.c.buffer, hash, hashLength).slice();
  } finally {
    new Uint8Array(wasm.c.buffer).fill(0);
  }
}
