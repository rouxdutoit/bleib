import { languageKey as chatLanguageKey } from './copy';
import { watchActivity } from './vault-activity';
import { appAskAction, watchAppRequests } from './mcp-view';
import { primeVault } from './vault-db';
import { setModelHostUnlocked } from './model-host';
import { offerPasskey } from './passkey';
import { offerNewPassphrase } from './owner-unlock-settings';
import { focusLockDefault, lockHead, unsupportedLock, vaultUnlockControls } from './vault-lock-view';
import { showRecovery } from './vault-recovery-view';
import { firstImportKey, setupActions, setupPanel, welcome, type VaultStatus } from './vault-onboarding';
import { protectWallet } from './owner-protection';
import { vaultCopy, vaultError } from './vault-copy';
import { actions, button, element, iconButton, setLines } from './ui/elements';
import { announcer, cardSentence } from './ui/announcer';
import { materialSymbol } from './ui/icons';
import type { Reply } from './messages';
import { deutsch, english } from './owner-copy';
import { type Language, type OwnerView } from './owner-controls';
import { alert, field, progress } from './ui/forms';
import { showAlert } from './ui/dialog';
import { pageReport, reportCopy } from './page-report';
import { review, startOverHere } from './owner-memories';
import { memories, type LibraryOptions } from './owner-library';
import { approvalWindow, approvals, reconnectWindow } from './owner-sharing';
import { receipts } from './owner-files-view';
import { settings, settingsPane, settingsTitle, type SettingsPane } from './owner-settings';
import { menuButton } from './ui/menu';
import { sidebarKeys, sidebarRow, sidebarSection } from './ui/sidebar';
import { categoryHref, categoryItems, categoryKey, indexEntries, type Category } from './owner-categories';
import { undoFromKeyboard } from './ui/bleib-card';
import { ownerSymbol } from './ui/owner-symbols';
import { notification, ownerFrame, ownerToolbar, successTell } from './ui/layout';
import { importDialog } from './owner-import';
import { providers, sites, type Site } from './providers';
import { importAnswer, importDone, importPaused, importPicker } from './owner-import-tour';
import { desktop, endSession, ownClient, ownerCall, ownerMessage } from './owner-transport';
import { ruleUpdatesKey } from './working-rule-ask';
import { chatTells } from './ui/chat-tells';
import { duration } from './ui/position';
import { showWhatsNew } from './owner-whats-new';
import { commandKey, isPageLockKey, lockTooltip, pageLockKey, type KeyEquivalent } from './lock-keys';
import { desktopBuild } from './desktop-build';
import { watchAccent } from './ui/appearance';

const routes = ['your', 'review', 'approvals', 'receipts', 'settings'] as const;
const sections = ['your', 'review', 'receipts', 'settings'] as const;
type Route = typeof routes[number];
const app = document.querySelector<HTMLElement>('#app')!;
let current: Route = 'your';
let selected: string | undefined;
let receiptLink: string | undefined;
let settingsDetail: SettingsPane | undefined;
// Your bleib's selected category, kept in the URL; the sidebar lists the categories under Your bleib.
let category: Category = 'all';
let categoryCache: ReturnType<typeof categoryItems> | undefined;
let recountCategories: (() => void) | undefined;
let categoryRows: ReturnType<typeof sidebarSection> | undefined;
let categoryChoose: ((key: Category) => void) | undefined;
const categoriesFolded = 'bleib-sidebar-categories-folded';
let unlocked = false;
let unlockFromChat: (() => void) | undefined;
let revision = 0;
let info: HTMLElement;
let flash: HTMLElement;
let locale = '';
let refreshAppAsk: (() => Promise<void>) | undefined;
let libraryShortcuts: ((event: KeyboardEvent) => void) | undefined;
let libraryLeave: (() => Promise<boolean>) | undefined;
let lockShortcut: (() => Promise<void>) | undefined;
// Lock bleib's key is the browser command (lock-keys.ts), read again whenever the window comes back, so a key changed at
// chrome://extensions/shortcuts shows at once. The desktop owner has no browser commands and handles the same key itself.
let lockKey: KeyEquivalent | undefined = desktop ? pageLockKey : undefined;
async function readLockKey() {
  if (!desktop) lockKey = await commandKey('lock', language() === 'de' ? 'de' : 'en');
}
function showLockKey(lock: HTMLElement) {
  lock.title = lockTooltip(language(), lockKey);
  if (lockKey) lock.setAttribute('aria-keyshortcuts', lockKey.keys);
  else lock.removeAttribute('aria-keyshortcuts');
}
document.addEventListener('keydown', event => {
  if (!desktop || !unlocked || !lockShortcut || event.defaultPrevented || !isPageLockKey(event)) return;
  event.preventDefault();
  void lockShortcut();
});
app.addEventListener('keydown', event => {
  if (unlocked && flash?.isConnected && !app.querySelector('dialog[open]') &&
      (current === 'your' || current === 'review') && undoFromKeyboard(event, flash)) return;
  if (unlocked && !event.defaultPrevented && (event.metaKey || event.ctrlKey) && event.key === ',' &&
      !(event.target instanceof Element && event.target.closest('dialog'))) {
    event.preventDefault();
    void navigate('settings');
  } else libraryShortcuts?.(event);
});
const languageKey = 'bleib-owner-language';
// Set when the first-run import page is left, so the wallet opens with the setup success moment once.
const welcomeKey = 'bleib-welcome';
const newPassphraseOffered = 'bleib-new-passphrase-offered';

