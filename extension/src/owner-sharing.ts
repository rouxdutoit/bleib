import type { Approval, Destination, Kind } from '../../wallet/src/domain';
import type { Wallet } from '../../wallet/src/wallet';
import { actions, button, element } from './elements';
import { kindLabels } from './owner-copy';
import { alert, description, dialog, doneAction, field, input, kindLabel, kindPill, paginate, password, section, select,
  symbolPill, type OwnerView, type Page } from './owner-controls';
import { desktop, ownerCall } from './owner-transport';

type Grants = Awaited<ReturnType<Wallet['grants']>>;
type Tool = Awaited<ReturnType<Wallet['installedClients']>>[number];
type Rule = Awaited<ReturnType<Wallet['rules']>>[number];

export function destinationLabel(view: OwnerView, destination: Destination) {
  return destination.value === 'local' ? view.copy.onDevice : destination.provider ?? view.copy.hosted;
}

export async function approvals(view: OwnerView, selected?: string) {
  const { copy, stage } = view;
  const notices = await ownerCall({ action: 'destination-alerts' });
  if (!view.report(notices)) return;
  const alerts = notices.value as { name: string }[];
  if (alerts.length) stage.append(section(copy.blocked, element('p', copy.blockedExplain),
    ...alerts.map(item => element('p', item.name)), actions(doneAction(view, copy.dismiss, copy.reviewed,
      () => ownerCall({ action: 'clear-alerts' }), undefined, () => view.reload()))));
  const list = element('div', '', 'stack');
  const more = element('div');
  stage.append(list, more);
  await paginate<Approval>(view, more, offset => ({ action: 'approvals', offset }), items => {
    if (!items.length) list.append(element('p', copy.approvalEmpty, 'card'));
    for (const item of items) list.append(section(`${copy.share} ${item.agentName}?`, element('p', item.ownerTask ?? item.ask.purpose),
      actions(...item.needed.map(kind => kindPill(view, kind)), button(copy.show, () => approvalDialog(view, item)))));
  });
  if (selected) {
    const result = await ownerCall({ action: 'approvals', id: selected });
    if (view.report(result)) {
      const item = (result.value as Page<Approval>).items[0];
      if (item) approvalDialog(view, item);
    }
  }
}

function approvalDialog(view: OwnerView, item: Approval) {
  const { copy } = view;
  const isPrivate = item.sensitiveKinds.length > 0;
  const shell = dialog(view, `${copy.share} ${item.agentName}?`, modal => {
    const proof = isPrivate ? password() : undefined;
    const output = alert();
    const preview = element('pre', item.content || copy.nothingShared);
    preview.dir = 'auto';
    const run = (choice: 'once' | 'introduce' | 'no') => {
      if (choice !== 'no' && proof && !proof.reportValidity()) return Promise.resolve({ state: 'cancelled' });
      const result = ownerCall({ action: 'approve', id: item.id, choice,
        ...(choice !== 'no' && proof ? { passphrase: proof.value } : {}) });
      if (proof) proof.value = '';
      return result;
    };
    const finished = (winner: HTMLButtonElement) => {
      for (const control of [allow, automatic, deny]) if (winner !== control) control.hidden = true;
      if (proof) proof.closest('label')?.remove();
      modal.addEventListener('close', () => void view.reload(), { once: true });
    };
    const allow = doneAction(view, copy.allow, copy.allowed, () => run('once'), output, () => { finished(allow); });
    const automatic = doneAction(view, copy.allowAuto, copy.allowed, () => run('introduce'), output, () => { finished(automatic); });
    automatic.hidden = isPrivate;
    const deny = doneAction(view, copy.notNow, copy.reviewed, () => run('no'), output, () => { finished(deny); });
    const badge = element('div', '', 'actions');
    badge.append(...item.needed.map(kind => kindPill(view, kind)));
    return [badge, description([[copy.where, destinationLabel(view, item.destination)], [copy.forTask, item.ownerTask ?? item.ask.purpose]]),
      element('p', isPrivate ? copy.sharingPrivacy : copy.firstShare), element('h3', copy.shareDetails), preview,
      ...(item.skipped?.length ? [element('p', copy.omitted)] : []), ...(proof ? [field(copy.passphrase, proof)] : []),
      actions(allow, deny, automatic), output];
  });
  shell.setAttribute('role', 'alertdialog');
  shell.addEventListener('close', () => {
    if (location.hash.startsWith('#approvals/')) history.replaceState(null, '', '#approvals');
  }, { once: true });
}

