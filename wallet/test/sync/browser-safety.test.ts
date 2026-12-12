import { readdirSync, readFileSync } from 'node:fs';
import { isBuiltin } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build, type BuildOptions, type Plugin } from 'esbuild';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

// Every sync module must bundle for the browser without Node built-ins, Buffer or process.
const syncDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../src/sync');
const wallet = path.resolve(syncDir, '../..');
const modules = readdirSync(syncDir).filter(name => name.endsWith('.ts')).sort();

// esbuild only rewrites free identifiers and the exact member chains named here, so the AST scan below backs it up.
const sentinels = {
  process: 'FORBIDDEN_PROCESS', Buffer: 'FORBIDDEN_BUFFER', global: 'FORBIDDEN_GLOBAL',
  'globalThis.process': 'FORBIDDEN_GLOBALTHIS_PROCESS', 'globalThis.Buffer': 'FORBIDDEN_GLOBALTHIS_BUFFER',
  'globalThis.global': 'FORBIDDEN_GLOBALTHIS_GLOBAL', 'self.process': 'FORBIDDEN_SELF_PROCESS',
  'self.Buffer': 'FORBIDDEN_SELF_BUFFER', 'window.process': 'FORBIDDEN_WINDOW_PROCESS',
  'window.Buffer': 'FORBIDDEN_WINDOW_BUFFER',
} as const;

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
  const globals = Object.entries(sentinels).filter(([, sentinel]) => new RegExp('\\b' + sentinel + '\\b', 'u').test(text))
    .map(([name]) => name);
  return { builtins, globals };
}

type Host = ts.ModuleResolutionHost & { readFile(fileName: string): string | undefined };

const forbidden = new Set(['process', 'Buffer', 'global']);
const literal = (node: ts.Node | undefined) =>
  node && (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) ? node.text : undefined;

