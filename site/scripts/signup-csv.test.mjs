import assert from 'node:assert/strict';
import test from 'node:test';
import { signupCsvCell } from './signup-csv.mjs';

test('spreadsheet-facing exports protect every formula-leading cell before CSV escaping', () => {
  for (const value of ['=example', '+example', '-example', '@example', ' \u00a0＝example', '\u200b+example', '\texample', '\r\nexample']) {
    assert.equal(signupCsvCell(value), '"' + "'" + value + '"');
  }
  assert.equal(signupCsvCell('reader+test@example.net'), '"reader+test@example.net"');
  assert.equal(signupCsvCell('say "hi", please'), '"say ""hi"", please"');
  assert.equal(signupCsvCell('2026-11-26T10:00:00Z'), '"2026-11-26T10:00:00Z"');
});