function AI(view: OwnerView, ai: Grants['agents'][number]) {
  const { copy } = view;
  const automatic = input('', 'checkbox');
  automatic.checked = ai.automatic;
  automatic.disabled = !ai.introduced && !ai.automatic;
  const badge = symbolPill(ai.automatic ? copy.automatic : copy.askFirst);
  const output = alert();
  automatic.addEventListener('change', async event => {
    if (!event.isTrusted) return;
    automatic.disabled = true;
    const result = await ownerCall({ action: 'automatic', id: ai.id, enabled: automatic.checked });
    if (view.report(result, output)) badge.textContent = automatic.checked ? copy.automatic : copy.askFirst;
    else automatic.checked = !automatic.checked;
    automatic.disabled = false;
  });
  const toggle = field(copy.automatic, automatic);
  const disconnect = doneAction(view, copy.disconnect, copy.disconnected, () => ownerCall({ action: 'revoke', target: ai.id }), output, () => {
    toggle.hidden = true;
    badge.textContent = copy.disconnected;
  });
  return section(ai.name, actions(badge), description([[copy.where, destinationLabel(view, ai.destination)]]),
    toggle, actions(disconnect), output);
}

export async function ais(view: OwnerView) {
  const { copy, stage } = view;
  const result = await ownerCall({ action: 'grants' });
  if (!view.report(result)) return;
  const { agents, grants } = result.value as Grants;
  stage.append(element('p', copy.aiIntro), element('p', copy.alwaysAsk, 'secondary'),
    ...agents.map(ai => AI(view, ai)), element('p', copy.providerMayKeep, 'secondary'));
  if (grants.length) {
    const permission = element('details');
    permission.append(element('summary', copy.accessDecisions));
    for (const grant of grants) {
      const name = agents.find(ai => ai.id === grant.agentId)?.name ?? '';
      const row = element('div', '', 'memory-row');
      const output = alert();
      row.append(element('span', name), kindPill(view, grant.kind), doneAction(view, copy.remove, copy.reviewed,
        () => ownerCall({ action: 'revoke', target: grant.id }), output), output);
      permission.append(row);
    }
    stage.append(permission);
  }
  await tools(view);
  await advanced(view, agents);
}

async function tools(view: OwnerView) {
  const { copy, stage } = view;
  if (desktop) {
    const pending = await ownerCall({ action: 'connections' });
    if (!view.report(pending)) return;
    const items = pending.value as { id: string; browser: string; requestedAt: number }[];
    const dates = new Intl.DateTimeFormat(view.language, { dateStyle: 'short', timeStyle: 'short' });
    stage.append(section(copy.connections, element('p', copy.connectExplain),
      ...(!items.length ? [element('p', copy.connectEmpty)] : items.map(item => {
        const output = alert();
        return section(item.browser, element('p', dates.format(item.requestedAt)),
          actions(doneAction(view, copy.connect, copy.connected, () => ownerCall({ action: 'approve-browser', id: item.id }), output),
            button(copy.notNow, async () => {
              if (view.report(await ownerCall({ action: 'decline-browser', id: item.id }), output)) await view.reload();
            })), output);
      })), actions(button(copy.refresh, () => view.reload()))));
  } else {
    stage.append(section(copy.connections, element('p', copy.openDesktop)));
  }
  const result = await ownerCall({ action: 'installed-tools' });
  if (!view.report(result)) return;
  const installed = result.value as Tool[];
  if (installed.length) stage.append(section(copy.tools, ...installed.map(tool => {
    return section(tool.name, actions(button(copy.connect, () => connectTool(view, tool))));
  })));
}

function connectTool(view: OwnerView, tool: Tool) {
  const { copy } = view;
  dialog(view, `${copy.connect} · ${tool.name}`, () => {
    const destination = select([['', '—'], ['local', copy.onDevice], ['provider', copy.hosted]], '');
    destination.required = true;
    const provider = input('', 'text', 100);
    provider.required = true;
    const providerField = field(copy.provider, provider);
    providerField.hidden = true;
    destination.addEventListener('change', () => { providerField.hidden = destination.value !== 'provider'; });
    const proof = password();
    const output = alert();
    const connect = doneAction(view, copy.connect, copy.connected, () => {
      if (!destination.reportValidity() || (destination.value === 'provider' && !provider.reportValidity()) || !proof.reportValidity()) {
        return Promise.resolve({ state: 'cancelled' });
      }
      const result = ownerCall({ action: 'connect-tool', client: tool.client, digest: tool.digest,
        destination: destination.value === 'local' ? 'local' : `provider:${provider.value.trim()}`, passphrase: proof.value });
      proof.value = '';
      return result;
    }, output);
    return [field(copy.where, destination), providerField, field(copy.passphrase, proof), actions(connect), output];
  });
}

