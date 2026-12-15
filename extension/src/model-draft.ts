import type { Reply } from './messages';

type Request = (action: string, values: Record<string, unknown>) => Promise<Reply>;

// Wait outside the wallet queue. A cold fallback has already had its turn, including
// any automatic insertion. Keep an existing ask in place unless we can actually add.
export async function recheckModelDraft(fallback: Reply, original: string, language: string,
  request: Request, current: () => boolean) {
  const warmup = fallback.modelWarmup;
  if (warmup === undefined || fallback.automaticIndices?.length || fallback.pills?.some(pill => pill.privateDetail) ||
      !['no_match', 'suggested'].includes(fallback.state) || !current()) return;
  const ready = await request('model-ready', { warmup });
  if (ready.state !== 'ready' || !current()) return;
  const result = await request('quiet-fill', { request: original, language, warmup });
  if (!result.ticket) return;
  if (current() && result.state === 'suggested' && result.pills?.length &&
      (!fallback.ticket || result.automaticIndices?.length)) return result;
  await request('quiet-choice', { ticket: result.ticket, mode: 'cancel', include: [] });
}
