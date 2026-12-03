export const erasePendingKey = 'vaultErasePending';

export async function erasePending() {
  return (await chrome.storage.local.get(erasePendingKey))[erasePendingKey] === true;
}
