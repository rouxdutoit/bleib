import { writeFile } from 'node:fs/promises';
import { build } from 'esbuild';
import { bundledPackages, combineNotices, noticeFile, noticeSection } from './bundled-licences.mjs';

const { metafile } = await build({ entryPoints: ['src/mcp-runtime.ts'], bundle: true, platform: 'node',
  target: 'node22', outfile: 'dist/mcp-runtime.cjs', metafile: true });
const packages = await bundledPackages([metafile]);
const sections = await Promise.all(packages.map(item => noticeSection(item, 'Bundled into the local MCP runtime.')));
await writeFile(`dist/${noticeFile}`, combineNotices([
  'bleib bundles the third-party software below. bleib itself is licensed under AGPL-3.0-or-later (see LICENSE).',
  ...sections,
]));
