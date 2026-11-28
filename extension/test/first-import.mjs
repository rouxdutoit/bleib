// Creating a bleib ends on Setup Assistant's last page, Bring what your AIs know, before the wallet opens.
// Flows that check something else skip it.
export async function skipFirstImport(page) {
  const step = page.getByRole('region', { name: /^(?:Bring your memories|Erinnerungen mitnehmen)$/u });
  await step.waitFor({ timeout: 15_000 });
  await step.getByRole('button', { name: /^(?:Skip|Überspringen)$/u }).click();
  await step.waitFor({ state: 'detached' });
  await page.locator('.owner-nav').waitFor();
}
