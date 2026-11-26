import { memoryStorage } from './vault-session';
import { reply, type Reply } from './messages';

export const draftExceptionsKey = 'draftExceptionsV1';
const limit = 64;

export async function draftExceptions(action: unknown, candidate: unknown): Promise<Reply> {
  const saved = (await memoryStorage.get(draftExceptionsKey))[draftExceptionsKey] as { salt: string; digests: string[] } | undefined;
  if (action === 'draft-guard-preferences') {
    const prefs = saved ?? { salt: crypto.randomUUID(), digests: [] };
    if (!saved) await memoryStorage.set({ [draftExceptionsKey]: prefs });
    return { state: 'ready', value: prefs };
  }
  if (!saved || typeof candidate !== 'string' || !/^[a-f0-9]{64}$/u.test(candidate)) return reply('invalid');
  const digests = [...saved.digests.filter(digest => digest !== candidate), candidate].slice(-limit);
  await memoryStorage.set({ [draftExceptionsKey]: { salt: saved.salt, digests } });
  return reply('updated');
}
