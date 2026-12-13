import { recordImported } from './tip-catalog';
import type { ImportSummary } from '../../wallet/src/provider-import';
import type { Kind } from '../../wallet/src/domain';
import { actions, button, element, link, quietButton, setLines } from './ui/elements';
import { memoryGuide } from './memory-guide';
import { dialog, doneAction, kindPill, paginate, type OwnerView } from './owner-controls';
import { alert, field, section, select, symbolPill } from './ui/forms';
import { cardPills, pillRemove } from './ui/bleib-card';
import { disclosure, notification } from './ui/layout';
import { menuButton } from './ui/menu';
import { desktop, ownerCall, ownerMessage } from './owner-transport';
import { filePicker } from './ui/file-picker';
import { providerExport } from './provider-export';
import { providers, sites, type Site } from './providers';

import { exportGuides } from './export-guide-data';
import { libraryChanged, showGuidedReview } from './guided-import-view';
import { showReveal } from './import-reveal';
import { keepMemoryOn, switchOffMemory } from './import-reveal-copy';
import { memoryCategory } from '../../wallet/src/memory-assistance';
import { importLimit, parseImportFile, replyImportMetadata } from '../../wallet/src/provider-reply';

function exportSteps(site: Site, view: OwnerView) {
  const { instructions, url } = exportGuides[site];
  const steps = element('ol', '', 'memory-steps');
  steps.append(...instructions.map(step => element('li', step[view.language === 'de' ? 1 : 0])));
  const title = view.copy.openExport(providers[site].name);
  return [steps, desktop ? button(title, async () => { await ownerMessage({ action: 'export-settings', site }); }) : link(title, url, true)];
}

// The reveal's footer outside the tour: Leave {AI}'s Memory On closes the sheet, and the one primary opens that AI's Memory settings,
// where bleib's memory guide waits (in the desktop app, through the app).
function revealFooter(view: OwnerView, shell: HTMLDialogElement, site: Site): [HTMLButtonElement, HTMLElement] {
  const notNow = button(keepMemoryOn(view.language, providers[site].name), () => shell.close());
  notNow.classList.add('plain');
  const label = switchOffMemory(view.language, providers[site].name);
  // One tap: bleib switches that AI's memory off itself on its settings page and confirms it there (founder).
  const switchOff = desktop
    ? button(label, async () => { view.report(await ownerMessage({ action: 'memory-settings', site })); }, true)
    : button(label, async () => {
      const result = await ownerMessage({ action: 'memory-switch-off', site });
      if (result.state !== 'opened') view.report(result);
    }, true);
  switchOff.classList.add('primary');
  return [notNow, switchOff];
}

