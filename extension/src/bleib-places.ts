// The places another surface can open in the bleib window in one click: a Settings pane, Working Rules in Your bleib,
// Review or Activity. A tip, a status line or a row never only says where something is; it takes the person there.
export const settingsPanes = ['suggestions', 'backup', 'providerMemory', 'unlockMethods', 'chatAccess', 'defaults', 'ais',
  'setupCheck', 'whatsNew', 'keyboard', 'appearance'] as const;
export type SettingsPane = typeof settingsPanes[number];
const windowPlaces = { 'working-rules': 'your/working-rules', review: 'review', activity: 'receipts', settings: 'settings' } as const;

export function placeRoute(place: unknown): string | undefined {
  if (typeof place === 'string' && Object.hasOwn(windowPlaces, place)) return windowPlaces[place as keyof typeof windowPlaces];
  if (place === 'defaults') return 'settings/ais';
  return settingsPanes.find(pane => pane === place) ? 'settings/' + String(place) : undefined;
}
