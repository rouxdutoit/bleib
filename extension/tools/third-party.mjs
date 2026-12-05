import { readFile } from 'node:fs/promises';
import { combineNotices, noticeSection as section } from '../../wallet/tools/bundled-licences.mjs';
export { bundledPackages, noticeFile } from '../../wallet/tools/bundled-licences.mjs';

// Components that ship as files or inlined data rather than through an npm import.
const assets = [
  { name: 'Inter', license: 'OFL-1.1', source: 'https://github.com/rsms/inter',
    use: 'The interface font (fonts/inter-latin-variable.woff2).', text: 'assets/fonts/OFL.txt' },
  { name: 'LobeHub Icons', license: 'MIT', source: 'https://github.com/lobehub/lobe-icons',
    use: 'The ChatGPT, Claude and Gemini marks (owner-icons/).', text: 'src/owner-icons/LICENSE.txt',
    notice: 'src/owner-icons/TRADEMARKS.md' },
  { name: 'Google Material Symbols Rounded', license: 'Apache-2.0', source: 'https://github.com/google/material-design-icons',
    use: 'Symbol outlines inlined in the interface code. Copyright Google LLC.', text: '../LICENSE-APACHE' },
  { name: 'Argon2 reference implementation', license: 'CC0-1.0 OR Apache-2.0', source: 'https://github.com/P-H-C/phc-winner-argon2',
    use: 'Compiled into the argon2-browser WebAssembly that derives the passphrase key.', text: 'assets/LICENSE-argon2-reference' },
  { name: 'BIP-39 English word list', license: 'MIT', source: 'https://github.com/bitcoin/bips/blob/master/bip-0039/english.txt',
    use: 'The first four letters of each word, inlined from wallet/src/bip39-prefixes.ts so a recovery phrase in a draft is caught before it is shared.',
    text: '../wallet/docs/LICENSE-BIP39.txt' },
];

// Credited in every package: the optional Smarter suggestions build ships this model, and the site names it.
const granite = { name: 'IBM Granite Embedding 97M Multilingual R2', license: 'Apache-2.0',
  source: 'https://huggingface.co/ibm-granite/granite-embedding-97m-multilingual-r2/tree/835ad14087e140460703cf0fae09f97d469d65c2',
  text: '../LICENSE-APACHE' };

// Packages whose npm tarball has no licence file of its own.
const licenceFiles = { 'onnxruntime-web': '../wallet/picker/LICENSE-ONNXRUNTIME' };

async function assetSection(item) {
  if (!item.notice) return section(item, item.use);
  const notice = (await readFile(item.notice, 'utf8')).replace(/^# .+\n\n/u, '').trim();
  return section(item, item.use + '\n\n' + notice);
}

export async function thirdPartyNotices(packages, { model = false } = {}) {
  const credit = 'Copyright International Business Machines Corporation. Its tokenizer vocabulary derives from OpenAI GPT-OSS (Apache-2.0).';
  const graniteUse = credit + '\n' + (model
    ? 'The Smarter suggestions encoder in picker/granite/, converted to ONNX. See picker/granite/THIRD-PARTY.md.'
    : 'Not included in this package. Only the optional Smarter suggestions build (BLEIB_MODEL=granite) ships it.');
  const parts = [
    'bleib bundles the third-party software below. bleib itself is licensed under AGPL-3.0-or-later (see LICENSE).',
    ...await Promise.all(packages.map(item => section({ ...item, text: licenceFiles[item.name] }, 'Bundled into the extension code.'))),
    ...await Promise.all(assets.map(assetSection)),
    await section(granite, graniteUse),
  ];
  return combineNotices(parts);
}

export const requiredComponents = [...assets, granite];
