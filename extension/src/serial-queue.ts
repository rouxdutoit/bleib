// The worker runs one task at a time. A task that never finishes holds every later message, and bleib goes silent:
// the popup opens at zero size and chats get nothing (FF-0101). So a task never waits inside the queue for anything
// that may need the queue to answer, each tab it asks has a few seconds to reply, and a watchdog releases the queue
// from any task that still runs far past what bleib's own work takes.

export const taskLimit = 30_000;
// Passphrase work derives a key in the owner page, up to 12 seconds each, sometimes twice.
export const derivingTaskLimit = 60_000;
export const tabReplyLimit = 5_000;

export class QueueTimeout extends Error {
  constructor(what: string, limit: number) {
    super(`${what} did not finish within ${limit / 1000} s`);
    this.name = 'QueueTimeout';
  }
}

function within<T>(work: Promise<T>, limit: number, what: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new QueueTimeout(what, limit)), limit); });
  return Promise.race([work, late]).finally(() => clearTimeout(timer));
}

export function serialQueue(limit = taskLimit, report: (error: QueueTimeout) => void = error => console.error('bleib released a stuck task', error)) {
  let tail: Promise<unknown> = Promise.resolve();
  return function serialize<T>(task: () => Promise<T>, taskTime = limit): Promise<T> {
    const run = tail.then(() => within(Promise.resolve().then(task), taskTime, 'A background task').catch(error => {
      if (error instanceof QueueTimeout) report(error);
      throw error;
    }));
    tail = run.then(() => {}, () => {});
    return run;
  };
}

// chrome.tabs.sendMessage with a deadline: a tab that is frozen, discarded or busy fails like a tab that is gone.
export function tabMessage<T = unknown>(tab: number, message: Record<string, unknown>, options: chrome.tabs.MessageSendOptions = {},
  limit = tabReplyLimit): Promise<T> {
  return within(chrome.tabs.sendMessage(tab, message, options) as Promise<T>, limit, 'A tab reply');
}
