import { cp, mkdir, writeFile, chmod, rm, readdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { noticeFile } from '../tools/bundled-licences.mjs';

const wallet = fileURLToPath(new URL('..', import.meta.url));
const { version } = JSON.parse(await readFile(join(wallet, 'package.json'), 'utf8'));
const root = resolve(wallet, '../extension/dist/desktop');
const platform = process.platform;
if (!['linux', 'darwin'].includes(platform)) throw new Error('Build on Linux or macOS.');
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
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(join(pickAssets, name))) hash.update(chunk);
  if (hash.digest('hex') !== expected) throw new Error(`Picker checksum did not match for ${name}.`);
}
await cp(join(wallet, 'picker'), join(resources, 'picker'), { recursive: true });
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
for (const architecture of await readdir(join(binaries, platform))) {
  if (architecture !== process.arch) await rm(join(binaries, platform, architecture), { recursive: true });
}
await cp(process.execPath, join(resources, 'node'));
await chmod(join(resources, 'node'), 0o755);
const launcher = `#!/bin/sh\nBLEIB_DESKTOP_RESOURCES="$(CDPATH= cd -- "$(dirname -- "$0")/${platform === 'darwin' ? '../Resources' : 'resources'}" && pwd)"\nexport BLEIB_DESKTOP_RESOURCES\n${chrome ? `BLEIB_CHROME_EXTENSION_ID='${chrome}'\nexport BLEIB_CHROME_EXTENSION_ID\n` : ''}exec "$BLEIB_DESKTOP_RESOURCES/node" "$BLEIB_DESKTOP_RESOURCES/dist/cli.js" desktop\n`;
if (platform === 'darwin') {
  await mkdir(join(app, 'MacOS'));
  await writeFile(join(app, 'MacOS/bleib'), launcher, { mode: 0o755 });
  execFileSync('swiftc', [join(wallet, 'desktop/keychain.swift'), '-o', join(resources, 'bleib-keychain')]);
  execFileSync('swiftc', [join(wallet, 'desktop/owner.swift'), '-o', join(resources, 'bleib-owner')]);
  await writeFile(join(app, 'Info.plist'), `<?xml version="1.0"?><plist version="1.0"><dict><key>CFBundleIdentifier</key><string>dev.bleib.wallet</string><key>CFBundleName</key><string>bleib</string><key>CFBundleExecutable</key><string>bleib</string><key>CFBundlePackageType</key><string>APPL</string><key>CFBundleShortVersionString</key><string>${version}</string><key>CFBundleVersion</key><string>${version}</string></dict></plist>`);
} else {
  await cp(join(wallet, 'desktop/owner.py'), join(resources, 'owner.py'));
  await writeFile(join(app, 'bleib'), launcher, { mode: 0o755 });
  await writeFile(join(root, 'bleib.desktop'), `[Desktop Entry]\nType=Application\nName=bleib\nExec="${join(app, 'bleib')}"\nTerminal=false\nCategories=Utility;Security;\n`, { mode: 0o755 });
  const staging = join(root, 'package');
  await mkdir(join(staging, 'opt'), { recursive: true });
  await cp(app, join(staging, 'opt/bleib'), { recursive: true });
  await mkdir(join(staging, 'usr/share/applications'), { recursive: true });
  await writeFile(join(staging, 'usr/share/applications/bleib.desktop'),
    '[Desktop Entry]\nType=Application\nName=bleib\nExec=/opt/bleib/bleib\nTerminal=false\nCategories=Utility;Security;\n');
  await mkdir(join(staging, 'DEBIAN'), { recursive: true });
  const architecture = execFileSync('dpkg', ['--print-architecture'], { encoding: 'utf8' }).trim();
  await writeFile(join(staging, 'DEBIAN/control'), `Package: bleib-wallet
Version: ${version}
Architecture: ${architecture}
Maintainer: bleib <hello@bleib.dev>
Depends: libc6, libgcc-s1, libstdc++6, zenity, libsecret-tools, xdg-utils, python3-gi, gir1.2-gtk-3.0, gir1.2-webkit2-4.1
Description: Encrypted local AI memory wallet
`);
  execFileSync('dpkg-deb', ['--root-owner-group', '--build', staging, join(root, 'bleib-wallet.deb')], { stdio: 'inherit' });
}
console.log(root);
