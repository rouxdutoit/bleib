// L3: bleib changes the add ask only once typing pauses. Every change to bleib's layer costs the page a frame, and a
// frame drawn just before a keystroke delays that keystroke's own frame. While the person types on, the held ask
// stays as it is; when they pause, it is replaced or goes.
export const askPause = 250;

export function typingPauses(pause = askPause, now = () => performance.now(),
  wait = (ms: number) => new Promise<void>(resolve => { setTimeout(resolve, ms); })) {
  let last = -Infinity;
  let generation = 0;
  return {
    typed() { last = now(); generation++; },
    // Resolves once nothing has been typed for `pause`, and says whether nothing was typed since it was asked.
    async settled() {
      const asked = generation;
      for (let left = last + pause - now(); left > 0; left = last + pause - now()) await wait(left);
      return asked === generation;
    },
  };
}
