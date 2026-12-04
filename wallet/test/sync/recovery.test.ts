import { describe, expect, it } from 'vitest';
import { as64, protocol, suite } from '../../src/sync/codec.js';
import {
  challengeHash, checkRecovery, createChallenge, kitText, makeKit, openKit, proveRecovery, readKit, recoveryPrivate, recoveryPublic,
} from '../../src/sync/recovery.js';
import type { Install, Kit } from '../../src/sync/types.js';
import { fixedSeed } from './support/keys.js';
import { append, codeOf, genesis, revision, time, uuid, world } from './support/world.js';

async function setup() {
  const w = await world();
  const { state } = await genesis(w);
  const clear: Kit = { v: protocol, suite, ...w.scope, anchor: state.pin!, recipient: w.recipients.epoch1,
    recovery: w.publicKeys.recovery1, seed: w.seeds.recovery1 };
  const trusted = { ...w.scope, anchor: state.pin!, recipient: w.recipients.epoch1, recovery: w.publicKeys.recovery1 };
  return { w, state, clear, trusted };
}

describe('bleib-sync/1 recovery', () => {
  it('writes and reads the kit in both locales', async () => {
    const { w, clear, trusted } = await setup();
    for (const language of ['en', 'de'] as const) {
      const text = await makeKit(language, w.identities.epoch1, clear);
      const lines = text.split('\n');
      expect(lines).toHaveLength(9);
      expect(lines[0]).toBe(language === 'en' ? 'bleib sync recovery kit' : 'bleib Sync-Wiederherstellungspaket');
      expect(lines.slice(1, 6)).toEqual([protocol, '', language === 'en' ? 'Sync age identity' : 'Sync-Age-Identität',
        w.identities.epoch1, '']);
      expect(await readKit(text)).toEqual({ identity: w.identities.epoch1, clear });
      expect(await readKit(text.replaceAll('\n', '\r\n'))).toEqual({ identity: w.identities.epoch1, clear });
      expect(await openKit(text, trusted)).toEqual({ identity: w.identities.epoch1, clear });
    }
  });

  it('rejects malformed, foreign and stale kits', async () => {
    const { w, clear, trusted } = await setup();
    const text = await makeKit('en', w.identities.epoch1, clear);
    const lines = text.split('\n');
    const edit = (index: number, value: string) => lines.map((line, at) => at === index ? value : line).join('\n');
    expect(await codeOf(() => readKit(text.replace('\n', '\r')))).toBe('KIT');
    expect(await codeOf(() => readKit(edit(0, 'bleib Sync-Wiederherstellungspaket')))).toBe('KIT');
    expect(await codeOf(() => readKit(edit(2, ' ')))).toBe('KIT');
    expect(await codeOf(() => readKit(text + 'extra\n'))).toBe('KIT');
    expect(await codeOf(() => readKit(edit(1, 'bleib-sync/2')))).toBe('UPDATE_REQUIRED');
    expect(await codeOf(() => readKit(edit(4, w.identities.epoch2)))).toBe('DECRYPT');
    expect(await codeOf(() => readKit(edit(4, 'AGE-SECRET-KEY-1')))).toBe('IDENTITY');
    expect(await codeOf(() => readKit(text + 'x'.repeat(8192)))).toBe('PAYLOAD_LIMIT');
    expect(await codeOf(() => openKit(text, { ...trusted, anchor: { ...trusted.anchor, seq: 2 } }))).toBe('RECOVERY_ANCHOR');
    expect(await codeOf(() => openKit(text, { ...trusted, recovery: w.publicKeys.recovery2 }))).toBe('RECOVERY_KEY');
    expect(await codeOf(() => openKit(text, { ...trusted, recipient: w.recipients.epoch2 }))).toBe('RECOVERY_KEY');
    expect(await codeOf(() => openKit(text, { ...trusted, account: fixedSeed(41) }))).toBe('ACCOUNT');
    expect(await codeOf(() => makeKit('en', w.identities.epoch1, { ...clear, seed: w.seeds.recovery2 }))).toBe('RECOVERY_KEY');
    expect(await codeOf(() => makeKit('en', w.identities.epoch2, clear))).toBe('RECIPIENT_MISMATCH');
    expect(await codeOf(() => makeKit('en', w.identities.epoch1, { ...clear, suite: 'other' }))).toBe('UNKNOWN_SUITE');
    expect(kitText('de', w.identities.epoch1, new Uint8Array([1])).split('\n')[6]).toBe('Verschlüsselte Sync-Wiederherstellungsdaten');
  });

  it('keeps the imported recovery key non-extractable', async () => {
    const { w } = await setup();
    expect((await recoveryPrivate(w.seeds.recovery1)).extractable).toBe(false);
    expect(await recoveryPublic(w.seeds.recovery1)).toBe(w.publicKeys.recovery1);
    expect(await codeOf(() => recoveryPrivate(as64(new Uint8Array(16))))).toBe('RECOVERY_KEY');
  });

  it('proves a pending challenge with the recovery key', async () => {
    const { w, state } = await setup();
    const replacement: Install = { id: uuid(14), sign: w.publicKeys.c, wrap: w.recipients.wrapC, status: 'active' };
    const challenge = createChallenge(state, fixedSeed(50), time + 1000, replacement);
    expect(challenge).toMatchObject({ epoch: 1, anchor: state.pin, nonce: fixedSeed(50), replacement });
    expect(challengeHash(challenge)).toMatch(/^[0-9a-f]{64}$/u);
    const proof = await proveRecovery(challenge, await recoveryPrivate(w.seeds.recovery1));
    await expect(checkRecovery(state, proof, time, challenge)).resolves.toBeUndefined();
    expect(await codeOf(() => checkRecovery(state, proof, time, null))).toBe('RECOVERY_CHALLENGE');
    const other = createChallenge(state, fixedSeed(51), time + 1000, replacement);
    expect(await codeOf(() => checkRecovery(state, proof, time, other))).toBe('RECOVERY_CHALLENGE');
    expect(await codeOf(() => checkRecovery(state, proof, time + 1000, challenge))).toBe('RECOVERY_EXPIRED');
    const forged = await proveRecovery(challenge, await recoveryPrivate(w.seeds.recovery2));
    expect(await codeOf(() => checkRecovery(state, forged, time, challenge))).toBe('SIGNATURE');
    expect(await codeOf(() => checkRecovery(state, { ...proof, challenge: { ...challenge, v: 'bleib-sync/2' } }, time, challenge)))
      .toBe('UPDATE_REQUIRED');
    const moved = await append(w, state, [revision(2, { parents: [revision(1).revision] })]);
    expect(await codeOf(() => checkRecovery(moved.state, proof, time, challenge))).toBe('STALE_HEAD');
    expect(() => createChallenge(state, fixedSeed(50), time + 1000, { ...replacement, status: 'revoked' })).toThrow('TRANSITION');
    expect(() => createChallenge(state, as64(new Uint8Array(16)), time + 1000, replacement)).toThrow('SHAPE');
  });
});
