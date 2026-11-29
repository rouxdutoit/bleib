// Firefox does not provide website-to-extension runtime messaging.
if (location.origin === 'https://bleib.dev') {
  const markInstalled = () => { document.documentElement.dataset.bleibInstalled = 'true'; };
  if (document.documentElement) markInstalled();
  else document.addEventListener('DOMContentLoaded', markInstalled, { once: true });
}
