import { INSTALL } from '../config/install';
import { LAUNCH } from '../config/launch';
import type { DocPage, Section } from './pages';
import { routes, type Lang } from './strings';

export const postQuantum = {
  en: {
    short: 'Encrypted on your device, post-quantum. Only your key opens it.',
    storage: 'bleib seals each memory, your receipts and your backups in your browser with age, using post-quantum hybrid keys (ML-KEM-768 together with X25519). They are designed to stay sealed even if someone copies them today and a quantum computer arrives later.',
    why: 'bleib uses both on purpose: if either one is ever broken, the other still protects you.',
    connections: 'Connections to bleib.dev and the hosted wallet also use post-quantum key exchange (X25519MLKEM768).',
  },
  de: {
    short: 'Auf deinem Gerät verschlüsselt, mit Post-Quanten-Schlüsseln. Nur dein Schlüssel öffnet es.',
    storage: 'bleib versiegelt jede Erinnerung, deine Belege und deine Sicherungen in deinem Browser mit age und Post-Quanten-Hybridschlüsseln (ML-KEM-768 zusammen mit X25519). Sie sind so gebaut, dass sie verschlossen bleiben, auch wenn jemand sie heute kopiert und später ein Quantencomputer kommt.',
    why: 'bleib nutzt bewusst beide: Wird eines davon je gebrochen, schützt dich das andere weiter.',
    connections: 'Auch die Verbindungen zu bleib.dev und zum gehosteten Wallet nutzen einen Post-Quanten-Schlüsselaustausch (X25519MLKEM768).',
  },
};

export const syncFeature: Record<Lang, string> = {
  en: `[Turn on sync](${routes.sync.en}) to take your memory to your other computers.`,
  de: `Mit der [Synchronisierung](${routes.sync.de}) nimmst du dein Gedächtnis auf deine anderen Computer mit.`,
};

