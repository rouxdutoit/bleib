import { execFile } from 'node:child_process';
import { realpath, stat } from 'node:fs/promises';
import { basename } from 'node:path';
import { promisify } from 'node:util';
import { ruleScopeKey, type RuleScope } from './working-rules.js';

function git(path: string, args: string[]) {
  const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith('GIT_')));
  return promisify(execFile)('git', ['-C', path, ...args], {
    timeout: 600, maxBuffer: 4096, windowsHide: true, env: { ...env, GIT_OPTIONAL_LOCKS: '0' },
  }).then(result => result.stdout.trim(), () => undefined);
}
function knownScope(scope: RuleScope) {
  try { return ruleScopeKey(scope); } catch { return undefined; }
}

export async function workingProject(path: string, requireRepository = false) {
  const folder = await realpath(path);
  if (!(await stat(folder)).isDirectory()) throw new Error('Choose a project folder.');
  const repo = await git(folder, ['rev-parse', '--show-toplevel']);
  if (requireRepository && !repo) return { projects: [] as string[] };
  const remote = repo && await git(repo, ['config', '--local', '--get', 'remote.origin.url']);
  const workspace = process.env.BLEIB_RULES_WORKSPACE;
  const projects = [...new Set([
    knownScope({ kind: 'folder', value: folder }),
    repo ? knownScope({ kind: 'folder', value: repo }) : undefined,
    remote ? knownScope({ kind: 'remote', value: remote }) : undefined,
    workspace ? knownScope({ kind: 'workspace', value: workspace }) : undefined,
  ].filter(value => value !== undefined))];
  const name = basename(repo || folder).replace(/[<>\p{Cc}\p{Cf}]/gu, '').slice(0, 70);
  return { projects, project: projects.length && name ? name + ' · ' + projects[0]!.slice(0, 8) : undefined, folder, repo };
}