async function advanced(view: OwnerView, agents: Grants['agents']) {
  const { copy } = view;
  const details = element('details');
  const content = element('div', '', 'stack');
  details.append(element('summary', copy.advanced), content);
  view.stage.append(details);
  const [list, kinds] = await Promise.all([ownerCall({ action: 'rules' }), ownerCall({ action: 'private-kinds' })]);
  if (!view.report(list) || !view.report(kinds)) return;
  content.append(kindSettings(view, kinds.value as Kind[]), ruleSettings(view, list.value as Rule[], agents));
}

function kindSettings(view: OwnerView, kinds: Kind[]) {
  const choices = (Object.keys(kindLabels) as (keyof typeof kindLabels)[]).filter(kind => kind !== 'travel' && kind !== 'food') as Kind[];
  const picked = new Set(kinds);
  const output = alert();
  const fields = choices.map(kind => {
    const control = input('', 'checkbox');
    control.checked = picked.has(kind);
    control.addEventListener('change', () => { if (control.checked) picked.add(kind); else picked.delete(kind); });
    return field(kindLabel(view, kind), control);
  });
  return section(view.copy.privateKinds, ...fields, actions(doneAction(view, view.copy.save, view.copy.saved,
    () => ownerCall({ action: 'mark-private', kinds: [...picked] }), output, () => view.reload())), output);
}

function ruleLabel(view: OwnerView, policy: Rule['policy']) {
  const { copy } = view;
  if (policy.type === 'constraint') {
    const amount = new Intl.NumberFormat(view.language, { style: 'currency', currency: 'EUR' }).format(policy.cents / 100);
    return copy.ruleBudget(policy.topic, amount);
  }
  const kind = kindLabel(view, policy.kind);
  if (policy.type === 'restrict') return copy.ruleAI(kind, policy.agentName);
  return policy.hosted ? copy.ruleLocal(kind) : copy.ruleBlocked(kind);
}

function ruleSettings(view: OwnerView, rules: Rule[], agents: Grants['agents']) {
  const { copy } = view;
  const operation = select([['all', copy.blockAll], ['hosted', copy.blockHosted],
    ...(agents.length ? [['ai', copy.onlyAI] as [string, string]] : []), ['budget', copy.budget]], 'all');
  const kinds = Object.keys(kindLabels).filter(kind => kind !== 'travel' && kind !== 'food') as Kind[];
  const kind = select(kinds.map(kind => [kind, kindLabel(view, kind)]), 'health');
  const who = select(agents.map(agent => [agent.name, agent.name]), agents[0]?.name ?? '');
  const topic = input('', 'text', 80);
  const limit = input('', 'text', 12);
  limit.inputMode = 'decimal';
  const fields = { kind: field(copy.kind, kind), who: field(copy.who, who),
    topic: field(copy.topic, topic), limit: field(copy.limit, limit) };
  function updateFields() {
    fields.kind.hidden = operation.value === 'budget';
    fields.who.hidden = operation.value !== 'ai';
    fields.topic.hidden = fields.limit.hidden = operation.value !== 'budget';
  }
  operation.addEventListener('change', updateFields);
  updateFields();
  const output = alert();
  const preview = button(copy.rulePreview, async () => {
    const raw = operation.value === 'ai' ? `Only ${who.value} may see ${kind.value}`
      : operation.value === 'budget' ? `Keep ${topic.value} under €${limit.value}`
        : `Never share ${kind.value}${operation.value === 'hosted' ? ' with hosted models' : ''}`;
    const result = await ownerCall({ action: 'preview-rule', text: raw });
    if (!view.report(result, output)) return;
    const { fingerprint, text, policy } = result.value as { text: string; fingerprint: string; policy: Rule['policy'] };
    dialog(view, copy.ruleConfirm, shell => [element('p', ruleLabel(view, policy)), actions(doneAction(view, copy.save, copy.saved,
      () => ownerCall({ action: 'save-rule', text, fingerprint }), undefined, () => {
        shell.addEventListener('close', () => void view.reload(), { once: true });
      }))]);
  }, true);
  return section(copy.rules, ...rules.map(item => {
    return actions(element('span', ruleLabel(view, item.policy)), doneAction(view, copy.remove, copy.reviewed,
      () => ownerCall({ action: 'remove-rule', id: item.id }), output, () => view.reload()));
  }), field(copy.rule, operation), ...Object.values(fields), actions(preview), output);
}
