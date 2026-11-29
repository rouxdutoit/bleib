import { isRuleFile, ruleFileLimit, type RuleFields, type RuleMeta, type RuleRow } from '../../wallet/src/working-rules';
import { dialog, doneAction, type OwnerView } from './owner-controls';
import type { MemoryDetail } from './memory-library-copy';
import { ownerCall } from './owner-transport';
import { actions, button, element, setLines } from './ui/elements';
import { alert, field, input, select, switchField, symbolPill } from './ui/forms';
import { filePicker } from './ui/file-picker';
import { cardPills, pillRemove } from './ui/bleib-card';
import { formGroup, groupFooter, listRows, notification, ownerIcon, rowContent, rowList, textPair } from './ui/layout';
import { showAlert } from './ui/dialog';
import { isSkillZip, skillsLeftOut, skillZipRules } from './owner-skills';

const wording = (view: OwnerView) => (en: string, de: string) => view.language === 'de' ? de : en;
export const workingRuleTitle = (view: OwnerView) => wording(view)('Working rules', 'Arbeitsregeln');
export const importRuleTitle = (view: OwnerView) => wording(view)('Import working rules…', 'Arbeitsregeln importieren …');

function targetName(view: OwnerView, target: RuleMeta['target']) {
  const t = wording(view);
  return { all: t('All Tools', 'Alle Programme'), coding: t('Coding Tools', 'Programme zum Programmieren'), chat: t('Chat AIs', 'Chat-KIs') }[target];
}

function projectFields(view: OwnerView, value?: RuleMeta['project']) {
  const t = wording(view);
  const kind = select([['folder', t('Folder', 'Ordner')], ['remote', t('Git Remote', 'Git-Adresse')],
    ['workspace', t('Workspace', 'Arbeitsbereich')]], value?.kind ?? 'folder');
  const address = input(value?.value ?? '', 'text', 350);
  const read = () => address.value.trim() ? { kind: kind.value as NonNullable<RuleFields['project']>['kind'], value: address.value.trim() } : undefined;
  return { read, controls: [field(t('Project type', 'Projektart'), kind), field(t('Project (optional)', 'Projekt (optional)'), address)] };
}

// The rule's fields and their save, shared by the Edit sheet and Tell bleib's in-place form.
export function workingRuleForm(view: OwnerView, entry?: MemoryDetail) {
  const t = wording(view);
  const text = element('textarea', entry?.body ?? '');
  text.rows = 4;
  text.maxLength = 500;
  text.autofocus = true;
  const target = select((['all', 'coding', 'chat'] as const).map(value => [value, targetName(view, value)]), entry?.workingRule?.target ?? 'all');
  const project = projectFields(view, entry?.workingRule?.project);
  // Most rules are for everything you do, so the project fields wait behind one button until a rule needs them (journey
  // loop 4 P2-15); a rule that already has a project shows them.
  const onlyProject = button(t('Only for a Project…', 'Nur für ein Projekt …'), () => {
    toggle.hidden = true;
    for (const control of project.controls) control.hidden = false;
    project.controls[0]?.querySelector('select')?.focus();
  });
  onlyProject.classList.add('plain');
  const toggle = actions(onlyProject);
  toggle.classList.add('rule-project-toggle');
  const scoped = Boolean(entry?.workingRule?.project);
  toggle.hidden = scoped;
  for (const control of project.controls) control.hidden = !scoped;
  const output = alert();
  // Resolves to the saved rule's id, or nothing when it could not be saved (the reason shows in the form).
  async function save() {
    if (!text.value.trim()) { output.textContent = t('Write a rule first.', 'Schreib zuerst eine Regel.'); return undefined; }
    const result = await ownerCall({ action: 'working-rule-save', id: entry?.id, version: entry?.version, text: text.value,
      fields: { target: target.value as RuleFields['target'], project: project.read(), topic: entry?.workingRule?.topic } });
    return view.report(result, output) ? result.value as { id: string; version?: number } : undefined;
  }
  return { text, output, save, fields: [field(t('Rule', 'Regel'), text), field(t('Applies to', 'Gilt für'), target), toggle, ...project.controls] };
}

