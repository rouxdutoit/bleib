import { readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';

export const noticeFile = 'THIRD-PARTY-NOTICES.txt';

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
  // Code-point order: localeCompare would make the notices depend on the builder's locale.
  return packages.sort((a, b) => a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
}

async function licenceText(component) {
  if (component.text) return readFile(component.text, 'utf8');
  for (const file of ['LICENSE', 'LICENSE.md', 'LICENSE.txt', 'LICENCE', 'license']) {
    const text = await readFile(join(component.folder, file), 'utf8').catch(() => undefined);
    if (text) return text;
  }
  throw new Error(`${component.name} has no licence text to include in ${noticeFile}.`);
}

export async function noticeSection(component, use) {
  const heading = `== ${component.name}${component.version ? ' ' + component.version : ''} (${component.license})`;
  const notice = component.folder && await readFile(join(component.folder, 'NOTICE'), 'utf8').catch(() => '');
  return [heading, component.source && `Source: ${component.source.replace(/^git\+/u, '')}`, use,
    '', (await licenceText(component)).trim(), ...(notice ? ['', notice.trim()] : [])].filter(line => line !== undefined).join('\n');
}

export const combineNotices = parts => parts.join('\n\n' + '-'.repeat(72) + '\n\n') + '\n';
