export const chatFeedbackModes = ['quiet', 'logo', 'full'] as const;
export type ChatFeedback = typeof chatFeedbackModes[number];

const key = 'chatFeedback';
const fallback: ChatFeedback = 'quiet';

function modeOf(value: unknown): ChatFeedback {
  return chatFeedbackModes.find(mode => mode === value) ?? fallback;
}

export async function readChatFeedback(): Promise<ChatFeedback> {
  try { return modeOf((await chrome.storage.local.get(key))[key]); }
  catch { return fallback; }
}

export async function saveChatFeedback(mode: ChatFeedback): Promise<void> {
  await chrome.storage.local.set({ [key]: mode });
}

export function watchChatFeedback(apply: (mode: ChatFeedback) => void): () => void {
  let current = fallback;
  let receivedChange = false;
  let stopped = false;
  const update = (mode: ChatFeedback) => {
    if (stopped || mode === current) return;
    current = mode;
    apply(mode);
  };
  const changed: Parameters<typeof chrome.storage.onChanged.addListener>[0] = (changes, area) => {
    if (area !== 'local' || !changes[key]) return;
    receivedChange = true;
    update(modeOf(changes[key].newValue));
  };
  apply(current);
  chrome.storage.onChanged.addListener(changed);
  void readChatFeedback().then(mode => { if (!receivedChange) update(mode); });
  return () => {
    stopped = true;
    chrome.storage.onChanged.removeListener(changed);
  };
}
