import { exclusiveAnswer } from '../../wallet/src/guided-answers';
import { ownerCall } from './owner-transport';
import type { Site } from './providers';

// Everyday tasks bleib can practise with, each one its task rules know (wallet/src/task-rules.ts).
const tasks = {
  dinner: ['What should I cook tonight?', 'Was soll ich heute Abend kochen?'],
  flight: ['Plan a flight.', 'Plane einen Flug.'],
  work: ['Write an email to my team.', 'Schreib eine E-Mail an mein Team.'],
  restaurant: ['Find a restaurant for dinner.', 'Finde ein Restaurant zum Abendessen.'],
  gift: ['Gift ideas for my partner.', 'Geschenkideen für meinen Partner.'],
  training: ['Make me a running plan.', 'Erstell mir einen Laufplan.'],
  hike: ['Plan a hike near me.', 'Plane eine Wanderung in meiner Nähe.'],
  shoes: ['Find me new running shoes.', 'Finde neue Laufschuhe für mich.'],
  weekend: ['Plan my weekend.', 'Plane mein Wochenende.'],
} as const;
type Task = keyof typeof tasks;

// The task the answer itself points at first (a seat, a diet, a way of working), then every other one.
function likely(contents: string[]): Task {
  const slots = contents.map(exclusiveAnswer);
  if (slots.includes('seat')) return 'flight';
  if (slots.includes('diet') || contents.some(item => /\b(?:tea|tee|chocolate|schokolade)\b/iu.test(item))) return 'dinner';
  if (slots.includes('role') || slots.includes('work-tone') || slots.includes('length')) return 'work';
  return 'weekend';
}

export function practiceCandidates(contents: string[], language: 'en' | 'de') {
  const first = likely(contents);
  return [first, ...(Object.keys(tasks) as Task[]).filter(task => task !== first)]
    .map(task => ({ text: tasks[task][language === 'de' ? 1 : 0], language }));
}

// Practice always answers (finding 11): the first candidate for which bleib's own quiet path would offer something from
// the person's memories in this AI, so their first try adds something. Nothing fits: the built-in task (undefined).
export async function practiceTask(contents: string[], language: 'en' | 'de', site: Site) {
  const candidates = practiceCandidates(contents, language);
  const reply = await ownerCall({ action: 'practice-task', tasks: candidates, site });
  const index = reply.state === 'owner_ok' ? (reply.value as { index: number }).index : -1;
  return candidates[index]?.text;
}
