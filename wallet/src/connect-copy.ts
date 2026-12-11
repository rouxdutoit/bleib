import { codexDisclosure, type ConnectChange } from './client-connect.js';
import { appPlace, connectSheet, extensionPlaces, type Language } from './extension-places.js';
import { mcpClients, type McpBrowser, type McpClient } from './mcp-protocol.js';

// What Codex pre-approval means, word for word as in each pilot guide.
export const codexDisclosures: Record<Language, string> = {
  en: codexDisclosure,
  de: 'Codex fragt nicht nach, bevor es bleib verwendet. bleib fragt dich, bevor Codex etwas sieht, außer du hast für Codex ' +
    '„Immer hinzufügen“ gewählt. Bei privaten Angaben wie Gesundheit oder Geld fragt bleib jedes Mal.',
};

function opening(language: Language, app: string, change: ConnectChange, replacedKey: boolean) {
  const sheet = connectSheet(language, app);
  // After --rotate-key the app uses the new code at once, and bleib takes a new code for a paired app only after
  // the app is disconnected there.
  const row = appPlace(language, app);
  const button = extensionPlaces[language].disconnect;
  if (language === 'de') {
    const updated = change.status === 'updated' ? `bleib wurde in ${app} aktualisiert (${change.file}). ` : '';
    if (replacedKey) {
      return updated + `${app} verwendet jetzt diesen neuen Code. Bis du ihn einfügst, akzeptiert bleib noch den alten Code. ` +
        `Öffne in bleib ${row}, wähle ${button}, verbinde ${app} dann erneut und füge diesen Code ein:`;
    }
    return change.status === 'updated'
      ? updated + `Falls ${app} in bleib noch nicht verbunden ist, öffne in bleib ${sheet} und füge diesen Verbindungscode ein:`
      : `${app} ist für bleib bereit. Öffne zum Abschluss in bleib ${sheet} und füge diesen Verbindungscode ein:`;
  }
  const updated = change.status === 'updated' ? `Updated bleib in ${app} (${change.file}). ` : '';
  if (replacedKey) {
    return updated + `${app} now uses this new code. Until you paste it, bleib still accepts the old code. ` +
      `In bleib, open ${row}, choose ${button}, then connect it again and paste this code:`;
  }
  return change.status === 'updated'
    ? updated + `If ${app} isn’t connected in bleib yet, open bleib → ${sheet}, and paste this connection code:`
    : `${app} is ready for bleib. To finish, open bleib → ${sheet}, and paste this connection code:`;
}

// A repeat connect with nothing new: the code stays off the screen unless the person asks for it.
// hookAdded: --learn-rules set up the prompt hook in this run.
export function alreadyConnected(language: Language, client: McpClient, hookAdded = false) {
  const app = mcpClients[client];
  return language === 'de'
    ? `${app} ist bereits mit bleib verbunden${hookAdded ? ', und der Prompt-Hook ist jetzt eingerichtet' : ''}. ` +
      'Um den Verbindungscode noch einmal zu sehen, ergänze --show-code.\n'
    : `${app} is already connected to bleib${hookAdded ? ', and its prompt hook is now set up' : ''}. ` +
      'To see its connection code again, add --show-code.\n';
}

// The words around the connection code, for standard error; the code goes alone to standard output.
// replacedKey: --rotate-key replaced the code bleib may already use for this app.
export function connectInstructions(language: Language, client: McpClient, change: ConnectChange, replacedKey = false) {
  const app = mcpClients[client];
  const closing = language === 'de' ? `Starte danach ${app} neu. Behalte den Code für dich.` : `Then restart ${app}. Keep the code private.`;
  const codex = client === 'codex' ? '\n' + codexDisclosures[language] + '\n' : '';
  return { before: opening(language, app, change, replacedKey) + '\n\n', after: '\n' + closing + '\n' + codex };
}

