import { generateX25519Identity } from 'age-encryption';
import { expect, it } from 'vitest';
import { generateHybridIdentity, parseRecoveryKit, recoveryKeyLine, recoveryText } from '../src/age.js';
import { secretLine } from '../src/draft-secrets.js';

const changeChecksum = (value: string) => value.slice(0, -1) + (value.endsWith('Q') ? 'P' : 'Q');

it.each(['en', 'de'] as const)('writes a single 77-character key line in %s and reads LF and CRLF', async language => {
  const identity = await generateHybridIdentity();
  const kit = recoveryText(identity, 'harbour', language);
  expect(kit.startsWith(language === 'de' ? 'Wiederherstellungspaket für bleib\n' : 'bleib recovery kit\n')).toBe(true);
  expect(kit).toContain(language === 'de' ? 'Bewahre diese Datei' : 'Save this file');
  const lines = kit.split('\n');
  const index = lines.indexOf(identity);
  expect(identity).toHaveLength(77);
  expect(lines[index - 1]).toBe(language === 'de' ? 'Wiederherstellungsschlüssel' : 'Recovery key');
  expect(lines[index + 2]).toBe(language === 'de' ? 'Bestätigungswort: harbour' : 'Confirmation word: harbour');
  for (const format of [kit, kit.trimEnd(), kit.replaceAll('\n', '\r\n')]) {
    expect(parseRecoveryKit(format)).toBe(identity);
    expect(recoveryKeyLine.exec(format)?.[1]).toBe(identity);
  }
});

it('rejects invalid checksums, whitespace, partial keys, and extra identities in kits', async () => {
  const identity = await generateHybridIdentity();
  const classicalIdentity = await generateX25519Identity();
  const kit = recoveryText(identity);
  for (const bad of [changeChecksum(identity), identity.slice(0, -1), identity + 'Q', identity.toLowerCase(),
    ' ' + identity, identity + ' ', identity.slice(0, 40) + '\n' + identity.slice(40), classicalIdentity]) {
    expect(parseRecoveryKit(kit.replace(identity, bad))).toBeUndefined();
  }
  for (const extra of [identity, classicalIdentity, identity.slice(0, 30), `Recovery key\n${identity}`]) {
    expect(parseRecoveryKit(`${kit}\n${extra}\n`)).toBeUndefined();
  }
  expect(parseRecoveryKit(kit.replace('Recovery key\n', 'Recovery key: '))).toBeUndefined();
  expect(parseRecoveryKit(kit.replaceAll('\n', '\r'))).toBeUndefined();
  expect(parseRecoveryKit(kit + ' '.repeat(8192))).toBeUndefined();
});

it('detects hybrid, classical and plugin age identities in draft text', async () => {
  const hybridIdentity = await generateHybridIdentity();
  const classicalIdentity = await generateX25519Identity();
  const pluginIdentity = 'AGE-PLUGIN-EXAMPLE-1' + 'QPZRY9X8GF2TVDW0S3JN';
  for (const identity of [hybridIdentity, classicalIdentity, pluginIdentity]) {
    expect(secretLine(`My key is ${identity}.`)).toBe(true);
  }
  expect(secretLine('The AGE-SECRET-KEY-PQ-1 prefix identifies the key format.')).toBe(false);
});
