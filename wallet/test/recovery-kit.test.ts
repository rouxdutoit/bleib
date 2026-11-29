import { expect, it } from 'vitest';
import { generateIdentity, recoveryKeyLine, recoveryText } from '../src/age.js';

it('writes the recovery kit in the person’s language, says bleib, and keeps its key readable in both', async () => {
  const identity = await generateIdentity();
  const english = recoveryText(identity, 'harbour');
  const german = recoveryText(identity, 'hafen', 'de');
  expect(english).toContain('bleib recovery kit');
  expect(german).toContain('Wiederherstellungspaket für bleib');
  expect(german).toContain('Bewahre diese Datei');
  expect(german).toContain('Bestätigungswort: hafen');
  for (const kit of [english, german]) {
    expect(kit).not.toMatch(/wallet/iu);
    expect(recoveryKeyLine.exec(kit)?.[1]).toBe(identity);
  }
});