function language(): Language {
  return (locale || navigator.language).toLowerCase().startsWith('de') ? 'de' : 'en';
}

// The chat, the private ask and the popup follow this window's Language setting through the extension's storage
// (LOOPFIX 8); the system choice leaves them on the browser's language.
async function mirrorLanguage() {
  if (desktop) return;
  if (locale === 'en' || locale === 'de') await chrome.storage.local.set({ [chatLanguageKey]: locale }).catch(() => {});
  else await chrome.storage.local.remove(chatLanguageKey).catch(() => {});
}

function readRoute() {
  if (desktop) return;
  const [page, target] = location.hash.slice(1).split('/');
  current = page === 'activity' || page === 'receipt' ? 'receipts' : page === 'ais' ? 'settings' : routes.includes(page as Route) ? page as Route : 'your';
  settingsDetail = page === 'ais' ? 'ais' : page === 'settings' ? settingsPane(target) : undefined;
  const id = target && /^[a-f0-9-]{36}$/.test(target) ? target : undefined;
  receiptLink = page === 'receipt' ? id : undefined;
  selected = (page === 'approvals' || page === 'receipts') ? id : undefined;
  category = current === 'your' && page === 'your' ? categoryKey(target) ?? 'all' : 'all';
}

function localePicker(view: OwnerView) {
  const choices = [['', view.copy.system], ['en', 'English'], ['de', 'Deutsch']] as const;
  const currentLabel = choices.find(([value]) => value === locale)?.[1] ?? view.copy.system;
  const picker = menuButton(currentLabel, choices.map(([next, label]) => ({
    label,
    checked: next === locale,
    run: async () => {
      if (desktop) {
        if (!view.report(await ownerCall({ action: 'set-language', language: next || null }))) return;
      } else if (next) localStorage.setItem(languageKey, next);
      else localStorage.removeItem(languageKey);
      locale = next;
      // The sidebar's categories were labelled in the old language; they are drawn again in the new one.
      categoryCache = undefined;
      await mirrorLanguage();
      await view.reload();
      app.querySelector<HTMLElement>('.language-menu .menu-trigger')?.focus();
    },
  })), view.copy.language + ', ' + currentLabel, 'popup');
  picker.root.classList.add('language-menu');
  return picker.root;
}

async function navigate(route: Route, id?: string) {
  if (libraryLeave && !await libraryLeave()) return;
  if (route === 'your') category = categoryKey(id) ?? 'all';
  if (!desktop) history.replaceState(null, '', route === 'your' ? categoryHref(category) : `#${route}${id ? '/' + id : ''}`);
  current = route;
  receiptLink = undefined;
  settingsDetail = route === 'settings' ? settingsPane(id) : undefined;
  selected = id;
  return render();
}

// A category row opens that category in Your bleib: in place when the library is showing, else by navigating there.
function chooseCategory(key: Category) {
  if (current === 'your' && categoryChoose) categoryChoose(key);
  else void navigate('your', key);
}

function showCategories(items: ReturnType<typeof categoryItems>) {
  categoryCache = items;
  categoryRows?.show(items.map(item => ({ ...item, href: desktop ? undefined : categoryHref(item.key) })),
    current === 'your' ? category : undefined, key => chooseCategory(key as Category));
}

async function openSettings(pane: SettingsPane, remember = true) {
  if (!desktop) {
    if (remember && location.hash === '#settings') history.pushState({ settingsBack: true }, '', '#settings/' + pane);
    else history.replaceState(null, '', '#settings/' + pane);
  }
  current = 'settings';
  settingsDetail = pane;
  await render();
}

async function backToSettings() {
  if (!desktop && history.state?.settingsBack === true) {
    history.back();
    return;
  }
  const previous = settingsDetail;
  await navigate('settings');
  if (previous) focusSettingsRow(previous);
}

function focusSettingsRow(pane: SettingsPane) {
  app.querySelector<HTMLElement>(`[data-settings-link="${pane}"]`)?.focus();
}

// Opened from a chat's Add on a Private detail, the window is only that approval.
function approveFor() {
  const [page, target] = location.hash.slice(1).split('/');
  return !desktop && page === 'approve' && /^[a-f0-9-]{36}$/u.test(target ?? '') ? target : undefined;
}

// Opened from Turn On in a chat whose AI was disconnected, the window is only that confirmation.
function reconnectFor() {
  const [page, target] = location.hash.slice(1).split('/');
  return !desktop && page === 'reconnect' && sites.includes(target as Site) ? target as Site : undefined;
}

