import type { Site } from './providers';

// Migration Assistant's checklist for bringing memories in from each AI. It lives in local storage, so it survives
// closing the browser, until the person finishes it (Done) or dismisses it (Skip). It holds only AI names and counts.
// `empty`: the AIs whose answer was an empty list; they remember nothing about the person (founder).
export type Checklist = { selected: Site[]; done: Partial<Record<Site, number>>; skipped: Site[]; active?: Site; empty?: Site[] };
export type MemoryChoices = Partial<Record<Site, string>>;
type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

export const checklistKey = 'bleib-import-checklist-v2';
// The live run the background keeps in session storage (import-tour-state.ts), read by the bleib window for its progress.
export const tourKey = 'importTourV1';
// What bleib found for each AI that answered with nothing: its memory switch on, off, or unknown (storage.local).
export const emptyMemoryKey = 'importEmptyMemoryV1';
const known = (sites: readonly Site[], value: unknown): value is Site => sites.includes(value as Site);

export function readChecklist(store: Store, sites: readonly Site[]): Checklist | undefined {
  try {
    const value = JSON.parse(store.getItem(checklistKey) ?? 'null') as Partial<Checklist> | null;
    if (!value || !Array.isArray(value.selected) || !Array.isArray(value.skipped) || typeof value.done !== 'object' || !value.done) return undefined;
    const done = Object.fromEntries(Object.entries(value.done).filter(([site, count]) =>
      known(sites, site) && Number.isInteger(count) && (count as number) >= 0)) as Checklist['done'];
    const empty = Array.isArray(value.empty) ? value.empty.filter(site => known(sites, site)) : [];
    return { selected: value.selected.filter(site => known(sites, site)), skipped: value.skipped.filter(site => known(sites, site)), done,
      ...(known(sites, value.active) && { active: value.active }), ...(empty.length && { empty }) };
  } catch {
    return undefined;
  }
}

export function storeChecklist(store: Store, checklist: Checklist) {
  store.setItem(checklistKey, JSON.stringify(checklist));
}

export function clearChecklist(store: Store) {
  store.removeItem(checklistKey);
}

export function startChecklist(selected: readonly Site[]): Checklist {
  return { selected: [...selected], done: {}, skipped: [] };
}

// The next AI the person chose that has neither been brought in nor skipped.
export function pendingSite(checklist: Checklist) {
  return checklist.selected.find(site => checklist.done[site] === undefined && !checklist.skipped.includes(site));
}

export function begin(checklist: Checklist, site: Site): Checklist {
  return { ...checklist, active: site, selected: checklist.selected.includes(site) ? checklist.selected : [...checklist.selected, site],
    skipped: checklist.skipped.filter(item => item !== site) };
}

// Back from an AI's tour: if nothing was saved there, that AI counts as skipped, and stays one tap away.
export function returned(checklist: Checklist): Checklist {
  const { active, ...rest } = checklist;
  if (!active || checklist.done[active] !== undefined || checklist.skipped.includes(active)) return rest;
  return { ...rest, skipped: [...checklist.skipped, active] };
}

// The AI answered with nothing: done, with nothing to switch off or bring in.
function rememberedNothing(checklist: Checklist, site: Site): Checklist {
  return { ...imported(checklist, site, 0), empty: [...new Set([...checklist.empty ?? [], site])] };
}

// What the run found that the checklist keeps for the summary: an AI that answered with nothing, or one left out.
export function absorbRun(checklist: Checklist, steps: readonly { site: Site; empty?: boolean; skipped?: boolean }[] = []) {
  let next = checklist;
  for (const step of steps) {
    if (step.empty && !next.empty?.includes(step.site)) next = rememberedNothing(next, step.site);
    else if (step.skipped && next.done[step.site] === undefined && !next.skipped.includes(step.site)) next = { ...next, skipped: [...next.skipped, step.site] };
  }
  return next;
}

// Every AI that was asked answered with nothing.
export const nothingAnywhere = (checklist: Checklist) => checklist.selected.length > 0 &&
  checklist.selected.every(site => checklist.empty?.includes(site) || checklist.skipped.includes(site)) && Boolean(checklist.empty?.length);

export function imported(checklist: Checklist, site: Site, count: number): Checklist {
  return { ...checklist, done: { ...checklist.done, [site]: count }, skipped: checklist.skipped.filter(item => item !== site) };
}

export function undone(checklist: Checklist, site: Site): Checklist {
  const done = { ...checklist.done };
  delete done[site];
  return { ...checklist, done };
}

// Each finished AI offers to switch its own Memory off until bleib sees it off; bleib switches it off after the tap.
// The guide's Done, where bleib couldn't see the switch, is believed: that AI counts as off too.
export function memoryOffers(checklist: Checklist, choices: MemoryChoices, sites: readonly Site[]) {
  return sites.filter(site => checklist.done[site] !== undefined && !checklist.empty?.includes(site) && choices[site] !== 'off' && choices[site] !== 'done');
}

export function progress(checklist: Checklist, sites: readonly Site[]) {
  return { done: sites.filter(site => checklist.done[site] !== undefined).length, total: sites.length };
}

// The import tour marks each AI it brought in under this key with the AI's name (owner-import-tour.ts), and the mark
// outlives the checklist, which Done clears.
const importedKey = 'importedProvidersV1';

// Every AI is in: the checklist finished each one, or the tour marked it. The popup then drops Bring Your Memories,
// which stays in Review → Import.
export function everyAIImported(store: Pick<Storage, 'getItem'>, sites: readonly Site[]) {
  const checklist = readChecklist({ getItem: key => store.getItem(key), setItem: () => {}, removeItem: () => {} }, sites);
  return sites.every(site => checklist?.done[site] !== undefined || store.getItem(`${importedKey}:${site}`) !== null);
}

// Something was brought over from this AI: the checklist counted it, or the tour marked it (the mark outlives Done).
export function broughtFrom(store: Pick<Storage, 'getItem'>, sites: readonly Site[], site: Site) {
  const checklist = readChecklist({ getItem: key => store.getItem(key), setItem: () => {}, removeItem: () => {} }, sites);
  return (checklist?.done[site] ?? 0) > 0 || store.getItem(`${importedKey}:${site}`) !== null;
}
export const arrivalKey = (site: Site) => 'importArrivalV1:' + site;
