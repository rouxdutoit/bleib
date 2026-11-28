import { tidySuggestions } from '../../wallet/src/memory-assistance.ts';

const ok = value => ({ state: 'owner_ok', value });
const page = items => ({ items, next: null });
const id = () => crypto.randomUUID();

export function makeDemo(state, navigate) {
  const de = state.locale === 'de-DE';
  const t = (en, german) => de ? german : en;
  const time = new Date().toISOString();
  const added = t('About me: I am vegetarian.', 'Über mich: Ich esse vegetarisch.');
  const known = [
    [t('I prefer an aisle seat.', 'Ich bevorzuge einen Gangplatz.'), 'preferences', 'travel'],
    [t('I am vegetarian.', 'Ich esse vegetarisch.'), 'preferences', 'food'],
    [t('I prefer short answers.', 'Ich bevorzuge kurze Antworten.'), 'preferences'],
    [t('I have asthma.', 'Ich habe Asthma.'), 'health'],
    [t('I like dark chocolate.', 'Ich mag dunkle Schokolade.'), 'preferences', 'food'],
    [t('I like dark chocolate', 'Ich mag dunkle Schokolade'), 'preferences', 'food'],
    [t('I prefer green tea.', 'Ich bevorzuge grünen Tee.'), 'preferences', 'food'],
    [t('I prefer green tea.', 'Ich bevorzuge grünen Tee.'), 'preferences', 'food'],
  ];
  let entries = state.phase === 'empty' || state.phase === 'new' || state.phase === 'recovery' ? [] : known.map(make);
  let previous = [];
  const props = () => ({
    phase: state.phase === 'new' || state.phase === 'recovery' ? state.phase : 'ready',
    unlocked: state.phase !== 'new' && state.phase !== 'locked', storagePersistence: 'persistent',
    passphrase: true, backupAt: Date.now(),
  });
  function make([body, kind = 'preferences', category]) {
    const privateEntry = kind === 'health' || kind === 'private';
    return { id: id(), version: 1, title: body, body, kind, category, privateEntry, sensitive: privateEntry,
      fixedPrivacy: privateEntry, addedAt: Date.now(), created: time, origin: 'import', source: 'ChatGPT',
      history: [], choices: [] };
  }
  const suggestions = () => tidySuggestions(entries.map(entry => ({ entry, body: entry.body,
    reviewedAt: entry.reviewedAt, activityAt: entry.addedAt })), new Set(), Date.now()).map(item =>
    ({ ...item, key: item.entries.map(({ entry }) => entry.id).join(',') }));
  function owner(command) {
    switch (command.action) {
      case 'owner-status': return ok(props());
      case 'owner-language': return ok(null);
      case 'entries':
      case 'memory-index': return ok(page(entries));
      case 'memory-detail':
      case 'entry': return ok(entries.find(entry => entry.id === command.id));
      case 'memory-search': return ok(entries.filter(entry => entry.title.toLowerCase().includes(command.query.toLowerCase())).map(entry => entry.id));
      case 'capture-memory': {
        const item = make([command.note, /asthma|allerg/iu.test(command.note) ? 'health' : 'preferences']);
        if (item.privateEntry && !command.ticket) return ok({ state: 'confirm_save', ticket: id(), kind: item.kind });
        entries.unshift(item);
        return ok({ state: 'saved', id: item.id, kind: item.kind });
      }
      case 'undo-capture-memory': entries = entries.filter(entry => entry.id !== command.id); return ok({ state: 'undone' });
      case 'new-memory': { const item = make([command.body, command.kind]); entries.unshift(item); return ok(item); }
      case 'edit': Object.assign(entries.find(entry => entry.id === command.id) ?? {}, command); return ok();
      case 'delete': previous = entries; entries = entries.filter(entry => entry.id !== command.id); return ok({ token: id() });
      case 'undo-delete':
      case 'undo-tidy':
      case 'undo-import': entries = previous; return ok();
      case 'guided-import-preview': return ok({ revision: 'preview',
        rows: command.facts.map((content, index) => ({ index, content, kind: 'preferences', sensitive: false,
          conflicts: [], conflictSites: [], choiceNeeded: false })) });
      case 'guided-import-save': previous = entries; entries = [...command.selection.map(row => make([command.facts[row.index]])), ...entries];
        return ok({ id: id(), found: command.facts.length, kept: command.selection.length, sensitive: 0, merged: 0, canUndo: true });
      case 'summary': return ok({ agents: 0, facts: entries.length });
      case 'tidy-memories': return ok(suggestions());
      case 'tidy-memory': {
        const found = suggestions().filter(item => command.keys.includes(item.key));
        previous = structuredClone(entries);
        for (const item of found) {
          const retain = command.choice === 'keep' ? item.entries : item.entries.slice(0, 1);
          const remove = item.entries.filter(row => !retain.includes(row)).map(({ entry }) => entry.id);
          entries = entries.filter(entry => !remove.includes(entry.id));
          for (const { entry } of retain) entry.reviewedAt = Date.now();
        }
        return ok({ token: id() });
      }
      case 'pending-imports':
      case 'sharing-defaults':
      case 'agents':
      case 'grants':
      case 'rules': return ok([]);
      case 'verify-receipts': return ok({ count: 0 });
      case 'lock': state.phase = 'locked'; return ok();
      case 'unlock': state.phase = 'ready'; return ok();
      default: return ok(page([]));
    }
  }
  const provider = () => state.provider ?? location.pathname.split('/')[1] ?? 'chatgpt';
  const open = (url) => { navigate(url); return { state: 'opened' }; };
  function handle(message) {
    switch (message.action) {
      case 'owner': return owner(message.command);
      case 'vault-status': return ok(props());
      case 'vault-create': state.phase = 'recovery'; return ok({ kit: 'Demo recovery kit' });
      case 'owner-file': return ok({ data: btoa('Demo backup'), ticket: id() });
      case 'vault-recovery-kit': return ok({ kit: 'Demo recovery kit' });
      case 'vault-backup-bind':
      case 'vault-recovery-bind': return ok();
      case 'vault-backup-confirm': state.phase = 'empty'; return ok();
      case 'setup-status': return { state: props().phase === 'ready' ? 'ready' : 'setup_required', value: { unlocked: props().unlocked } };
      case 'popup-search': return ok(entries.filter(entry => entry.title.toLowerCase().includes(message.query.toLowerCase())));
      case 'popup-memory': return ok(entries.find(entry => entry.id === message.id)?.body);
      case 'chat-access-status': return { state: state.phase === 'consent' ? 'consent_required' : 'allowed' };
      case 'provider-prepare': return { state: 'ready' };
      case 'consent-status': return { state: state.phase === 'consent' ? 'consent_required' : 'consent_granted' };
      case 'consent-accept': state.phase = 'ready'; return { state: 'consent_granted' };
      case 'tour-exports': return ok({});
      case 'share-hint': return { state: 'ready', value: { shortcut: 'Alt+Shift+U' } };
      case 'status':
      case 'review-status': return { state: 'ready', week: { facts: 0, agents: 0, privacy: 'ordinary' } };
      case 'tour-owner': return ok({ site: state.provider ?? 'chatgpt', stage: 'review' });
      case 'tour-status': return ['draft', 'sent', 'memory', 'example', 'settings', 'export'].includes(state.mode)
        ? ok({ stage: state.mode, language: de ? 'de' : 'en' }) : { state: 'stale' };
      case 'tour-start': state.provider = message.site; state.mode = 'draft'; return open({ chatgpt: '/chatgpt/', claude: '/claude/new', gemini: '/gemini/app' }[message.site]);
      case 'tour-drafted': state.mode = 'sent'; return ok();
      case 'tour-review': state.mode = 'review'; return open('/owner.html#import-reply');
      case 'tour-memory': state.mode = 'memory'; return open('/' + (state.provider ?? 'chatgpt') + '/');
      case 'tour-continue': state.mode = 'example'; return open('/' + provider() + '/');
      case 'tour-skip': state.mode = ''; return open('/owner.html');
      case 'tour-clear': state.mode = ''; return ok();
      case 'wallet': return open('/owner.html');
      case 'access': return open('/owner.html#ais');
      case 'import-start': return open('/owner.html#review');
      case 'fill': return open('/fill.html');
      case 'destination': return { state: 'ready', site: 'chatgpt' };
      case 'preview': return { state: 'preview', ticket: id(), content: t('About me: I am vegetarian.', 'Über mich: Ich esse vegetarisch.') };
      case 'insert': return { state: 'inserted' };
      case 'quiet-fill': return state.mode === 'locked' ? { state: 'locked' }
        : { state: 'suggested', first: true, ticket: id(), pills: [{ index: 0, kind: 'preferences', detail: known[1][0] }] };
      case 'unlock-from-chat': state.mode = ''; return { state: 'ready' };
      case 'quiet-choice': return { state: 'released', content: added, undo: id(), writeTicket: id() };
      case 'claim-composer-release': return { state: 'released', content: added, writeUntil: Date.now() + 60_000, receipt_id: id() };
      case 'receipt-meta': return { state: 'ready', value: { time, purpose: t('Dinner → diet and food exclusions', 'Abendessen → Ernährung'),
        exact: added, details: [{ kind: 'preferences', detail: t('I am vegetarian', 'Ich esse vegetarisch') }] } };
      case 'working-rule-observe': return state.mode === 'rule'
        ? { state: 'suggested', value: { ticket: id(), text: t('Use plain words.', 'Schreib verständlich.') } } : { state: 'quiet' };
      case 'working-rule-choice': return message.mode === 'save' ? { state: 'saved', value: { text: message.text } }
        : { state: message.mode === 'undo' ? 'undone' : 'dismissed' };
      case 'capture': return state.mode === 'private' && !message.ticket
        ? { state: 'confirm_save', ticket: id(), kind: 'health' }
        : { state: 'saved', id: id(), kind: 'preferences' };
      case 'undo-save':
      case 'undo-add': return { state: 'removed' };
      default: return ok();
    }
  }
  return { handle };
}
