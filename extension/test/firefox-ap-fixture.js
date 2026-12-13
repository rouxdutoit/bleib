// Firefox restricts automation on extension pages. The fixture exercises the
// real owner messages here and lets Playwright drive the ordinary provider tabs.
globalThis.bleibFirefoxAP = async ({ send, command, check, result, report }) => {
  const poll = async read => {
    for (let count = 0; count < 300; count++) {
      const ready = await read();
      if (ready) return ready;
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    throw new Error('Timed out waiting for Firefox import stage');
  };
  const tour = (action, values = {}) => send({ action: 'tour-' + action, ...values });
  // Continue is the consent: one start asks every AI in turn (LOOPFIX 6), each in its own tab.
  check((await tour('start', { site: 'chatgpt', language: 'en', checklist: true, queue: ['claude', 'gemini'] })).state === 'opened', 'Provider tab opened');
  result.provider = 'run';
  report();
  await poll(async () => (await tour('owner')).value?.stage === 'review');
  const entries = await command({ action: 'memory-index' });
  check(entries.value.items.some(entry => /vegetarian/u.test(entry.title)), 'Everyday memory saved on arrival');
  check(entries.value.items.every(entry => !/asthma/u.test(entry.title)), 'Health waits for a tap');
  check((await tour('memory', { sites: ['chatgpt'] })).state === 'stale', 'Reject a mismatched set of providers');
  const sites = ['chatgpt', 'claude', 'gemini'];
  check((await tour('memory', { sites })).state === 'opened', 'One switch-off for every named AI');
  await poll(async () => {
    const choices = (await tour('memory-choices')).value;
    return sites.every(site => choices?.[site] === 'off');
  });
  result.tourComplete = true;
  report();
};
