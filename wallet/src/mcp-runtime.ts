import { serveExtensionStdio } from './mcp.js';
import { serveMcpNativeHost } from './mcp-native-host.js';
import { captureHookPrompt } from './prompt-hooks.js';

async function main() {
  const [mode, root, target, ...args] = process.argv.slice(2);
  if (!root || !target) throw new Error('Missing connector settings');
  if (mode === 'host') await serveMcpNativeHost(root, target, args[0] === '--managed-home' ? args.slice(2) : args,
    args[0] === '--managed-home' ? args[1] : undefined);
  else if (mode === 'stdio') await serveExtensionStdio(root, target);
  else if (mode === 'prompt-hook') await captureHookPrompt(root, target);
  else throw new Error('Unknown connector command');
}

void main().catch(() => {
  process.stderr.write('bleib could not start the AI app connection.\n');
  process.exitCode = 1;
});