const sync: Record<Lang, DocPage> = {
  en: {
    title: 'Sync your memory',
    description: 'Keep your bleib memory up to date across Chrome, Edge and Firefox with optional encrypted sync.',
    intro: [`Use the same memory in bleib on your computers. Sync is optional and encrypted.${LAUNCH.free ? ' It’s free.' : ''}`],
    sections: [
      {
        h: 'Turn on sync',
        blocks: [{ p: 'Open Settings in the bleib extension and turn on sync. You’ll create a bleib account with a passkey.' }],
      },
      {
        h: 'Add a device',
        blocks: [{ p: 'In the extension on your new device, choose “Link a Device”. It shows a code or QR code. Approve the link on an unlocked device that already has your bleib, and make sure both screens show the same check.' }],
      },
      {
        h: 'What syncs',
        blocks: [
          { list: ['Your memories and their history, except memories marked Private', 'Deletions', 'Privacy labels, with the stricter label taking precedence', 'Receipts for shared memories'] },
          ...(LAUNCH.postQuantum ? [{ p: 'Sync uses the same kind of post-quantum hybrid keys as the memories on your device.' }] : []),
        ],
      },
      {
        h: 'What stays on each device',
        blocks: [{ list: ['Memories marked Private, and receipts for sharing them', 'Your working rules and packs, and their receipts', 'Which AI apps and sites may use your bleib', 'Permissions and consent', 'Settings and pairing keys'] },
          { p: 'If you mark a memory Private after it synced, it stops syncing. Your other devices keep their copy, also marked Private.' }],
      },
      {
        h: 'What our sync server can’t see',
        blocks: [{ list: ['Your private keys', 'Your memories, their text or which memory is which', 'What your receipts say', 'Your device names, which are encrypted'] }],
      },
      {
        h: 'What our sync server can see',
        blocks: [{ list: ['That your account exists and each device’s public keys', 'How much encrypted data each device sends and when', 'The order of changes', 'Network details such as your IP address while you’re connected'] }],
      },
      {
        h: 'When two devices disagree',
        blocks: [{ p: 'If you edit the same memory differently on two offline devices, bleib keeps both versions and lets you choose. If one device deletes a memory and another edits it offline, it stays out of use until you restore it.' }],
      },
      {
        h: 'If you lose a device',
        blocks: [{ p: 'Choose “Remove and protect” on another unlocked device. bleib cuts off the lost device and moves your other devices to new keys. Your old sync recovery kit then stops working, so save the new one bleib offers.' }],
      },
      {
        h: 'If every device is gone',
        blocks: [
          { p: 'Download your sync recovery kit and keep it offline. You can also print it. Use it to recover your synced memory on a new device if you lose all your old devices. After you recover, save the new kit bleib offers, because the old one stops working.' },
          { p: 'Your encrypted backup and its recovery kit can still restore your memory offline, without a bleib server.' },
        ],
      },
      {
        h: 'Security and privacy',
        blocks: [{ p: `Read more about [security](${routes.security.en}) and see our [privacy notice](${routes.privacy.en}).` }],
      },
    ],
  },
  de: {
    title: 'Dein Gedächtnis synchronisieren',
    description: 'Halte dein Gedächtnis in Chrome, Edge und Firefox mit der optionalen verschlüsselten Synchronisierung auf dem gleichen Stand.',
    intro: [`Nutze auf deinen Computern dasselbe Gedächtnis in bleib. Die Synchronisierung ist freiwillig und verschlüsselt.${LAUNCH.free ? ' Sie ist kostenlos.' : ''}`],
    sections: [
      {
        h: 'Synchronisierung einschalten',
        blocks: [{ p: 'Öffne die Einstellungen in der bleib-Erweiterung und schalte die Synchronisierung ein. Dabei legst du ein bleib-Konto mit einem Passkey an.' }],
      },
      {
        h: 'Ein Gerät hinzufügen',
        blocks: [{ p: 'Wähle in der Erweiterung auf deinem neuen Gerät „Gerät verbinden“. Dort erscheint ein Code oder QR-Code. Bestätige die Verbindung auf einem entsperrten Gerät, auf dem du dein bleib schon nutzt. Prüfe, ob auf beiden Geräten dasselbe Prüfzeichen angezeigt wird.' }],
      },
      {
        h: 'Was synchronisiert wird',
        blocks: [
          { list: ['Deine Erinnerungen und ihr Verlauf, außer Erinnerungen, die als privat markiert sind', 'Löschungen', 'Datenschutzkennzeichnungen, wobei die strengere gilt', 'Belege für geteilte Erinnerungen'] },
          ...(LAUNCH.postQuantum ? [{ p: 'Für die Synchronisierung nutzt bleib die gleiche Art von Post-Quanten-Hybridschlüsseln wie für die Erinnerungen auf deinem Gerät.' }] : []),
        ],
      },
      {
        h: 'Was auf dem jeweiligen Gerät bleibt',
        blocks: [{ list: ['Als privat markierte Erinnerungen und die Belege, wenn du sie teilst', 'Deine Arbeitsregeln und Regelpakete samt ihren Belegen', 'Welche KI-Apps und Websites dein bleib nutzen dürfen', 'Berechtigungen und Freigaben', 'Einstellungen und Schlüssel für lokale App-Verbindungen'] },
          { p: 'Markierst du eine Erinnerung als privat, nachdem sie synchronisiert wurde, wird sie nicht mehr synchronisiert. Deine anderen Geräte behalten ihre Kopie, ebenfalls als privat markiert.' }],
      },
      {
        h: 'Was unser Sync-Server nicht sehen kann',
        blocks: [{ list: ['Deine privaten Schlüssel', 'Deine Erinnerungen, ihren Wortlaut oder welche Erinnerung welche ist', 'Den Inhalt deiner Belege', 'Deine Gerätenamen, weil sie verschlüsselt sind'] }],
      },
      {
        h: 'Was unser Sync-Server sehen kann',
        blocks: [{ list: ['Dass es dein Konto gibt und welche öffentlichen Schlüssel zu deinen Geräten gehören', 'Wie viele verschlüsselte Daten jedes Gerät wann sendet', 'Die Reihenfolge der Änderungen', 'Netzwerkdaten wie deine IP-Adresse, solange du verbunden bist'] }],
      },
      {
        h: 'Wenn zwei Geräte dieselbe Erinnerung ändern',
        blocks: [{ p: 'Bearbeitest du dieselbe Erinnerung auf zwei Geräten offline unterschiedlich, behält bleib beide Fassungen. Du entscheidest, welche du behalten möchtest. Löschst du eine Erinnerung auf einem Gerät und bearbeitest sie auf einem anderen offline, verwendet bleib sie erst wieder, wenn du sie wiederherstellst.' }],
      },
      {
        h: 'Wenn du ein Gerät verlierst',
        blocks: [{ p: 'Wähle auf einem anderen entsperrten Gerät „Entfernen und schützen“. bleib trennt das verlorene Gerät von der Synchronisierung und stellt deine anderen Geräte auf neue Schlüssel um. Dein bisheriges Wiederherstellungspaket für die Synchronisierung funktioniert danach nicht mehr. Speichere das neue, das bleib dir anbietet.' }],
      },
      {
        h: 'Wenn alle Geräte verloren sind',
        blocks: [
          { p: 'Lade dein Wiederherstellungspaket für die Synchronisierung herunter und bewahre es offline auf. Du kannst es auch ausdrucken. Damit holst du dein synchronisiertes Gedächtnis auf einem neuen Gerät zurück, wenn du alle bisherigen Geräte verlierst. Speichere danach das neue Paket, das bleib dir anbietet, denn das alte funktioniert dann nicht mehr.' },
          { p: 'Mit deiner verschlüsselten Sicherung und dem dazugehörigen Wiederherstellungspaket kannst du dein Gedächtnis weiterhin offline wiederherstellen, ganz ohne bleib-Server.' },
        ],
      },
      {
        h: 'Sicherheit und Datenschutz',
        blocks: [{ p: `Mehr erfährst du unter [Sicherheit](${routes.security.de}) und in unseren [Datenschutzhinweisen](${routes.privacy.de}).` }],
      },
    ],
  },
};

