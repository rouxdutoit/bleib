import { defineConfig } from 'vitest/config';

// The full gate runs the wallet suite next to browser suites on a shared machine. Tests that start a child process
// (native host, setup, writer lock) wait for it by event, and get a timeout that survives that load.
export default defineConfig({ test: { testTimeout: 30_000, hookTimeout: 30_000 } });
