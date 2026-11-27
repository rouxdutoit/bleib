import assert from 'node:assert/strict';
import test from 'node:test';
import { build } from 'esbuild';

// Bundles one module with its imports, as unit.mjs does, so each lesson's logic is tested without a browser.
async function bundle(name, define = {}) {
  const built = await build({
    entryPoints: [new URL(`../src/${name}.ts`, import.meta.url).pathname], bundle: true,
    format: 'esm', write: false, define: { FIXTURE_ORIGIN: '""', FIREFOX: 'false', ...define },
  });
  return import(`data:text/javascript;base64,${Buffer.from(built.outputFiles[0].contents).toString('base64')}`);
}

const memories = [
  { id: '1', text: 'I’m vegetarian.', kind: 'preferences', category: 'food', private: false,
    source: { origin: 'import', app: 'ChatGPT' }, created: '2026-11-20T10:00:00.000Z' },
  { id: '2', text: 'I have asthma.\nMild, since childhood.', kind: 'health', category: 'health', private: true,
    source: { origin: 'user' }, created: '2026-11-21T10:00:00.000Z' },
  { id: '3', text: 'I prefer an aisle seat.', kind: 'preferences', category: 'travel', private: false,
    source: { origin: 'chat', app: 'Claude' } },
];
const exportedAt = new Date('2026-11-27T12:00:00.000Z');

test('L1: the readable export lists every memory under its category with the private flag and its source', async () => {
  const { readableMarkdown, readableExportNote } = await bundle('readable-export');
  const english = readableMarkdown(memories, 'en', exportedAt);
  assert.match(english, /^# Your bleib\n\nExported 2026-11-27\. This copy isn’t encrypted\./u);
  assert.ok(english.includes(readableExportNote.en));
  assert.ok(english.indexOf('## Food') < english.indexOf('## Health') && english.indexOf('## Health') < english.indexOf('## Travel'));
  assert.ok(english.includes('- I’m vegetarian.\n  _Imported from ChatGPT · Added 2026-11-20_'));
  assert.ok(english.includes('- I have asthma. (Private)\n  Mild, since childhood.\n  _You added it · Added 2026-11-21_'));
  assert.ok(english.includes('- I prefer an aisle seat.\n  _Saved from Claude_'));
  const german = readableMarkdown(memories, 'de', exportedAt);
  assert.match(german, /^# Dein bleib\n\nExportiert 2026-11-27\. Diese Kopie ist nicht verschlüsselt\./u);
  assert.ok(german.includes('## Essen') && german.includes('## Gesundheit') && german.includes('## Reisen'));
  assert.ok(german.includes('- I have asthma. (Privat)'));
  assert.ok(german.includes('_Importiert aus ChatGPT · Hinzugefügt 2026-11-20_'));
});

test('L1: the JSON export keeps every field, says it is unencrypted, and the files are Blobs for the UI to save', async () => {
  const { readableFiles, readableJson } = await bundle('readable-export');
  const json = JSON.parse(readableJson(memories, exportedAt));
  assert.equal(json.format, 'bleib-readable-export');
  assert.equal(json.encrypted, false);
  assert.equal(json.exportedAt, exportedAt.toISOString());
  assert.deepEqual(json.memories.map(item => [item.text, item.category, item.private, item.source.origin]), [
    ['I’m vegetarian.', 'food', false, 'import'], ['I have asthma.\nMild, since childhood.', 'health', true, 'user'],
    ['I prefer an aisle seat.', 'travel', false, 'chat'],
  ]);
  const files = readableFiles(memories, ['markdown', 'json'], 'en', exportedAt);
  assert.deepEqual(files.map(file => [file.name, file.type, file.blob instanceof Blob]), [
    ['bleib-2026-11-27.md', 'text/markdown', true], ['bleib-2026-11-27.json', 'application/json', true],
  ]);
  assert.match(await files[0].blob.text(), /## Food/u);
  assert.equal(JSON.parse(await files[1].blob.text()).memories.length, 3);
});

test('L1: the readable export asks the owner proof runner every time and passes its refusal on unchanged', async () => {
  const { requestReadableExport } = await bundle('readable-export');
  const asked = [];
  const refused = await requestReadableExport(async message => { asked.push(message); return { state: 'proof_failed' }; }, 'en');
  assert.deepEqual(refused, { state: 'proof_failed' });
  assert.deepEqual(asked, [{ action: 'owner-file', file: 'export-readable', language: 'en' }]);
  const done = await requestReadableExport(async () => ({ state: 'owner_ok', value: { data: JSON.stringify(memories) } }), 'de', ['json']);
  assert.equal(done.state, 'owner_ok');
  assert.deepEqual(done.files.map(file => file.name), ['bleib-' + new Date().toISOString().slice(0, 10) + '.json']);
  assert.deepEqual(await requestReadableExport(async () => ({ state: 'owner_ok', value: { data: '{' } }), 'en'), { state: 'request_failed' });
});
