import type { McpClient } from '../../wallet/src/mcp-protocol';

export const appConnectionsKey = 'mcpConnectedV1';

export function appConnectCommand(client: McpClient, firefox: boolean, extensionId: string) {
  if (firefox ? extensionId !== 'bleib@bleib.dev' : !/^[a-p]{32}$/u.test(extensionId)) return;
  return `npx @bleib/wallet connect ${client} --browser ${firefox ? 'firefox' : 'chrome'} --extension-id ${extensionId}`;
}
