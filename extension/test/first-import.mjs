// Creation opens the library directly. Wait for its inline picker.
export async function skipFirstImport(page, { feedback } = {}) {
  const step = page.getByRole('region', { name: /^(?:Bring your memories|Erinnerungen mitnehmen)$/u });
  // A passkey created with PRF and verified in one ceremony can take a while on a loaded machine.
  await step.waitFor({ timeout: 30_000 });
  if (feedback) await chooseChatFeedback(page, feedback);
  await page.locator('.owner-nav').waitFor();
}

export async function chooseChatFeedback(page, mode) {
  // These fixtures exercise what happens in a provider with a chosen mode. The journey suite exercises the preview itself.
  await page.evaluate(mode => chrome.storage.local.set({ chatFeedback: mode }), mode);
}


// Journeys that exercise the manual Add ask explicitly run with the manual setting enabled.
export function chooseManualAdding(page, enabled = true) {
  return page.evaluate(enabled => chrome.runtime.sendMessage({
    action: 'ask-preference-change', change: { type: 'ask-before-adding', enabled },
  }), enabled);
}
