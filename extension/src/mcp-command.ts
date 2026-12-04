import { version as walletVersion } from '../../wallet/package.json';
import type { McpBrowser, McpClient } from '../../wallet/src/mcp-protocol';

export const appConnectionsKey = 'mcpConnectedV1';

type BrowserIdentity = Pick<Navigator, 'userAgent'> & { userAgentData?: { brands: readonly { brand: string }[] } };

export function appConnectBrowser(firefox: boolean, browser: BrowserIdentity): McpBrowser {
  if (firefox) return 'firefox';
  // This only chooses the installer path. The native host still validates the exact origin.
  const edge = browser.userAgentData?.brands.some(({ brand }) => brand === 'Microsoft Edge') ||
    /\bEdg\/\d/u.test(browser.userAgent);
  return edge ? 'edge' : 'chrome';
}

export function appConnectCommand(client: McpClient, browser: McpBrowser, extensionId: string) {
  if (browser === 'firefox' ? extensionId !== 'bleib@bleib.dev' : !/^[a-p]{32}$/u.test(extensionId)) return;
  return `npx @bleib/wallet@${walletVersion} connect ${client} --browser ${browser} --extension-id ${extensionId}`;
}