const stores = [
  { t: 'Chrome', version: 116, href: INSTALL.chromeStoreUrl },
  { t: 'Edge', version: 116, href: INSTALL.edgeStoreUrl },
  { t: 'Firefox', version: 140, href: INSTALL.firefoxStoreUrl },
].filter(({ href }) => href);

const desktopApps = INSTALL.desktopApps.filter(({ accepted }) => accepted).map(({ name }) => name);
const cliTargets = new Map([
  ['Claude Desktop', 'claude-desktop'],
  ['Claude Code', 'claude-code'],
  ['Codex CLI', 'codex'],
  ['Cursor', 'cursor'],
  ['Gemini CLI', 'gemini'],
]);
const connectCommand = (target: string) => `npx @bleib/wallet connect ${target}`;
export const desktopConnectCommands = Array.from(cliTargets.values(), connectCommand);
const exampleTarget = desktopApps.map((name) => cliTargets.get(name)).find(Boolean);

function installPage(lang: Lang): DocPage {
  const de = lang === 'de';
  const downloads = [
    { name: de ? 'Linux herunterladen (.deb)' : 'Download for Linux (.deb)', href: INSTALL.linuxCompanionUrl, v: '' },
    { name: de ? 'Für macOS herunterladen' : 'Download for macOS', href: INSTALL.macosCompanionUrl, v: de ? 'Signiert und von Apple notarisiert.' : 'Signed and notarised by Apple.' },
  ].filter(({ href }) => href);

  return {
    title: de ? 'bleib installieren' : 'Install bleib',
    description: de ? 'Hol dir die bleib-Erweiterung für Chrome, Edge oder Firefox.' : 'Get the bleib extension for Chrome, Edge or Firefox.',
    intro: [de ? 'Wähle den Browser, den du auf deinem Computer nutzt.' : 'Choose the browser you use on your computer.'],
    sections: [
      {
        when: stores.length > 0,
        h: de ? 'Browser-Erweiterung' : 'Browser extension',
        blocks: [{ tiles: stores.map(({ t, version, href }) => ({
          t, href,
          d: t === 'Firefox'
            ? (de ? 'Ab Version 140. Für Passkeys brauchst du mindestens Version 150.' : 'Version 140 or later. Passkeys need version 150 or later.')
            : (de ? `Ab Version ${version}.` : `Version ${version} or later.`),
        })) }],
      },
      {
        id: 'desktop-apps',
        when: INSTALL.walletCli,
        h: de ? 'Für KI-Apps auf deinem Computer' : 'For AI apps on your computer',
        blocks: [
          { p: de ? 'Die Begleitsoftware verbindet KI-Apps mit der bleib-Erweiterung auf demselben Computer.' : 'The companion connects AI apps to the bleib extension on the same computer.' },
          { p: exampleTarget
            ? (de ? 'Führe unter Linux oder macOS zum Beispiel diesen Befehl aus.' : 'On Linux or macOS, run this command, for example.')
            : (de ? 'Ersetze unter Linux oder macOS APP durch den Namen, den die Einrichtung für deine KI-App verwendet.' : 'On Linux or macOS, replace APP with the setup name for your AI app.') },
          { commands: [connectCommand(exampleTarget ?? 'APP')] },
          { p: de ? 'Gib den angezeigten Code in bleib ein unter Einstellungen → KIs und Tools → App verbinden.' : 'Enter the code it prints in bleib under Settings → AIs and tools → Connect an app.' },
          ...(downloads.length ? [{ refs: downloads }] : []),
          { p: de ? 'Windows folgt später.' : 'Windows is coming later.' },
        ],
      },
      {
        when: INSTALL.walletCli && desktopApps.length > 0,
        h: de ? 'Unterstützte KI-Apps auf deinem Computer' : 'Supported AI apps on your computer',
        blocks: [{ list: desktopApps }],
      },
    ],
  };
}

