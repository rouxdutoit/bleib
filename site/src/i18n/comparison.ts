import { GITHUB_URL, type Lang } from './strings';

type SourceStatus = 'open' | 'mixed' | 'proprietary';

type ComparisonDetails = {
  description: string;
  source?: string;
  cost: string;
};

type ComparisonProduct = {
  name: string;
  href: string;
  sourceStatus: SourceStatus;
};

export type Comparison = {
  headings: [product: string, approach: string];
  labels: { source: string; cost: string; status: Record<SourceStatus, string> };
  rows: (ComparisonProduct & ComparisonDetails)[];
};

const alternatives: (ComparisonProduct & Record<Lang, ComparisonDetails>)[] = [
  {
    name: 'AI Passport', href: 'https://ego.ist/trust',
    sourceStatus: 'mixed',
    en: {
      description: 'A separate memory profile from Egoist. You review memories and grant access by app, category and purpose. Its activity log records decisions without the memory text.',
      source: 'Proprietary app · Switchboard CLI (Apache-2.0)',
      cost: 'Free',
    },
    de: {
      description: 'Ein eigenes Gedächtnisprofil von Egoist. Du prüfst Erinnerungen und vergibst Zugriffe nach App, Kategorie und Zweck. Das Protokoll hält Entscheidungen ohne den Wortlaut der Erinnerung fest.',
      source: 'Proprietäre App · Switchboard-CLI (Apache-2.0)',
      cost: 'Kostenlos',
    },
  },
  {
    name: 'AI Context Flow', href: 'https://plurality.network/ai-context-flow/',
    sourceStatus: 'proprietary',
    en: {
      description: 'Plurality’s Memory Studio manages context in shared spaces, with a browser extension and MCP.',
      cost: 'Limited free plan, paid upgrades',
    },
    de: {
      description: 'Pluralitys Memory Studio verwaltet Kontext in gemeinsamen Bereichen, mit Browser-Erweiterung und MCP.',
      cost: 'Begrenzter Gratistarif, kostenpflichtige Upgrades',
    },
  },
  {
    name: 'Supermemory', href: 'https://supermemory.ai/changelog/2026-06-24-chrome-extension-imports-memory-profiles/',
    sourceStatus: 'mixed',
    en: {
      description: 'Memory profiles and Chrome imports from ChatGPT, Claude, Gemini and Grok.',
      source: 'Proprietary engine · open-source plugins and SDKs',
      cost: 'Free locally up to 10,000 documents. Limited free cloud plan.',
    },
    de: {
      description: 'Gedächtnisprofile und Import aus ChatGPT, Claude, Gemini und Grok per Chrome-Erweiterung.',
      source: 'Proprietärer Kern · quelloffene Plugins und SDKs',
      cost: 'Lokal bis 10.000 Dokumente kostenlos. Begrenzter Cloud-Gratistarif.',
    },
  },
  {
    name: 'Memdex', href: 'https://memdex.ai/',
    sourceStatus: 'proprietary',
    en: {
      description: 'Saves conversations in an encrypted local archive and suggests relevant past chats as context in Chromium.',
      cost: 'Limited free plan, paid Pro plan',
    },
    de: {
      description: 'Speichert Unterhaltungen in einem verschlüsselten lokalen Archiv und schlägt passende frühere Chats als Kontext in Chromium vor.',
      cost: 'Begrenzter Gratistarif, kostenpflichtiger Pro-Tarif',
    },
  },
  {
    name: 'Personal AI Memory', href: 'https://github.com/marswangyang/personal-ai-memory',
    sourceStatus: 'open',
    en: {
      description: 'Records supported web chats in a local browser memory graph. Active development and support have ended.',
      source: 'Apache-2.0',
      cost: 'Free local browser extension',
    },
    de: {
      description: 'Erfasst unterstützte Web-Chats in einem lokalen Wissensgraphen im Browser. Entwicklung und Support wurden eingestellt.',
      source: 'Apache-2.0',
      cost: 'Kostenlose lokale Browser-Erweiterung',
    },
  },
  {
    name: 'myNeutron', href: 'https://myneutron.ai/',
    sourceStatus: 'proprietary',
    en: {
      description: 'Searchable knowledge base for saved pages, files, notes and AI chats.',
      cost: 'Limited free plan, paid upgrades',
    },
    de: {
      description: 'Durchsuchbare Wissenssammlung für gespeicherte Seiten, Dateien, Notizen und KI-Chats.',
      cost: 'Begrenzter Gratistarif, kostenpflichtige Upgrades',
    },
  },
  {
    name: 'Mem0 OpenMemory', href: 'https://mem0.ai/openmemory',
    sourceStatus: 'mixed',
    en: {
      description: 'Hosted MCP memory for coding agents. The original local OpenMemory server and dashboard are archived.',
      source: 'Mem0 core (Apache-2.0) · separate hosted service',
      cost: 'Free to self-host the core. Limited free hosted plan.',
    },
    de: {
      description: 'Gehostetes MCP-Gedächtnis für Programmier-Agents. Der ursprüngliche lokale OpenMemory-Server samt Oberfläche ist archiviert.',
      source: 'Mem0-Kern (Apache-2.0) · separater Hosting-Dienst',
      cost: 'Kern kostenlos selbst betreibbar. Begrenzter Gratis-Hosting-Tarif.',
    },
  },
  {
    name: 'Basic Memory', href: 'https://basicmemory.com/',
    sourceStatus: 'open',
    en: {
      description: 'Shared memory for agents and teams built around plain-text files.',
      source: 'AGPL-3.0',
      cost: 'Free locally, paid cloud',
    },
    de: {
      description: 'Gemeinsames Gedächtnis für Agenten und Teams auf Basis lesbarer Textdateien.',
      source: 'AGPL-3.0',
      cost: 'Lokal kostenlos, Cloud kostenpflichtig',
    },
  },
  {
    name: 'Pieces', href: 'https://docs.pieces.app/',
    sourceStatus: 'mixed',
    en: {
      description: 'Captures context from desktop workflows on the device for later recall.',
      source: 'Proprietary app · open-source SDKs',
      cost: 'Paid after a 7-day trial',
    },
    de: {
      description: 'Hält den Kontext aus der Arbeit am Rechner auf dem Gerät fest, damit er später abrufbar ist.',
      source: 'Proprietäre App · quelloffene SDKs',
      cost: 'Kostenpflichtig nach 7 Tagen Testzeit',
    },
  },
  {
    name: 'Letta', href: 'https://docs.letta.com/concepts/stateful-agents',
    sourceStatus: 'mixed',
    en: {
      description: 'Builds persistent memory into individual agents.',
      source: 'Core (Apache-2.0) · separate hosted service',
      cost: 'Free to self-host. Free cloud tier requires your own model access.',
    },
    de: {
      description: 'Gibt einzelnen Agenten ein dauerhaftes Gedächtnis.',
      source: 'Kern (Apache-2.0) · separater Hosting-Dienst',
      cost: 'Kostenlos selbst betreibbar. Der Cloud-Gratistarif braucht einen eigenen Modellzugang.',
    },
  },
  {
    name: 'MemoryPlugin', href: 'https://www.memoryplugin.com/',
    sourceStatus: 'mixed',
    en: {
      description: 'Cross-assistant memory extension.',
      source: 'Proprietary service · MCP adapter (MIT)',
      cost: 'Paid, with a 7-day subscription trial',
    },
    de: {
      description: 'Gedächtnis-Erweiterung für mehrere Assistenten.',
      source: 'Proprietärer Dienst · MCP-Adapter (MIT)',
      cost: 'Kostenpflichtig, Abos mit 7 Tagen Testzeit',
    },
  },
];

