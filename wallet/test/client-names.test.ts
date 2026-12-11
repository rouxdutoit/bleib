import { expect, it } from 'vitest';
import { clientDisplayName } from '../src/client-names.js';

it('shows known client names and preserves other import sources', () => {
  expect(clientDisplayName('openclaw')).toBe('OpenClaw');
  expect(clientDisplayName('hermes')).toBe('Hermes');
  expect(clientDisplayName('claude-code')).toBe('Claude Code');
  expect(clientDisplayName('ChatGPT')).toBe('ChatGPT');
  expect(clientDisplayName('constructor')).toBe('constructor');
});
