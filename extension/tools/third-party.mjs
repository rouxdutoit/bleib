import { readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';

// Components that ship as files or inlined data rather than through an npm import.
const assets = [
  { name: 'Inter', license: 'OFL-1.1', source: 'https://github.com/rsms/inter',
    use: 'The interface font (fonts/inter-latin-variable.woff2).', text: 'assets/fonts/OFL.txt' },
  { name: 'LobeHub Icons', license: 'MIT', source: 'https://github.com/lobehub/lobe-icons',
    use: 'The ChatGPT, Claude and Gemini marks (owner-icons/).', text: 'src/owner-icons/LICENSE.txt' },
  { name: 'Google Material Symbols Rounded', license: 'Apache-2.0', source: 'https://github.com/google/material-design-icons',
    use: 'Symbol outlines inlined in the interface code. Copyright Google LLC.', text: '../LICENSE-APACHE' },
  { name: 'Argon2 reference implementation', license: 'CC0-1.0 OR Apache-2.0', source: 'https://github.com/P-H-C/phc-winner-argon2',
    use: 'Compiled into the argon2-browser WebAssembly that derives the passphrase key.', text: 'assets/LICENSE-argon2-reference' },
];

// Credited in every package: the optional Smarter suggestions build ships this model, and the site names it.
const granite = { name: 'IBM Granite Embedding 97M Multilingual R2', license: 'Apache-2.0',
  source: 'https://huggingface.co/ibm-granite/granite-embedding-97m-multilingual-r2/tree/835ad14087e140460703cf0fae09f97d469d65c2',
  text: '../LICENSE-APACHE' };

// Packages whose npm tarball has no licence file of its own.
const licenceFiles = { 'onnxruntime-web': '../wallet/picker/LICENSE-ONNXRUNTIME' };

export const noticeFile = 'THIRD-PARTY-NOTICES.txt';
export const noticeHeading = component => `== ${component.name}${component.version ? ' ' + component.version : ''} (${component.license})`;

// Every npm package that contributed an input to the bundles, read from esbuild's metafiles.
export async function bundledPackages(metafiles) {
  const folders = new Set();
  for (const metafile of metafiles) {
    for (const input of Object.keys(metafile.inputs)) {
      const match = /^(.*node_modules\/(?:@[^/]+\/)?[^/]+)\//u.exec(input);
      if (match) folders.add(resolve(match[1]));
    }
  }
  const packages = await Promise.all([...folders].map(async folder => {
    const manifest = JSON.parse(await readFile(join(folder, 'package.json'), 'utf8'));
    return { folder, name: manifest.name, version: manifest.version, license: manifest.license,
      source: typeof manifest.repository === 'string' ? manifest.repository : manifest.repository?.url ?? manifest.homepage };
  }));
  return packages.sort((a, b) => a.name.localeCompare(b.name));
}

async function licenceText(component) {
  if (component.text) return readFile(component.text, 'utf8');
  const named = licenceFiles[component.name];
  if (named) return readFile(named, 'utf8');
  for (const file of ['LICENSE', 'LICENSE.md', 'LICENSE.txt', 'LICENCE', 'license']) {
    const text = await readFile(join(component.folder, file), 'utf8').catch(() => undefined);
    if (text) return text;
  }
  throw new Error(`${component.name} has no licence text to include in ${noticeFile}.`);
}

async function section(component, use) {
  const notice = component.folder && await readFile(join(component.folder, 'NOTICE'), 'utf8').catch(() => '');
  return [noticeHeading(component), component.source && `Source: ${component.source.replace(/^git\+/u, '')}`, use,
    '', (await licenceText(component)).trim(), ...(notice ? ['', notice.trim()] : [])].filter(line => line !== undefined).join('\n');
}

export async function thirdPartyNotices(packages, { model = false } = {}) {
  const credit = 'Copyright International Business Machines Corporation. Its tokenizer vocabulary derives from OpenAI GPT-OSS (Apache-2.0).';
  const graniteUse = credit + '\n' + (model
    ? 'The Smarter suggestions encoder in picker/granite/, converted to ONNX. See picker/granite/THIRD-PARTY.md.'
    : 'Not included in this package. Only the optional Smarter suggestions build (BLEIB_MODEL=granite) ships it.');
  const parts = [
    'bleib bundles the third-party software below. bleib itself is licensed under AGPL-3.0-or-later (see LICENSE).',
    ...await Promise.all(packages.map(item => section(item, 'Bundled into the extension code.'))),
    ...await Promise.all(assets.map(item => section(item, item.use))),
    await section(granite, graniteUse),
  ];
  return parts.join('\n\n' + '-'.repeat(72) + '\n\n') + '\n';
}

export const requiredComponents = [...assets, granite];
