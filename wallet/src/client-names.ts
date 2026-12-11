export const clientNames = {
  'claude-desktop': 'Claude Desktop', 'claude-code': 'Claude Code', cursor: 'Cursor', openclaw: 'OpenClaw', hermes: 'Hermes',
} as const;

export function clientDisplayName(source: string) {
  return Object.hasOwn(clientNames, source) ? clientNames[source as keyof typeof clientNames] : source;
}
