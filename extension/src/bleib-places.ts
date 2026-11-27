// The places another surface can open in the bleib window in one click: a Settings pane, or Working Rules in
// Your bleib. A tip, a status line or a row never only says where something is; it takes the person there.
export const settingsPanes = ['suggestions', 'backup', 'export', 'providerMemory', 'unlockMethods', 'chatAccess', 'defaults', 'ais',
  'setupCheck', 'whatsNew'] as const;
export type SettingsPane = typeof settingsPanes[number];
export type BleibPlace = SettingsPane | 'working-rules';

export function placeRoute(place: unknown) {
  if (place === 'working-rules') return 'your/working-rules';
  return settingsPanes.find(pane => pane === place) ? 'settings/' + String(place) : undefined;
}
