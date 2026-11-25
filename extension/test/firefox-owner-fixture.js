// Loaded only in the temporary Firefox test add-on. Marionette can read its URL
// but Firefox bars WebDriver script execution in extension-owned documents.
(async () => {
  const send = message => new Promise(resolve => chrome.runtime.sendMessage(message, resolve));
  const command = command => send({ action: 'owner', command });
  const phrase = 'synthetic wallet test passphrase';
  const result = {};
  const report = () => history.replaceState({}, '', '?fixture=' + encodeURIComponent(JSON.stringify(result)));
  const check = (condition, message) => { if (!condition) throw new Error(message); };
  async function scan() {
    const audit = await axe.run({ runOnly: ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'] });
    check(!audit.violations.length, JSON.stringify(audit.violations.map(item => item.id)));
    result.scans = (result.scans ?? 0) + 1;
  }
  try {
    const heading = () => document.querySelector('h1')?.textContent;
    for (let index = 0; index < 25 && !heading(); index++) await new Promise(resolve => setTimeout(resolve, 100));
    check(heading() === 'Choose a passphrase', 'First-run owner opens directly at passphrase setup');
    await scan();
    check(!(await chrome.scripting.getRegisteredContentScripts()).length, 'Chat scripts need prior consent');
    const before = await send({ action: 'vault-status' });
    check(before.value?.phase === 'new', 'Initial status: ' + JSON.stringify(before));
    check(before.value.storagePersistence === 'persistent', 'Persistent extension storage');
    check(![...document.querySelectorAll('button')].some(button => button.textContent.includes('passkey')), 'Firefox shows no passkey action');
    await scan();
    const setup = await send({ action: 'vault-create', passphrase: phrase });
    check(setup?.state === 'owner_ok', 'Setup: ' + setup?.state + ' ' + setup?.value);
    check(setup.value.kit.includes('Recovery key:'), 'Recovery kit');
    const archive = await send({ action: 'owner-file', file: 'backup' });
    check(archive?.state === 'owner_ok', 'Backup: ' + archive?.state);
    check(atob(archive.value.data).startsWith('age-encryption.org/v1'), 'Encrypted backup format');
    const { ticket, data } = archive.value;
    const bytes = Uint8Array.from(atob(data), value => value.charCodeAt(0));
    const url = URL.createObjectURL(new Blob([bytes], { type: 'application/octet-stream' }));
    check((await send({ action: 'vault-backup-bind', ticket, url })).state === 'owner_ok', 'Bind backup download');
    check((await send({ action: 'vault-backup-confirm', ticket, downloadId: 0 })).state === 'invalid', 'Reject missing download');
    check(!(await send({ action: 'vault-status' })).value.backupAt, 'No backup date before download');
    // Skip the native chooser in the headless fixture and use the real downloads API.
    const downloadId = await chrome.downloads.download({ url, filename: 'fixture-backup.age', saveAs: false });
    for (let index = 0; index < 50; index++) {
      const [item] = await browser.downloads.search({ id: downloadId });
      if (item?.state === 'complete') break;
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    check((await send({ action: 'vault-backup-confirm', ticket, downloadId })).state === 'invalid', 'Reject missing recovery kit download');
    const kitUrl = URL.createObjectURL(new Blob([setup.value.kit], { type: 'text/plain' }));
    check((await send({ action: 'vault-recovery-bind', ticket, url: kitUrl })).state === 'owner_ok', 'Bind recovery kit download');
    const kitDownloadId = await chrome.downloads.download({ url: kitUrl, filename: 'fixture-kit.txt', saveAs: false });
    for (let index = 0; index < 50; index++) {
      const [item] = await browser.downloads.search({ id: kitDownloadId });
      if (item?.state === 'complete') break;
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    check((await send({ action: 'vault-backup-confirm', ticket, downloadId, kitDownloadId })).state === 'owner_ok', 'Backup confirmation');
    check((await browser.downloads.search({ id: downloadId })).length === 0, 'Download history erased');
    URL.revokeObjectURL(url);
    URL.revokeObjectURL(kitUrl);
    check((await command({ action: 'lock' })).state === 'owner_ok', 'Lock');
    check(!(await command({ action: 'owner-status' })).value.unlocked, 'Locked session');
    check((await command({ action: 'unlock', passphrase: phrase })).state === 'owner_ok', 'Passphrase unlock');
    check(Boolean((await browser.storage.session.get('vaultUnlock')).vaultUnlock?.identity), 'Trusted session holds the unlock');
    await chrome.scripting.registerContentScripts([{ id: 'session-probe', matches: chrome.runtime.getManifest().host_permissions,
      js: ['fixture-session.js'], persistAcrossSessions: false }]);
    check(!(await send({ action: 'vault-status' })).value.passkey, 'Firefox passphrase only');
    const nav = document.querySelector('nav');
    check(!nav, 'First-run page still contains its original setup surface');
    if (typeof globalThis.bleibFirefoxAP === 'function') {
      const reportTour = () => history.replaceState({}, '', '#ap-fixture=' + encodeURIComponent(JSON.stringify(result)));
      await globalThis.bleibFirefoxAP({ send, command, check, result, report: reportTour });
      return;
    }
    check((await send({ action: 'provider-settings' })).state === 'opened', 'Open Settings');
    result.ready = true;
    report();
    setInterval(async () => {
      try {
        const entries = await command({ action: 'entries' });
        const receipts = await command({ action: 'verify-receipts' });
        result.entries = entries.value.items.length;
        result.receipts = receipts.value.count;
        result.head = receipts.value.head;
        report();
      } catch (error) {
        result.error = error.message;
        report();
      }
    }, 400);
  } catch (error) {
    result.error = error.message;
    report();
  }
})();
