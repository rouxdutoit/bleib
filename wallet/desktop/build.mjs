import { cp, mkdir, mkdtemp, writeFile, chmod, rm, readdir, readFile, lstat, lutimes, open } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { createReadStream, rmSync } from 'node:fs';
import { execFileSync, spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { resolve, join, basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { noticeFile } from '../tools/bundled-licences.mjs';

// The package ships the running Node binary, so one pinned version keeps builds identical.
const pinnedNode = 'v24.22.2';
// ONNX Runtime 1.31.1's Mac libraries are built for macOS 14.0 (Node.js 24 needs 13.5, the Swift helpers 12).
const macMinimum = '14.0';
// Node.js and Apple name the Intel architecture differently.
const appleArchitecture = { arm64: 'arm64', x64: 'x86_64' };
const maintainer = 'bleib <hello@bleib.dev>';
// npm licences the package may ship; Debian keeps full texts of the second list in /usr/share/common-licenses.
const allowedLicences = ['MIT', 'ISC', 'BSD-2-Clause', 'BSD-3-Clause', 'Apache-2.0', 'CC0-1.0'];
const debianLicences = ['Apache-2.0', 'CC0-1.0'];
const wallet = fileURLToPath(new URL('..', import.meta.url));
const { version, homepage, repository } = JSON.parse(await readFile(join(wallet, 'package.json'), 'utf8'));
// '~' sorts an npm prerelease before its release in dpkg, and leaves no '-' to be read as a Debian revision.
const debianVersion = version.replaceAll('-', '~');
const root = resolve(wallet, '../extension/dist/desktop');
const platform = process.platform;
if (!['linux', 'darwin'].includes(platform)) throw new Error('Build on Linux or macOS.');
if (process.version !== pinnedNode) throw new Error(`Build with Node.js ${pinnedNode}, not ${process.version}.`);
const epoch = platform === 'linux' ? sourceDateEpoch() : undefined;
// Child builds get one locale and timezone, so their output cannot depend on the builder's settings.
// macOS has no C.UTF-8 locale, and every Mac has en_US.UTF-8.
Object.assign(process.env, { LC_ALL: platform === 'darwin' ? 'en_US.UTF-8' : 'C.UTF-8', TZ: 'UTC' });
// The universal Mac app, the release build, joins the official arm64 and x64 Node.js releases.
const universal = platform === 'darwin' ? await universalNode() : undefined;
const architectures = universal ? ['arm64', 'x64'] : [process.arch];
const chrome = process.env.BLEIB_CHROME_EXTENSION_ID;
if (chrome && !/^[a-p]{32}$/.test(chrome)) throw new Error('Enter the published Chrome extension ID.');
const nodeLicencePath = process.env.BLEIB_NODE_LICENSE ?? resolve(process.execPath, '../../LICENSE');
const nodeLicence = await readFile(nodeLicencePath).catch(() => {
  throw new Error('Set BLEIB_NODE_LICENSE to the licence shipped with the Node.js binary being packaged.');
});
execFileSync('npm', ['run', 'build'], { cwd: wallet, stdio: 'inherit' });
await rm(root, { recursive: true, force: true });
const app = platform === 'darwin' ? join(root, 'bleib.app/Contents') : join(root, 'bleib');
const resources = platform === 'darwin' ? join(app, 'Resources') : join(app, 'resources');
await mkdir(resources, { recursive: true });
await cp(join(wallet, 'dist'), join(resources, 'dist'), { recursive: true });
const pickAssets = join(wallet, 'picker');
for (const line of (await readFile(join(pickAssets, 'SHA256SUMS'), 'utf8')).trim().split('\n')) {
  const [expected, name] = line.split(/\s+/u);
  if (await fileHash(join(pickAssets, name), 'sha256') !== expected) throw new Error(`Picker checksum did not match for ${name}.`);
}
await cp(join(wallet, 'picker'), join(resources, 'picker'), { recursive: true, filter: source => basename(source) !== '.gitattributes' });
const extension = resolve(wallet, '../extension');
execFileSync('npm', ['run', 'build'], { cwd: extension, stdio: 'inherit' });
execFileSync('npm', ['run', 'build'], { cwd: extension, stdio: 'inherit', env: { ...process.env, BLEIB_DESKTOP_OWNER: '1' } });
const ownerAssets = join(resources, 'owner');
await mkdir(ownerAssets, { recursive: true });
for (const name of ['owner.html', 'owner.js', 'design.css', noticeFile]) {
  await cp(join(extension, name === 'design.css' ? 'dist/chrome' : 'dist/desktop-owner', name), join(ownerAssets, name));
}
for (const name of ['owner-icons', 'fonts', 'icons']) {
  await cp(join(extension, 'dist/chrome', name), join(ownerAssets, name), { recursive: true });
}
await cp(join(wallet, 'package.json'), join(resources, 'package.json'));
await cp(join(wallet, 'package-lock.json'), join(resources, 'package-lock.json'));
await cp(join(wallet, 'LICENSE'), join(resources, 'LICENSE'));
await writeFile(join(resources, 'LICENSE-Node.js'), nodeLicence);
execFileSync('npm', ['ci', '--omit=dev', '--ignore-scripts'], { cwd: resources, stdio: 'inherit' });
const binaries = join(resources, 'node_modules/onnxruntime-node/bin/napi-v6');
for (const target of await readdir(binaries)) {
  if (target !== platform) await rm(join(binaries, target), { recursive: true });
}
const shipped = await readdir(join(binaries, platform));
for (const architecture of shipped) {
  if (!architectures.includes(architecture)) await rm(join(binaries, platform, architecture), { recursive: true });
}
if (universal) {
  for (const architecture of architectures.filter(name => !shipped.includes(name))) {
    console.warn(`onnxruntime-node has no ${platform} ${architecture} library, so the local picker stays off on those Macs.`);
  }
  execFileSync('lipo', ['-create', universal.arm64, universal.x64, '-output', join(resources, 'node')]);
  await rm(universal.folder, { recursive: true, force: true });
} else {
  await cp(process.execPath, join(resources, 'node'));
}
await chmod(join(resources, 'node'), 0o755);
console.log(`Bundled Node.js ${process.version}${universal ? ' for arm64 and x86_64' : ''}, SHA-256 ${await fileHash(join(resources, 'node'), 'sha256')}`);
const launcher = `#!/bin/sh\nBLEIB_DESKTOP_RESOURCES="$(CDPATH= cd -- "$(dirname -- "$0")/${platform === 'darwin' ? '../Resources' : 'resources'}" && pwd)"\nexport BLEIB_DESKTOP_RESOURCES\n${chrome ? `BLEIB_CHROME_EXTENSION_ID='${chrome}'\nexport BLEIB_CHROME_EXTENSION_ID\n` : ''}exec "$BLEIB_DESKTOP_RESOURCES/node" "$BLEIB_DESKTOP_RESOURCES/dist/cli.js" desktop\n`;
if (platform === 'darwin') {
  await mkdir(join(app, 'MacOS'));
  await writeFile(join(app, 'MacOS/bleib'), launcher, { mode: 0o755 });
  await swiftTool('keychain.swift', join(resources, 'bleib-keychain'));
  await swiftTool('owner.swift', join(resources, 'bleib-owner'));
  await writeFile(join(app, 'Info.plist'), await infoPlist());
  execFileSync('plutil', ['-lint', join(app, 'Info.plist')], { stdio: 'inherit' });
} else {
  await cp(join(wallet, 'desktop/owner.py'), join(resources, 'owner.py'));
  await writeFile(join(app, 'bleib'), launcher, { mode: 0o755 });
  await writeFile(join(root, 'bleib.desktop'), `[Desktop Entry]\nType=Application\nName=bleib\nExec="${join(app, 'bleib')}"\nTerminal=false\nCategories=Utility;Security;\n`, { mode: 0o755 });
  const staging = join(root, 'package');
  await mkdir(join(staging, 'opt'), { recursive: true });
  // Keep npm's relative bin links; resolved links would point into this build folder.
  await cp(app, join(staging, 'opt/bleib'), { recursive: true, verbatimSymlinks: true });
  await mkdir(join(staging, 'usr/share/applications'), { recursive: true });
  await writeFile(join(staging, 'usr/share/applications/bleib.desktop'),
    '[Desktop Entry]\nType=Application\nName=bleib\nExec=/opt/bleib/bleib\nTerminal=false\nCategories=Utility;Security;\n');
  const docs = join(staging, 'usr/share/doc/bleib-wallet');
  await mkdir(docs, { recursive: true });
  await writeFile(join(docs, 'copyright'), await copyright(join(staging, 'opt/bleib/resources')));
  // A native package (no Debian revision) names its changelog changelog.gz. zlib writes no file name or time into the header.
  const date = new Date(Number(epoch) * 1000).toUTCString().replace('GMT', '+0000');
  await writeFile(join(docs, 'changelog.gz'), gzipSync(`bleib-wallet (${debianVersion}) unstable; urgency=medium

  * Release ${version}.

 -- ${maintainer}  ${date}
`, { level: 9 }));
  await mkdir(join(staging, 'DEBIAN'), { recursive: true });
  const architecture = execFileSync('dpkg', ['--print-architecture'], { encoding: 'utf8' }).trim();
  await writeFile(join(staging, 'DEBIAN/control'), `Package: bleib-wallet
Version: ${debianVersion}
Architecture: ${architecture}
Maintainer: ${maintainer}
Installed-Size: ${await installedSize(staging)}
Depends: libc6, libgcc-s1, libstdc++6, zenity, xdg-utils, python3-gi, gir1.2-gtk-3.0, gir1.2-webkit2-4.1
Section: utils
Priority: optional
Homepage: ${homepage}
Description: Encrypted local AI memory wallet
 bleib is an encrypted wallet for your AI context that stays on your
 computer. AI assistants can ask it for what they need, and it shares
 only with your permission. Every share leaves a receipt.
`);
  await writeFile(join(staging, 'DEBIAN/md5sums'), await md5sums(staging));
  await normalise(staging);
  execFileSync('dpkg-deb', ['--root-owner-group', '-Zxz', '--build', staging, join(root, `bleib-wallet_${debianVersion}_${architecture}.deb`)],
    { stdio: 'inherit', env: { ...process.env, SOURCE_DATE_EPOCH: epoch } });
}
console.log(root);

// SHASUMS256.txt must already be checked with gpgv against the Node.js release keys (README).
async function universalNode() {
  const tarballs = { arm64: process.env.BLEIB_NODE_ARM64, x64: process.env.BLEIB_NODE_X64 };
  const sums = process.env.BLEIB_NODE_SHASUMS;
  if (!tarballs.arm64 && !tarballs.x64 && !sums) return undefined;
  if (!tarballs.arm64 || !tarballs.x64 || !sums) throw new Error('Set BLEIB_NODE_ARM64, BLEIB_NODE_X64 and BLEIB_NODE_SHASUMS together, or none of them.');
  const listed = new Map((await readFile(resolve(sums), 'utf8')).trim().split('\n').map(line => line.split(/\s+/u).reverse()));
  const folder = await mkdtemp(join(tmpdir(), 'bleib-node-'));
  // The extracted binaries are only needed until lipo joins them, so they go however the build ends.
  process.once('exit', () => rmSync(folder, { recursive: true, force: true }));
  const nodes = { folder };
  try {
    for (const [architecture, input] of Object.entries(tarballs)) {
      const name = `node-${pinnedNode}-darwin-${architecture}`;
      const tarball = resolve(input);
      if (basename(tarball) !== `${name}.tar.gz`) throw new Error(`Point BLEIB_NODE_${architecture.toUpperCase()} at the official ${name}.tar.gz.`);
      const hash = await fileHash(tarball, 'sha256');
      if (listed.get(`${name}.tar.gz`) !== hash) throw new Error(`${name}.tar.gz does not match SHASUMS256.txt.`);
      console.log(`${name}.tar.gz SHA-256 ${hash} matches SHASUMS256.txt`);
      execFileSync('tar', ['-xzf', tarball, '-C', folder, `${name}/bin/node`]);
      const node = join(folder, name, 'bin/node');
      const found = execFileSync('lipo', ['-archs', node], { encoding: 'utf8' }).trim();
      if (found !== appleArchitecture[architecture]) throw new Error(`${name}.tar.gz holds ${found}, not ${appleArchitecture[architecture]}.`);
      // Node.js signs its Mac releases. The build prints who signed, for the release record, instead of trusting a fixed team.
      if (spawnSync('codesign', ['--verify', '--strict', node]).status !== 0) throw new Error(`The node in ${name}.tar.gz has no valid signature.`);
      const signer = spawnSync('codesign', ['-dvv', node], { encoding: 'utf8' }).stderr.split('\n').filter(line => /^(?:Authority|TeamIdentifier)=/u.test(line));
      console.log(`${name}/bin/node SHA-256 ${await fileHash(node, 'sha256')}, signed by ${signer.join('; ')}`);
      nodes[architecture] = node;
    }
  } catch (error) {
    await rm(folder, { recursive: true, force: true });
    throw error;
  }
  return nodes;
}

// Each helper is built for every architecture the app ships and for the oldest macOS it supports.
async function swiftTool(source, output) {
  const slices = await mkdtemp(join(tmpdir(), 'bleib-swift-'));
  try {
    const built = [];
    for (const architecture of architectures) {
      built.push(join(slices, architecture));
      execFileSync('swiftc', ['-target', `${appleArchitecture[architecture]}-apple-macos${macMinimum}`, join(wallet, 'desktop', source), '-o', built.at(-1)]);
    }
    if (built.length === 1) await cp(built[0], output);
    else execFileSync('lipo', ['-create', ...built, '-output', output]);
  } finally {
    await rm(slices, { recursive: true, force: true });
  }
}

// CFBundleShortVersionString takes three numbers, so a prerelease shows its release's numbers.
async function infoPlist() {
  const bundleVersion = version.replace(/[-+].*$/u, '');
  if (!/^\d+\.\d+\.\d+$/u.test(bundleVersion)) throw new Error(`Give the wallet a version of three numbers, not ${version}.`);
  return (await readFile(join(wallet, 'desktop/macos/Info.plist.in'), 'utf8'))
    .replaceAll('@VERSION@', bundleVersion).replaceAll('@MACOS_MINIMUM@', macMinimum);
}

async function fileHash(path, algorithm) {
  const hash = createHash(algorithm);
  for await (const chunk of createReadStream(path)) hash.update(chunk);
  return hash.digest('hex');
}

// Every file date comes from here, so two builds of one commit match byte for byte.
function sourceDateEpoch() {
  let epoch = process.env.SOURCE_DATE_EPOCH;
  if (epoch === undefined) {
    const git = args => execFileSync('git', args, { cwd: resolve(wallet, '..'), encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
    try {
      // An export inside another repository would otherwise take that repository's last commit.
      if (git(['rev-parse', '--show-prefix']) === '') epoch = git(['log', '-1', '--format=%ct']);
    } catch {
      // Not a Git checkout.
    }
  }
  if (!/^\d+$/u.test(epoch ?? '')) throw new Error('Set SOURCE_DATE_EPOCH or build from a bleib Git checkout.');
  return epoch;
}

// Installed paths relative to the staging folder in byte order, without DEBIAN.
async function packagePaths(staging) {
  return (await readdir(staging, { recursive: true })).filter(name => name !== 'DEBIAN' && !name.startsWith('DEBIAN/')).sort();
}

// dpkg-gencontrol's count: each file or link's size in KiB rounded up, and 1 per directory.
async function installedSize(staging) {
  let size = 0;
  for (const name of await packagePaths(staging)) {
    const stats = await lstat(join(staging, name));
    size += stats.isDirectory() ? 1 : Math.ceil(stats.size / 1024);
  }
  return size;
}

async function md5sums(staging) {
  let sums = '';
  for (const name of await packagePaths(staging)) {
    if ((await lstat(join(staging, name))).isFile()) sums += `${await fileHash(join(staging, name), 'md5')}  ${name}\n`;
  }
  return sums;
}

// Fixed modes and dates; dpkg-deb sorts the entries and takes SOURCE_DATE_EPOCH for its own headers.
async function normalise(staging) {
  for (const path of [staging, ...(await readdir(staging, { recursive: true })).map(name => join(staging, name))]) {
    const stats = await lstat(path);
    if (stats.isDirectory()) await chmod(path, 0o755);
    else if (stats.isFile()) await chmod(path, stats.mode & 0o111 && await isProgram(path) ? 0o755 : 0o644);
    await lutimes(path, Number(epoch), Number(epoch));
  }
}

async function isProgram(path) {
  const file = await open(path);
  const { buffer, bytesRead } = await file.read(Buffer.alloc(4), 0, 4, 0);
  await file.close();
  const head = buffer.toString('latin1', 0, bytesRead);
  return head === '\x7fELF' || head.startsWith('#!');
}

// Debian's machine-readable copyright format. npm packages are read from their own manifests, so a new dependency cannot go unlisted.
async function copyright(resources) {
  const field = text => text.replaceAll('\n', '\n ');
  const owner = '2026 Ruan du Toit';
  const bundled = `${owner}\nThe authors of the bundled components named in THIRD-PARTY-NOTICES.txt`;
  const stanzas = [
    ['*', owner, 'AGPL-3.0-or-later'],
    ['opt/bleib/resources/dist/mcp-runtime.cjs', bundled, 'AGPL-3.0-or-later and MIT and ISC and BSD-3-Clause',
      'Combines bleib\'s code with the npm packages listed in THIRD-PARTY-NOTICES.txt\nnext to it.'],
    ['opt/bleib/resources/owner/owner.js', bundled, 'AGPL-3.0-or-later and MIT and BSD-3-Clause and Apache-2.0',
      'Combines bleib\'s code with the npm packages and the Google Material Symbols\noutlines listed in THIRD-PARTY-NOTICES.txt next to it.'],
    ['opt/bleib/resources/node', 'Node.js contributors', 'MIT and other', 'MIT for Node.js itself; see the other license below for the rest.'],
    ['opt/bleib/resources/node_modules/*', 'The authors named in the license file of each package', 'MIT'],
    ...await npmStanzas(resources),
    ['opt/bleib/resources/node_modules/onnxruntime-node/* opt/bleib/resources/node_modules/onnxruntime-common/*', 'Microsoft Corporation', 'MIT',
      'The ONNX Runtime text is in /opt/bleib/resources/picker/LICENSE-ONNXRUNTIME.'],
    ['opt/bleib/resources/node_modules/onnxruntime-node/bin/*', 'Microsoft Corporation', 'MIT and other',
      'MIT for ONNX Runtime itself; see the other license below for the rest.'],
    ['opt/bleib/resources/picker/encoder.onnx.gz opt/bleib/resources/picker/tokenizer.json opt/bleib/resources/picker/tokenizer_config.json',
      'Sentence Transformers, Microsoft and Xenova', 'Apache-2.0', 'See /opt/bleib/resources/picker/NOTICE.'],
    ['opt/bleib/resources/owner/fonts/*', '2016 The Inter Project Authors', 'OFL-1.1'],
    ['opt/bleib/resources/owner/owner-icons/*', '2023 LobeHub', 'MIT'],
    ['opt/bleib/resources/dist/bip39-prefixes.*', 'Marek Palatinus, Pavol Rusnak, Aaron Voisine and Sean Bowe', 'MIT',
      'The first four characters of each word in the BIP-39 English word list.\nhttps://github.com/bitcoin/bips/blob/master/bip-0039.mediawiki'],
  ];
  const names = [...new Set(stanzas.flatMap(([, , licence]) => licence.split(/ (?:and|or) /u)))];
  return [`Format: https://www.debian.org/doc/packaging-manuals/copyright-format/1.0/
Upstream-Name: bleib
Upstream-Contact: ${maintainer}
Source: ${repository.url.replace(/^git\+|\.git$/gu, '')}`,
  ...stanzas.map(([files, holder, licence, comment]) =>
    `Files: ${files}\nCopyright: ${field(holder)}\nLicense: ${licence}${comment ? `\nComment: ${field(comment)}` : ''}`),
  ...names.map(name => `License: ${name}\n${licenceText(name)}`),
  ].join('\n\n') + '\n';
}

async function npmStanzas(resources) {
  const { packages } = JSON.parse(await readFile(join(resources, 'node_modules/.package-lock.json'), 'utf8'));
  const stanzas = [];
  for (const folder of Object.keys(packages).sort()) {
    const { name, license, author } = JSON.parse(await readFile(join(resources, folder, 'package.json'), 'utf8'));
    // SPDX expressions map to DEP-5 ones; a licence outside the list needs a person to read its terms first.
    const licence = String(license ?? '').replace(/^\((.*)\)$/u, '$1').replaceAll(' OR ', ' or ').replaceAll(' AND ', ' and ');
    const ids = licence.split(/ (?:and|or) /u);
    if (!ids.every(id => allowedLicences.includes(id))) throw new Error(`Check the licence of ${name} (${license}) before packaging it.`);
    if (licence === 'MIT') continue;
    const file = (await readdir(join(resources, folder))).sort().find(entry => /^(?:licen[cs]e|copying)/iu.test(entry));
    const text = file ? await readFile(join(resources, folder, file), 'utf8') : '';
    // The copyright file points to the package's own text for licences Debian does not keep.
    if (!text && ids.some(id => id !== 'MIT' && !debianLicences.includes(id))) throw new Error(`${name} has no licence file to ship.`);
    stanzas.push([`opt/bleib/resources/${folder}/*`, holders(text, name, author), licence]);
  }
  return stanzas;
}

// Copyright lines from the package's licence text, else its author.
function holders(text, name, author) {
  const lines = text.split('\n')
    .filter(line => /^\s*copyright\s*(?:\(c\)|©|\d)/iu.test(line))
    .map(line => line.trim().replace(/^copyright\s*(?:\(c\)|©)?\s*/iu, ''));
  return [...new Set(lines)].join('\n') || (typeof author === 'string' ? author.replace(/\s*[<(].*$/u, '') : author?.name) || `The ${name} authors`;
}

// Long texts point to a shipped file or to the copies Debian keeps in /usr/share/common-licenses.
function licenceText(name) {
  if (debianLicences.includes(name)) return ` On Debian systems, the full text is in /usr/share/common-licenses/${name}.`;
  return {
    'AGPL-3.0-or-later': ` This program is free software: you can redistribute it and/or modify it
 under the terms of the GNU Affero General Public License as published by
 the Free Software Foundation, either version 3 of the License, or (at
 your option) any later version.
 .
 This program is distributed in the hope that it will be useful, but
 WITHOUT ANY WARRANTY; without even the implied warranty of
 MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the GNU Affero
 General Public License for more details.
 .
 The full text is in /opt/bleib/resources/LICENSE.`,
    MIT: ` Permission is hereby granted, free of charge, to any person obtaining a
 copy of this software and associated documentation files (the
 "Software"), to deal in the Software without restriction, including
 without limitation the rights to use, copy, modify, merge, publish,
 distribute, sublicense, and/or sell copies of the Software, and to
 permit persons to whom the Software is furnished to do so, subject to
 the following conditions:
 .
 The above copyright notice and this permission notice shall be included
 in all copies or substantial portions of the Software.
 .
 THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS
 OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF
 MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT.
 IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY
 CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT,
 TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE
 SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.`,
    'OFL-1.1': ' The full text is in /opt/bleib/resources/owner/fonts/OFL.txt.',
    other: ` The Node.js binary also contains OpenSSL, ICU, V8, libuv, zlib, brotli,
 nghttp2, llhttp, undici and other components under their own terms. Their
 notices are in /opt/bleib/resources/LICENSE-Node.js.
 .
 The ONNX Runtime library in onnxruntime-node/bin also contains third-party
 code such as Protocol Buffers, Abseil and ONNX. ONNX Runtime's
 ThirdPartyNotices.txt at https://github.com/microsoft/onnxruntime lists it.`,
  }[name] ?? ' The full text, with its copyright notice, is in the license file of each\n package under /opt/bleib/resources/node_modules that uses it.';
}