export function editWorkingRule(view: OwnerView, entry: MemoryDetail | undefined, updated: (id?: string) => void | Promise<void>,
  remove?: () => void) {
  const t = wording(view);
  dialog(view, entry ? t('Edit Working Rule', 'Arbeitsregel bearbeiten') : t('Add a Working Rule', 'Arbeitsregel hinzufügen'), shell => {
    const form = workingRuleForm(view, entry);
    const keep = button(view.copy.save, async () => {
      keep.disabled = true;
      try {
        const saved = await form.save();
        if (!saved) return;
        shell.close();
        await updated(saved.id);
      } finally { keep.disabled = false; }
    }, true);
    const cancel = button(view.copy.cancel, () => shell.close());
    // Delete lives at the bottom of Edit, as in Passwords, never in the read view (decision 3).
    const erase = remove ? button(view.copy.delete, () => { shell.close(); remove(); }) : undefined;
    erase?.classList.add('destructive');
    return { body: [...form.fields, ...(erase ? [actions(erase)] : []), form.output], primary: keep, cancel };
  });
}

export function workingRuleDetails(view: OwnerView, entry: MemoryDetail, updated: (id?: string) => void | Promise<void>) {
  const rule = entry.workingRule!;
  const t = wording(view);
  const output = alert();
  const enabled = input('', 'checkbox');
  enabled.checked = !rule.disabled;
  enabled.addEventListener('change', async event => {
    if (!event.isTrusted) return;
    enabled.disabled = true;
    const result = await ownerCall({ action: 'working-rule-enabled', id: entry.id, version: entry.version, enabled: enabled.checked });
    if (view.report(result, output)) await updated(entry.id);
    else enabled.checked = !enabled.checked;
    enabled.disabled = false;
  });
  const pack = rule.pack;
  const removeControl = pack ? button(t('Remove Pack…', 'Paket entfernen …'), () => removePack(view, entry, updated)) : undefined;
  removeControl?.classList.add('destructive');
  const library = formGroup(workingRuleTitle(view), [
    [textPair(t('Enabled', 'Aktiv')), switchField(t('Enabled', 'Aktiv'), enabled, false)],
    // A pack's rules are not edited one by one; the pack is named with who made it and is removed as a whole.
    ...(pack && removeControl ? [[textPair(pack.name, packLine(view, pack)), removeControl] as const] : []),
  ]);
  const use = formGroup(t('Where this rule applies', 'Wo diese Regel gilt'), [
    [textPair(t('Applies to', 'Gilt für')), element('span', targetName(view, rule.target), 'secondary')],
    [textPair(t('Project', 'Projekt')), element('span', rule.project?.value ?? t('All Projects', 'Alle Projekte'), 'secondary')],
  ]);
  if (rule.from) library.append(element('p', t('Only the app that sent this rule uses it. Edit it to use it everywhere.',
    'Nur die App, die diese Regel geschickt hat, nutzt sie. Bearbeite sie, um sie überall zu nutzen.'), 'secondary'));
  if (entry.workingConflict) library.append(element('p', t('Your personal rule takes precedence.', 'Deine persönliche Regel hat Vorrang.'), 'secondary'));
  if (entry.privateEntry) library.append(element('p', t('Private. bleib asks before sharing.', 'Privat. bleib fragt vor dem Teilen.'), 'secondary'));
  library.append(output);
  return [library, use];
}

type Pack = NonNullable<RuleMeta['pack']>;

// Who made a pack and whether bleib can confirm it, as Safari names an extension's developer before it is added.
function packLine(view: OwnerView, pack: Pack) {
  const t = wording(view);
  return [pack.signer ? t('Signed', 'Signiert') : t('Unsigned', 'Unsigniert'), pack.publisher, t('Version ', 'Version ') + pack.revision].join(' · ');
}

function packGroup(view: OwnerView, pack: Pack, rules: number) {
  const t = wording(view);
  const symbol = ownerIcon(pack.signer ? 'check_circle' : 'warning');
  symbol.dataset.state = pack.signer ? 'ok' : 'warn';
  symbol.classList.add('check-state');
  const rows = listRows();
  const item = element('li');
  item.append(rowContent(element('div'), symbol, textPair(pack.name, packLine(view, pack))));
  rows.append(item);
  const group = rowList('', rows);
  group.dataset.rulePack = pack.signer ? 'signed' : 'unsigned';
  group.append(groupFooter(pack.signer
    ? t(`${pack.publisher} signed this pack. It adds ${rules === 1 ? '1 rule' : rules + ' rules'}, and you can remove it any time.`,
      `${pack.publisher} hat dieses Paket signiert. Es fügt ${rules === 1 ? '1 Regel' : rules + ' Regeln'} hinzu, und du kannst es jederzeit entfernen.`)
    : t(`bleib can’t confirm who made this pack. Add it only if you trust ${pack.publisher}. You can remove it any time.`,
      `bleib kann nicht bestätigen, wer dieses Paket erstellt hat. Füge es nur hinzu, wenn du ${pack.publisher} vertraust. Du kannst es jederzeit entfernen.`)));
  return group;
}

