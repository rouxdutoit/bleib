import { codexDisclosure, type ConnectChange } from './client-connect.js';
import { connectSheet, type Language } from './extension-places.js';
import { mcpClients, type McpClient } from './mcp-protocol.js';

// What Codex pre-approval means, word for word as in each pilot guide.
export const codexDisclosures: Record<Language, string> = {
  en: codexDisclosure,
  de: 'Codex fragt nicht nach, bevor es bleib verwendet. bleib fragt dich, bevor Codex etwas sieht, außer du hast für Codex ' +
    '„Immer hinzufügen“ gewählt. Bei privaten Angaben wie Gesundheit oder Geld fragt bleib jedes Mal.',
};

function opening(language: Language, app: string, change: ConnectChange) {
  const sheet = connectSheet(language, app);
  if (language === 'de') {
    return change.status === 'updated'
      ? `bleib wurde in ${app} aktualisiert (${change.file}). Falls ${app} in bleib noch nicht verbunden ist, öffne ${sheet} und füge diesen Verbindungscode ein:`
      : `${app} ist für bleib bereit. Öffne zum Abschluss in bleib ${sheet} und füge diesen Verbindungscode ein:`;
  }
  return change.status === 'updated'
    ? `Updated bleib in ${app} (${change.file}). If ${app} isn’t connected in bleib yet, open bleib → ${sheet}, and paste this connection code:`
    : `${app} is ready for bleib. To finish, open bleib → ${sheet}, and paste this connection code:`;
}

// The words around the connection code, for standard error; the code goes alone to standard output.
export function connectInstructions(language: Language, client: McpClient, change: ConnectChange) {
  const app = mcpClients[client];
  const closing = language === 'de' ? `Starte danach ${app} neu. Behalte den Code für dich.` : `Then restart ${app}. Keep the code private.`;
  const codex = client === 'codex' ? '\n' + codexDisclosures[language] + '\n' : '';
  return { before: opening(language, app, change) + '\n\n', after: '\n' + closing + '\n' + codex };
}
