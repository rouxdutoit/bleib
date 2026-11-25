import { actions, button, element } from './elements';
import { memoryGuide } from './memory-guide';
import { alert, dialog, doneAction, field, input, select, type OwnerView } from './owner-controls';
import { desktop, ownerCall, ownerMessage } from './owner-transport';
import { providerExport } from './provider-export';
import { providers, sites, type Site } from './providers';

const exports = {
  // https://help.openai.com/en/articles/7260999-exporting-your-chatgpt-history-and-data
  chatgpt: { url: 'https://chatgpt.com/#settings/DataControls', instructions: [
    ['Open Settings, go to Data Controls and choose Export Data.', 'Öffne die Einstellungen, gehe zu „Datenkontrollen“ und wähle „Daten exportieren“.'],
    ['Confirm and download the ZIP from the email.', 'Bestätige den Export und lade die ZIP-Datei aus der E-Mail herunter.'],
  ] },
  // https://support.claude.com/en/articles/9450526-export-your-claude-data
  claude: { url: 'https://claude.ai/settings/privacy', instructions: [
    ['In Settings under Privacy, choose Export data.', 'Wähle in den Einstellungen unter „Datenschutz“ die Option „Daten exportieren“.'],
    ['Open the email and download the ZIP while signed in to Claude.', 'Öffne die E-Mail und lade die ZIP-Datei herunter, während du bei Claude angemeldet bist.'],
  ] },
  // https://support.google.com/gemini/answer/16920332
  gemini: { url: 'https://takeout.google.com/', instructions: [
    ['Deselect all products. Select My Activity, then choose only Gemini Apps under All activity data included.', 'Hebe die Auswahl für alle Produkte auf. Wähle „Meine Aktivitäten“ und unter „Alle Aktivitätsdaten eingeschlossen“ nur „Gemini-Apps“.'],
    ['Choose Next step, select ZIP and create the export. Download it when Google emails you.', 'Wähle „Nächster Schritt“ und dann ZIP. Erstelle den Export und lade ihn herunter, sobald die E-Mail von Google da ist.'],
  ] },
} as const;

export function exportImportButton(view: OwnerView) {
  return button(view.copy.importExport, () => importDialog(view));
}

function exportSteps(site: Site, view: OwnerView) {
  const { instructions, url } = exports[site];
  const steps = element('ol', '', 'memory-steps');
  steps.append(...instructions.map(step => element('li', step[view.language === 'de' ? 1 : 0])));
  const title = view.copy.openExport(providers[site].name);
  const link = element('a', title, 'action');
  link.href = url;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  return [steps, desktop ? button(title, async () => { await ownerMessage({ action: 'export-settings', site }); }) : link];
}

function importDialog(view: OwnerView) {
  const { copy } = view;
  dialog(view, copy.importExport, shell => {
    const provider = select(sites.map(site => [site, providers[site].name]), 'chatgpt');
    const instructions = element('div', '', 'stack');
    const site = () => provider.value as Site;
    const file = input('', 'file');
    file.accept = '.zip,.json,.html';
    const output = alert();
    const finish = element('div', '', 'stack');
    const refresh = () => {
      instructions.replaceChildren(...exportSteps(site(), view));
      file.value = '';
      output.textContent = '';
    };
    provider.addEventListener('change', refresh);
    refresh();
    const importFile = doneAction(view, copy.reviewFile, copy.fileReviewed, async () => {
      const chosen = file.files?.[0];
      if (!chosen) {
        output.textContent = copy.chooseExport;
        return { state: 'cancelled' };
      }
      provider.disabled = file.disabled = true;
      try {
        const entries = await providerExport(site(), chosen);
        if (!shell.open || !shell.isConnected) return { state: 'cancelled' };
        if (!entries.length) {
          output.textContent = copy.emptyExport;
          return { state: 'cancelled' };
        }
        return await ownerCall({ action: 'import-provider-export', provider: providers[site()].name, entries });
      } catch {
        output.textContent = copy.invalidExport;
        return { state: 'cancelled' };
      } finally {
        provider.disabled = file.disabled = false;
      }
    }, output, reply => {
      provider.disabled = file.disabled = true;
      file.value = '';
      finish.append(element('p', copy.exportReady((reply.value as { count: number }).count)),
        memoryGuide(site(), 'unknown', true, view.language, desktop
          ? async () => { view.report(await ownerMessage({ action: 'memory-settings', site: site() })); } : undefined), actions(button(copy.review, () => shell.close(), true)));
      shell.addEventListener('close', () => void view.reload(), { once: true });
    });
    return [field(copy.from, provider), instructions, element('p', copy.exportLocal), field(copy.exportFile, file),
      actions(importFile), output, finish];
  });
}
