import { describe, expect, it } from 'vitest';
import { cutJson, jsonTree } from '../src/json-cut.js';

describe('cutJson', () => {
  const canonical = JSON.stringify({ a: 1, b: { c: [1, 2] }, d: 'x' }, null, 2) + '\n';

  it('removes the first, middle and last member and keeps every other byte', () => {
    expect(cutJson(canonical, ['a'])).toBe(JSON.stringify({ b: { c: [1, 2] }, d: 'x' }, null, 2) + '\n');
    expect(cutJson(canonical, ['b'])).toBe(JSON.stringify({ a: 1, d: 'x' }, null, 2) + '\n');
    expect(cutJson(canonical, ['d'])).toBe(JSON.stringify({ a: 1, b: { c: [1, 2] } }, null, 2) + '\n');
  });

  it('leaves {} and [] when the only child goes', () => {
    expect(cutJson('{\n  "a": 1\n}\n', ['a'])).toBe('{}\n');
    expect(cutJson('[ 7 ]', [0])).toBe('[]');
    expect(cutJson(canonical, ['b', 'c', 1])).toBe(JSON.stringify({ a: 1, b: { c: [1] }, d: 'x' }, null, 2) + '\n');
    expect(cutJson(cutJson(canonical, ['b', 'c', 0]), ['b', 'c', 0])).toBe(canonical.replace(/\[\n\s*1,\n\s*2\n\s*\]/u, '[]'));
  });

  it('removes array elements by index', () => {
    expect(cutJson('[1, {"x": [2]}, "three"]', [1])).toBe('[1, "three"]');
    expect(cutJson('[1, {"x": [2]}, "three"]', [2])).toBe('[1, {"x": [2]}]');
    expect(cutJson('[1, {"x": [2]}, "three"]', [1, 'x', 0])).toBe('[1, {"x": []}, "three"]');
    expect(cutJson('[1]', [3])).toBe('[1]');
  });

  it('keeps tabs, CRLF, a missing final newline and strings with braces and escapes', () => {
    const tabs = '{\r\n\t"keep": "}{,\\"",\r\n\t"bleib": {"command": "/n", "args": ["a"]},\r\n\t"after": true\r\n}';
    expect(cutJson(tabs, ['bleib'])).toBe('{\r\n\t"keep": "}{,\\"",\r\n\t"after": true\r\n}');
    expect(cutJson(tabs, ['after'])).toBe('{\r\n\t"keep": "}{,\\"",\r\n\t"bleib": {"command": "/n", "args": ["a"]}\r\n}');
    expect(cutJson('{"a\\u0062": 1, "c": null}', ['ab'])).toBe('{"c": null}');
  });

  it('changes nothing for a missing path or a duplicate key', () => {
    expect(cutJson(canonical, ['zz'])).toBe(canonical);
    expect(cutJson(canonical, ['a', 'b'])).toBe(canonical);
    expect(cutJson('{"a": 1, "a": 2, "b": 3}', ['a'])).toBe('{"a": 1, "a": 2, "b": 3}');
    expect(cutJson('{"a": 1, "a": 2, "b": 3}', ['b'])).toBe('{"a": 1, "a": 2, "b": 3}');
    expect(cutJson('{"x": {"a": 1, "a": 2}}', ['x', 'a'])).toBe('{"x": {"a": 1, "a": 2}}');
  });

  it('gives the offsets of each member', () => {
    const tree = jsonTree(' {"a": [true, false]} ');
    expect(tree).toMatchObject({ kind: 'object', start: 1, end: 21, members: [{ key: 'a', keyStart: 2 }] });
  });
});
