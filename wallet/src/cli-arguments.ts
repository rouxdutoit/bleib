import { parseArgs } from 'node:util';
import { UserError } from './domain.js';

const options = {
  home: { type: 'string' }, background: { type: 'boolean' }, 'recovery-kit': { type: 'string' }, 'idle-minutes': { type: 'string' },
  destination: { type: 'string' }, 'browser-profile': { type: 'string' }, 'via-proxy': { type: 'string' }, paired: { type: 'boolean' },
  model: { type: 'string' }, browser: { type: 'string' }, 'extension-id': { type: 'string' }, 'rotate-key': { type: 'boolean' },
  'show-code': { type: 'boolean' },
  help: { type: 'boolean', short: 'h' }, version: { type: 'boolean' },
  project: { type: 'string' }, remove: { type: 'boolean' }, 'learn-rules': { type: 'boolean' }, skills: { type: 'boolean' },
} as const;

type StringOption = { [Name in keyof typeof options]: typeof options[Name]['type'] extends 'string' ? Name : never }[keyof typeof options];

// What each option needs after it, in the words of the error.
const needs: Record<StringOption, string> = {
  home: 'a folder', 'recovery-kit': 'a file', 'idle-minutes': 'a number of minutes', destination: 'a place',
  'browser-profile': 'a folder', 'via-proxy': 'an address', model: 'a model name', browser: 'chrome, edge or firefox',
  'extension-id': 'the extension ID', project: 'a folder',
};

// Parses loosely and checks each option itself, so every mistake gets a sentence that names the option.
export function readArguments(argv: string[]) {
  const { values, positionals, tokens } = parseArgs({ args: argv, allowPositionals: true, strict: false, tokens: true, options });
  for (const token of tokens) {
    if (token.kind !== 'option') continue;
    if (!Object.hasOwn(options, token.name)) {
      throw new UserError(`bleib doesn’t know the option ${token.rawName}, so check its spelling in bleib --help.`);
    }
    const name = token.name as keyof typeof options;
    if (options[name].type === 'boolean') {
      if (token.value !== undefined) throw new UserError(`Use ${token.rawName} without a value.`);
      continue;
    }
    // Like strict parsing: a value that looks like another option means the value is missing.
    if (!token.value || (!token.inlineValue && token.value.startsWith('-'))) {
      throw new UserError(`Add ${needs[name as StringOption]} after ${token.rawName}.`);
    }
  }
  type Values = { -readonly [Name in keyof typeof options]?: typeof options[Name]['type'] extends 'string' ? string : boolean };
  return { values: values as Values, positionals };
}