export function importDialog(view: OwnerView, selected: Site = 'chatgpt', guided = false, downloaded = false) {
  const { copy } = view;
  dialog(view, copy.importExport, shell => {
    const provider = select(sites.map(site => [site, providers[site].name]), selected);
    const instructions = element('div', '', 'stack');
    const site = () => provider.value as Site;
    const output = alert();
    const file = filePicker(copy.exportFile, '.zip,.json,.html', () => {
      output.textContent = '';
      if (downloaded && file.file) void processFile().then(async reply => {
        if (view.report(reply, output)) await revealFile(reply);
      });
    }, guided
      ? view.language === 'de' ? 'Du kannst die Datei auch hierher ziehen.' : 'You can also drop the file here.'
      : undefined);
    const finish = element('div', '', 'stack');
    // Once the file is in, the footer keeps one Done, as a finished sheet does (blueprint 15).
    const finished = () => shell.querySelector('.sheet-actions')?.replaceChildren(button(view.language === 'de' ? 'Fertig' : 'Done', () => shell.close(), true));
    const refresh = () => {
      const steps = exportSteps(site(), view);
      instructions.replaceChildren(...(guided ? steps.slice(0, 1) : steps));
      if (guided) instructions.append(button(view.language === 'de' ? 'Export-Einstellungen öffnen' : 'Open Export Settings',
        async () => {
          const result = await ownerMessage({ action: 'tour-official', site: site(), language: view.language });
          if (result.state === 'opened') {
            setLines(output, view.language === 'de' ? 'Der Downloadlink kommt per E-Mail.' : 'The download link arrives by email.');
            output.setAttribute('role', 'status');
          } else view.report(result, output);
        }));
      file.clear();
      output.textContent = '';
    };
    provider.addEventListener('change', refresh);
    refresh();
    const processFile = async () => {
      const chosen = file.file;
      if (!chosen) {
        setLines(output, copy.chooseExport);
        return { state: 'cancelled' };
      }
      provider.disabled = file.choose.disabled = true;
      try {
        if (/\.json$/iu.test(chosen.name) && chosen.size <= importLimit) {
          const text = await chosen.text();
          if (/["]format["]\s*:\s*["]bleib-import["]/u.test(text)) {
            const parsed = parseImportFile(text);
            if (!parsed.facts.length) {
              setLines(output, copy.emptyExport);
              return { state: 'cancelled' };
            }
            if (!shell.open || !shell.isConnected) return { state: 'cancelled' };
            form.hidden = true;
            file.clear();
            // One footer: Cancel and the one default, which names what it saves; Done replaces both once it is saved.
            const footer = shell.querySelector('.sheet-actions');
            const cancel = footer?.firstElementChild;
            await showGuidedReview(view, finish, providers[parsed.site].name, parsed.facts.map(item => item.content), {
              groups: parsed.facts.map(item => item.group), unread: parsed.unread,
              metadata: replyImportMetadata(parsed.facts),
              primary: control => footer?.replaceChildren(...(cancel ? [cancel] : []), control),
              saved(_summary, _contents, done) {
                if (guided) void ownerMessage({ action: 'tour-export-dismiss', site: parsed.site });
                shell.addEventListener('close', () => void view.reload(), { once: true });
                if (!done.items.length) { finished(); return; }
                showReveal(view, shell, { name: providers[parsed.site].name, site: parsed.site, items: done.items, undo: done.undo,
                  unread: done.unread, complete: done.complete, footer: revealFooter(view, shell, parsed.site) });
              },
            });
            return { state: 'cancelled' };
          }
        }
        const entries = await providerExport(site(), chosen);
        if (!shell.open || !shell.isConnected) return { state: 'cancelled' };
        if (!entries.length) {
          setLines(output, copy.emptyExport);
          return { state: 'cancelled' };
        }
        return await ownerCall({ action: 'import-provider-export', provider: providers[site()].name, entries });
      } catch {
        setLines(output, copy.invalidExport);
        return { state: 'cancelled' };
      } finally {
        provider.disabled = file.choose.disabled = false;
      }
    };
    const revealFile = async (reply: Awaited<ReturnType<typeof processFile>>) => {
      if (guided) await ownerMessage({ action: 'tour-export-dismiss', site: site() });
      void recordImported(providers[site()].name);
      libraryChanged();
      file.clear();
      const summary = reply.value as ImportSummary & { canUndo: boolean; added?: { content: string; kind: Kind }[] };
      const chosen = site();
      const review = element('div', '', 'stack');
      form.hidden = true;
      shell.addEventListener('close', () => void view.reload(), { once: true });
      if (summary.added?.length) {
        // Every import from an AI ends in the same reveal; private memories from the export wait below the list.
        const items = summary.added.map(({ content, kind }) => ({ content, group: 'memories' as const,
          category: memoryCategory({ title: content, kind }), sensitive: false }));
        showReveal(view, shell, { name: providers[chosen].name, site: chosen, items, after: summary.sensitive ? [review] : [],
          footer: revealFooter(view, shell, chosen), undo: !summary.canUndo ? undefined : async (report, back) => {
            if (!view.report(await ownerCall({ action: 'undo-import', id: summary.id }), report)) return;
            libraryChanged();
            back();
            undone();
          } });
        if (summary.sensitive) await importReview(view, summary.id, review);
        return;
      }
      // Nothing everyday came in: the summary says what was found and what waits, with the memory guide below.
      const confirmation = element('div');
      const de = view.language === 'de';
      const count = summary.kept;
      const label = de ? `${count} ${count === 1 ? 'Erinnerung' : 'Erinnerungen'}` : `${count} ${count === 1 ? 'memory' : 'memories'}`;
      const detail = count ? symbolPill(label) : undefined;
      const notice = notification(copy.exportSummary(providers[chosen].name, summary), ...(summary.canUndo && detail ? [cardPills(detail)] : []));
      notice.classList.add('import-summary');
      notice.tabIndex = -1;
      const undo = async () => {
        if (!view.report(await ownerCall({ action: 'undo-import', id: summary.id }), output)) return;
        libraryChanged();
        review.replaceChildren();
        undone();
      };
      if (summary.canUndo && detail) pillRemove(detail, copy.undoImport, undo);
      else if (summary.canUndo) notice.append(actions(quietButton(copy.undoImportButton, undo)));
      confirmation.append(notice);
      finished();
      const [, switchOff] = revealFooter(view, shell, chosen);
      shell.querySelector('.sheet-actions button')?.classList.replace('primary', 'plain');
      shell.querySelector('.sheet-actions')?.append(switchOff);
      const guide = memoryGuide(chosen, 'unknown', true, view.language, undefined, undefined, true);
      guide.classList.add('import-summary');
      finish.append(confirmation, review, guide);
      notice.focus();
      if (summary.sensitive) await importReview(view, summary.id, review);
    };
    const importFile = downloaded ? undefined : doneAction(view, copy.reviewFile, copy.fileReviewed, processFile, output, revealFile);
    // Undoing the import leaves the sheet finished, saying so.
    const undone = () => {
      const notice = notification(copy.importUndone);
      notice.tabIndex = -1;
      finish.replaceChildren(notice);
      finished();
      notice.focus();
    };
    const form = element('div', '', 'stack');
    if (!downloaded) form.append(field(copy.from, provider), instructions);
    else form.append(element('p', view.language === 'de' ? `Wähle den Export von ${providers[selected].name}, um Erinnerungen zu importieren.`
      : `Choose your ${providers[selected].name} export to import memories.`));
    form.append(element('p', copy.exportLocal), file.root);
    return { body: [form, output, finish], primary: importFile };
  }, copy.cancel);
}

