import { afterEach, expect, it, vi } from 'vitest';
import { desktopView } from '../src/desktop-view.js';

afterEach(() => vi.unstubAllEnvs());

it.each([undefined, 'relative/resources'])('points to the extension when desktop resources are unavailable: %s', async resources => {
  vi.stubEnv('BLEIB_DESKTOP_RESOURCES', resources);
  await expect(desktopView('/synthetic/wallet')).rejects.toThrow(
    'The bleib desktop app isn’t available yet; open bleib in the browser extension.',
  );
});