// Opened from Report a Page Change (a chat, the popup or Setup Check), the window is only the report.
function reportFor() {
  const [page, list, step] = location.hash.slice(1).split('/');
  const chosen = (list ?? '').split(',').filter((site): site is Site => sites.includes(site as Site));
  return !desktop && page === 'report' && chosen.length ? { sites: chosen, step: step === 'import' ? 'import' : 'chat' } : undefined;
}

// The report to send, built on the device: what happened in the person's words, then the technical details, both
// editable, and Copy. When the clipboard refuses, the whole report stays selected with how to copy it; never a dead end.
function reportWindow(view: OwnerView, root: HTMLElement, chosen: Site[], step: string) {
  const words = reportCopy(view.language);
  const panel = element('section', '', 'card lock-card approve-card report-card');
  root.replaceChildren(panel);
  const heading = element('h1', words.title);
  heading.id = 'report-title';
  panel.setAttribute('aria-labelledby', heading.id);
  const what = element('textarea', '', 'report-what');
  what.rows = 3;
  const details = element('textarea', pageReport(chosen, view.language, chrome.runtime.getManifest().version, navigator.userAgent, new Date(), step), 'report-details');
  details.rows = 8;
  details.spellcheck = false;
  const output = element('p', '', 'secondary report-status');
  output.setAttribute('role', 'status');
  const text = () => [what.value.trim(), details.value.trim()].filter(Boolean).join('\n\n');
  const copy = button(words.copy, async () => {
    const report = text();
    try {
      await navigator.clipboard.writeText(report);
      setLines(output, words.copied);
    } catch {
      // The report is all in one field, selected, ready for the keyboard's copy.
      details.value = report;
      what.value = '';
      details.focus();
      details.select();
      setLines(output, words.select);
    }
  }, true);
  const done = button(view.language === 'de' ? 'Fertig' : 'Done', () => window.close());
  done.classList.add('plain');
  const footer = actions(done, copy);
  footer.classList.add('setup-actions');
  panel.append(heading, field(words.what, what), field(words.details, details), output, footer);
  document.title = words.title;
  what.focus();
}

// Opened from a chat's Unlock, the window is only the lock panel, named for what unlocking does there.
function unlockFor() {
  const [page, target] = location.hash.slice(1).split('/');
  return !desktop && page === 'unlock' && sites.includes(target as Site) ? target as Site : undefined;
}

function unlockCard(view: OwnerView, vault?: VaultStatus, unsupported = false) {
  const { copy } = view;
  const panel = element('section', '', 'card lock-card');
  if (unsupported) {
    const words = vaultCopy(view.language);
    document.title = words.unsupportedTitle;
    unsupportedLock(panel, view.language, words.eraseUnsupported, () => eraseAndStartOver(view, undefined, true));
    return panel;
  }
  const site = unlockFor();
  // Passwords names its lock screen for the state it is in: "Passwords Is Locked".
  const head = lockHead(site ? copy.unlockToAdd(providers[site].name) : copy.lockedTitle, site ? copy.unlockToAddLine : copy.locked);
  panel.setAttribute('aria-labelledby', head.heading.id);
  panel.append(...head.nodes);
  if (desktop) {
    const buttonControl = button(copy.unlock, async () => {
      if (!view.report(await ownerMessage({ action: 'native-unlock' }))) return;
      unlocked = true;
      await view.reload();
    }, true);
    buttonControl.autofocus = true;
    const controls = element('div', '', 'unlock-methods');
    controls.append(setupActions(buttonControl));
    panel.append(controls);
    return panel;
  }
  const recovered = () => openSettings('unlockMethods', false);
  const recover = (back: () => void) => showRecovery(view, panel, back, recovered);
  const controls = vaultUnlockControls({ language: view.language, report: view.report, unlocked: view.reload, recover,
    forgot: ways => forgotPassphrase(view, ways), compact: Boolean(site) }, panel, head, vault, Boolean(site));
  unlockFromChat = controls.fromChat;
  // The toolbar popup's Open with Recovery Kit lands here, on the recovery panel (a file chooser would close the popup).
  if (location.hash === '#recover') {
    history.replaceState(history.state, '', '#your');
    controls.recover();
  }
  return panel;
}

