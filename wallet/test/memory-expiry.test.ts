import { expect, it } from 'vitest';
import { activeMemoryNote } from '../src/memory.js';
import type { Entry } from '../src/domain.js';

// A release that seals each memory with the moment it stops being valid reads that from the same check that decides
// eligibility, through a store that offers only readEntry.
const now = Date.parse('2027-01-10T12:00:00Z');
const entry: Entry = { id: '11111111-1111-4111-8111-111111111111', version: 1, file: 'synthetic.md.age',
  digest: 'a'.repeat(64), title: 'Moon map', kind: 'preferences', sensitive: false };
const note = (frontmatter: string) => ({ readEntry: async () => `---\n${frontmatter}\n---\nI prefer green tea.` });

it('gives no deadline when a note sets none', async () => {
  const active = await activeMemoryNote(note('lifecycle: active'), entry, now);
  expect(active?.body).toBe('I prefer green tea.');
  expect(active).not.toHaveProperty('expiresAt');
});

it('ends a date-only valid_until at the end of that day', async () => {
  const active = await activeMemoryNote(note("valid_until: '2027-01-10'"), entry, now);
  expect(active?.expiresAt).toBe(Date.parse('2027-01-10T23:59:59.999Z'));
});

it('takes the earlier of valid_until and expires', async () => {
  const active = await activeMemoryNote(note("valid_until: '2027-02-01'\nexpires: '2027-01-20T08:00:00Z'"), entry, now);
  expect(active?.expiresAt).toBe(Date.parse('2027-01-20T08:00:00Z'));
  const later = await activeMemoryNote(note("valid_until: '2027-01-15'\nexpires: '2027-03-01T00:00:00Z'"), entry, now);
  expect(later?.expiresAt).toBe(Date.parse('2027-01-15T23:59:59.999Z'));
});

it('still withholds expired, unreadable, not yet valid and owner-only notes', async () => {
  expect(await activeMemoryNote(note("expires: '2027-01-10T11:59:59Z'"), entry, now)).toBeUndefined();
  expect(await activeMemoryNote(note("valid_until: '2027-01-09'"), entry, now)).toBeUndefined();
  expect(await activeMemoryNote(note("expires: 'soon'"), entry, now)).toBeUndefined();
  expect(await activeMemoryNote(note("valid_from: '2027-01-11'"), entry, now)).toBeUndefined();
  expect(await activeMemoryNote(note("expires: '2027-02-01T00:00:00Z'"), { ...entry, ownerOnly: true }, now)).toBeUndefined();
});
