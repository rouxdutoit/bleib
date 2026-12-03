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
  await page.locator(`[data-chat-feedback] input[value="${mode}"]`).check();
  await page.waitForFunction(mode => chrome.storage.local.get('chatFeedback').then(value => value.chatFeedback === mode), mode);
}
