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
  const run = async () => (await chrome.storage.session.get('importTourV1')).importTourV1;
  // Continue is the consent: one start asks every AI in turn (LOOPFIX 6), each in its own tab.
  check((await tour('start', { site: 'chatgpt', language: 'en', checklist: true, queue: ['claude', 'gemini'] })).state === 'opened', 'Provider tab opened');
  result.provider = 'run';
  report();
  const facts = {
    chatgpt: ['I am vegetarian.', 'I have asthma.'],
    claude: ['I prefer metric units.', 'I have asthma.'],
    gemini: ['I prefer short answers.', 'I have asthma.'],
  };
  // Every AI is asked before the first reveal; then each reveal, in order, with bleib's own Switch Off.
  for (const [index, site] of ['chatgpt', 'claude', 'gemini'].entries()) {
    await poll(async () => { const reply = await tour('owner'); return reply.value?.stage === 'review' && reply.value.site === site; });
    const preview = await command({ action: 'guided-import-preview', facts: facts[site] });
    check(preview.state === 'owner_ok' && preview.value.rows[0].sensitive === false && preview.value.rows[1].sensitive === true, 'Private review');
    const saved = await command({ action: 'guided-import-save', facts: facts[site], revision: preview.value.revision,
      selection: [{ index: 0 }], provider: ['ChatGPT', 'Claude', 'Gemini'][index] });
    check(saved.state === 'owner_ok' && saved.value.kept === 1 && saved.value.canUndo, 'Import and Undo');
    check((await tour('example-type', { example: 'What should I cook tonight?' })).state === 'owner_ok', 'Example draft choice');
    const switching = await tour('memory');
    check(switching.state === 'opened' && switching.value === 'switching', 'Switch Off runs in the AI’s tab');
    await poll(async () => (await run())?.switched?.outcome === 'off');
    const next = await tour('next');
    check(next.state === 'opened' && next.value === (index < 2 ? 'next-reveal' : 'import-done'), 'The run goes on after a verified switch-off');
    result.completed = index + 1;
    report();
  }
  check((await tour('practice')).state === 'opened', 'Try It brings the last AI forward');
  result.practice = true;
  report();
  await poll(async () => (await tour('owner')).state === 'stale');
  const receipts = await command({ action: 'verify-receipts' });
  check(receipts.value.count === 1, 'One receipt for the first Added');
  const entries = await command({ action: 'memory-index' });
  check(entries.value.items.length === 3 && entries.value.items.every(entry => entry.kind === 'preferences'), 'Three user-confirmed imports');
  result.tourComplete = true;
  report();
};
