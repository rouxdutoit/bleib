import { readdirSync } from 'node:fs';
import { isBuiltin } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build, type BuildOptions, type Plugin } from 'esbuild';
import { describe, expect, it } from 'vitest';

// Every sync module must bundle for the browser without Node built-ins, Buffer or process.
const syncDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../src/sync');
const modules = readdirSync(syncDir).filter(name => name.endsWith('.ts')).sort();
const sentinels = { process: 'FORBIDDEN_PROCESS', Buffer: 'FORBIDDEN_BUFFER', global: 'FORBIDDEN_GLOBAL' } as const;

async function audit(options: BuildOptions) {
  const builtins: string[] = [];
  const recordBuiltins: Plugin = {
    name: 'record-node-builtins',
    setup(plugin) {
      plugin.onResolve({ filter: /.*/ }, args => {
        if (!isBuiltin(args.path)) return undefined;
        builtins.push(args.path + ' <- ' + path.relative(syncDir, args.importer));
        return { path: args.path, external: true };
      });
    },
  };
  const result = await build({ ...options, bundle: true, write: false, format: 'esm', platform: 'browser', logLevel: 'silent',
    target: 'es2022', define: sentinels, plugins: [recordBuiltins] });
  const text = result.outputFiles.map(file => file.text).join('\n');
  const globals = Object.entries(sentinels).filter(([, sentinel]) => text.includes(sentinel)).map(([name]) => name);
  return { builtins, globals };
}

describe('sync browser safety', () => {
  it('finds the sync modules', () => {
    expect(modules).toEqual(expect.arrayContaining(['codec.ts', 'crypto.ts', 'link-code.ts', 'link.ts', 'ops.ts', 'recovery.ts',
      'reducer.ts', 'receipts.ts', 'transition.ts', 'types.ts', 'wallet-seam.ts']));
  });

  it.each(modules)('bundles %s for the browser without Node globals or built-ins', async name => {
    expect(await audit({ entryPoints: [path.join(syncDir, name)] })).toEqual({ builtins: [], globals: [] });
  });

  it('flags a built-in, Buffer and process in a control module', async () => {
    const contents = "import { readFileSync } from 'node:fs';\nimport os from 'os';\n" +
      "export const bad = [readFileSync, os, Buffer.from('x'), process.env.HOME, typeof global];\n";
    const found = await audit({ stdin: { contents, resolveDir: syncDir, sourcefile: 'control.ts', loader: 'ts' } });
    expect(found.builtins.map(item => item.split(' ')[0])).toEqual(['node:fs', 'os']);
    expect(found.globals).toEqual(['process', 'Buffer', 'global']);
  });
});
