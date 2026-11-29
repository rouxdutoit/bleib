// Firefox restricts automation on extension pages. The fixture exercises the
// real owner messages here and lets Playwright drive the ordinary provider tabs.
globalThis.bleibFirefoxAP = async ({ send, command, check, result, report }) => {
  const poll = async read => {
    for (let count = 0; count < 150; count++) {
      const ready = await read();
      if (ready) return ready;
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    throw new Error('Timed out waiting for Firefox import stage');
  };
  const tour = (action, values = {}) => send({ action: 'tour-' + action, ...values });
  for (const [index, site] of ['chatgpt', 'claude', 'gemini'].entries()) {
    if (index === 0) check((await tour('start', { site, language: 'en' })).state === 'consent_required', 'Draft access is required');
    check((await tour('start', { site, language: 'en', allow: index === 0 })).state === 'opened', 'Provider tab opened');
    result.provider = site;
    report();
    await poll(async () => (await tour('owner')).value?.stage === 'review');
    const facts = [
      ['I am vegetarian.', 'I have asthma.'],
      ['I prefer metric units.', 'I have asthma.'],
      ['I prefer short answers.', 'I have asthma.'],
    ][index];
    const preview = await command({ action: 'guided-import-preview', facts });
    check(preview.state === 'owner_ok' && preview.value.rows[0].sensitive === false && preview.value.rows[1].sensitive === true, 'Private review');
    const saved = await command({ action: 'guided-import-save', facts, revision: preview.value.revision,
      selection: [{ index: 0 }], provider: ['ChatGPT', 'Claude', 'Gemini'][index] });
    check(saved.state === 'owner_ok' && saved.value.kept === 1 && saved.value.canUndo, 'Import and Undo');
    check((await tour('example-type', { example: 'dinner' })).state === 'owner_ok', 'Example draft choice');
    check((await tour('memory')).state === 'opened', 'Memory offer opened');
    await poll(async () => (await tour('owner')).state === 'stale');
    result.completed = index + 1;
    report();
  }
  const receipts = await command({ action: 'verify-receipts' });
  check(receipts.value.count === 1, 'One receipt for the first Added');
  const entries = await command({ action: 'memory-index' });
  check(entries.value.items.length === 3 && entries.value.items.every(entry => entry.kind === 'preferences'), 'Three user-confirmed imports');
  result.tourComplete = true;
  report();
};
