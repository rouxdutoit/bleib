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
    check(heading() === 'Your bleib', 'First-run owner document');
    await scan();
    check(!(await chrome.scripting.getRegisteredContentScripts()).length, 'Chat scripts need prior consent');
    const before = await send({ action: 'vault-status' });
    check(before.value?.phase === 'new', 'Initial status: ' + JSON.stringify(before));
    check(before.value.storagePersistence === 'persistent', 'Persistent extension storage');
    const setup = await send({ action: 'vault-create', passphrase: phrase });
    check(setup?.state === 'owner_ok', 'Setup: ' + setup?.state + ' ' + setup?.value);
    check(setup.value.kit.includes('Recovery key:'), 'Recovery kit');
    const archive = await send({ action: 'owner-file', file: 'backup' });
    check(archive?.state === 'owner_ok', 'Backup: ' + archive?.state);
    check(atob(archive.value.data).startsWith('age-encryption.org/v1'), 'Encrypted backup format');
    check((await send({ action: 'vault-backup-confirm', ticket: archive.value.ticket })).state === 'owner_ok', 'Backup confirmation');
    check((await command({ action: 'lock' })).state === 'owner_ok', 'Lock');
    check(!(await command({ action: 'owner-status' })).value.unlocked, 'Locked session');
    check((await command({ action: 'unlock', passphrase: phrase })).state === 'owner_ok', 'Passphrase unlock');
    check(Boolean((await browser.storage.session.get('vaultUnlock')).vaultUnlock?.identity), 'Trusted session holds the unlock');
    await chrome.scripting.registerContentScripts([{ id: 'session-probe', matches: chrome.runtime.getManifest().host_permissions,
      js: ['fixture-session.js'], persistAcrossSessions: false }]);
    check(!(await send({ action: 'vault-status' })).value.passkey, 'Firefox passphrase only');
    const nav = document.querySelector('nav');
    check(!nav, 'First-run page still contains its original setup surface');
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
