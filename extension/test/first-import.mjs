// Creating a bleib opens Bring what your AIs know first. Flows that check something else skip it.
export async function skipFirstImport(page) {
  const sheet = page.getByRole('dialog', { name: /^(?:Bring what your AIs know|Nimm mit, was deine KIs wissen)$/u });
  await sheet.waitFor();
  await sheet.getByRole('button', { name: /^(?:Skip|Überspringen)$/u }).click();
  await sheet.waitFor({ state: 'hidden' });
}
