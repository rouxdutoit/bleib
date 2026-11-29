import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cp, mkdir, readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { build } from 'esbuild';

const bundle = 'granite-97m-a-int8-96';
const manifestHash = '168a3d32dd22c05b5fb7c690338beb652d9607b60b974a477dc0adb8ddc286be';
const runtimeFiles = ['ort-wasm-simd-threaded.wasm', 'ort-wasm-simd-threaded.mjs'];

export async function graniteBundle() {
  const selection = process.env.BLEIB_MODEL ?? (process.env.BLEIB_MINILM === '1' ? 'granite' : '');
  if (!selection) return;
  if (selection !== 'granite') throw new Error('BLEIB_MODEL must be granite or empty.');
  const source = resolve(process.env.BLEIB_GRANITE_DIR ??
    join(homedir(), '.cache/bleib-codex-tmp/granite', bundle));
  const json = async name => JSON.parse(await readFile(join(source, name), 'utf8'));
  try {
    const checksums = await readFile(join(source, 'SHA256SUMS'));
    if (createHash('sha256').update(checksums).digest('hex') !== manifestHash) {
      throw new Error('The Granite checksum manifest does not match the pinned bundle.');
    }
    execFileSync('sha256sum', ['--strict', '--quiet', '-c', 'SHA256SUMS'], { cwd: source, stdio: 'inherit' });
  } catch (cause) {
    throw new Error(`Could not verify Granite at ${source}. Follow the bundle instructions in extension/README.md.`, { cause });
  }
  const config = await json('model-config.json');
  const profile = await json(config.profile);
  const { operating } = await json(config.rankFloors);
  // The verified encoder embeds these settings. Refuse a bundle with a different profile.
  if (profile.graphOptimizationLevel !== 'all' || profile.maxTokens !== 96) throw new Error('Unexpected Granite encoder profile.');
  return { source, config, floors: operating.floors };
}

export async function packageGranite(outdir, { source, config }) {
  const assets = join(outdir, 'picker/granite');
  const files = [config.encoder, config.profile, config.rankFloors, 'model-config.json',
    'tokenizer.json', 'tokenizer_config.json', 'save-int8.onnx', 'request-int8.onnx',
    'UPSTREAM-LICENSE.txt', 'THIRD-PARTY.md'];
  await mkdir(join(assets, 'onnx'), { recursive: true });
  const [{ metafile }] = await Promise.all([
    buildGraniteWorker('src/picker-worker.ts', outdir, { source, config }),
    ...files.map(name => cp(join(source, name), join(assets, name))),
    ...runtimeFiles.map(name => cp(join('node_modules/onnxruntime-web/dist', name), join(assets, name))),
    cp('../wallet/picker/LICENSE-ONNXRUNTIME', join(assets, 'LICENSE-ONNXRUNTIME')),
    cp('node_modules/@huggingface/tokenizers/LICENSE', join(assets, 'LICENSE-TOKENIZERS')),
  ]);
  return metafile;
}

export function buildGraniteWorker(entry, outdir, { source, config }) {
  return build({ entryPoints: [entry], bundle: true, minify: true, format: 'esm', target: 'chrome116', outdir,
    conditions: ['onnxruntime-web-use-extern-wasm'], nodePaths: [resolve('node_modules')],
    alias: { 'granite-encoder': join(source, 'encoder.mjs') }, define: { GRANITE_ENCODER_PATH: JSON.stringify(config.encoder) }, metafile: true });
}
