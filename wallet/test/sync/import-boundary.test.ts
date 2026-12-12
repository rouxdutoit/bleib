import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

// The MCP server, native host and CLI must not reach bleib-sync code. This walks their whole static import graph with
// the wallet's TypeScript module resolver and reports every path that enters src/sync/.
const wallet = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const src = path.join(wallet, 'src');

type Host = ts.ModuleResolutionHost & { readFile(fileName: string): string | undefined };

function compilerOptions() {
  const configPath = path.join(wallet, 'tsconfig.json');
  const { config, error } = ts.readConfigFile(configPath, ts.sys.readFile);
  if (error) throw new Error(ts.flattenDiagnosticMessageText(error.messageText, '\n'));
  return ts.parseJsonConfigFileContent(config, ts.sys, wallet).options;
}

const literal = (node: ts.Node | undefined) =>
  node && (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) ? node.text : undefined;

// Imports, re-exports, type-only imports, import-equals, import types, literal dynamic imports and literal requires.
function specifiers(fileName: string, text: string) {
  const source = ts.createSourceFile(fileName, text, ts.ScriptTarget.Latest, true);
  const found: string[] = [];
  const add = (value: string | undefined) => {
    if (value !== undefined) found.push(value);
  };
  const visit = (node: ts.Node) => {
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) add(literal(node.moduleSpecifier));
    else if (ts.isImportEqualsDeclaration(node) && ts.isExternalModuleReference(node.moduleReference)) {
      add(literal(node.moduleReference.expression));
    } else if (ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument)) add(literal(node.argument.literal));
    else if (ts.isCallExpression(node)) {
      const callee = node.expression;
      if (callee.kind === ts.SyntaxKind.ImportKeyword || (ts.isIdentifier(callee) && callee.text === 'require')) {
        add(literal(node.arguments[0]));
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return found;
}

// Breadth-first walk with a visited set. Each finding is the full import path from an entry into the forbidden directory.
function forbiddenPaths(entries: readonly string[], forbidden: string, host: Host, options: ts.CompilerOptions) {
  const inside = (file: string) => {
    const relative = path.relative(forbidden, file);
    return relative !== '' && !relative.startsWith('..') && !path.isAbsolute(relative);
  };
  const parent = new Map<string, string | null>();
  const queue: string[] = [];
  const findings: string[][] = [];
  for (const entry of entries) {
    const file = path.resolve(entry);
    if (!parent.has(file)) {
      parent.set(file, null);
      queue.push(file);
    }
  }
  const chain = (file: string) => {
    const result = [file];
    for (let at = parent.get(file); at; at = parent.get(at)) result.unshift(at);
    return result;
  };
  for (let cursor = 0; cursor < queue.length; cursor++) {
    const file = queue[cursor]!;
    if (inside(file)) {
      findings.push(chain(file));
      continue;
    }
    const text = host.readFile(file);
    if (text === undefined) throw new Error('Cannot read ' + file);
    for (const specifier of specifiers(file, text)) {
      const resolved = ts.resolveModuleName(specifier, file, options, host).resolvedModule;
      if (!resolved || resolved.isExternalLibraryImport) continue;
      const target = path.resolve(resolved.resolvedFileName);
      if (parent.has(target)) continue;
      parent.set(target, file);
      queue.push(target);
    }
  }
  return { findings, visited: [...parent.keys()] };
}

const entryFiles = () => [
  ...readdirSync(src).filter(name => /^mcp.*\.ts$/u.test(name)),
  'native-host.ts', 'mcp-native-host.ts', 'cli.ts',
].filter((name, index, all) => all.indexOf(name) === index).map(name => path.join(src, name));

function memoryHost(files: Record<string, string>): Host {
  return {
    fileExists: name => Object.hasOwn(files, name),
    readFile: name => files[name],
    directoryExists: name => Object.keys(files).some(file => file.startsWith(name + '/')),
  };
}

describe('sync import boundary', () => {
  it('keeps the MCP server, native host and CLI out of src/sync', () => {
    const entries = entryFiles();
    for (const name of ['native-host.ts', 'mcp-native-host.ts', 'cli.ts', 'mcp.ts', 'mcp-runtime.ts']) {
      expect(entries).toContain(path.join(src, name));
    }
    for (const entry of entries) expect(existsSync(entry)).toBe(true);
    const host: Host = { fileExists: ts.sys.fileExists, readFile: name => readFileSync(name, 'utf8'),
      directoryExists: ts.sys.directoryExists, realpath: ts.sys.realpath, getCurrentDirectory: () => wallet };
    const { findings, visited } = forbiddenPaths(entries, path.join(src, 'sync'), host, compilerOptions());
    expect(findings.map(chain => chain.map(file => path.relative(wallet, file)).join(' -> '))).toEqual([]);
    expect(visited.length).toBeGreaterThan(entries.length + 10);
    expect(visited).toContain(path.join(src, 'domain.ts'));
  });

  it('reports direct and transitive paths through every import form', () => {
    const root = '/virtual/wallet/src';
    const files: Record<string, string> = {
      [root + '/mcp-direct.ts']: "import { pack } from './sync/codec.js';\nvoid pack;\n",
      [root + '/mcp-transitive.ts']: "export * from './helper.js';\n",
      [root + '/helper.ts']: "import type { Pin } from './inner.js';\nexport type Local = Pin;\n",
      [root + '/inner.ts']: "export type { Pin } from './sync/types.js';\n",
      [root + '/mcp-dynamic.ts']: "export const load = () => import('./sync/link.js');\n",
      [root + '/mcp-require.ts']: "const ops = require('./sync/ops.js');\nvoid ops;\n",
      [root + '/mcp-equals.ts']: "import recovery = require('./sync/recovery.js');\nvoid recovery;\n",
      [root + '/mcp-type.ts']: "export type Kit = import('./sync/types.js').Kit;\n",
      [root + '/mcp-clean.ts']: "import { helper } from './clean.js';\nconst name = 'sync';\nvoid import(`./${name}/codec.js`);\nvoid helper;\n",
      [root + '/clean.ts']: 'export const helper = 1;\n',
      [root + '/sync/codec.ts']: 'export const pack = 1;\n',
      [root + '/sync/types.ts']: 'export type Pin = number; export type Kit = string;\n',
      [root + '/sync/link.ts']: 'export {};\n',
      [root + '/sync/ops.ts']: 'export {};\n',
      [root + '/sync/recovery.ts']: 'export {};\n',
    };
    const options = { module: ts.ModuleKind.NodeNext, moduleResolution: ts.ModuleResolutionKind.NodeNext };
    const run = (name: string) => forbiddenPaths([root + '/' + name], root + '/sync', memoryHost(files), options).findings;
    expect(run('mcp-direct.ts')).toEqual([[root + '/mcp-direct.ts', root + '/sync/codec.ts']]);
    expect(run('mcp-transitive.ts')).toEqual([[root + '/mcp-transitive.ts', root + '/helper.ts', root + '/inner.ts',
      root + '/sync/types.ts']]);
    expect(run('mcp-dynamic.ts')).toEqual([[root + '/mcp-dynamic.ts', root + '/sync/link.ts']]);
    expect(run('mcp-require.ts')).toEqual([[root + '/mcp-require.ts', root + '/sync/ops.ts']]);
    expect(run('mcp-equals.ts')).toEqual([[root + '/mcp-equals.ts', root + '/sync/recovery.ts']]);
    expect(run('mcp-type.ts')).toEqual([[root + '/mcp-type.ts', root + '/sync/types.ts']]);
    expect(run('mcp-clean.ts')).toEqual([]);
  });
});
