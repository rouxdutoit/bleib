(() => {
  const selectors = {
    'chatgpt.com': '[data-testid="profile-button"], [data-testid="accounts-profile-button"]',
    'claude.ai': '[data-testid="user-menu-trigger"], [data-testid="user-menu-button"], [data-testid="user-menu"]',
    'gemini.google.com': 'a[href^="https://accounts.google.com/SignOutOptions?"][aria-label], #gb [aria-label^="Google Account:"]',
  };
  const selector = selectors[location.hostname];
  if (!selector) return console.info('Open a ChatGPT, Claude or Gemini chat first.');
  const visible = [...document.querySelectorAll(selector)].filter(node =>
    node.getClientRects().length && getComputedStyle(node).visibility === 'visible' &&
    !node.closest('[inert], [aria-hidden="true"], [hidden], [contenteditable="true"], [role="textbox"]'));
  const node = visible.length === 1 ? visible[0] : null;
  const fields = node?.dataset ?? {};
  const href = node?.tagName === 'A' ? node.getAttribute('href') : null;
  let profilePath = '';
  try { if (href && new URL(href, location.href).origin === location.origin) profilePath = new URL(href, location.href).pathname; }
  catch { /* The diagnostic only reports recognized shapes. */ }
  console.table({
    visibleProfileControls: visible.length,
    accountId: Boolean(fields.accountId),
    profileEmail: Boolean(fields.email),
    workspaceId: Boolean(fields.workspaceId),
    organizationId: Boolean(fields.organizationId),
    personalMarker: fields.workspaceType === 'personal' || fields.organizationType === 'personal',
    chatGptPersonalLink: location.hostname === 'chatgpt.com' && /^\/u\/[\w-]+\/?$/.test(profilePath),
    chatGptTeamLink: location.hostname === 'chatgpt.com' && /^\/w\/[\w-]+\/[\w-]+\/?$/.test(profilePath),
    googleAccountLabel: location.hostname === 'gemini.google.com' && /\([^()]+@[^()]+\)$/.test(node?.getAttribute('aria-label') ?? ''),
    googleAccountSlot: location.hostname === 'gemini.google.com' &&
      (new URLSearchParams(location.search).has('authuser') || /^\/u\/\d+\//.test(location.pathname)),
  });
})();
