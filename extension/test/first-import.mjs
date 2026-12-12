// Creating a bleib ends on Setup Assistant's last page, Bring what your AIs know, before the wallet opens.
// Flows that check something else skip it.
export async function skipFirstImport(page, { feedback } = {}) {
  const step = page.getByRole('region', { name: /^(?:Bring your memories|Erinnerungen mitnehmen)$/u });
  // A passkey created with PRF and verified in one ceremony can take a while on a loaded machine.
  await step.waitFor({ timeout: 30_000 });
  if (feedback) await chooseChatFeedback(page, feedback);
  await step.getByRole('button', { name: /^(?:Not Now|Nicht jetzt)$/u }).click();
  await step.waitFor({ state: 'detached' });
  await page.locator('.owner-nav').waitFor();
}

export async function chooseChatFeedback(page, mode) {
  // These fixtures exercise what happens in a provider with a chosen mode. The journey suite exercises the preview itself.
  await page.evaluate(mode => chrome.storage.local.set({ chatFeedback: mode }), mode);
}


// Journeys that exercise the Add and Always Add approvals explicitly run with the manual setting enabled.
export function chooseManualAdding(page, enabled = true) {
  return page.evaluate(enabled => chrome.runtime.sendMessage({
    action: 'ask-preference-change', change: { type: 'ask-before-adding', enabled },
  }), enabled);
}
