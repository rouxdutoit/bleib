declare module 'granite-encoder' {
  import type * as ort from 'onnxruntime-web/wasm';
  type Asset = (name: string) => string;
  export function openEncoder(runtime: typeof ort, model: { pooling: 'cls' }, variant: 'dynamic',
    readJson: (name: string) => Promise<unknown>, asset: Asset, backend: 'wasm'): Promise<{
      ids(mode: 'request' | 'save', text: string): number[];
      encode(mode: 'request' | 'save', text: string): Promise<Float32Array>;
    }>;
}