// One pass per file. It reports every identifier named process, Buffer or global, whether free, a property-access name
// (globalThis.process, self.Buffer, window.process) or a binding or key, and every literal element access such as
// globalThis['Buffer']. It also collects static, re-export and literal dynamic import specifiers for the walk.
function scan(fileName: string, text: string) {
  const source = ts.createSourceFile(fileName, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  const uses: string[] = [];
  const imports: string[] = [];
  const report = (node: ts.Node, shown: ts.Node) =>
    uses.push((source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1) + ': ' + shown.getText(source));
  const visit = (node: ts.Node) => {
    if (ts.isIdentifier(node) && forbidden.has(node.text)) {
      report(node, ts.isPropertyAccessExpression(node.parent) && node.parent.name === node ? node.parent : node);
    } else if (ts.isElementAccessExpression(node) && forbidden.has(literal(node.argumentExpression) ?? '')) report(node, node);
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) {
      const specifier = literal(node.moduleSpecifier);
      if (specifier !== undefined) imports.push(specifier);
    } else if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword) {
      const specifier = literal(node.arguments[0]);
      if (specifier !== undefined) imports.push(specifier);
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return { uses, imports };
}

// Walks the entries and every wallet module they reach through the TypeScript resolver. Packages stay with the bundle audit.
function nodeGlobals(entries: readonly string[], host: Host, options: ts.CompilerOptions, root: string) {
  const files = [...new Set(entries.map(entry => path.resolve(entry)))];
  const uses: string[] = [];
  for (let cursor = 0; cursor < files.length; cursor++) {
    const file = files[cursor]!;
    const text = host.readFile(file);
    if (text === undefined) throw new Error('Cannot read ' + file);
    const found = scan(file, text);
    uses.push(...found.uses.map(use => path.relative(root, file) + ':' + use));
    for (const specifier of found.imports) {
      const resolved = ts.resolveModuleName(specifier, file, options, host).resolvedModule;
      if (!resolved || resolved.isExternalLibraryImport) continue;
      const target = path.resolve(resolved.resolvedFileName);
      if (!files.includes(target)) files.push(target);
    }
  }
  return { files, uses };
}

function compilerOptions() {
  const { config, error } = ts.readConfigFile(path.join(wallet, 'tsconfig.json'), ts.sys.readFile);
  if (error) throw new Error(ts.flattenDiagnosticMessageText(error.messageText, '\n'));
  return ts.parseJsonConfigFileContent(config, ts.sys, wallet).options;
}

function memoryHost(files: Record<string, string>): Host {
  return {
    fileExists: name => Object.hasOwn(files, name),
    readFile: name => files[name],
    directoryExists: name => Object.keys(files).some(file => file.startsWith(name + '/')),
  };
}

describe('sync browser safety', () => {
  it('finds the sync modules', () => {
    expect(modules).toEqual(expect.arrayContaining(['codec.ts', 'crypto.ts', 'link-code.ts', 'link.ts', 'ops.ts', 'recovery.ts',
      'reducer.ts', 'receipts.ts', 'transition.ts', 'types.ts', 'wallet-seam.ts']));
  });

  it.each(modules)('bundles %s for the browser without Node globals or built-ins', async name => {
    expect(await audit({ entryPoints: [path.join(syncDir, name)] })).toEqual({ builtins: [], globals: [] });
  });

  // The v1 receipt rule and the receipt export it feeds live outside src/sync, for the CLI, and stay browser-safe.
  const walletModules = ['receipt-v1.ts', 'receipt-export.ts'];
  it.each(walletModules)('bundles the wallet module %s for the browser without Node globals or built-ins', async name => {
    expect(await audit({ entryPoints: [path.join(wallet, 'src', name)] })).toEqual({ builtins: [], globals: [] });
  });

  it('finds no Node global in the v1 receipt rule or what it imports, and no path into src/sync', () => {
    const host: Host = { fileExists: ts.sys.fileExists, readFile: name => readFileSync(name, 'utf8'),
      directoryExists: ts.sys.directoryExists, realpath: ts.sys.realpath, getCurrentDirectory: () => wallet };
    const { files, uses } = nodeGlobals(walletModules.map(name => path.join(wallet, 'src', name)), host, compilerOptions(), wallet);
    expect(uses).toEqual([]);
    expect(files).toEqual(expect.arrayContaining(['receipt-v1.ts', 'primitives.ts'].map(name => path.join(wallet, 'src', name))));
    expect(files.filter(file => file.startsWith(syncDir + path.sep))).toEqual([]);
  });

  it('flags built-ins and Node globals, including through globalThis, self and window, in a control module', async () => {
    const contents = "import { readFileSync } from 'node:fs';\nimport os from 'os';\n" +
      "export const bad = [readFileSync, os, Buffer.from('x'), process.env.HOME, typeof global,\n" +
      "  globalThis.process?.env, globalThis.Buffer?.from('x'), globalThis.global, self.process, self.Buffer,\n" +
      '  window.process, window.Buffer];\n';
    const found = await audit({ stdin: { contents, resolveDir: syncDir, sourcefile: 'control.ts', loader: 'ts' } });
    expect(found.builtins.map(item => item.split(' ')[0])).toEqual(['node:fs', 'os']);
    expect(found.globals).toEqual(Object.keys(sentinels));
  });

  it('finds no Node global in the sync modules or the wallet modules they import', () => {
    const host: Host = { fileExists: ts.sys.fileExists, readFile: name => readFileSync(name, 'utf8'),
      directoryExists: ts.sys.directoryExists, realpath: ts.sys.realpath, getCurrentDirectory: () => wallet };
    const { files, uses } = nodeGlobals(modules.map(name => path.join(syncDir, name)), host, compilerOptions(), wallet);
    expect(uses).toEqual([]);
    const src = path.join(wallet, 'src');
    expect(files).toEqual(expect.arrayContaining(['age.ts', 'domain.ts', 'memory-assistance.ts', 'primitives.ts',
      'receipt-export.ts'].map(name => path.join(src, name))));
    expect(files.length).toBeGreaterThan(modules.length + 4);
    expect(files.every(file => file.startsWith(src + path.sep))).toBe(true);
  });

  it('reports every Node global form in a transitively imported module and passes clean code', () => {
    const root = '/virtual/wallet/src';
    const files: Record<string, string> = {
      [root + '/sync/entry.ts']: "import { helper } from '../helper.js';\nimport { pack } from 'some-package';\n" +
        "export const lazy = () => import('../lazy.js');\nvoid helper; void pack;\n",
      [root + '/helper.ts']: "export * from './deep.js';\nexport const helper = 1;\n",
      [root + '/deep.ts']: [
        'export const a = process.env.HOME;',
        'export const b = globalThis.process?.env;',
        "export const c = globalThis.Buffer?.from('x');",
        'export const d = self.process;',
        'export const e = window.Buffer;',
        "export const f = globalThis['Buffer'];",
        'export const g = self["process"];',
        'export const h = window[`global`];',
        'export const i = typeof global;',
        'export const { Buffer: j } = globalThis;',
      ].join('\n') + '\n',
      [root + '/lazy.ts']: "export const k = Buffer.from('x');\n",
      [root + '/clean.ts']: [
        '// process.env and Buffer stay out of this module.',
        'export const random = globalThis.crypto.getRandomValues(new Uint8Array(4));',
        "export const label = 'process';",
        'export const processing = self.crypto && window.location;',
        "export const Buffered = globalThis['crypto'];",
        '// Known limit, not clean code: a key that is not written out cannot be seen by a static scan.',
        'const key = "Buffer";',
        'export const computed = (globalThis as Record<string, unknown>)[key];',
      ].join('\n') + '\n',
    };
    const options = { module: ts.ModuleKind.NodeNext, moduleResolution: ts.ModuleResolutionKind.NodeNext };
    const found = nodeGlobals([root + '/sync/entry.ts'], memoryHost(files), options, root);
    expect(found.files).toEqual(['sync/entry.ts', 'helper.ts', 'lazy.ts', 'deep.ts'].map(name => root + '/' + name));
    expect(found.uses).toEqual([
      'lazy.ts:1: Buffer', 'deep.ts:1: process', 'deep.ts:2: globalThis.process', 'deep.ts:3: globalThis.Buffer',
      'deep.ts:4: self.process', 'deep.ts:5: window.Buffer', "deep.ts:6: globalThis['Buffer']", 'deep.ts:7: self["process"]',
      'deep.ts:8: window[`global`]', 'deep.ts:9: global', 'deep.ts:10: Buffer',
    ]);
    expect(nodeGlobals([root + '/clean.ts'], memoryHost(files), options, root).uses).toEqual([]);
  });
});