export const launchPages = {
  en: { sync: sync.en, install: installPage('en') },
  de: { sync: sync.de, install: installPage('de') },
};

export function phoneSection(lang: Lang): Section {
  const de = lang === 'de';
  return {
    when: LAUNCH.phone,
    h: de ? 'Auf deinem Handy' : 'On your phone',
    blocks: [
      { p: de ? 'Öffne dein bleib im Browser auf deinem Handy. Du kannst die Web-App auf deinem Startbildschirm installieren. Native Handy-Apps von bleib kommen später.' : 'Open your bleib in your phone’s browser. You can install the web app on your home screen. Native bleib phone apps are coming later.' },
      ...(INSTALL.phoneAppUrl ? [{ refs: [{ name: de ? 'bleib im Browser öffnen' : 'Open bleib in your browser', href: INSTALL.phoneAppUrl, v: '' }] }] : []),
    ],
  };
}

export function connectorSection(lang: Lang): Section {
  const de = lang === 'de';
  const connectors = [
    { name: 'ChatGPT', href: INSTALL.chatgptConnectorUrl },
    { name: 'Claude', href: INSTALL.claudeConnectorUrl },
  ].filter(({ href }) => href);
  return {
    when: INSTALL.connectors && connectors.length > 0,
    h: de ? 'KI-Apps über Verbindungen nutzen' : 'AI apps with connectors',
    blocks: [
      { p: LAUNCH.phone
        ? (de ? 'Mit einer Verbindung kannst du dein bleib auch in der jeweiligen KI-App auf dem Handy nutzen.' : 'Use a connector to bring your bleib into the corresponding AI app on your phone.')
        : (de ? 'Über diese Verbindungen kannst du dein bleib in der jeweiligen KI-App nutzen.' : 'Use these connectors to bring your bleib into the corresponding AI app.') },
      { refs: connectors.map(({ name, href }) => ({ name, href, v: '' })) },
      { p: de ? 'Du wählst aus, welche Erinnerungen jede KI abrufen darf. Der Dienst kann den Wortlaut lesen, den er an die KI weitergibt.' : 'You choose which memories each AI may request. The service can read the words it returns to the AI.' },
    ],
  };
}
