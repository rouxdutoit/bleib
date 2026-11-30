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
  // ChatGPT draws the address in the profile control or in the account menu it controls, and names Business and
  // Enterprise workspaces in a switcher; only whether each is present is printed.
  const emailIn = text => /[\w.+-]+@[\w.-]+\.[a-z]{2,}/i.test(text ?? '');
  const menuId = node?.getAttribute('aria-controls');
  const menu = menuId ? document.getElementById(menuId) : null;
  const switchers = document.querySelectorAll('[data-testid="workspace-switcher"], [data-testid="workspace-switcher-button"]');
  console.table({
    visibleProfileControls: visible.length,
    accountId: Boolean(fields.accountId),
    profileEmail: Boolean(fields.email),
    workspaceId: Boolean(fields.workspaceId),
    organizationId: Boolean(fields.organizationId),
    personalMarker: fields.workspaceType === 'personal' || fields.organizationType === 'personal',
    chatGptPersonalLink: location.hostname === 'chatgpt.com' && /^\/u\/[\w-]+\/?$/.test(profilePath),
    chatGptTeamLink: location.hostname === 'chatgpt.com' && /^\/w\/[\w-]+\/[\w-]+\/?$/.test(profilePath),
    chatGptDrawnEmail: location.hostname === 'chatgpt.com' && [node?.getAttribute('aria-label'), node?.getAttribute('title'), node?.textContent].some(emailIn),
    chatGptMenuInDom: location.hostname === 'chatgpt.com' && Boolean(menu),
    chatGptMenuEmail: location.hostname === 'chatgpt.com' && emailIn(menu?.textContent),
    chatGptWorkspaceSwitchers: location.hostname === 'chatgpt.com' ? switchers.length : 0,
    googleAccountLabel: location.hostname === 'gemini.google.com' && /\([^()]+@[^()]+\)$/.test(node?.getAttribute('aria-label') ?? ''),
    googleAccountSlot: location.hostname === 'gemini.google.com' &&
      (new URLSearchParams(location.search).has('authuser') || /^\/u\/\d+\//.test(location.pathname)),
  });
})();