type ReviewDetail = { id: string; content: string; kind: Kind; exportSource?: 'memory' | 'chat' };
type PendingImport = { id: string; provider: string; count: number };

async function importReview(view: OwnerView, id: string, root: HTMLElement) {
  const { copy } = view;
  const list = element('ul', '', 'import-private');
  list.setAttribute('role', 'list');
  const more = element('div');
  const output = alert();
  const status = element('div');
  const de = view.language === 'de';
  const discard = button(copy.removeAll, async () => {
    if (!view.report(await ownerCall({ action: 'decide-import', id, choice: 'remove' }), output)) return;
    list.replaceChildren();
    more.replaceChildren();
    controls.hidden = true;
    status.replaceChildren(notification(copy.discarded));
  });
  discard.classList.add('plain');
  const controls = actions(discard);
  const body = element('div', '', 'stack');
  body.append(controls, list, more, output, status);
  const intro = disclosure(copy.sensitiveImport, body);
  intro.classList.add('import-sensitive');
  const title = intro.querySelector('summary')!;
  root.append(intro);
  let removed = 0;
  await paginate<ReviewDetail>(view, more, offset => {
    const next = Math.max(0, offset - removed);
    removed = 0;
    return { action: 'import-review', id, offset: next };
  }, entries => {
    for (const entry of entries) {
      const row = element('li');
      const detail = element('p', entry.content);
      detail.dir = 'auto';
      async function decide(choice: 'keep' | 'remove') {
        if (!view.report(await ownerCall({ action: 'decide-import', id, item: entry.id, choice }), output)) return;
        const next = row.nextElementSibling?.querySelector('button') ?? row.previousElementSibling?.querySelector('button');
        row.remove();
        removed++;
        (next ?? title).focus();
        if (!list.childElementCount && !more.childElementCount) controls.hidden = true;
        status.replaceChildren(notification(choice === 'keep'
          ? de ? 'Privat gespeichert' : 'Saved privately'
          : copy.discarded));
      }
      const save = button(de ? 'Privat speichern' : 'Save Privately', () => decide('keep'), true);
      const menu = menuButton(de ? 'Mehr' : 'More', [
        { label: copy.removeImportDetail(entry.content.slice(0, 100)), run: () => decide('remove') },
      ], de ? 'Mehr Optionen' : 'More options', 'form');
      const commands = actions(menu.root, save);
      commands.classList.add('import-review-commands');
      row.append(kindPill(view, entry.kind), detail, commands);
      if (entry.exportSource) row.append(element('span', copy.exportSource(entry.exportSource), 'secondary'));
      list.append(row);
    }
  });
}

export async function pendingImportReviews(view: OwnerView, target = view.stage) {
  const result = await ownerCall({ action: 'pending-imports' });
  if (!view.report(result)) return 0;
  const batches = result.value as PendingImport[];
  for (const batch of batches) {
    const label = view.copy.pendingImport(batch.provider, batch.count);
    const open = button(view.copy.review, () => { dialog(view, label, shell => {
      const root = element('div');
      void importReview(view, batch.id, root);
      shell.addEventListener('close', () => void view.reload(), { once: true });
      return [root];
    }, view.copy.close); });
    target.append(section(label, actions(open)));
  }
  return batches.length;
}