// Forgot Passphrase?, the Bitwarden model: bleib can't recover a passphrase, but it is never a dead end. The other ways in
// that exist come first (the passkey, the recovery kit); Erase and Start Over is always last, behind its own alert.
function forgotPassphrase(view: OwnerView, ways: { passkey?: () => void; recover?: () => void }) {
  const copy = vaultCopy(view.language);
  // With no other way in saved, the passphrase may still be in a password manager: say so before the erase alert.
  if (!ways.passkey && !ways.recover) { eraseAndStartOver(view, copy.lookInManager); return; }
  // The lock screen has no workspace; its alerts sit on the page itself.
  showAlert(document.body, copy.forgotTitle, shell => {
    const choose = (run: () => void) => () => { shell.close(); run(); };
    const options = [
      ...(ways.passkey ? [button(copy.withPasskey, choose(ways.passkey), true)] : []),
      ...(ways.recover ? [button(copy.withRecovery, choose(ways.recover), !ways.passkey)] : []),
    ];
    const erase = button(copy.eraseOffer, choose(() => eraseAndStartOver(view)));
    erase.classList.add('destructive');
    // A stacked alert draws its last button on top: the ways back in lead, the passkey first, and Erase sits below them.
    return { message: copy.forgotMessage, cancel: button(view.copy.cancel, () => shell.close()), actions: [erase, ...options.reverse()] };
  });
}

function eraseAndStartOver(view: OwnerView, first?: string, unsupported = false) {
  const copy = vaultCopy(view.language);
  showAlert(document.body, copy.eraseTitle, shell => {
    const output = alert();
    const erase = button(copy.eraseButton, async () => {
      erase.disabled = true;
      const result = await ownerMessage({ action: 'vault-start-over', confirmed: true });
      erase.disabled = false;
      if (!view.report(result, output)) return;
      shell.close();
      startOverHere();
    });
    erase.classList.add('destructive');
    return { object: first, message: unsupported ? copy.unsupportedEraseMessage : copy.eraseMessage, body: [output], cancel: button(view.copy.cancel, () => shell.close()), actions: [erase] };
  });
}

function setupView(stage: HTMLElement, version: number): OwnerView {
  const lang = language();
  const copy = lang === 'de' ? deutsch : english;
  return {
    copy, language: lang, stage,
    async reload() { if (revision === version) await render(); },
    async locked(message) {
      await hideMemories();
      if (message) showBanner(message);
    },
    report(reply, output) {
      if (reply.state === 'owner_ok') return true;
      if (revision !== version || reply.state === 'cancelled') return false;
      if (reply.state === 'owner_locked' && unlocked) {
        void hideMemories(reply);
        return false;
      }
      const text = copy[reply.state as keyof typeof copy];
      const target = output ?? info;
      setLines(target, vaultError(lang, reply.state) ?? (typeof text === 'string' ? text : copy.unavailable));
      // Full storage names Backup and Recovery, so the line carries the button that opens it.
      if (reply.state === 'storage_full' && !desktop) target.append(' ', button(copy.backupLabel, () => openSettings('backup')));
      return false;
    },
    banner(message, ...extra) { if (revision === version) showBanner(message, ...extra); },
  };
}

// Rule 7: one polite status for the whole window, mounted outside the app so a re-render never replaces it.
const live = announcer();
document.body.append(live.node);

// A tell leaves on its own after the notification time, as a macOS banner does, unless the pointer or focus is on it.
let bannerTimer: ReturnType<typeof setTimeout> | undefined;
let bannerGone: (() => void) | undefined;
let bannerLeft: Promise<void> | undefined;
// Resolves once the tell has left, on its own or for the next one.
function showBanner(message: string, ...extra: HTMLElement[]) {
  const card = notification(message, ...extra);
  bannerGone?.();
  const gone = new Promise<void>(resolve => { bannerGone = resolve; });
  bannerLeft = gone;
  flash.replaceChildren(card);
  live.say(cardSentence(card));
  clearTimeout(bannerTimer);
  const leave = () => {
    if (!card.isConnected) return;
    if (card.matches(':hover') || card.contains(document.activeElement)) bannerTimer = setTimeout(leave, 1000);
    else {
      card.remove();
      bannerGone?.();
    }
  };
  bannerTimer = setTimeout(leave, duration(card, '--notification-time'));
  return gone;
}

async function hideMemories(reply?: Reply) {
  if (GRANITE_ENABLED) setModelHostUnlocked(false);
  endSession();
  sessionStorage.removeItem('bleib-selected-memory');
  categoryCache = undefined;
  unlocked = false;
  await render();
  // The lock card says what to do; a second "Unlock your bleib to continue." above it only repeats it.
  if (reply && desktopBuild && reply.state === 'offline') setLines(info, (language() === 'de' ? deutsch : english).offline);
}

