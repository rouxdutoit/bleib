import { openGranite } from '../src/granite-engine';
import { rankedNeeds, pickerAbstains, memorySlot, type RankFloors } from '../../wallet/src/picker';
import type { Slot } from '../../wallet/src/slots';
import { modelScores, type ModelMode } from '../src/model-messages';

const base = new URL('picker/granite/', location.href);

globalThis.addEventListener('message', async ({ data }) => {
  const { probes, demos, memories, tasks } = data as {
    probes: { mode: ModelMode; text: string }[];
    demos: { id: string; text: string }[];
    memories: { id: string; text: string }[];
    tasks: { text: string; slots: Slot[] }[];
  };
  try {
    const engine = await openGranite(base);
    const { operating: { floors } } = await (await fetch(new URL('operating.json', base))).json() as { operating: { floors: RankFloors } };
    const request = async (text: string, slots: ReadonlySet<Slot>) => pickerAbstains(text) || !text.trim() ? [] :
      rankedNeeds(modelScores(await engine.score('request', text))!, slots, floors).map(({ slot }) => slot);
    const parity = [];
    for (const { mode, text } of probes) {
      parity.push({ ids: engine.ids(mode, text), embedding: Array.from(await engine.encode(mode, text)) });
    }
    const slotIds = new Map<Slot, string | null>();
    const save = { needs: async () => [], memory: async (text: string) => modelScores(await engine.score('save', text)) ?? [] };
    for (const { id, text } of memories) {
      const slot = await memorySlot(text, save);
      if (slot !== 'unclassified') slotIds.set(slot, slotIds.has(slot) ? null : id);
    }
    const available = new Set([...slotIds].filter(([, id]) => id).map(([slot]) => slot));
    const offers = [];
    for (const { id, text } of demos) offers.push({ id, selected: (await request(text, available)).map(slot => slotIds.get(slot)) });
    const taskPicks = [];
    for (const { text, slots } of tasks) taskPicks.push(await request(text, new Set(slots)));
    const capped = engine.ids('request', 'I usually cook for two. '.repeat(40)).length;
    postMessage({ parity, capped, offers, taskPicks, floors });
  } catch (error) { postMessage({ error: String(error) }); }
});
