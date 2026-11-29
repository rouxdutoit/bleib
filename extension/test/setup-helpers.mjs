// bleib suggests a passphrase first when you create your bleib (founder, loop 5). Checks that type their own passphrase
// choose Choose My Own first; on a step that already shows the fields, this does nothing.
export async function chooseOwnPassphrase(page) {
  const own = page.getByRole('button', { name: /^(?:Choose My Own|Eigene wählen)$/u });
  const field = page.getByLabel('Passphrase', { exact: true }).first();
  await own.or(field).first().waitFor({ timeout: 20_000 });
  if (await own.isVisible().catch(() => false)) await own.click();
  await field.waitFor();
}