async function render() {
  unlockFromChat = undefined;
  libraryShortcuts = undefined;
  lockShortcut = undefined;
  refreshAppAsk = undefined;
  libraryLeave = undefined;
  categoryChoose = undefined;
  categoryRows = undefined;
  const version = ++revision;
  const stage = element('div', '', 'workspace');
  const view = setupView(stage, version);
  const { copy } = view;
  const result = desktop ? undefined : await ownerMessage({ action: 'vault-status' });
  if (revision !== version) return;
  const vault = result?.value as VaultStatus | undefined;
  // Another owner window may have erased bleib while this window was not running.
  if (vault?.phase === 'new' || vault?.phase === 'storage_lost') sessionStorage.removeItem('bleib-selected-memory');
  if (!desktop) unlocked = vault?.unlocked === true;
  if (GRANITE_ENABLED) setModelHostUnlocked(unlocked && vault?.phase === 'ready');
  document.documentElement.lang = view.language;
  live.node.lang = view.language;
  // The chat's unlock window has done its job once bleib is open; the chat already has its ask back. Opened in a tab
  // instead, the page simply goes on to the library.
  if (unlockFor() && unlocked) {
    if ((await chrome.windows.getCurrent().catch(() => undefined))?.type === 'popup') { window.close(); return; }
    history.replaceState(history.state, '', '#your');
    if (revision !== version) return;
  }
  document.title = unlockFor() && !unlocked ? view.copy.unlockToAdd(providers[unlockFor()!].name)
    : lockedTitle(view.language, unlocked || vault?.phase === 'new' || vault?.phase === 'storage_lost');
  app.classList.toggle('owner-unlocked', unlocked);
  app.classList.remove('owner-window', 'lock-screen');
  app.classList.toggle('unlock-window', Boolean(unlockFor() || approveFor() || reconnectFor() || reportFor()));
  flash = element('div', '', 'status-banner');
  info = alert();
  // Report a Page Change works locked or not: it holds nothing from the vault (founder).
  const reporting = reportFor();
  if (reporting) {
    app.classList.add('lock-screen');
    const panel = element('div', '', 'stack');
    app.replaceChildren(info, flash, panel);
    reportWindow(view, panel, reporting.sites, reporting.step);
    panel.replaceWith(...panel.childNodes);
    return;
  }
  if (!unlocked) {
    if (vault?.phase === 'erasing') {
      app.classList.add('lock-screen');
      const retry = button(copy.eraseRetry, () => eraseAndStartOver(view), true);
      const panel = element('section', '', 'card lock-card');
      panel.append(element('p', copy.erase_pending), retry);
      app.replaceChildren(info, flash, panel);
      retry.focus();
      return;
    }
    const settingUp = vault?.phase === 'new' || vault?.phase === 'storage_lost';
    const passkeyOffered = vault?.phase === 'new' && await offerPasskey();
    if (revision !== version) return;
    const unsupported = result?.state === 'wallet_format';
    const panel = settingUp
      ? welcome(view, vault.phase === 'storage_lost', passkeyOffered)
      : unlockCard(view, vault, unsupported);
    app.classList.toggle('lock-screen', !settingUp);
    app.replaceChildren(info, flash, panel);
    if (!settingUp) focusLockDefault(panel);
    if (result && result.state !== 'owner_ok' && !unsupported) view.report(result);
    return;
  }
  const reconnecting = reconnectFor();
  if (reconnecting) {
    const panel = element('div', '', 'stack');
    app.classList.add('lock-screen');
    app.replaceChildren(info, flash, panel);
    reconnectWindow(view, panel, reconnecting);
    panel.replaceWith(...panel.childNodes);
    return;
  }
  const approving = approveFor();
  if (approving) {
    const panel = element('div', '', 'stack');
    app.classList.add('lock-screen');
    app.replaceChildren(info, flash, panel);
    await approvalWindow(view, panel, approving, vault);
    panel.replaceWith(...panel.childNodes);
    return;
  }
  // Right after creation, Setup Assistant's last page brings memories in before the wallet opens (founder decision 10).
  if (!desktop && vault && sessionStorage.getItem(firstImportKey)) {
    const panel = setupPanel();
    app.classList.remove('owner-unlocked');
    app.replaceChildren(info, flash, panel);
    importPicker({ ...view, stage: panel }, panel, async opened => {
      sessionStorage.removeItem(firstImportKey);
      // When Start has opened an AI, the moment waits for the import's own closing line, where it is seen (journey loop 4
      // P2-3); only a skipped import gets the welcome now.
      if (!opened) sessionStorage.setItem(welcomeKey, '1');
      await view.reload();
    });
    return;
  }
  const lockWallet = async () => {
    if (view.report(await ownerCall({ action: 'lock' }))) await hideMemories();
  };
  lockShortcut = lockWallet;
  // Lock is the window toolbar's trailing item, as Passwords and Safari end theirs, with a menu command and the browser
  // key. The 14 px button glyph on the same capsule as every other toolbar item (macOS 27 toolbars, loop 1 P2-18).
  const lock = iconButton(copy.lock, materialSymbol('lock'), lockWallet);
  lock.classList.add('toolbar-lock');
  showLockKey(lock);
  const nav = element('nav', '', 'owner-nav');
  nav.setAttribute('aria-label', copy.navigation);
  // The band over the sidebar stays empty: no title (founder item 11) and nothing critical there.
  nav.append(element('div', '', 'owner-nav-heading'));
  const names = { your: copy.your, review: copy.review,
    receipts: view.language === 'de' ? 'Aktivität' : 'Activity', settings: copy.settings };
  const section = current === 'approvals' ? 'review' : current;
  for (const route of sections) {
    const navItem = sidebarRow(names[route], ownerSymbol(route), () => navigate(route), desktop ? undefined : route === 'your' ? 'owner.html' : '#' + route);
    navItem.dataset.ownerRoute = route;
    if (route !== 'your') {
      if (route === section) navItem.setAttribute('aria-current', 'page');
      nav.append(navItem);
      continue;
    }
    // Your bleib folds out into its categories, as Passwords lists All, Passkeys and Codes in its sidebar.
    const de = view.language === 'de';
    categoryRows = sidebarSection(navItem, de ? 'Kategorien' : 'Categories',
      { show: de ? 'Kategorien einblenden' : 'Show Categories', hide: de ? 'Kategorien ausblenden' : 'Hide Categories' },
      localStorage.getItem(categoriesFolded) !== '1', open => {
        if (open) localStorage.removeItem(categoriesFolded);
        else localStorage.setItem(categoriesFolded, '1');
      });
    categoryRows.select(section === 'your' ? category : undefined);
    nav.append(categoryRows.root);
  }
  recountCategories = () => void indexEntries(view).then(entries => {
    if (entries && revision === version) showCategories(categoryItems(view, entries));
  });
  if (categoryCache) showCategories(categoryCache);
  else if (current !== 'your') recountCategories();
  sidebarKeys(nav);
  stage.tabIndex = -1;
  stage.setAttribute('role', 'region');
  stage.setAttribute('aria-label', names[section]);
  const navigation = menuButton(copy.navigation, [
    ...sections.map(route => ({ label: names[route], checked: section === route, run: () => navigate(route) })),
    'separator', { label: copy.lock, run: lockWallet, ...(lockKey && { shortcut: lockKey }) },
  ], copy.navigation);
  const title = current === 'settings' ? settingsTitle(view, settingsDetail) : current === 'approvals' ? copy.approvals : names[section];
  // WCAG 2.4.2: the window title follows the view, as a Mac window names its pane.
  document.title = `${title} — bleib`;
  const back = current === 'settings' && settingsDetail ? {
    label: view.language === 'de' ? 'Zurück zu den Einstellungen' : 'Back to Settings', run: backToSettings,
  } : undefined;
  const toolbar = ownerToolbar(title, navigation.root, back);
  if (current === 'your') toolbar.classList.add('compact-owner-toolbar');
  if (!desktop) {
    const ask = appAskAction(view, vault);
    toolbar.append(ask.control);
    refreshAppAsk = ask.refresh;
    void ask.refresh();
  }
  toolbar.append(lock);
  stage.append(toolbar, info, flash);
  ownerFrame(app, nav, stage);
  (back ? toolbar.querySelector('h1') ?? stage : stage).focus({ preventScroll: true });
  // Opened with the recovery kit after Forgot Passphrase?: bleib offers a new passphrase once (LOOPFIX 8), so the kit
  // isn't needed every time.
  if (!desktop && vault?.viaRecovery && vault.passphrase && !sessionStorage.getItem(newPassphraseOffered)) {
    sessionStorage.setItem(newPassphraseOffered, '1');
    offerNewPassphrase(view, vault);
  }
  let welcomed: Promise<void> | undefined;
  if (!desktop && revision === version) {
    const route = location.hash.slice(1);
    if (route === 'protect' && vault) {
      history.replaceState(null, '', 'owner.html');
      protectWallet(view, vault);
    }
    if (route === 'tour-skipped') history.replaceState(null, '', 'owner.html');
    if (sessionStorage.getItem(welcomeKey)) {
      sessionStorage.removeItem(welcomeKey);
      // The moment plays only where it is seen; when Start has opened an AI, "Welcome home" is the first success.
      // It is the window's tell (the one success primitive), so it never sits over the empty state.
      // The library's first tip waits for it, so one card shows at a time (TipKit).
      if (!document.hidden) welcomed = showBanner(...successTell(vaultCopy(view.language).created));
    }
    const exportSite = route.startsWith('export-') && sites.includes(route.slice(7) as Site) ? route.slice(7) as Site : undefined;
    if (exportSite) {
      importDialog(view, exportSite, true);
      history.replaceState(null, '', 'owner.html');
    }
    if (route === 'import-done') {
      history.replaceState(null, '', 'owner.html');
      void importDone(view);
    }
    if (['import-reply', 'bring', 'next-ai', 'import-paused', 'import-run'].includes(route)) {
      const leave = () => { history.replaceState(null, '', 'owner.html'); };
      leave();
      if (route === 'import-reply') void importAnswer(view, leave);
      else if (route === 'import-paused') importPaused(view);
      else importPicker(view, undefined, undefined, route === 'next-ai');
    } else if (unlocked && !exportSite && route !== 'import-done') void importAnswer(view, () => {}, true);
  }
  // In Your bleib, Tab follows the reading order (the list's toolbar, the list, the detail's toolbar) and reaches Lock
  // last, so Tab then Space never locks by surprise; the window toolbar still draws first. The
  // library mounts its panes while it loads, so the toolbar moves after whatever it adds.
  if (current === 'your') {
    new MutationObserver((_, observer) => {
      if (revision !== version) observer.disconnect();
      else if (stage.lastElementChild !== toolbar) stage.append(toolbar);
    }).observe(stage, { childList: true });
  }
  switch (current) {
    case 'your': {
      let nudge: LibraryOptions['nudge'];
      if (vault) {
        if ((await ownerMessage({ action: 'consent-status' })).state === 'consent_required') {
          nudge = { key: 'provider-access', text: vaultCopy(view.language).enable,
            action: () => { void ownerMessage({ action: 'provider-settings' }); } };
        } else if (vault.backupAt && Date.now() - vault.backupAt >= 30 * 86_400_000) {
          nudge = { key: 'backup-' + vault.backupAt, text: view.language === 'de' ?
            'Deine letzte Sicherung ist über 30 Tage alt.' : 'Your last backup is over 30 days old.' };
        }
      }
      if (revision === version) await memories(view, { review: () => navigate('review'), receipts: id => navigate('receipts', id), nudge,
        categories: {
          selected: category,
          show(items, key) {
            category = key;
            // The URL changes only when the category does, so a tab's address never moves on its own.
            const shown = location.hash.startsWith('#your/') ? location.hash.slice('#your/'.length) : 'all';
            if (!desktop && current === 'your' && shown !== key) history.replaceState(null, '', categoryHref(key));
            showCategories(items);
          },
          listen(choose) { categoryChoose = choose; },
        },
        protect: vault && (!vault.kitSaved || !vault.backupAt) ? () => protectWallet(view, vault) : undefined, tipsAfter: welcomed,
        shortcuts: handler => { libraryShortcuts = handler; }, guard: handler => { libraryLeave = handler; } });
      break;
    }
    case 'review': await review(view, vault); break;
    case 'approvals': await approvals(view, selected, vault); break;
    case 'receipts': await receipts(view, vault, selected, receiptLink, () => navigate('receipts')); break;
    case 'settings': await settings(view, localePicker(view), {
      pane: settingsDetail, open: openSettings,
    }, vault); break;
  }
  // A pane's own toolbar commands (Review's Import, Activity's More) come before Lock, which always ends the toolbar.
  if (revision === version && lock.parentElement === toolbar) toolbar.append(lock);
}