// Remove Pack… takes out every rule the pack brought, in one step with an alert, and the tell's × brings them back.
export function removePack(view: OwnerView, entry: Pick<MemoryDetail, 'id' | 'version' | 'workingRule'>, update: (id?: string) => void | Promise<void>) {
  const pack = entry.workingRule?.pack;
  if (!pack) return;
  const t = wording(view);
  showAlert(view.stage, t(`Remove “${pack.name}”?`, `„${pack.name}“ entfernen?`), dialog => {
    const output = alert();
    const remove = button(t('Remove Pack', 'Paket entfernen'), async () => {
      const reply = await ownerCall({ action: 'remove-working-pack', id: entry.id, version: entry.version });
      if (!view.report(reply, output)) return;
      dialog.close();
      await update();
      const { tokens, count } = reply.value as { tokens: string[]; count: number };
      const summary = symbolPill(pack.name);
      pillRemove(summary, view.copy.undo + ': ' + pack.name, async () => {
        for (const token of tokens) if (!view.report(await ownerCall({ action: 'undo-delete', token }))) return;
        await update(entry.id);
        view.banner(view.copy.restored);
      });
      view.banner(t(count === 1 ? '1 rule removed.' : `${count} rules removed.`, count === 1 ? '1 Regel entfernt.' : `${count} Regeln entfernt.`), cardPills(summary));
    });
    remove.classList.add('destructive');
    return { message: t(`Every rule from ${pack.publisher} in this pack leaves your bleib.`, `Alle Regeln von ${pack.publisher} aus diesem Paket verlassen dein bleib.`),
      body: [output], cancel: button(view.copy.cancel, () => dialog.close()), actions: [remove] };
  });
}

// `from` is the connected app that staged the file; its rules start unticked and only reach that app.
export type WorkingImportReview = { name: string; token: string; rows: RuleRow[]; from?: string };

export const ruleImportSource = (view: OwnerView, plan: WorkingImportReview) =>
  plan.from ? wording(view)(`${plan.from} sent ${plan.name}`, `${plan.from} hat ${plan.name} geschickt`) : plan.name;

function ruleReview(view: OwnerView, plan: WorkingImportReview, host: HTMLElement, footer: HTMLElement, shell: HTMLDialogElement, changed: () => void) {
  const t = wording(view);
  const selected = new Set<number>();
  const list = listRows();
  list.classList.add('text-rows');
  const output = alert();
  const keep = doneAction(view, plan.from ? t(`Add to ${plan.from}`, `Zu ${plan.from} hinzufügen`) : t('Save to bleib', 'In bleib speichern'), view.copy.saved, async () =>
    ownerCall({ action: 'working-rules-import', token: plan.token, selected: [...selected] }), output, result => {
    const { count, id, canUndo } = result.value as { count: number; id: string; canUndo: boolean };
    changed();
    const summary = symbolPill(t(count === 1 ? '1 working rule' : `${count} working rules`, count === 1 ? '1 Arbeitsregel' : `${count} Arbeitsregeln`));
    if (canUndo) pillRemove(summary, view.copy.undoImport, async () => {
      if (!view.report(await ownerCall({ action: 'undo-import', id }), output)) return;
      host.replaceChildren(notification(view.copy.importUndone), output);
      changed();
    });
    const card = notification(view.copy.saved, cardPills(summary));
    card.tabIndex = -1;
    host.replaceChildren(card, output);
    footer.replaceChildren(button(t('Done', 'Fertig'), () => shell.close(), true));
    card.focus();
  });
  for (const [index, rule] of plan.rows.entries()) {
    const check = input('', 'checkbox');
    check.disabled = rule.flag === 'secret' || rule.flag === 'project';
    check.checked = !rule.flag && !plan.from;
    if (check.checked) selected.add(index);
    const label = rule.flag === 'secret' ? t('Secret left out', 'Geheimnis ausgelassen') : rule.text;
    const qualifier = rule.flag === 'reference' ? t('Check this path or address', 'Pfad oder Adresse prüfen')
      : rule.flag === 'project' ? t('Choose a project for this command', 'Wähle ein Projekt für diesen Befehl') : '';
    const details = [rule.meta.project?.value, qualifier].filter(Boolean).join(' · ');
    check.addEventListener('change', () => {
      if (check.checked) selected.add(index);
      else selected.delete(index);
      keep.disabled = !selected.size;
    });
    const copy = element('div', '', 'cell-copy');
    copy.append(check.disabled ? textPair(label) : field(label, check, 'checkbox'));
    if (details) copy.append(element('p', details, 'secondary'));
    const item = element('li');
    item.append(rowContent(element('div', '', 'import-review-row'), null, copy,
      rule.flag !== 'secret' ? symbolPill(targetName(view, rule.meta.target)) : undefined));
    list.append(item);
  }
  keep.disabled = !selected.size;
  const intro = plan.from ? [element('p', t(`Tick the rules you want ${plan.from} to follow. Only ${plan.from} gets them.`,
    `Wähle die Regeln, denen ${plan.from} folgen soll. Nur ${plan.from} bekommt sie.`), 'secondary')] : [];
  const pack = plan.rows.find(row => row.meta.pack)?.meta.pack;
  const provenance = pack ? [packGroup(view, pack, plan.rows.filter(row => row.flag !== 'secret').length)] : [];
  host.replaceChildren(...intro, ...provenance, rowList(workingRuleTitle(view), list), output);
  const cancel = button(view.copy.cancel, () => shell.close());
  cancel.classList.add('plain');
  footer.replaceChildren(cancel, keep);
}

