import { openGranite } from './granite-engine';
import { modelScores, type ModelReply, type ModelRequest } from './model-messages';

const send = (message: ModelReply) => postMessage(message);

async function start() {
  try {
    const picker = await openGranite(new URL('picker/granite/', location.href));
    await picker.warm();
    globalThis.addEventListener('message', async ({ data }: MessageEvent<Extract<ModelRequest, { task: 'score' }>>) => {
      const { id, text, mode } = data;
      try { send({ id, scores: modelScores(await picker.score(mode, text)) }); }
      catch { send({ id }); }
    });
    send({ ready: true });
  } catch { send({ ready: false }); }
}

void start();