export function memoryComparison(lang: Lang): Comparison {
  const de = lang === 'de';
  return {
    headings: de ? ['Produkt', 'Umgang mit Erinnerungen'] : ['Product', 'How it handles memory'],
    labels: de ? {
      source: 'Quellcode', cost: 'Kosten',
      status: { open: 'Quelloffen', mixed: 'Offene Komponenten', proprietary: 'Proprietär' },
    } : {
      source: 'Source code', cost: 'Cost',
      status: { open: 'Open source', mixed: 'Open components', proprietary: 'Proprietary' },
    },
    rows: [
      {
        name: 'bleib', href: GITHUB_URL,
        sourceStatus: 'open',
        description: de
          ? 'Deine Erinnerungen liegen verschlüsselt auf deinem Gerät. Du kannst sie bearbeiten oder löschen und dein Wallet mit deiner Sicherung und deinem Wiederherstellungspaket wiederherstellen. Bevor bleib private Angaben hinzufügt, fragt es jedes Mal. Der Beleg zeigt den genauen Wortlaut im Entwurf.'
          : 'Your memories live in an encrypted wallet on your device. You can edit or delete them and restore your wallet with the backup and recovery kit you hold. bleib asks every time before adding a private detail. The receipt shows the exact words it added to the draft.',
        source: 'AGPL-3.0-or-later',
        cost: de ? 'Für Privatpersonen dauerhaft kostenlos' : 'Free for individuals for life',
      },
      ...alternatives.map(({ en, de, ...product }) => ({ ...product, ...(lang === 'de' ? de : en) })),
    ],
  };
}
