export type ImportInterruption = 'locked' | 'timeout' | 'ask-again';

type Run = { stage: string; expires?: number; interruption?: ImportInterruption };
const importing = ['draft', 'occupied', 'waiting', 'sent', 'checking', 'review', 'settings'];

export function importInterruption(run: Run | undefined, now: number): ImportInterruption | undefined {
  return run?.interruption ?? (run && run.stage !== 'sent' && importing.includes(run.stage) && (run.expires ?? Infinity) <= now ? 'timeout' : undefined);
}

export function interruptImport<T extends Run & { answer?: string; example?: string; steps?: { site?: string; answer?: string }[] }>(run: T, now: number): T {
  return {
    ...run, answer: undefined, example: undefined,
    steps: run.steps?.map(step => ({ ...step, answer: undefined })),
    interruption: importInterruption(run, now) ?? (importing.includes(run.stage) ? 'locked' : undefined),
  };
}

export function continueImport<T extends Run>(run: T, expires: number): T {
  return { ...run, interruption: undefined, expires };
}