let vaultChanged = false;
// Typing in a field of this window is never interrupted by a redraw; the change shows once the field is left. A
// selection in Your bleib is kept the same way until Select ends.
const editing = () => document.activeElement instanceof HTMLElement &&
  document.activeElement.matches('input:not([type=checkbox], [type=radio]), textarea, select, [contenteditable]') ||
  Boolean(document.querySelector('.memory-select-toolbar:not([hidden])'));
// Only the views that show memories or receipts redraw at once; Settings picks the change up when the window returns.
function showVaultChange(returning: boolean) {
  if (!vaultChanged || !unlocked || document.hidden || document.querySelector('dialog[open]')) return;
  if (!returning && document.hasFocus() && (editing() || !['your', 'review', 'receipts'].includes(current))) return;
  // A tell with Undo on screen keeps it: the redraw waits until the tell has gone (finding 31, a Delete of many).
  if (flash?.querySelector('.pill-remove')) { void bannerLeft?.then(() => showVaultChange(returning)); return; }
  vaultChanged = false;
  categoryCache = undefined;
  // The redraw keeps the keyboard where it was: the same control, found again by its role and name.
  const focused = document.activeElement instanceof HTMLElement && document.activeElement !== document.body ? document.activeElement : undefined;
  const name = focused?.getAttribute('aria-label') ?? focused?.textContent?.trim();
  const tag = focused?.tagName;
  void render().then(() => {
    if (!focused || !name || focused.isConnected) return;
    const match = [...app.querySelectorAll<HTMLElement>(tag!)].find(node => (node.getAttribute('aria-label') ?? node.textContent?.trim()) === name);
    match?.focus({ preventScroll: true });
  });
}

