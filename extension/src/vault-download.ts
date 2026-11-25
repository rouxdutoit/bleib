export const localDownloadUrl = (url: unknown): url is string => {
  const prefix = 'blob:' + chrome.runtime.getURL('');
  return typeof url === 'string' && url.startsWith(prefix) &&
    /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/u.test(url.slice(prefix.length));
};

export async function completedDownload(id: number, url: string) {
  const [item] = await chrome.downloads.search({ id });
  return item?.url === url && item.state === 'complete' && item.exists;
}

export const validDownloadId = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;

export function waitForDownload(id: number): Promise<'complete' | 'cancelled' | 'request_failed'> {
  if (!validDownloadId(id)) return Promise.resolve('request_failed');
  return new Promise(resolve => {
    const finish = (result: 'complete' | 'cancelled' | 'request_failed') => {
      chrome.downloads.onChanged.removeListener(changed);
      chrome.downloads.onErased.removeListener(erased);
      resolve(result);
    };
    const interrupted = (error?: string) => error === 'USER_CANCELED' ? 'cancelled' : 'request_failed';
    const changed = (change: chrome.downloads.DownloadDelta) => {
      if (change.id !== id) return;
      if (change.state?.current === 'complete') finish('complete');
      if (change.state?.current === 'interrupted') finish(interrupted(change.error?.current));
    };
    const erased = (erasedId: number) => { if (erasedId === id) finish('request_failed'); };
    chrome.downloads.onChanged.addListener(changed);
    chrome.downloads.onErased.addListener(erased);
    // A small local file may finish before downloads.download returns its ID.
    void chrome.downloads.search({ id }).then(([item]) => {
      if (!item) finish('request_failed');
      else if (item.state === 'complete') finish('complete');
      else if (item.state === 'interrupted') finish(interrupted(item.error));
    }, () => finish('request_failed'));
  });
}
