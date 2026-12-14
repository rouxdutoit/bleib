// Loaded only in the temporary Firefox test add-on. Marionette can read its URL
// but Firefox bars WebDriver script execution in extension-owned documents.
(async () => {
  const send = message => new Promise(resolve => chrome.runtime.sendMessage(message, resolve));
  const command = command => send({ action: 'owner', command });
  const phrase = 'synthetic offline wallet test passphrase';
  const result = {};
  const report = () => history.replaceState({}, '', '?fixture=' + encodeURIComponent(JSON.stringify(result)));
  const check = (condition, message) => { if (!condition) throw new Error(message); };
  function watchWallet() {
    setInterval(async () => {
      try {
        const { value: entries } = await command({ action: 'entries' });
        const { value: receipts } = await command({ action: 'verify-receipts' });
        const { value: recent } = await command({ action: 'receipts', offset: 0 });
        const latest = recent.items[0];
        result.entries = entries.items.length;
        result.receipts = receipts.count;
        result.head = receipts.head;
        result.latestReceipt = latest ? { receipt_id: latest.receipt_id, insertion: latest.insertion, mode: latest.browser_share_mode } : null;
        report();
      } catch (error) {
        result.error = error.message;
        report();
      }
    }, 400);
  }
  async function scan() {
    const audit = await axe.run({ runOnly: ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'] });
    check(!audit.violations.length, JSON.stringify(audit.violations.map(item => item.id)));
    result.scans = (result.scans ?? 0) + 1;
  }
  try {
    if (location.search === '?import-calm' || ['#bring', '#import-done'].includes(location.hash)) {
      if (location.search === '?import-calm') {
        const started = await send({ action: 'tour-start', site: 'claude', language: 'en' });
        check(started.state === 'opened', 'Start the offline Claude import');
      }
      for (let attempt = 0; attempt < 120; attempt++) {
        const row = document.querySelector('.import-checklist-row[data-site="claude"]');
        check(!document.querySelector('dialog[open]'), 'Import opened a sheet by itself');
        if (row?.textContent.includes('Added 1 · Today')) {
          check(row.textContent.includes('1 to review'), 'Missing pending count on Claude row');
          const pending = (await command({ action: 'pending-imports' })).value;
          const entries = (await command({ action: 'memory-index' })).value.items;
          check(pending.some(batch => batch.provider === 'Claude' && batch.count === 1), 'Missing Claude review');
          check(entries.some(item => item.title === 'I prefer tea.'), 'Missing Claude memory');
          result.imported = true;
          report();
          return;
        }
        await new Promise(resolve => setTimeout(resolve, 150));
      }
      throw new Error('Claude did not finish in the owner fixture');
    }
    const mode = new URLSearchParams(location.search).get('adding');
    if (mode === 'default' || mode === 'manual') {
      const updated = await send({ action: 'ask-preference-change', change: { type: 'ask-before-adding', enabled: mode === 'manual' } });
      check(updated.state === 'ready' && updated.value.askBeforeAdding === (mode === 'manual'), 'Set the requested Add mode');
      result.addingMode = mode;
      watchWallet();
      return;
    }
    if (location.search === '?keyboard-edit') {
      const { value: entries } = await command({ action: 'entries' });
      check(entries.items.length === 1, 'Expected one stored memory for keyboard Edit');
      const { value: entry } = await command({ action: 'entry', id: entries.items[0].id });
      result.keyboardEdit = entry.body;
      report();
      watchWallet();
      return;
    }
    const heading = () => document.querySelector('h1')?.textContent;
    for (let index = 0; index < 25 && !heading(); index++) await new Promise(resolve => setTimeout(resolve, 100));
    check(['Choose a passphrase', 'Create your bleib'].includes(heading()), 'First-run offers an available unlock method');
    await scan();
    const scripts = await chrome.scripting.getRegisteredContentScripts();
    check(scripts.some(script => script.id === 'bleib-providers'), 'Chat scripts registered at install');
    check((await browser.permissions.getAll()).origins.includes('https://bleib.dev/*'), 'Passkey site access is granted at install');
    const before = await send({ action: 'vault-status' });
    check(before.value?.phase === 'new', 'Initial status: ' + JSON.stringify(before));
    check(before.value.storagePersistence === 'persistent', 'Persistent extension storage');
    await scan();
    const setup = await send({ action: 'vault-create', passphrase: phrase });
    check(setup?.state === 'owner_ok', 'Setup: ' + setup?.state + ' ' + setup?.value);
    await chrome.storage.local.set({ chatFeedback: 'full' });
    check((await send({ action: 'ask-preference-change', change: { type: 'ask-before-adding', enabled: true } })).state === 'ready',
      'Enable manual Add for the consent and receipt journeys');
    const created = await send({ action: 'vault-status' });
    check(created.value.phase === 'ready' && created.value.unlocked && !created.value.kitSaved, 'Wallet opens in one step');
    check((await send({ action: 'vault-recovery-kit' })).state !== 'owner_ok', 'Kit needs fresh owner proof');
    const recovery = await send({ action: 'vault-recovery-kit', passphrase: phrase });
    check(recovery?.state === 'owner_ok', 'Get recovery kit: ' + recovery?.state);
    const { kit, ticket } = recovery.value;
    check(/^Recovery key\nAGE-SECRET-KEY-PQ-1[A-Z0-9]{58}$/mu.test(kit), 'Recovery kit');
    const kitUrl = URL.createObjectURL(new Blob([kit], { type: 'text/plain' }));
    check((await send({ action: 'vault-recovery-bind', ticket, url: kitUrl })).state === 'owner_ok', 'Bind recovery kit download');
    check((await send({ action: 'vault-recovery-confirm', ticket, downloadId: 0 })).state === 'invalid', 'Reject missing recovery download');
    const kitDownloadId = await chrome.downloads.download({ url: kitUrl, filename: 'fixture-kit.txt' });
    for (let index = 0; index < 50; index++) {
      const [item] = await browser.downloads.search({ id: kitDownloadId });
      if (item?.state === 'complete') break;
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    check((await send({ action: 'vault-recovery-confirm', ticket, downloadId: kitDownloadId })).state === 'owner_ok', 'Recovery confirmation');
    URL.revokeObjectURL(kitUrl);
    check((await send({ action: 'vault-status' })).value.kitSaved, 'Kit verified after the download');
    check(!(await send({ action: 'vault-status' })).value.backupAt, 'Backup is optional after setup');
    check((await browser.downloads.search({ id: kitDownloadId })).length === 0, 'Download history erased');
    const archive = await send({ action: 'owner-file', file: 'backup' });
    check(archive?.state === 'owner_ok', 'Backup: ' + archive?.state);
    check(atob(archive.value.data).startsWith('age-encryption.org/v1\n-> mlkem768x25519 '), 'Encrypted backup format');
    check((await command({ action: 'lock' })).state === 'owner_ok', 'Lock');
    check(!(await command({ action: 'owner-status' })).value.unlocked, 'Locked session');
    check((await send({ action: 'owner-file', file: 'backup' })).state === 'owner_locked', 'A locked vault cannot make a backup');
    check((await command({ action: 'unlock', passphrase: phrase })).state === 'owner_ok', 'Passphrase unlock');
    check(Boolean((await browser.storage.session.get('vaultUnlock')).vaultUnlock?.identity), 'Trusted session holds the unlock');
    await chrome.scripting.registerContentScripts([{ id: 'session-probe', matches: chrome.runtime.getManifest().host_permissions.filter(host => host.startsWith('http://127.0.0.1')),
      js: ['fixture-session.js'], persistAcrossSessions: false }]);
    check(!(await send({ action: 'vault-status' })).value.passkey, 'Firefox passphrase only');
    const nav = document.querySelector('nav');
    check(!nav, 'First-run page still contains its original setup surface');
    if (typeof globalThis.bleibFirefoxAP === 'function') {
      const reportTour = () => history.replaceState({}, '', '#ap-fixture=' + encodeURIComponent(JSON.stringify(result)));
      await globalThis.bleibFirefoxAP({ send, command, check, result, report: reportTour });
      return;
    }
    // The first provider fixture sends a fact while locked. Wait for the durable write before unlocking.
    check((await command({ action: 'lock' })).state === 'owner_ok', 'Lock before the first chat');
    // This temporary test add-on has a fixture settings surface, separate from the store options route.
    await chrome.tabs.create({ url: chrome.runtime.getURL('fixture-options.html') });
    result.ready = true;
    report();
    const db = await new Promise((resolve, reject) => {
      const open = indexedDB.open('bleib-vault');
      open.onsuccess = () => resolve(open.result);
      open.onerror = () => reject(open.error);
    });
    try {
      for (let attempt = 0; attempt < 300; attempt++) {
        const pending = await new Promise((resolve, reject) => {
          const get = db.transaction('vault').objectStore('vault').get(1);
          get.onsuccess = () => resolve(get.result);
          get.onerror = () => reject(get.error);
        });
        if (pending) {
          check(new TextDecoder().decode(pending).startsWith('age-encryption.org/v1\n-> mlkem768x25519 '), 'Sealed chat save');
          check(!(await browser.storage.session.get('vaultUnlock')).vaultUnlock, 'No unlock key while waiting');
          result.lockedSave = true;
          break;
        }
        await new Promise(resolve => setTimeout(resolve, 100));
      }
    } finally { db.close(); }
    check(result.lockedSave, 'Missing locked chat save');
    check((await command({ action: 'unlock', passphrase: phrase })).state === 'owner_ok', 'Unlock after the first chat');
    watchWallet();
  } catch (error) {
    result.error = error.message;
    report();
  }
})();