async function checkLock() {
  if (!unlocked) return;
  const version = revision;
  const status = await ownerCall({ action: 'owner-status' });
  if (version === revision && (status.state !== 'owner_ok' || (status.value as { unlocked: boolean }).unlocked !== true)) {
    await hideMemories(status);
  }
}

async function start() {
  watchAccent(accent => {
    document.documentElement.dataset.accent = accent;
    const picker = app.querySelector<HTMLSelectElement>('#appearance-accent');
    if (picker) picker.value = accent;
  });
  const waiting = language() === 'de' ? 'bleib wird geöffnet …' : 'Opening bleib…';
  app.append(progress(waiting));
  if (!desktop && FIREFOX) await primeVault().catch(() => {});
  if (desktop) {
    const reply = await ownerCall({ action: 'owner-language' });
    if (typeof reply.value === 'string') locale = reply.value;
  } else {
    locale = localStorage.getItem(languageKey) ?? '';
    void mirrorLanguage();
  }
  readRoute();
  await readLockKey();
  window.addEventListener('hashchange', async () => {
    const previous = settingsDetail;
    readRoute();
    await render();
    if (previous && current === 'settings' && !settingsDetail) focusSettingsRow(previous);
  });
  const status = await ownerCall({ action: 'owner-status' });
  unlocked = status.state === 'owner_ok' && (status.value as { unlocked: boolean })?.unlocked === true;
  await render();
  if (!desktop) {
    watchActivity(document, () => ownerMessage({ action: 'vault-activity' }));
    watchAppRequests(() => { void refreshAppAsk?.(); });
    const tells = chatTells(language() === 'de' ? 'bleib-Mitteilungen' : 'bleib notifications', new AbortController().signal, () => {},
      card => live.say(cardSentence(card)));
    document.body.append(tells.region);
    window.addEventListener('pagehide', tells.clear);
    if (unlocked) void showWhatsNew(language(), tells.show, route => { location.hash = '#' + route; });
    chrome.storage.onChanged.addListener((changes, area) => {
      const update = changes[ruleUpdatesKey]?.newValue as { names?: string[] } | undefined;
      if (area !== 'session' || !unlocked || !update?.names?.length) return;
      const locale = language();
      const names = new Intl.ListFormat(locale).format(update.names);
      tells.show(notification(locale === 'de' ? `Deine Regeln sind in ${names} aktuell.` : `Your rules are up to date in ${names}.`));
    });
    // A save made elsewhere (a chat, the popup, another bleib tab) shows here without a reload: at once when this window
    // isn't the one in use, otherwise as soon as it comes back or its sheet closes.
    chrome.storage.onChanged.addListener((changes, area) => {
      const change = changes.vaultRevision?.newValue as { writer?: string } | undefined;
      if (area !== 'session' || !change || !unlocked || change.writer === ownClient) return;
      vaultChanged = true;
      showVaultChange(false);
    });
    window.addEventListener('focus', () => showVaultChange(true));
    // The worker has focused an existing tab for the chat. Only that tab starts its own unlock.
    chrome.storage.onChanged.addListener((changes, area) => {
      const owner = (changes.unlockReturn?.newValue as { owner?: unknown } | undefined)?.owner;
      if (area !== 'session' || typeof owner !== 'number') return;
      void chrome.tabs.getCurrent().then(tab => {
        if (tab?.id === owner && tab.active && !document.querySelector('dialog[open]')) unlockFromChat?.();
      });
    });
    // Unlocked elsewhere (the small window a chat's Unlock opens), this window's lock screen opens too, as the
    // keychain unlocks every app that waits on it.
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area === 'session' && changes.vaultUnlock?.newValue && !changes.vaultUnlock.oldValue && !unlocked && app.classList.contains('lock-screen') &&
        !document.querySelector('dialog[open]')) void render();
    });
    // An import saved in a sheet changes what the sidebar counts; Your bleib recounts behind the sheet.
    document.addEventListener('bleib-library-changed', () => {
      categoryCache = undefined;
      if (current !== 'your') recountCategories?.();
    });
    // A merge or undo in Review changes what the sidebar counts; Your bleib recounts on its own refresh.
    document.addEventListener('bleib-memories-changed', () => {
      categoryCache = undefined;
      if (current !== 'your') recountCategories?.();
    });
    // After a sheet closes its own handlers choose what to select first; the redraw follows and keeps that choice.
    document.addEventListener('close', () => { setTimeout(() => showVaultChange(false), 400); }, true);
    // Locked from the key, the toolbar icon's menu or the popup: this window shows the lock screen at once.
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area === 'session' && changes.vaultUnlock?.oldValue && !changes.vaultUnlock.newValue) void checkLock();
    });
  }
  if (desktopBuild && (status.state === 'offline' || status.state === 'host_missing')) info.textContent = language() === 'de' ? deutsch.offline : english.offline;
  window.setInterval(() => { void checkLock(); }, 3000);
  document.addEventListener('visibilitychange', async () => {
    if (document.hidden) return;
    await readLockKey();
    for (const lock of app.querySelectorAll<HTMLElement>('.toolbar-lock')) showLockKey(lock);
    await checkLock();
    showVaultChange(true);
    if (GRANITE_ENABLED && unlocked && app.classList.contains('owner-unlocked')) setModelHostUnlocked(true);
  });
  window.addEventListener('pagehide', () => { libraryShortcuts = undefined; endSession(); unlocked = false; app.replaceChildren(); closeDialogs(); });
  window.addEventListener('pageshow', event => { if (event.persisted) void render(); });
}

// Locked or setting up, the window is named for what it asks of the person.
function lockedTitle(language: string, settingUp: boolean) {
  const de = language === 'de';
  return (settingUp ? de ? 'Einrichten' : 'Set Up' : de ? 'Entsperren' : 'Unlock') + ' — bleib';
}

function closeDialogs() {
  for (const dialog of document.querySelectorAll<HTMLDialogElement>('dialog[open]')) dialog.close();
}

void start();