// What disconnect took out of the app, or where it looked and how to find the entry connect made.
export function disconnectMessage(language: Language, client: McpClient,
  result: { file: string; entry: boolean; hook: boolean; hookFile?: string; rules?: string[]; skill?: boolean },
  browser: McpBrowser = 'chrome') {
  const app = mcpClients[client];
  const place = appPlace(language, app);
  const de = language === 'de';
  const rules = result.rules ?? [];
  if (result.entry || result.hook || rules.length || result.skill) {
    const and = de ? ' und ' : ' and ';
    const list = (items: string[]) => items.length < 2 ? items.join('') : items.slice(0, -1).join(', ') + and + items[items.length - 1];
    const parts = list([
      ...(result.entry ? [result.file] : []),
      ...(result.hook ? [(de ? 'der Prompt-Hook' : 'its prompt hook') + (result.entry ? '' : ' in ' + (result.hookFile ?? result.file))] : []),
      ...(rules.length ? [(de ? 'die Regeln in ' : 'its rules in ') + rules.join(and)] : []),
      ...(result.skill ? [de ? 'der Skill bleib-rules' : 'the bleib-rules skill'] : []),
    ]);
    const button = extensionPlaces[language].disconnect;
    return de
      ? `bleib wurde aus ${app} entfernt (${parts}). Damit ${app} auch nicht mehr auf deine Erinnerungen zugreifen kann, ` +
        `öffne in bleib ${place} und wähle ${button}.`
      : `Removed bleib from ${app} (${parts}). To stop its access to your memories too, open bleib → ${place} and choose ${button}.`;
  }
  // Connect reads a folder variable only for Claude Code and Codex.
  const variable = client === 'claude-code' ? 'CLAUDE_CONFIG_DIR' : client === 'codex' ? 'CODEX_HOME' : undefined;
  if (browser === 'edge') {
    if (de) {
      return `${app} hat keinen bleib-Eintrag für Edge in ${result.file}. ` + (variable
        ? `Falls du ohne --browser edge oder mit einem anderen ${variable} verbunden hast, führe den Befehl genauso aus.`
        : 'Falls du ohne --browser edge verbunden hast, lass es hier weg.');
    }
    return `${app} has no bleib entry for Edge in ${result.file}. ` + (variable
      ? `If you connected without --browser edge or with another ${variable}, run this the same way.`
      : 'If you connected without --browser edge, leave it out here.');
  }
  if (de) {
    return `${app} hat keinen bleib-Eintrag in ${result.file}. ` + (variable
      ? `Falls du mit --browser edge oder einem anderen ${variable} verbunden hast, gib hier dasselbe an.`
      : 'Falls du mit --browser edge verbunden hast, gib das hier auch an.');
  }
  return `${app} has no bleib entry in ${result.file}. ` + (variable
    ? `If you connected with --browser edge or another ${variable}, add the same option here.`
    : 'If you connected with --browser edge, add the same option here.');
}

// What uninstall took off this computer, and the step only bleib itself can take.
export function uninstallMessage(language: Language, result: {
  removed: string[]; registry: boolean; leftovers?: { reason: 'missing' | 'broken'; server: string; file: string; hookFile?: string }[];
}) {
  const de = language === 'de';
  // What bleib couldn't take out of Codex without a working Codex, with where it is.
  const leftovers = (result.leftovers ?? []).map(({ reason, server, file, hookFile }) => {
    if (de) {
      const why = reason === 'missing' ? 'Codex CLI ist nicht installiert' : 'Codex kann seine Einstellungen nicht laden';
      return ` ${why}, deshalb steht der Eintrag „${server}“ noch in ${file}${hookFile ? ` und der Prompt-Hook in ${hookFile}` : ''}. ` +
        `Entferne ${hookFile ? 'beides' : 'ihn'} dort selbst.`;
    }
    const why = reason === 'missing' ? 'Codex CLI isn’t installed' : 'Codex can’t load its settings';
    return ` ${why}, so bleib left its “${server}” entry in ${file}${hookFile ? ` and its prompt hook in ${hookFile}` : ''}. ` +
      `Remove ${hookFile ? 'them' : 'it'} there yourself.`;
  }).join('');
  const place = [extensionPlaces[language].settings, extensionPlaces[language].ais].join(' → ');
  const done = result.removed.length
    ? (de ? `bleib wurde von diesem Computer entfernt (${result.removed.join(', ')}).` : `Removed bleib from this computer (${result.removed.join(', ')}).`)
    : (de ? 'bleib ist auf diesem Computer nicht mehr eingerichtet.' : 'bleib isn’t set up on this computer anymore.');
  const registry = !result.registry ? '' : de
    ? ' Die Browser-Einträge in der Windows-Registrierung entfernt bleib uninstall noch nicht. Lösche dafür dev.bleib.mcp unter ' +
      'HKCU\\Software\\…\\NativeMessagingHosts.'
    : ' bleib uninstall doesn’t remove the browser entries in the Windows registry yet. Delete dev.bleib.mcp under ' +
      'HKCU\\Software\\…\\NativeMessagingHosts yourself.';
  const closing = de ? ` Entferne die Apps auch in bleib unter ${place}.` : ` Also remove the apps in bleib → ${place}.`;
  return done + leftovers + registry + closing + '\n';
}