export function importWorkingRulesView(view: OwnerView, supplied?: File | WorkingImportReview, changed = () => { void view.reload(); }) {
  const t = wording(view);
  const title = supplied && !(supplied instanceof File) && supplied.from ? ruleImportSource(view, supplied) : t('Import Working Rules', 'Arbeitsregeln importieren');
  dialog(view, title, shell => {
    const host = element('div', '', 'stack');
    const footer = element('div');
    shell.addEventListener('close', () => { if (changedAfterReview) changed(); }, { once: true });
    let changedAfterReview = false;
    const review = (plan: WorkingImportReview) => ruleReview(view, plan, host, footer, shell, () => { changedAfterReview = true; });
    if (supplied && !(supplied instanceof File)) {
      review(supplied);
    } else {
      const output = alert();
      // A new choice clears the last file's error (journey C P1-16).
      const file = filePicker(t('Choose Rules File…', 'Regeldatei auswählen …'), '.md,.mdc,.cursorrules,.json,.zip', () => { output.textContent = ''; },
        t('You can also drop a rules file, SKILL.md or skill zip here.', 'Du kannst auch eine Regeldatei, SKILL.md oder Skill-ZIP hierher ziehen.'));
      const project = projectFields(view);
      const inspect = button(t('Review Rules', 'Regeln prüfen'), async () => {
        const chosen = file.file ?? supplied;
        // A skill zip is checked by its own reader, which enforces the zip's limits.
        const zip = chosen && isSkillZip(chosen.name);
        if (!chosen || !zip && (!isRuleFile(chosen.name) || chosen.size > ruleFileLimit)) {
          output.textContent = chosen && isRuleFile(chosen.name) ? t('Choose a smaller rules file.', 'Wähle eine kleinere Regeldatei.')
            : t('Choose a supported rules file up to 24 KiB, or a skill zip.', 'Wähle eine passende Regeldatei bis 24 KiB oder eine Skill-ZIP.');
          return;
        }
        inspect.disabled = true;
        try {
          const skills = zip ? await skillZipRules(chosen, view.language) : undefined;
          if (skills && 'error' in skills) { output.textContent = skills.error; return; }
          const result = await ownerCall({ action: 'working-rules-preview', name: skills ? 'SKILL.md' : chosen.name,
            text: skills ? skills.text : await chosen.text(), project: project.read() });
          if (!shell.open || !view.report(result, output)) return;
          review(result.value as WorkingImportReview);
          if (skills?.left.length) host.prepend(element('p', skillsLeftOut(skills.left, view.language), 'secondary'));
        } catch { setLines(output, t('This file could not be read.', 'Diese Datei ließ sich nicht lesen.')); }
        finally { inspect.disabled = false; }
      }, true);
      if (supplied) host.append(element('p', supplied.name));
      host.append(file.root, ...project.controls, output);
      const cancel = button(view.copy.cancel, () => shell.close());
      cancel.classList.add('plain');
      footer.append(cancel, inspect);
    }
    return { body: [host], footer };
  }, view.copy.cancel);
}
