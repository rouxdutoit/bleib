import { GITHUB_URL, releaseUpdated, type Lang, type RouteKey } from './strings';
import type { IconName } from '../components/icons';
import { memoryComparison, type Comparison } from './comparison';
import { INSTALL } from '../config/install';

const walletCommands = [
  'npx @bleib/wallet',
  ...['claude-desktop', 'claude-code', 'codex', 'cursor', 'gemini'].map(
    (app) => `npx @bleib/wallet connect ${app}`,
  ),
];

/**
 * Subpage content (Fazit-style layout: big title and intro, then two-column sections with
 * the heading on the left). Block types:
 *   p       paragraph            list   bullet list         code   command line
 *   never   icon list with hairlines (commitments)          rows   key / value list
 *   tiles   two-up tiles with an optional tag               address  postal lines
 *   compare approaches to AI memory with links to product documentation
 *   commands terminal lines as pills, each with a Copy button
 *   memory  a sample of what an AI remembers: grouped details, each with the everyday question it came from
 */
/** `ai` shows that AI's own logo beside the title and detail (ProviderLogo). */
export type Tile = { t: string; d: string; icon?: IconName; tag?: string; ai?: string };
export type Block =
  | { p: string }
  | { list: string[] }
  | { code: string }
  | { address: string[] }
  | { never: string[] }
  | { rows: { k: string; v: string }[] }
  | { tiles: Tile[] }
  | { refs: { name: string; href: string; v: string }[] }
  | { commands: string[] }
  | { compare: Comparison }
  | { memory: MemoryBlock };

/** Why bleib: a made-up person's AI memory (components/MemorySample.astro). Always labelled as a sample. */
export interface MemoryBlock {
  title: string;
  note: string;
  /** How the question it came from is introduced ("From"). */
  from: string;
  /** Opening and closing quotation marks for the questions, as the language writes them. */
  quotes: [string, string];
  groups: { h: string; items: { t: string; q: string }[] }[];
}

export interface Section {
  id?: string;
  h: string;
  blocks: Block[];
  visual?: 'memory-off';
}

interface DocPage {
  title: string;
  description: string;
  intro: string[];
  /** Hub links shown under the intro (How it works). */
  hub?: { to: RouteKey; t: string; d: string; icon: IconName }[];
  cta?: { label: string; href: string };
  visual?: 'import' | 'portability' | 'private' | 'receipt';
  sections: Section[];
}

type Docs = Record<Exclude<RouteKey, 'home'>, DocPage>;

const OPERATOR = ['Ruan “Roux” du Toit', 'Emeranstraße 23', '85622 Feldkirchen', 'Germany'];
const OPERATOR_DE = ['Ruan „Roux“ du Toit', 'Emeranstraße 23', '85622 Feldkirchen', 'Deutschland'];
const SECURITY_MAIL = 'mailto:security@bleib.dev?subject=bleib%20security';

/** What you can use today and what comes next. Works with and the Developers timeline show the same rows. */
const AVAILABILITY: Record<Lang, { k: string; v: string }[]> = {
  en: [
    { k: 'Available now', v: 'The browser extension for Chrome, Edge and Firefox. Free.' },
    { k: 'Preview', v: 'The command-line tool that connects AI apps on your computer.' },
    { k: 'Next', v: 'Encrypted sync between your computers. On by default, free, with no limit on devices.' },
    { k: 'Later', v: 'bleib in the ChatGPT and Claude apps, and a hosted wallet at my.bleib.dev. Phone access comes after that.' },
  ],
  de: [
    { k: 'Jetzt verfügbar', v: 'Die Browser-Erweiterung für Chrome, Edge und Firefox. Kostenlos.' },
    { k: 'Vorschau', v: 'Das Befehlszeilenprogramm, das KI-Apps auf deinem Rechner verbindet.' },
    { k: 'Als Nächstes', v: 'Verschlüsselter Abgleich zwischen deinen Computern. Von Anfang an eingeschaltet, kostenlos und für beliebig viele Geräte.' },
    { k: 'Später', v: 'bleib in den Apps von ChatGPT und Claude und ein Online-Wallet unter my.bleib.dev. Danach kommt der Zugriff vom Handy.' },
  ],
};

/** The three store listings, with the oldest browser version each build runs on (extension/build.mjs). */
const STORES: Record<Lang, { name: string; href: string; v: string }[]> = {
  en: [
    { name: 'Chrome Web Store', href: INSTALL.chromeStoreUrl, v: 'For Chrome 116 or later. Free.' },
    { name: 'Microsoft Edge Add-ons', href: INSTALL.edgeStoreUrl, v: 'For Edge 116 or later. Free.' },
    { name: 'Firefox Add-ons', href: INSTALL.firefoxStoreUrl, v: 'For Firefox 140 or later on a computer. Free.' },
  ],
  de: [
    { name: 'Chrome Web Store', href: INSTALL.chromeStoreUrl, v: 'Für Chrome ab Version 116. Kostenlos.' },
    { name: 'Microsoft Edge Add-ons', href: INSTALL.edgeStoreUrl, v: 'Für Edge ab Version 116. Kostenlos.' },
    { name: 'Firefox Add-ons', href: INSTALL.firefoxStoreUrl, v: 'Für Firefox ab Version 140 auf dem Computer. Kostenlos.' },
  ],
};

const en: Docs = {
  why: {
    title: 'Why bleib',
    description: 'What AI assistants learn about you from a year of everyday questions, and why that memory should be yours.',
    intro: [
      'Every AI you talk to keeps notes on you. After a year, they add up to more than you’d tell most people.',
      'Here’s what one AI could remember about a made-up person. Every detail is the kind people share with AI every day.',
    ],
    sections: [
      {
        id: 'sample',
        h: 'A year of questions, remembered',
        blocks: [
          {
            memory: {
              title: 'What an AI remembers about Lena',
              note: 'Sample. Lena is made up.',
              from: 'From',
              quotes: ['“', '”'],
              groups: [
                { h: 'Her life', items: [
                  { t: 'Lives in Leipzig with her partner, Tom', q: 'Good brunch places in Leipzig for two?' },
                  { t: 'Her father died in March', q: 'How do I write a eulogy for my dad?' },
                ] },
                { h: 'Health', items: [
                  { t: 'Takes sertraline every day', q: 'Is a glass of wine okay on sertraline?' },
                  { t: 'Trying for a baby since last summer', q: 'How long does it usually take to get pregnant at 34?' },
                ] },
                { h: 'Money', items: [
                  { t: 'Earns about €4,100 a month before tax', q: 'Is €4,100 gross a good salary for a UX researcher?' },
                  { t: 'Owes €7,800 on her car', q: 'Should I pay off my car loan early? €7,800 left.' },
                ] },
                { h: 'Work', items: [
                  { t: 'Interviewing elsewhere; her manager doesn’t know', q: 'How do I take time off for an interview without saying why?' },
                  { t: 'Thinking of reporting her manager to HR', q: 'Is this message from my manager harassment?' },
                ] },
                { h: 'Beliefs and family', items: [
                  { t: 'Left the church in 2021', q: 'Do I still pay church tax after leaving?' },
                  { t: 'Torn between two parties in the next election', q: 'Compare the Greens’ and the SPD’s housing plans.' },
                  { t: 'Hasn’t spoken to her brother since Christmas', q: 'How do I apologise to my brother after a big fight?' },
                ] },
              ],
            },
          },
          { p: 'Not one of these was a confession. Each came from an ordinary question, asked to get something done.' },
        ],
      },
      {
        h: 'More than a memory list',
        blocks: [
          { list: [
            'The data export from ChatGPT, Claude or Gemini also holds your chats, word for word, often back to the very first one.',
            'Health, religion and political views are what the GDPR calls special categories of personal data. People share them with AI without a second thought.',
            'Each AI keeps its own copy, so the same picture of you exists several times, in places you rarely look.',
            'Most people never see any of it, because seeing it means asking for an export.',
          ] },
        ],
      },
      {
        h: 'What bleib changes',
        blocks: [
          { p: 'Your AI already remembers you. bleib makes that memory yours.' },
          { never: [
            'Your memory lives in your bleib, encrypted on your device. Only your key opens it.',
            'You see every detail, and you can change or delete any of it.',
            'Each AI gets only what a request needs, and a receipt shows what went.',
            'Health and other sensitive details always ask first.',
            'You can switch each AI’s own memory off and keep everything in bleib.',
          ] },
        ],
      },
      {
        h: 'See what they keep about you',
        blocks: [
          { p: 'Under the GDPR, you can ask any provider for a copy of your data, free of charge. bleib reads these exports on your device.' },
          { refs: [
            { name: 'ChatGPT', href: 'https://help.openai.com/en/articles/7260999-exporting-your-chatgpt-history-and-data', v: 'Settings, Data controls, Export data.' },
            { name: 'Claude', href: 'https://support.claude.com/en/articles/9450526-export-your-claude-data', v: 'Settings, Privacy, Export data.' },
            { name: 'Gemini', href: 'https://takeout.google.com/', v: 'Google Takeout, then My Activity, Gemini Apps.' },
          ] },
        ],
      },
    ],
  },
  how: {
    title: 'How it works',
    visual: 'import',
    description: 'Keep your memory on your device and share only what each request needs.',
    intro: [
      'bleib keeps your memory on your device. Each AI gets only what it needs for the request.',
      'See [Works with](/works-with/) for supported browsers and what’s coming next.',
      releaseUpdated.en,
    ],
    hub: [
      { to: 'permissions', t: 'Permissions', d: 'When bleib asks before sharing.', icon: 'check' },
      { to: 'receipts', t: 'Receipts', d: 'What bleib shared and with whom.', icon: 'fingerprint' },
      { to: 'works', t: 'Works with', d: 'ChatGPT, Claude and Gemini.', icon: 'code' },
      { to: 'standards', t: 'Standards', d: 'The open formats bleib uses.', icon: 'verified_user' },
    ],
    sections: [
      {
        id: 'memory',
        h: 'Your memory',
        blocks: [{ p: 'Your preferences and the things you want your AIs to know, all in one place. Your memory is encrypted on your device, and it’s always yours to read and change.' }],
      },
      {
        id: 'proposals',
        h: 'Save as you go',
        blocks: [
          { p: 'Mention “I prefer aisle seats” in a chat, and bleib saves it quietly. Everyday preferences save this way, such as your seat, diet, drinks, units, answer length and tone. Each one is in your bleib, where you can change or delete it.' },
          { p: 'Other AI memory writes itself from your chats, in places you rarely look. bleib keeps everything in one place that you can read, change and delete.' },
          { p: 'Anything sensitive asks first, in place: “Save to bleib?” That includes health, money, names of people close to you, a street address and anything bleib isn’t sure about. What you save this way stays Private. bleib asks each time before it shares it.' },
          { p: 'You can also bring in what ChatGPT, Claude and Gemini remember about you. When you start an import, bleib asks each AI you choose what it remembers. You review what comes back. You can also paste an answer into bleib. Or use each one’s own data export (Google Takeout for Gemini) and drop the file into bleib. bleib reads it on your device, and you keep what’s right.' },
        ],
      },
      {
        id: 'off',
        visual: 'memory-off',
        h: 'Switch their memory off',
        blocks: [
          { p: 'Once your memories are in your bleib, you can switch off the memory in ChatGPT, Claude and Gemini. After your one tap, bleib brings that AI’s memory settings to the front and switches it off there while you watch, then checks that it’s really off. If the page has changed, bleib points at the switch and you switch it off yourself.' },
          { p: 'Import copies what the provider makes available; it does not delete the original records. Switching off isn’t deleting: what that AI already saved stays in your account there until you delete it in its settings. bleib never deletes anything for you.' },
        ],
      },
      {
        id: 'permissions',
        h: 'Share just enough',
        blocks: [
          { p: 'bleib looks on your device for details that fit your request. Once it verifies your ChatGPT, Claude or Gemini account and any workspace you’re using, it automatically adds recognised everyday details to your draft. If bleib can’t verify where the details would go, it asks first.' },
          { p: 'That can include the style and length you like in replies, your food preferences, the city where you live or work, and simple family facts without names, such as family members’ ages and cities and your marital status. It can also include travel preferences, tools you use for work, when you’re free each week, courses you take and loyalty memberships without membership numbers.' },
          { p: 'bleib asks before adding health details, names of people close to you, sensitive family matters, or details about religion, politics, sexuality or personal finances. To add a street address or anything you mark Private, tap Share in the sealed bleib box.' },
          { p: 'The AI site can read a detail as soon as it enters the draft, before you press Send. Tap the bleib icon by the message box to see and remove what was added. If you remove the same automatically added detail twice on the same AI, bleib learns to leave it out there by default.' },
          { p: 'Turn on “Ask before adding everyday details” in Settings → Suggestions to make bleib ask before adding any detail.' },
        ],
      },
      {
        id: 'suggestions',
        h: 'Suggestions on your device',
        blocks: [
          { p: 'bleib picks what a chat needs with a small classifier built into the extension and simple rules for everyday tasks: trips, meals, cover letters, going out, learning and health. It also learns from your choices, on this device. Nothing you type is sent anywhere for this.' },
          { p: 'Nothing bleib uses to choose sends what you write off your device. bleib never reads the AI’s answers on its own, and the check before you send a message follows fixed rules on your device.' },
        ],
      },
      {
        id: 'door',
        h: 'Start a new chat',
        blocks: [{ p: 'Write your message as usual. If something in your bleib fits, bleib adds it to your draft as a short “About me” line. A small bleib mark at the left of the message box shows that something was added. Tap it to see what was added, or take a detail out. You decide when to send. If a site changes, bleib pauses until it recognises the page again.' }],
      },
      {
        id: 'receipts',
        h: 'A receipt for every share',
        blocks: [{ p: 'Open Activity in bleib to see what bleib added, for which AI and when.' }],
      },
      {
        id: 'limits',
        h: 'Shared when added',
        blocks: [{ p: 'The site can read the line as soon as bleib adds it. You can remove it from your draft, but the site may already have seen it.' }],
      },
      {
        id: 'compare',
        h: 'How bleib compares',
        blocks: [
          { p: 'If you only use ChatGPT, you can turn off its built-in memory and keep using ChatGPT. The memories you choose to keep live in your own bleib wallet. When a detail is useful, you decide what goes into the chat.' },
          { compare: memoryComparison('en') },
        ],
      },
      {
        id: 'recovery',
        h: 'Get your memory back',
        blocks: [{ p: 'When bleib offers to protect your bleib, save both files: your recovery kit and an encrypted backup. Keep them somewhere other than this computer. You need both to restore your bleib in a new browser. The recovery kit is plain text that opens your bleib, so keep it private. Until you’ve saved them, your memories live only on this device.' }],
      },
    ],
  },
  works: {
    title: 'Works with your AI',
    visual: 'portability',
    description: 'Use your memory in ChatGPT, Claude and Gemini.',
    intro: [
      'The bleib browser extension is free on the Chrome Web Store, Firefox Add-ons and Microsoft Edge Add-ons.',
      releaseUpdated.en,
    ],
    sections: [
      {
        h: 'Browser extension',
        blocks: [
          { refs: STORES.en },
          { p: 'To use passkeys in Firefox, you need version 150 or later.' },
          {
            tiles: [
              { t: 'ChatGPT', d: 'chatgpt.com', ai: 'ChatGPT' },
              { t: 'Claude', d: 'claude.ai', ai: 'Claude' },
              { t: 'Gemini', d: 'gemini.google.com', ai: 'Gemini' },
            ],
          },
          { p: 'On these sites bleib adds everyday details that fit your message, such as your diet or your city, by itself. It asks before adding anything sensitive. If a site changes, bleib pauses until it recognises the page again.' },
        ],
      },
      {
        id: 'status',
        h: 'Available now and coming next',
        blocks: [
          { rows: AVAILABILITY.en },
          { p: 'Until sync arrives, your bleib lives in one browser. To move it, save your encrypted backup and recovery kit, then restore them in the other browser.' },
        ],
      },
      {
        h: 'AI apps on your computer',
        blocks: [
          { p: 'Preview: the bleib command-line tool is on npm. With the browser extension installed, it connects Claude Desktop, Claude Code, Codex CLI, Cursor and Gemini CLI to your bleib. Setup still takes a few steps in a terminal. bleib asks before it first shares with each new app.' },
          { p: 'See [Developers](/developers/#cli) for the commands and setup steps.' },
        ],
      },
    ],
  },
  permissions: {
    title: 'Permissions',
    visual: 'private',
    description: 'Choose what each AI can get from your memory.',
    intro: ['bleib checks on your device which details fit your request. On a verified ChatGPT, Claude or Gemini account, it automatically adds recognised everyday details to your draft. bleib verifies the workspace too if there is one. If it can’t verify the account or workspace, it asks before adding anything.'],
    sections: [
      {
        h: 'Your choices',
        blocks: [
          { p: 'bleib can add your preferred reply style and length, food preferences, and the city where you live or work. It can add simple family facts without names, including family members’ ages and cities and your marital status. It can also add travel preferences, work tools, when you’re free each week, courses and loyalty memberships without membership numbers.' },
          { p: 'Turn on “Ask before adding everyday details” in Settings → Suggestions, and bleib shows you each detail first. Your tap on Add puts it in this draft.' },
          { p: 'The AI site can read a detail as soon as it enters the draft, before you press Send. Tap the bleib icon by the message box to see what was added and remove individual details. The site may already have read a detail you remove.' },
          { p: 'If you remove the same automatically added detail twice on the same AI, bleib stops adding it there. You can allow it again in Settings → Suggestions.' },
        ],
      },
      {
        h: 'bleib always asks about sensitive information',
        blocks: [
          { p: 'bleib asks before adding health details, names of people close to you, sensitive family matters, or details about religion, politics, sexuality or personal finances.' },
          { p: 'For a street address or anything you mark Private, you have to tap Share in a sealed bleib box. The AI site can read the detail once you share it and it enters the draft.' },
        ],
      },
      {
        h: 'Change your mind',
        blocks: [{ p: 'You can change permissions or disconnect an AI in bleib at any time. That takes effect on future requests. The AI provider may still have what it already received.' }],
      },
    ],
  },
  receipts: {
    title: 'Receipts',
    visual: 'receipt',
    description: 'See what bleib shared from your memory.',
    intro: ['Before bleib adds anything, it saves an encrypted receipt on your device. Only then does the text go into your draft.'],
    sections: [
      {
        h: 'What a receipt shows',
        blocks: [
          {
            rows: [
              { k: 'Who and where', v: 'The AI and the destination bleib knew about.' },
              { k: 'What and why', v: 'The exact text bleib released and the reason given for the request.' },
              { k: 'When and how', v: 'The time and the permission that allowed the share.' },
            ],
          },
        ],
      },
      {
        h: 'In a chat draft',
        blocks: [{ p: 'A receipt records what bleib cleared for your draft, not what you sent. If the draft changes at the last moment, bleib may have saved a receipt but couldn’t add the text. Activity then shows “Insertion not confirmed”. The receipt stays if you remove the line, whether or not you press Send.' }],
      },
      {
        h: 'Check or export',
        blocks: [{ p: 'Receipts are encrypted. Each links to the one before it so bleib can check for changes. You can export a record of the shares with fingerprints of the text.' }],
      },
    ],
  },
  standards: {
    title: 'Standards and formats',
    description: 'The open formats bleib uses for connections, memory and receipts.',
    intro: ['bleib uses open standards so other tools can connect and you can check how your memory is stored and shared.', releaseUpdated.en],
    sections: [
      {
        h: 'Connecting AI',
        blocks: [{ p: 'AI apps on your computer use the Model Context Protocol (MCP) to connect to your bleib in the browser. The [bleib command-line tool](/developers/#cli) sets this up. It is a preview on npm and needs the browser extension.' }],
      },
      {
        h: 'Storing your memory',
        blocks: [{ p: 'bleib seals each memory, your receipts and your backups with age, in your browser, using hybrid post-quantum keys (ML-KEM-768 with X25519). The key that opens them is stored wrapped with AES-256-GCM, under a key derived from your passphrase with Argon2id, or from your passkey’s PRF output with HKDF-SHA-256. bleib reads the data exports from ChatGPT, Claude and Gemini on your device.' }],
      },
      {
        h: 'Exporting receipts',
        blocks: [{ p: 'Receipt exports use categories from the W3C Data Privacy Vocabulary and draw on ISO/IEC TS 27560 for consent records.' }],
      },
    ],
  },
  security: {
    title: 'Security and privacy',
    visual: 'import',
    description: 'How bleib keeps your memory yours: encryption, passkeys, receipts and backups, in plain words.',
    intro: ['Nobody can take your memory from you. It lives on your device, encrypted, and bleib works without a server of ours. Every share leaves a receipt.', releaseUpdated.en],
    cta: { label: 'Report a vulnerability', href: SECURITY_MAIL },
    sections: [
      {
        id: 'encryption',
        h: 'Post-quantum encryption on your device',
        blocks: [
          { p: 'bleib encrypts each memory, your permissions and your receipts on your device before it writes them to your browser. It uses age, an open encryption format, with hybrid post-quantum keys: ML-KEM-768 combined with X25519. Your data stays protected as long as either algorithm stays unbroken, including against a future quantum computer. Post-quantum here means the encryption of your stored data, not signatures.' },
          { p: 'The key that opens your bleib is itself encrypted with AES-256-GCM, under a key derived from your passphrase with Argon2id or from your passkey’s PRF output with HKDF-SHA-256. Your recovery kit also opens your bleib, so keep it private. If you set “Lock automatically” to “Never”, anyone who uses this browser can open your bleib. No bleib server ever receives your memory.' },
        ],
      },
      {
        h: 'Passphrase or passkey',
        blocks: [{ p: 'You open your bleib with a passphrase, a passkey or both. A passkey lives in your password manager or on your security key, under the name bleib.dev. bleib.dev never sees your memory. In Firefox, passkeys need version 150 or later.' }],
      },
      {
        h: 'A receipt for every share',
        blocks: [{ p: 'Before bleib adds anything to a chat, it writes a receipt: what went to which AI, and when. Each receipt is linked to the one before, so bleib can tell if one was changed or removed.' }],
      },
      {
        h: 'Backups you hold',
        blocks: [{ p: 'Your recovery kit and an encrypted backup are files you save yourself, somewhere other than this computer. You need both to restore your bleib in a new browser, and bleib keeps no copy of either. In Chrome and Edge, bleib can also back up to a folder you choose. The recovery kit opens your bleib, so keep it private.' }],
      },
      {
        h: 'If bleib disappears',
        blocks: [{ p: 'bleib needs no server of ours to work. If bleib stopped tomorrow, the extension on your computer would keep working. Export everything saves your memories and receipts as a readable file. Your backup uses age, an open encryption format. The code for the extension, the wallet and the site is on GitHub.' }],
      },
      {
        h: 'What bleib trusts',
        blocks: [{ p: 'bleib keeps your memory encrypted in your browser profile and unlocks it only for you. It relies on your browser and your device’s user account. Someone who controls them could see what bleib shows while it’s unlocked.' }],
      },
      {
        h: 'On an AI site',
        blocks: [{ p: 'The site and other extensions with access to the page can read text in the draft as soon as bleib adds it.' }],
      },
      {
        h: 'Report a vulnerability',
        blocks: [{ p: 'Email security@bleib.dev.' }],
      },
    ],
  },
  developers: {
    title: 'Developers',
    description: 'Connect AI apps on your computer, MCP and open formats.',
    intro: ['bleib gives you an encrypted wallet for your AI memories. You decide what to keep and what each app can see. bleib is free and open source. See [Works with](/works-with/) for current browser support.', releaseUpdated.en],
    cta: { label: 'View on GitHub', href: GITHUB_URL },
    sections: [
      {
        id: 'roadmap',
        h: 'Development timeline',
        blocks: [
          { p: 'bleib ships in steps. Today you get the browser extension. Sync between your computers comes next.' },
          { rows: AVAILABILITY.en },
        ],
      },
      {
        id: 'cli',
        h: 'Connect AI apps on your computer',
        blocks: [
          { refs: [{ name: '@bleib/wallet on npm', href: INSTALL.walletCli.url, v: `Preview, version ${INSTALL.walletCli.version}. Requires Node.js 22.12 or newer.` }] },
          { p: 'Run the first command to see what the tool can do. To connect an installed AI app, you need the browser extension. Open bleib and choose Settings → AIs and Tools → Connect an app.' },
          { commands: walletCommands },
          { p: 'Run the command shown in bleib for your app. It includes the options your browser needs. Paste the connection code into bleib and confirm the connection. Allow the browser permission and restart the AI app. bleib asks before sharing for each new connection.' },
        ],
      },
      {
        h: 'Built on',
        blocks: [
          { p: 'bleib stands on open work by others. Thank you.' },
          {
            refs: [
              { name: 'Model Context Protocol', href: 'https://modelcontextprotocol.io', v: 'How AI apps on your computer connect to bleib.' },
              { name: 'OpenClaw', href: 'https://docs.openclaw.ai/concepts/memory', v: 'The workspace memory format bleib reads and writes.' },
              { name: 'Hermes Agent', href: 'https://hermes-agent.nousresearch.com', v: 'By Nous Research; uses the same workspace format.' },
              { name: 'Human Context Protocol', href: 'https://github.com/loyalagents/hcp-spec', v: 'By Loyal Agents (Stanford Digital Economy Lab and Consumer Reports); the model for permissions and logs.' },
              { name: 'ISO/IEC TS 27560', href: 'https://www.iso.org/standard/80392.html', v: 'The structure of consent records.' },
              { name: 'W3C Data Privacy Vocabulary', href: 'https://w3id.org/dpv', v: 'The kinds of personal information.' },
              { name: 'OSAP consent receipts', href: 'https://datatracker.ietf.org/doc/draft-zeng-osap-consent-receipts/', v: 'IETF draft; the receipt export.' },
              { name: 'Memory Projection Record', href: 'https://datatracker.ietf.org/doc/draft-ferro-schrock-memory-projection-record/', v: 'IETF draft; a fingerprint of exactly what was released.' },
              { name: 'age', href: 'https://age-encryption.org', v: 'By Filippo Valsorda; the format that encrypts your memories, receipts and backups.' },
            ],
          },
        ],
      },
      {
        h: 'Open-source software in bleib',
        blocks: [
          { p: 'bleib ships with these open parts. Thank you to everyone who made them.' },
          {
            refs: [
              { name: 'Argon2 (argon2-browser)', href: 'https://github.com/antelle/argon2-browser', v: 'By Antelle, MIT licence; the Argon2 reference code is under CC0 1.0 or Apache-2.0. Strengthens your passphrase on your device.' },
              { name: 'Inter', href: 'https://rsms.me/inter/', v: 'By the Inter Project Authors, SIL Open Font License 1.1. The typeface in bleib and on this site.' },
              { name: 'Material Symbols Rounded', href: 'https://fonts.google.com/icons', v: 'By Google, Apache-2.0. The symbols in bleib and on this site.' },
              { name: 'LobeHub Icons', href: 'https://github.com/lobehub/lobe-icons', v: 'By LobeHub, MIT licence. The ChatGPT, Claude and Gemini logos. The logos are trademarks of their owners.' },
              { name: 'age-encryption (typage)', href: 'https://github.com/FiloSottile/typage', v: 'By Filippo Valsorda, BSD-3-Clause. Encrypts your memories, receipts and backups.' },
            ],
          },
          { p: 'Apache-2.0 licence text: apache.org/licenses/LICENSE-2.0.' },
        ],
      },
      {
        h: 'Optional on-device model',
        blocks: [
          { p: 'A separate build, not the store version, can add Smarter suggestions. bleib converted IBM’s model to int8, so it’s smaller and faster, and trained small layers on top, on made-up example drafts, never on anyone’s data. bleib didn’t retrain the model itself.' },
          {
            refs: [
              { name: 'Granite Embedding Multilingual R2 97M', href: 'https://huggingface.co/ibm-granite/granite-embedding-97m-multilingual-r2', v: 'By IBM, Apache-2.0, including its tokenizer.' },
              { name: 'ONNX Runtime Web', href: 'https://onnxruntime.ai', v: 'By Microsoft, MIT licence. Runs the model in your browser.' },
            ],
          },
        ],
      },
      {
        h: 'Licence',
        blocks: [
          {
            rows: [
              { k: 'bleib', v: 'AGPL-3.0-or-later' },
              { k: 'File format, spec and SDK', v: 'Apache-2.0' },
            ],
          },
          { p: 'bleib stays open: anyone who runs a changed version as a service must share their changes. The format and SDK are permissive, so any AI app can integrate bleib freely.' },
        ],
      },
      {
        h: 'Get involved',
        blocks: [{ p: 'The extension, wallet, site and docs are on GitHub at github.com/rouxdutoit/bleib. Open an issue, send a pull request, or write to hello@bleib.dev. Please report security issues to security@bleib.dev, not in public.' }],
      },

    ],
  },
  pricing: {
    title: 'Pricing',
    description: 'bleib is free and open source.',
    intro: ['bleib is free and open source.'],
    sections: [
      { h: 'What’s free', blocks: [{ p: 'The browser extension and the command-line tool are free. See [Works with](/works-with/) for browser support and setup.' }, { p: 'Sync between your computers will be free too when it arrives, with no limit on devices.' }, { p: releaseUpdated.en }] },
    ],
  },
  privacy: {
    title: 'Website privacy',
    description: 'How the bleib website handles your data.',
    intro: [
      'This notice covers the website and early access. See [App privacy](/privacy/app/) for how bleib and its browser extension handle your memory.',
    ],
    sections: [
      {
        h: 'In short',
        blocks: [
          {
            never: [
              'No cookies, no analytics, no tracking.',
              'No third-party requests. Fonts, icons and files are served with this site.',
            ],
          },
        ],
      },
      {
        h: 'Early access',
        blocks: [
          {
            rows: [
              { k: 'What we store', v: 'Your email address, your language and the time you signed up' },
              { k: 'Why', v: 'To tell you when bleib is available' },
              { k: 'Legal basis', v: 'Your consent, Article 6(1)(a) GDPR' },
              { k: 'How long', v: 'Until bleib launches and we have written to you, or until you ask us to delete it' },
              { k: 'Where', v: 'A private Bunny Storage zone in Frankfurt am Main, not replicated (see Hosting)' },
            ],
          },
          { p: 'To stop automated sign-ups, we count attempts per IP address for one minute. The counter is kept only in the server’s memory, under a shortened one-way hash of the address, never the address itself. Each count is deleted within two minutes and is never written to disk or logged. The legal basis is Article 6(1)(f) GDPR, our legitimate interest in protecting the form.' },
          { p: 'Giving us your address is optional. Without it we can’t send you the launch email.' },
          { p: 'You can withdraw your consent at any time by writing to privacy@bleib.dev. We delete your entry and confirm by email. Withdrawing doesn’t affect what we did with your consent before.' },
        ],
      },
      { h: 'Local storage', blocks: [{ p: 'If you switch between light and dark mode, your browser remembers the choice in its local storage. It stays in your browser and is never sent to us. You can clear it in your browser settings.' }] },
      {
        h: 'Hosting',
        blocks: [{ p: 'This site and the early-access list are hosted by BunnyWay d.o.o., Dunajska cesta 165, Ljubljana, Slovenia (bunny.net). The site’s files are stored in Frankfurt am Main, with a copy in Stockholm, and are delivered only from data centres in the European Union. Early-access sign-ups are stored only in Frankfurt. When you open a page, Bunny’s servers receive your IP address and technical request details, such as the requested address and browser information. They use this data to deliver the page and protect the site from attacks. Bunny shortens IP addresses in its logs and deletes the logs after three days. We have a data processing agreement with Bunny under Article 28 GDPR. The legal basis is Article 6(1)(f) GDPR, our legitimate interest in operating a secure and functional site.' },
          { p: 'The name servers for bleib.dev are run by Cloudflare, Inc., 101 Townsend St, San Francisco, CA 94107, USA. They only answer which server to ask for bleib.dev. The pages themselves never pass through Cloudflare. For these lookups Cloudflare usually sees the address of your internet provider’s DNS service, not your own. Transfers to the USA are covered by the EU-US Data Privacy Framework, under which Cloudflare is certified. The legal basis is Article 6(1)(f) GDPR, our legitimate interest in a reliable domain.' }],
      },
      {
        h: 'Contact',
        blocks: [{ p: 'If you email or call, we use your message and contact details to respond. The legal basis is Article 6(1)(b) GDPR for contract-related enquiries and Article 6(1)(f) GDPR for our legitimate interest in answering other enquiries. We delete the data when it is no longer needed, unless the law requires us to keep it longer.' }],
      },
      { h: 'Controller', blocks: [{ address: [...OPERATOR, 'Email privacy@bleib.dev', 'Telephone +49 162 7850608'] }] },
      { h: 'Links to other sites', blocks: [{ p: 'If you follow a link to another site, its privacy policy applies there.' }] },
      {
        h: 'Your rights',
        blocks: [{ p: 'Under the GDPR you can request access (Article 15), rectification (Article 16), erasure (Article 17), restriction of processing (Article 18) and data portability (Article 20). You can object to processing based on legitimate interest (Article 21) and withdraw consent at any time (Article 7(3)). You can lodge a complaint with a supervisory authority (Article 77), for example the Bayerisches Landesamt für Datenschutzaufsicht, Promenade 18, 91522 Ansbach, Germany.' }],
      },
      { h: 'Changes', blocks: [{ p: 'We update this notice when what we do changes. Last updated: 27 November 2026.' }] },
    ],
  },
  appPrivacy: {
    title: 'App privacy',
    description: 'How bleib and its browser extension handle your memory.',
    intro: ['Your memory is encrypted on your device, and you choose what each AI gets. The bleib browser extension has no bleib account, telemetry, analytics or automatic crash reporting. See [Security](/security/) for how encryption, passkeys, receipts and backups work.'],
    sections: [
      {
        h: 'In short',
        blocks: [
          {
            never: [
              'Your memory is encrypted on your device. No bleib server ever receives it.',
              'No account, no tracking, no analytics.',
              'An AI gets only what bleib adds to its message box, and it can read that before you send. Private details always ask first.',
              'Never sold, never used for advertising or credit decisions.',
            ],
          },
        ],
      },
      {
        h: 'What the extension reads',
        blocks: [
          { p: 'bleib works on chatgpt.com, claude.ai and gemini.google.com from the moment you install it, so it can read your drafts there. You can switch it off for any of them in Settings → Chat Access, and bleib pauses on that site. While you import or switch off an AI’s Memory, it also reads the settings page it guides you through.' },
          { p: 'On those sites, bleib checks what you type in the draft, on your device. It finds relevant memories, recognises preferences to save and spots likely secrets, such as passwords or card numbers, before you send. This check runs on your device and doesn’t store what it finds. If you tell bleib something isn’t a secret, it keeps a salted fingerprint of it until you close the browser, so it doesn’t ask again.' },
          { p: 'When you press Ask ChatGPT… (or Claude, Gemini) in bleib, bleib writes its import question in that AI’s chat and presses Send once for you. The question and the answer stay in your chat with that AI, like any message there. bleib reads only the finished memory list in the answer to that question. Private or uncertain memories wait in Review, and you can stop at any time. You can also choose an export file or paste an answer yourself. Importing uses no clipboard permission. Everything is processed on your device, and nothing is uploaded.' },
          { p: 'Suggestions are worked out on your device by a small classifier built into bleib, which learns from your choices on this device. Nothing you write is sent anywhere for this.' },
          { p: 'bleib has access to bleib.dev from install, so your passkey works. If you choose a passkey, your browser saves it under the name bleib.dev, and your password manager or security key holds it. Every passkey setup, unlock and confirmation opens a small page on bleib.dev, so password managers such as Proton Pass and 1Password can handle it. Like any page of this site, bleib’s host sees your IP address and the time of that page load (see [Website privacy](/privacy/)). No memories and no passkey secret are stored on or sent to a server: the secret stays in the page and goes straight to bleib on your device. If bleib.dev can’t be reached, bleib uses your browser’s own passkey prompt. bleib.dev can also ask whether bleib is installed and which version. It learns nothing else.' },
        ],
      },
      {
        h: 'What bleib keeps',
        blocks: [
          { list: [
            'Your memories and entries waiting for review, including their source.',
            'Permissions, details of the AIs you use, and receipts for shares.',
            'Working rules you save. If you turn on rule learning for a coding tool, also encrypted matching features and a fingerprint of each conversation’s ID. A rule is kept as text only once you save it.',
          ] },
          { p: 'bleib encrypts these records in your browser, on your device. No bleib server receives your memory or your drafts.' },
          { p: 'In Chrome and Edge you can turn on automatic backup, and bleib writes an encrypted backup to a folder you choose. In Firefox you save each backup yourself. Backups, recovery kits and exports go only where you save them. Your recovery kit and an export are readable by anyone who opens them, so keep them private.' },
        ],
      },
      {
        h: 'What AI providers can see',
        blocks: [
          { p: 'bleib picks the relevant minimum on your device and saves a receipt before adding anything. As soon as it places details in an AI’s message box, the AI provider can read them, even before you press Send. You can remove them from the draft, but the provider may already have seen them. The provider’s privacy policy applies to what it receives.' },
          { p: 'bleib automatically adds recognised everyday details to your draft on a verified ChatGPT, Claude or Gemini account and, where there is one, a verified workspace. If bleib can’t verify the account or workspace, it asks first. To tell accounts apart, it reads account hints on the page, and the receipt keeps a one-way fingerprint of that hint.' },
          { p: 'Everyday details include your preferred reply style and length, food preferences, and the city where you live or work. They also include simple family facts without names, such as family members’ ages and cities and your marital status, as well as travel preferences, work tools, weekly availability, courses and loyalty memberships without membership numbers.' },
          { p: 'bleib asks before adding health details, names of people close to you, sensitive family matters, religion, politics, sexuality or personal finances. A street address or anything you mark Private needs your approval. Tap Share in the sealed bleib box to add it to the draft.' },
          { p: 'Tap the bleib icon by the message box to see and remove what was added. Remove the same automatically added detail twice on the same AI and bleib learns to leave it out there by default. To make bleib ask about every detail, turn on “Ask before adding everyday details” in Settings → Suggestions.' },
          { p: 'If you connect an AI app on your computer, it starts on Ask and gets only details your choices allow. bleib asks each time before sharing private details. The app may keep or forward what it receives.' },
        ],
      },
      {
        h: 'Working rules in AI apps',
        blocks: [
          { p: 'If you connect a coding tool and turn on rule learning, the tool’s hook passes each prompt you submit to bleib on this device, with a fingerprint of the conversation’s ID. bleib looks for instructions you repeat and suggests them as rules. Nothing leaves your device, and a rule is saved only when you approve it.' },
          { p: 'If you allow it, bleib keeps your everyday rules in the tool’s own rules file, such as CLAUDE.md or AGENTS.md. That copy is plain text, so the tool can read it even while your bleib is locked. Untick the option to stop future writes, and run bleib sync with --remove to delete the copy.' },
        ],
      },
      {
        h: 'What bleib never does',
        blocks: [
          { never: [
            'Sell your data.',
            'Use it for advertising, or pass it to advertisers or analytics services.',
            'Use it to decide on loans or creditworthiness.',
          ] },
          { p: 'bleib uses your data only to run your wallet for you.' },
          { p: 'bleib’s use of user data complies with the [Chrome Web Store User Data Policy](https://developer.chrome.com/docs/webstore/program-policies/user-data-faq), including its [Limited Use](https://developer.chrome.com/docs/webstore/program-policies/limited-use) requirements.' },
        ],
      },
      {
        h: 'Manage your data',
        blocks: [{ p: 'You can review and change your memory and disconnect an AI in bleib. Removing the extension deletes its data from your browser, so save your recovery kit and an encrypted backup first. Files you saved, such as exports and backups, and copies in other tools stay where they are, so delete them there. For copies already held by an AI provider or a connected app, use its own controls.' }],
      },
      {
        h: 'Contact',
        blocks: [{ p: `For questions about bleib and your data, write to privacy@bleib.dev. ${releaseUpdated.en}` }],
      },
    ],
  },
  terms: {
    title: 'Terms of use',
    description: 'Terms for the bleib website and browser extension, and for the hosted wallet and ChatGPT plugin when they open.',
    intro: [
      'These terms cover bleib.dev and the free bleib browser extension, including its pilot versions. They also cover the upcoming hosted bleib wallet at my.bleib.dev and the upcoming bleib plugin in the ChatGPT directory. They apply to any test of these services before they open, too.',
      releaseUpdated.en,
    ],
    sections: [
      {
        h: 'Who provides bleib',
        blocks: [{ p: 'Ruan “Roux” du Toit operates bleib. Contact hello@bleib.dev or find the postal address in the [Legal notice](/impressum/).' }],
      },
      {
        h: 'Using bleib',
        blocks: [{ p: 'The browser extension is free to use and works without a bleib account. It needs a compatible desktop browser. AI integrations also depend on the sites you enable. Providers can change their sites, so an integration may stop working.' }],
      },
      {
        h: 'Using hosted bleib and the ChatGPT plugin',
        blocks: [
          { p: 'Hosted bleib and the ChatGPT plugin aren’t available yet. This section applies once they are, and to anyone who tests them before then.' },
          { p: 'You sign in to the hosted bleib wallet with a passkey. The bleib plugin in the ChatGPT directory connects to your hosted wallet. It can use the supported writing and meal preferences you choose to share. You can see what was shared in Activity and end the connection from the AIs screen.' },
          { p: 'When ChatGPT uses the plugin, OpenAI receives the shared preferences. OpenAI’s terms and your settings in ChatGPT apply to what it receives.' },
          { refs: [{ name: 'Hosted privacy notice', href: 'https://my.bleib.dev/privacy', v: 'What bleib stores, why it is stored, and how to disconnect the plugin or delete your bleib account.' }] },
          { p: 'You can export an encrypted backup from the hosted wallet under Settings. Keep your recovery kit somewhere you can access if you lose access to your passkey or passphrase.' },
        ],
      },
      {
        h: 'Your content and AI services',
        blocks: [
          { p: 'Using bleib does not transfer your rights in your content to us. Only save, import and share information you have the right to use and share.' },
          { p: 'An AI provider can read a detail as soon as bleib adds it to the draft, even before you press Send. Removing the detail from the draft cannot take back anything the provider has already read. The provider’s terms and privacy policy apply to what it receives.' },
        ],
      },
      {
        h: 'Your wallet and backups',
        blocks: [{ p: 'The browser extension keeps your wallet encrypted on your device. Save an encrypted backup and keep your recovery kit somewhere safe before uninstalling or switching browser profiles. Uninstalling removes the wallet from that browser profile. See [App privacy](/privacy/app/) and [Website privacy](/privacy/) for how bleib handles data.' }],
      },
      {
        h: 'Open-source licences',
        blocks: [{ p: 'The licences shipped with the software govern your rights to use, modify and redistribute it. See [Developers](/developers/) for the applicable open-source licences and third-party notices.' }],
      },
      {
        h: 'Your legal rights',
        blocks: [{ p: 'Your statutory rights, including any rights you have as a consumer, remain in effect. Liability is governed by applicable law.' }],
      },
    ],
  },
  impressum: {
    title: 'Legal notice',
    description: 'Legal notice for the bleib website.',
    intro: ['Information under § 5 DDG.'],
    sections: [
      { h: 'Operator', blocks: [{ address: OPERATOR }] },
      { h: 'Contact', blocks: [{ address: ['Email hello@bleib.dev', 'Telephone +49 162 7850608'] }] },
      { h: 'Responsible for content', blocks: [{ p: 'Under § 18(2) MStV.' }, { address: OPERATOR }] },
      { h: 'About bleib', blocks: [{ p: 'bleib is free and open source. See [Works with](/works-with/) for browser requirements and release status. bleib is licensed under AGPL-3.0-or-later. The file format, specification and SDK are under Apache-2.0. Open-source software and models in bleib are credited on the Developers page.' }, { p: releaseUpdated.en }] },
    ],
  },
};

const de: Docs = {
  why: {
    title: 'Warum bleib',
    description: 'Was KI-Assistenten aus einem Jahr alltäglicher Fragen über dich lernen, und warum dieses Gedächtnis dir gehören sollte.',
    intro: [
      'Jede KI, mit der du sprichst, macht sich Notizen über dich. Nach einem Jahr ist das mehr, als du den meisten Menschen erzählen würdest.',
      'So viel könnte eine KI über eine erfundene Person wissen. Jedes Detail ist von der Art, die Menschen täglich mit KI teilen.',
    ],
    sections: [
      {
        id: 'beispiel',
        h: 'Ein Jahr Fragen, gespeichert',
        blocks: [
          {
            memory: {
              title: 'Was eine KI über Lena weiß',
              note: 'Beispiel. Lena ist erfunden.',
              from: 'Aus',
              quotes: ['„', '“'],
              groups: [
                { h: 'Ihr Leben', items: [
                  { t: 'Wohnt mit ihrem Partner Tom in Leipzig', q: 'Gute Brunch-Cafés in Leipzig für zwei?' },
                  { t: 'Ihr Vater ist im März gestorben', q: 'Wie schreibe ich eine Trauerrede für meinen Vater?' },
                ] },
                { h: 'Gesundheit', items: [
                  { t: 'Nimmt täglich Sertralin', q: 'Ist ein Glas Wein mit Sertralin okay?' },
                  { t: 'Versucht seit letztem Sommer, schwanger zu werden', q: 'Wie lange dauert es mit 34 meist, schwanger zu werden?' },
                ] },
                { h: 'Geld', items: [
                  { t: 'Verdient etwa 4.100 € brutto im Monat', q: 'Sind 4.100 € brutto ein gutes Gehalt als UX-Researcherin?' },
                  { t: 'Hat noch 7.800 € Autokredit', q: 'Soll ich meinen Autokredit früher abzahlen? Noch 7.800 €.' },
                ] },
                { h: 'Arbeit', items: [
                  { t: 'Bewirbt sich woanders, ihre Chefin weiß nichts', q: 'Wie nehme ich mir für ein Vorstellungsgespräch frei, ohne den Grund zu nennen?' },
                  { t: 'Überlegt, ihre Chefin bei HR zu melden', q: 'Ist diese Nachricht meiner Chefin Belästigung?' },
                ] },
                { h: 'Überzeugungen und Familie', items: [
                  { t: 'Ist 2021 aus der Kirche ausgetreten', q: 'Zahle ich nach dem Austritt noch Kirchensteuer?' },
                  { t: 'Schwankt bei der nächsten Wahl zwischen zwei Parteien', q: 'Vergleich die Wohnungspolitik von Grünen und SPD.' },
                  { t: 'Spricht seit Weihnachten nicht mit ihrem Bruder', q: 'Wie entschuldige ich mich nach einem großen Streit bei meinem Bruder?' },
                ] },
              ],
            },
          },
          { p: 'Nichts davon war ein Geständnis. Alles kam aus gewöhnlichen Fragen, gestellt, um etwas zu erledigen.' },
        ],
      },
      {
        h: 'Mehr als eine Gedächtnisliste',
        blocks: [
          { list: [
            'Der Datenexport von ChatGPT, Claude oder Gemini enthält auch deine Chats, Wort für Wort, oft bis zum allerersten.',
            'Gesundheit, Religion und politische Meinungen sind laut DSGVO besondere Kategorien personenbezogener Daten. Mit KI teilen Menschen sie, ohne nachzudenken.',
            'Jede KI hat ihre eigene Kopie. Dasselbe Bild von dir liegt also mehrfach vor, an Orten, an die du selten schaust.',
            'Die meisten sehen nichts davon, denn dafür muss man einen Export anfordern.',
          ] },
        ],
      },
      {
        h: 'Was bleib ändert',
        blocks: [
          { p: 'Deine KI merkt sich dich schon. bleib macht dieses Gedächtnis zu deinem.' },
          { never: [
            'Dein Gedächtnis liegt in deinem bleib, verschlüsselt auf deinem Gerät. Nur dein Schlüssel öffnet es.',
            'Du siehst jedes Detail und kannst alles ändern oder löschen.',
            'Jede KI bekommt nur, was eine Anfrage braucht, und ein Beleg zeigt, was geteilt wurde.',
            'Gesundheit und andere sensible Details fragen immer zuerst.',
            'Du kannst das Gedächtnis jeder KI ausschalten und alles in bleib behalten.',
          ] },
        ],
      },
      {
        h: 'Sieh nach, was sie über dich speichern',
        blocks: [
          { p: 'Nach der DSGVO kannst du von jedem Anbieter kostenlos eine Kopie deiner Daten verlangen. bleib liest diese Exporte auf deinem Gerät.' },
          { refs: [
            { name: 'ChatGPT', href: 'https://help.openai.com/de-de/articles/7260999-exporting-your-chatgpt-history-and-data', v: 'Einstellungen, Datenkontrollen, Daten exportieren.' },
            { name: 'Claude', href: 'https://support.claude.com/de/articles/9450526-exportieren-sie-ihre-claude-daten', v: 'Einstellungen, Datenschutz, Daten exportieren.' },
            { name: 'Gemini', href: 'https://takeout.google.com/', v: 'Google Takeout, dann Meine Aktivitäten, Gemini-Apps.' },
          ] },
        ],
      },
    ],
  },
  how: {
    title: 'So funktioniert’s',
    visual: 'import',
    description: 'Dein Gedächtnis bleibt auf deinem Gerät. Du teilst nur, was die KI für die Anfrage braucht.',
    intro: [
      'bleib bewahrt dein Gedächtnis auf deinem Gerät auf. Jede KI bekommt nur das, was sie für die jeweilige Anfrage braucht.',
      'Unter [Kompatibilität](/de/kompatibilitaet/) siehst du, welche Browser bleib unterstützt und was als Nächstes kommt.',
      releaseUpdated.de,
    ],
    hub: [
      { to: 'permissions', t: 'Berechtigungen', d: 'Wann bleib dich vor dem Teilen fragt.', icon: 'check' },
      { to: 'receipts', t: 'Belege', d: 'Was bleib mit wem geteilt hat.', icon: 'fingerprint' },
      { to: 'works', t: 'Kompatibilität', d: 'ChatGPT, Claude und Gemini.', icon: 'code' },
      { to: 'standards', t: 'Standards', d: 'Die offenen Formate von bleib.', icon: 'verified_user' },
    ],
    sections: [
      {
        id: 'memory',
        h: 'Dein Gedächtnis',
        blocks: [{ p: 'Deine Vorlieben und alles, was deine KIs über dich wissen sollen, an einem Ort. Dein Gedächtnis ist auf deinem Gerät verschlüsselt, und du kannst es jederzeit lesen und ändern.' }],
      },
      {
        id: 'proposals',
        h: 'Beim Schreiben speichern',
        blocks: [
          { p: 'Schreib im Chat zum Beispiel „Ich buche immer einen Gangplatz“, und bleib speichert es im Hintergrund. So speichert bleib alltägliche Vorlieben wie Sitzplatz, Ernährung, Getränke, Maßeinheiten, Antwortlänge und Ton. Jede davon findest du in deinem bleib. Dort kannst du sie ändern oder löschen.' },
          { p: 'Anderes KI-Gedächtnis schreibt sich aus deinen Chats von selbst, an Orten, an die du selten schaust. bleib hält alles an einem Ort, den du lesen, ändern und löschen kannst.' },
          { p: 'Bei allem Sensiblen fragt bleib vorher, direkt im Chat: „In bleib speichern?“ Das gilt für Gesundheit, Geld, Namen von Menschen, die dir nahestehen, eine Straßenadresse und alles, was bleib nicht sicher einordnen kann. Was du so speicherst, bleibt privat. Bevor bleib es teilt, fragt es dich jedes Mal.' },
          { p: 'Du kannst auch mitnehmen, was ChatGPT, Claude und Gemini über dich wissen. Wenn du einen Import startest, fragt bleib die KIs, die du auswählst, was sie gespeichert haben. Du prüfst die Antworten. Du kannst eine Antwort auch selbst in bleib einfügen. Oder du nutzt den Datenexport des Anbieters (bei Gemini Google Takeout) und ziehst die Datei in bleib. bleib liest alles auf deinem Gerät, und du behältst, was stimmt.' },
        ],
      },
      {
        id: 'off',
        visual: 'memory-off',
        h: 'Schalte ihr Gedächtnis aus',
        blocks: [
          { p: 'Sind deine Erinnerungen in deinem bleib, kannst du das Gedächtnis in ChatGPT, Claude und Gemini ausschalten. Nach deinem einen Tipp holt bleib die Gedächtnis-Einstellungen der KI nach vorn und schaltet es dort vor deinen Augen aus, dann prüft bleib, ob es wirklich aus ist. Hat sich die Seite geändert, zeigt bleib dir den Schalter, und du schaltest es selbst aus.' },
          { p: 'Der Import kopiert, was der Anbieter verfügbar macht; die Originale werden nicht gelöscht. Ausschalten ist nicht löschen: Was die KI schon gespeichert hat, bleibt dort in deinem Konto, bis du es in ihren Einstellungen löschst. bleib löscht nie etwas für dich.' },
        ],
      },
      {
        id: 'permissions',
        h: 'Nur das Nötige teilen',
        blocks: [
          { p: 'bleib sucht auf deinem Gerät nach Angaben, die zu deiner Anfrage passen. Wenn bleib dein Konto bei ChatGPT, Claude oder Gemini und gegebenenfalls deinen Arbeitsbereich eindeutig erkennt, fügt es erkannte Alltagsangaben automatisch in deinen Entwurf ein. Kann bleib das Ziel nicht sicher erkennen, fragt es zuerst nach.' },
          { p: 'Dazu gehören zum Beispiel der Ton und die Länge, die du dir für Antworten wünschst, deine Essensvorlieben und die Stadt, in der du wohnst oder arbeitest. Auch einfache Familienangaben ohne Namen können dazukommen, etwa wie alt deine Angehörigen sind, in welchen Städten sie wohnen und welchen Familienstand du hast. Dazu kommen Reisevorlieben, Werkzeuge für die Arbeit, deine freien Zeiten im Lauf der Woche, Kurse und Mitgliedschaften in Bonusprogrammen ohne Mitgliedsnummer.' },
          { p: 'Bei Angaben zu Gesundheit, sensiblen Familienangelegenheiten, Religion, Politik, Sexualität und persönlichen Finanzen sowie bei Namen von Menschen, die dir nahestehen, fragt bleib vor dem Einfügen nach. Eine Straßenadresse oder eine als „Privat“ markierte Angabe kommt erst in den Entwurf, wenn du in der abgeschirmten bleib-Box auf „Teilen“ tippst.' },
          { p: 'Die KI-Website kann eine Angabe lesen, sobald sie im Entwurf steht, noch bevor du auf „Senden“ tippst. Über das bleib-Symbol am Eingabefeld siehst du, was hinzugefügt wurde, und kannst es entfernen. Entfernst du dieselbe automatisch eingefügte Angabe bei derselben KI zweimal, merkt sich bleib, dass es sie dort künftig auslassen soll.' },
          { p: 'Soll bleib bei jeder Angabe nachfragen? Aktiviere unter Einstellungen → Vorschläge „Vor dem Hinzufügen von Alltagsangaben fragen“.' },
        ],
      },
      {
        id: 'suggestions',
        h: 'Vorschläge auf deinem Gerät',
        blocks: [
          { p: 'bleib wählt mit einer kleinen Klassifizierung, die in der Erweiterung steckt, und einfachen Regeln für Alltagsaufgaben aus, was ein Chat braucht: Reisen, Essen, Bewerbungen, Ausgehen, Lernen und Gesundheit. Dabei lernt es aus deinen Entscheidungen, auf diesem Gerät. Nichts, was du schreibst, wird dafür irgendwohin gesendet.' },
          { p: 'Nichts, womit bleib auswählt, sendet, was du schreibst, von deinem Gerät weg. bleib liest die Antworten der KI nie von sich aus, und die Prüfung vor dem Senden folgt festen Regeln auf deinem Gerät.' },
        ],
      },
      {
        id: 'door',
        h: 'Einen neuen Chat beginnen',
        blocks: [{ p: 'Schreib deine Nachricht wie gewohnt. Passt etwas aus deinem bleib, fügt bleib es als kurze „Über mich“-Zeile in deinen Entwurf ein. Ein kleines bleib-Zeichen links am Eingabefeld zeigt, dass etwas hinzugefügt wurde. Tipp darauf, um zu sehen, was hinzugefügt wurde, oder um eine Angabe herauszunehmen. Wann du sendest, entscheidest du. Ändert sich eine Seite, pausiert bleib, bis es sie wieder erkennt.' }],
      },
      {
        id: 'receipts',
        h: 'Ein Beleg für jede Freigabe',
        blocks: [{ p: 'Unter „Aktivität“ in bleib siehst du, was bleib wann für welche KI eingefügt hat.' }],
      },
      {
        id: 'limits',
        h: 'Geteilt beim Einfügen',
        blocks: [{ p: 'Die Website kann den Text lesen, sobald bleib ihn einfügt. Du kannst ihn aus deinem Entwurf entfernen. Die Website kann ihn dann schon gesehen haben.' }],
      },
      {
        id: 'compare',
        h: 'bleib im Vergleich',
        blocks: [
          { p: 'Wenn du nur ChatGPT nutzt, kannst du dort das Gedächtnis ausschalten und wie gewohnt weiterchatten. Die Erinnerungen, die du behalten möchtest, liegen in deinem eigenen bleib-Wallet. Wenn eine Angabe nützlich ist, entscheidest du, was in den Chat kommt.' },
          { compare: memoryComparison('de') },
        ],
      },
      {
        id: 'recovery',
        h: 'Dein Gedächtnis zurückholen',
        blocks: [{ p: 'Wenn bleib anbietet, dein bleib zu schützen, speichere beide Dateien: dein Wiederherstellungspaket und eine verschlüsselte Sicherung. Bewahre sie außerhalb dieses Computers auf. Um dein bleib in einem neuen Browser wiederherzustellen, brauchst du beide. Das Wiederherstellungspaket ist eine lesbare Textdatei, die dein bleib öffnet, also halte es privat. Bis du beide gespeichert hast, liegen deine Erinnerungen nur auf diesem Gerät.' }],
      },
    ],
  },
  works: {
    title: 'Funktioniert mit deiner KI',
    visual: 'portability',
    description: 'Nutze dein Gedächtnis in ChatGPT, Claude und Gemini.',
    intro: [
      'Die Browser-Erweiterung von bleib gibt es kostenlos im Chrome Web Store, bei Firefox Add-ons und bei Microsoft Edge Add-ons.',
      releaseUpdated.de,
    ],
    sections: [
      {
        h: 'Browser-Erweiterung',
        blocks: [
          { refs: STORES.de },
          { p: 'Für Passkeys brauchst du Firefox 150 oder neuer.' },
          {
            tiles: [
              { t: 'ChatGPT', d: 'chatgpt.com', ai: 'ChatGPT' },
              { t: 'Claude', d: 'claude.ai', ai: 'Claude' },
              { t: 'Gemini', d: 'gemini.google.com', ai: 'Gemini' },
            ],
          },
          { p: 'Auf diesen Seiten fügt bleib passende Alltagsangaben wie deine Ernährung oder deine Stadt von selbst in deine Nachricht ein. Bevor es etwas Sensibles einfügt, fragt es dich. Ändert sich eine Seite, pausiert bleib, bis es sie wieder erkennt.' },
        ],
      },
      {
        id: 'status',
        h: 'Jetzt verfügbar und als Nächstes',
        blocks: [
          { rows: AVAILABILITY.de },
          { p: 'Bis der Abgleich kommt, liegt dein bleib in einem Browser. Um es umzuziehen, speichere deine verschlüsselte Sicherung und dein Wiederherstellungspaket und stelle beides im anderen Browser wieder her.' },
        ],
      },
      {
        h: 'KI-Apps auf deinem Rechner',
        blocks: [
          { p: 'Vorschau: Das Befehlszeilenprogramm von bleib gibt es auf npm. Ist die Browser-Erweiterung installiert, verbindet es Claude Desktop, Claude Code, Codex CLI, Cursor und Gemini CLI mit deinem bleib. Die Einrichtung braucht noch ein paar Schritte im Terminal. Bevor bleib zum ersten Mal mit einer neuen App teilt, fragt es dich.' },
          { p: 'Die Befehle und die Anleitung findest du unter [Für Entwickler](/de/entwickler/#cli).' },
        ],
      },
    ],
  },
  permissions: {
    title: 'Berechtigungen',
    visual: 'private',
    description: 'Entscheide, was jede KI aus deinem Gedächtnis sehen darf.',
    intro: ['bleib prüft auf deinem Gerät, welche Angaben zu deiner Anfrage passen. Wenn bleib dein Konto bei ChatGPT, Claude oder Gemini und gegebenenfalls deinen Arbeitsbereich eindeutig erkennt, fügt es erkannte Alltagsangaben automatisch in deinen Entwurf ein. Kann bleib das Konto oder den Arbeitsbereich nicht sicher erkennen, fragt es vor dem Einfügen nach.'],
    sections: [
      {
        h: 'Du entscheidest',
        blocks: [
          { p: 'bleib kann automatisch ergänzen, welchen Ton und welche Länge du bei Antworten magst, was du gern isst und in welcher Stadt du wohnst oder arbeitest. Dazu gehören auch einfache Familienangaben ohne Namen, etwa wie alt deine Angehörigen sind, in welchen Städten sie wohnen oder welchen Familienstand du hast. Auch deine Reisevorlieben, Werkzeuge für die Arbeit, freie Zeiten in der Woche, Kurse und Mitgliedschaften in Bonusprogrammen ohne Mitgliedsnummer kommen dafür infrage.' },
          { p: 'Aktiviere unter Einstellungen → Vorschläge „Vor dem Hinzufügen von Alltagsangaben fragen“. Dann zeigt dir bleib jede Angabe zuerst, und mit „Hinzufügen“ kommt sie in diesen Entwurf.' },
          { p: 'Die KI-Website kann eine Angabe lesen, sobald sie im Entwurf steht, noch bevor du auf „Senden“ tippst. Tipp auf das bleib-Symbol am Eingabefeld, um zu sehen, was hinzugefügt wurde, und einzelne Angaben zu entfernen. Die Website kann sie dann schon gelesen haben.' },
          { p: 'Entfernst du dieselbe automatisch eingefügte Angabe bei derselben KI zweimal, fügt bleib sie dort nicht mehr ein. Unter Einstellungen → Vorschläge kannst du sie wieder zulassen.' },
        ],
      },
      {
        h: 'Bei sensiblen Angaben fragt bleib jedes Mal',
        blocks: [
          { p: 'bleib fragt vor dem Einfügen nach, wenn es um Gesundheit, Namen von Menschen, die dir nahestehen, sensible Familienangelegenheiten, Religion, Politik, Sexualität oder persönliche Finanzen geht.' },
          { p: 'Eine Straßenadresse und alles, was du als „Privat“ markierst, gibst du in einer abgeschirmten bleib-Box mit „Teilen“ frei. Sobald die Angabe dann im Entwurf steht, kann die KI-Website sie lesen.' },
        ],
      },
      {
        h: 'Zugriff ändern',
        blocks: [{ p: 'Du kannst Berechtigungen jederzeit ändern oder eine KI trennen. Das gilt für künftige Anfragen. Was der KI-Anbieter schon erhalten hat, kann er weiterhin gespeichert haben.' }],
      },
    ],
  },
  receipts: {
    title: 'Belege',
    visual: 'receipt',
    description: 'Sieh nach, was bleib aus deinem Gedächtnis geteilt hat.',
    intro: ['Bevor bleib etwas einfügt, speichert es einen verschlüsselten Beleg auf deinem Gerät. Erst dann kommt der Text in deinen Entwurf.'],
    sections: [
      {
        h: 'Was auf dem Beleg steht',
        blocks: [
          {
            rows: [
              { k: 'Wer und wohin', v: 'Die KI und das Ziel, das bleib kannte.' },
              { k: 'Was und wofür', v: 'Der genaue Wortlaut und der angegebene Zweck der Anfrage.' },
              { k: 'Wann und wie', v: 'Der Zeitpunkt und die Berechtigung für die Freigabe.' },
            ],
          },
        ],
      },
      {
        h: 'Im Chatentwurf',
        blocks: [{ p: 'Ein Beleg zeigt, was bleib für deinen Entwurf freigegeben hat, nicht, was du gesendet hast. Ändert sich der Entwurf im letzten Moment, kann es einen Beleg geben, obwohl bleib den Text nicht einfügen konnte. Unter „Aktivität“ steht dann „Einfügen nicht bestätigt“. Entfernst du die Zeile, bleibt der Beleg erhalten, egal ob du abschickst.' }],
      },
      {
        h: 'Prüfen oder exportieren',
        blocks: [{ p: 'Deine Belege sind verschlüsselt. Jeder ist mit dem vorherigen verknüpft, damit bleib Änderungen erkennen kann. Du kannst die Freigaben mit digitalen Fingerabdrücken der geteilten Texte exportieren.' }],
      },
    ],
  },
  standards: {
    title: 'Standards und Formate',
    description: 'Die offenen Formate für Verbindungen, dein Gedächtnis und Belege.',
    intro: ['Mit offenen Standards können andere Tools andocken. Du kannst nachvollziehen, wie bleib dein Gedächtnis speichert und teilt.', releaseUpdated.de],
    sections: [
      {
        h: 'KI verbinden',
        blocks: [{ p: 'KI-Apps auf deinem Rechner verbinden sich über das Model Context Protocol (MCP) mit deinem bleib im Browser. Das [Befehlszeilenprogramm von bleib](/de/entwickler/#cli) richtet das ein. Es ist eine Vorschau auf npm und braucht die Browser-Erweiterung.' }],
      },
      {
        h: 'Dein Gedächtnis speichern',
        blocks: [{ p: 'bleib versiegelt jede Erinnerung, deine Belege und deine Sicherungen in deinem Browser mit age, mit hybriden Post-Quanten-Schlüsseln (ML-KEM-768 mit X25519). Der Schlüssel dazu liegt mit AES-256-GCM verschlüsselt vor, unter einem Schlüssel, den Argon2id aus deiner Passphrase ableitet oder HKDF-SHA-256 aus dem PRF-Ergebnis deines Passkeys. Die Datenexporte von ChatGPT, Claude und Gemini liest bleib auf deinem Gerät.' }],
      },
      {
        h: 'Belege exportieren',
        blocks: [{ p: 'Beim Export nutzt bleib Kategorien aus dem W3C Data Privacy Vocabulary. Das Format für Freigaben orientiert sich an ISO/IEC TS 27560.' }],
      },
    ],
  },
  security: {
    title: 'Sicherheit und Datenschutz',
    visual: 'import',
    description: 'Wie bleib dein Gedächtnis bei dir hält: Verschlüsselung, Passkeys, Belege und Sicherungen, in einfachen Worten.',
    intro: ['Niemand kann dir dein Gedächtnis nehmen. Es liegt verschlüsselt auf deinem Gerät, und bleib funktioniert ohne einen Server von uns. Jede Freigabe hinterlässt einen Beleg.', releaseUpdated.de],
    cta: { label: 'Sicherheitslücke melden', href: SECURITY_MAIL },
    sections: [
      {
        id: 'encryption',
        h: 'Post-Quanten-Verschlüsselung auf deinem Gerät',
        blocks: [
          { p: 'bleib verschlüsselt jede Erinnerung, deine Berechtigungen und deine Belege auf deinem Gerät, bevor es sie in deinem Browser speichert. Dafür nutzt es age, ein offenes Verschlüsselungsformat, mit hybriden Post-Quanten-Schlüsseln: ML-KEM-768 zusammen mit X25519. Deine Daten bleiben geschützt, solange eines der beiden Verfahren hält, auch gegen künftige Quantencomputer. „Post-Quanten“ bezieht sich hier auf die Verschlüsselung deiner gespeicherten Daten, nicht auf Signaturen.' },
          { p: 'Der Schlüssel, der dein bleib öffnet, ist selbst mit AES-256-GCM verschlüsselt, unter einem Schlüssel, den Argon2id aus deiner Passphrase oder HKDF-SHA-256 aus dem PRF-Ergebnis deines Passkeys ableitet. Auch dein Wiederherstellungspaket öffnet dein bleib, bewahre es also sicher auf. Stellst du „Automatisch sperren“ auf „Nie“, bleibt dein bleib entsperrt: Wer diesen Browser nutzt, kann es öffnen. Kein bleib-Server erhält je dein Gedächtnis.' },
        ],
      },
      {
        h: 'Passphrase oder Passkey',
        blocks: [{ p: 'Du öffnest dein bleib mit einer Passphrase, einem Passkey oder beidem. Ein Passkey liegt in deinem Passwortmanager oder auf deinem Sicherheitsschlüssel, unter dem Namen bleib.dev. bleib.dev sieht dein Gedächtnis nie. In Firefox brauchen Passkeys Version 150 oder neuer.' }],
      },
      {
        h: 'Ein Beleg für jede Freigabe',
        blocks: [{ p: 'Bevor bleib etwas in einen Chat einfügt, schreibt es einen Beleg: was an welche KI ging und wann. Jeder Beleg ist mit dem vorigen verknüpft, so merkt bleib, wenn einer verändert oder entfernt wurde.' }],
      },
      {
        h: 'Sicherungen in deiner Hand',
        blocks: [{ p: 'Dein Wiederherstellungspaket und eine verschlüsselte Sicherung sind Dateien, die du selbst speicherst, nicht auf diesem Computer. Um dein bleib in einem neuen Browser wiederherzustellen, brauchst du beide, und bleib behält von keiner eine Kopie. In Chrome und Edge kann bleib Sicherungen auch in einem Ordner deiner Wahl ablegen. Das Wiederherstellungspaket öffnet dein bleib, also halte es privat.' }],
      },
      {
        h: 'Wenn es bleib nicht mehr gibt',
        blocks: [{ p: 'bleib braucht keinen Server von uns, um zu funktionieren. Gäbe es bleib morgen nicht mehr, liefe die Erweiterung auf deinem Computer weiter. „Alles exportieren“ speichert deine Erinnerungen und Belege als lesbare Datei. Deine Sicherung nutzt age, ein offenes Verschlüsselungsformat. Den Code für die Erweiterung, das Wallet und die Website findest du auf GitHub.' }],
      },
      {
        h: 'Worauf bleib sich verlässt',
        blocks: [{ p: 'bleib bewahrt dein Gedächtnis verschlüsselt in deinem Browserprofil auf und entsperrt es nur für dich. Es verlässt sich auf deinen Browser und dein Benutzerkonto auf dem Gerät. Wer beides kontrolliert, könnte sehen, was bleib anzeigt, solange es entsperrt ist.' }],
      },
      {
        h: 'Auf der Website eines KI-Anbieters',
        blocks: [{ p: 'Sobald bleib Text in den Entwurf einfügt, können die Website und andere Erweiterungen mit Zugriff auf die Seite ihn lesen.' }],
      },
      {
        h: 'Sicherheitslücke melden',
        blocks: [{ p: 'Schreib an security@bleib.dev.' }],
      },
    ],
  },
  developers: {
    title: 'Für Entwickler',
    description: 'KI-Apps auf deinem Rechner verbinden, MCP und offene Formate.',
    intro: ['Mit bleib gehören deine KI-Erinnerungen dir. Du bewahrst sie in einem verschlüsselten Wallet auf und entscheidest, was du behältst und was jede App sehen darf. bleib ist kostenlos und quelloffen. Welche Browser du nutzen kannst, steht unter [Kompatibilität](/de/kompatibilitaet/).', releaseUpdated.de],
    cta: { label: 'Auf GitHub anzeigen', href: GITHUB_URL },
    sections: [
      {
        id: 'roadmap',
        h: 'Entwicklungsfahrplan',
        blocks: [
          { p: 'bleib kommt in Schritten. Heute gibt es die Browser-Erweiterung. Als Nächstes kommt der Abgleich zwischen deinen Computern.' },
          { rows: AVAILABILITY.de },
        ],
      },
      {
        id: 'cli',
        h: 'KI-Apps auf deinem Rechner verbinden',
        blocks: [
          { refs: [{ name: '@bleib/wallet auf npm', href: INSTALL.walletCli.url, v: `Vorschau, Version ${INSTALL.walletCli.version}. Du brauchst Node.js 22.12 oder neuer.` }] },
          { p: 'Der erste Befehl zeigt dir, was das Programm kann. Um eine installierte KI-App zu verbinden, brauchst du die Browser-Erweiterung. Öffne bleib und wähle Einstellungen → KIs und Programme → App verbinden.' },
          { commands: walletCommands },
          { p: 'Führe den Befehl aus, den bleib für deine App anzeigt. Er enthält die passenden Optionen für deinen Browser. Füge den Verbindungscode in bleib ein und bestätige die Verbindung. Erlaube den Zugriff im Browser und starte die KI-App neu. Bei jeder neuen Verbindung fragt bleib vor dem Teilen nach.' },
        ],
      },
      {
        h: 'Baut auf',
        blocks: [
          { p: 'bleib baut auf offener Arbeit anderer auf. Danke.' },
          {
            refs: [
              { name: 'Model Context Protocol', href: 'https://modelcontextprotocol.io', v: 'Wie sich KI-Apps auf deinem Rechner mit bleib verbinden.' },
              { name: 'OpenClaw', href: 'https://docs.openclaw.ai/concepts/memory', v: 'Das Workspace-Format für Erinnerungen, das bleib liest und schreibt.' },
              { name: 'Hermes Agent', href: 'https://hermes-agent.nousresearch.com', v: 'Von Nous Research; nutzt dasselbe Workspace-Format.' },
              { name: 'Human Context Protocol', href: 'https://github.com/loyalagents/hcp-spec', v: 'Von Loyal Agents (Stanford Digital Economy Lab und Consumer Reports); das Modell für Berechtigungen und Protokolle.' },
              { name: 'ISO/IEC TS 27560', href: 'https://www.iso.org/standard/80392.html', v: 'Der Aufbau von Einwilligungsnachweisen.' },
              { name: 'W3C Data Privacy Vocabulary', href: 'https://w3id.org/dpv', v: 'Die Arten persönlicher Informationen.' },
              { name: 'OSAP consent receipts', href: 'https://datatracker.ietf.org/doc/draft-zeng-osap-consent-receipts/', v: 'IETF-Entwurf; der Export der Belege.' },
              { name: 'Memory Projection Record', href: 'https://datatracker.ietf.org/doc/draft-ferro-schrock-memory-projection-record/', v: 'IETF-Entwurf; ein Fingerabdruck genau dessen, was weitergegeben wurde.' },
              { name: 'age', href: 'https://age-encryption.org', v: 'Von Filippo Valsorda; das Format, das deine Erinnerungen, Belege und Sicherungen verschlüsselt.' },
            ],
          },
        ],
      },
      {
        h: 'Open-Source-Software in bleib',
        blocks: [
          { p: 'bleib enthält diese offenen Bausteine. Danke an alle, die sie gebaut haben.' },
          {
            refs: [
              { name: 'Argon2 (argon2-browser)', href: 'https://github.com/antelle/argon2-browser', v: 'Von Antelle, MIT-Lizenz; der Argon2-Referenzcode steht unter CC0 1.0 oder Apache-2.0. Stärkt deine Passphrase auf deinem Gerät.' },
              { name: 'Inter', href: 'https://rsms.me/inter/', v: 'Von den Inter Project Authors, SIL Open Font License 1.1. Die Schrift in bleib und auf dieser Website.' },
              { name: 'Material Symbols Rounded', href: 'https://fonts.google.com/icons', v: 'Von Google, Apache-2.0. Die Symbole in bleib und auf dieser Website.' },
              { name: 'LobeHub Icons', href: 'https://github.com/lobehub/lobe-icons', v: 'Von LobeHub, MIT-Lizenz. Die Logos von ChatGPT, Claude und Gemini. Die Logos sind Marken ihrer Inhaber.' },
              { name: 'age-encryption (typage)', href: 'https://github.com/FiloSottile/typage', v: 'Von Filippo Valsorda, BSD-3-Clause. Verschlüsselt deine Erinnerungen, Belege und Sicherungen.' },
            ],
          },
          { p: 'Lizenztext Apache-2.0: apache.org/licenses/LICENSE-2.0.' },
        ],
      },
      {
        h: 'Optionales Modell auf dem Gerät',
        blocks: [
          { p: 'Eine eigene Version, nicht die aus den Stores, kann „Klügere Vorschläge“ mitbringen. bleib hat IBMs Modell in int8 umgewandelt, damit es kleiner und schneller ist, und kleine Schichten darauf trainiert, mit erfundenen Beispielentwürfen, nie mit Daten von Menschen. Das Modell selbst hat bleib nicht neu trainiert.' },
          {
            refs: [
              { name: 'Granite Embedding Multilingual R2 97M', href: 'https://huggingface.co/ibm-granite/granite-embedding-97m-multilingual-r2', v: 'Von IBM, Apache-2.0, einschließlich Tokenizer.' },
              { name: 'ONNX Runtime Web', href: 'https://onnxruntime.ai', v: 'Von Microsoft, MIT-Lizenz. Führt das Modell in deinem Browser aus.' },
            ],
          },
        ],
      },
      {
        h: 'Lizenz',
        blocks: [
          {
            rows: [
              { k: 'bleib', v: 'AGPL-3.0-or-later' },
              { k: 'Dateiformat, Spezifikation und SDK', v: 'Apache-2.0' },
            ],
          },
          { p: 'bleib bleibt offen: Wer eine veränderte Version als Dienst betreibt, muss die Änderungen teilen. Format und SDK sind frei nutzbar, damit jede KI-App bleib einbinden kann.' },
        ],
      },
      {
        h: 'Mitmachen',
        blocks: [{ p: 'Erweiterung, Wallet, Website und Dokumentation findest du auf GitHub unter github.com/rouxdutoit/bleib. Eröffne ein Issue, schick einen Pull Request oder schreib an hello@bleib.dev. Sicherheitslücken bitte an security@bleib.dev melden, nicht öffentlich.' }],
      },

    ],
  },
  pricing: {
    title: 'Preise',
    description: 'bleib ist kostenlos und quelloffen.',
    intro: ['bleib ist kostenlos und quelloffen.'],
    sections: [
      { h: 'Was kostenlos ist', blocks: [{ p: 'Die Browser-Erweiterung und das Befehlszeilenprogramm sind kostenlos. Unter [Kompatibilität](/de/kompatibilitaet/) findest du Infos zu Browsern und zur Einrichtung.' }, { p: 'Auch der Abgleich zwischen deinen Computern wird kostenlos, wenn er kommt, für beliebig viele Geräte.' }, { p: releaseUpdated.de }] },
    ],
  },
  privacy: {
    title: 'Datenschutz der Website',
    description: 'Wie die Website von bleib mit deinen Daten umgeht.',
    intro: [
      'Hier erfährst du, welche Daten die Website verarbeitet, auch bei der Anmeldung für den frühen Zugang. Wie bleib und die Browser-Erweiterung mit deinem Gedächtnis umgehen, steht unter [Datenschutz in der App](/de/datenschutz/app/).',
    ],
    sections: [
      {
        h: 'Kurz gesagt',
        blocks: [
          {
            never: [
              'Keine Cookies, keine Analyse, kein Tracking.',
              'Keine Anfragen an Dritte. Schriften, Symbole und Dateien werden mit dieser Website ausgeliefert.',
            ],
          },
        ],
      },
      {
        h: 'Früher Zugang',
        blocks: [
          {
            rows: [
              { k: 'Was wir speichern', v: 'Deine E-Mail-Adresse, deine Sprache und den Zeitpunkt der Anmeldung' },
              { k: 'Wozu', v: 'Um dir Bescheid zu geben, sobald bleib verfügbar ist' },
              { k: 'Rechtsgrundlage', v: 'Deine Einwilligung, Art. 6 Abs. 1 lit. a DSGVO' },
              { k: 'Wie lange', v: 'Bis bleib startet und wir dir geschrieben haben, oder bis du die Löschung verlangst' },
              { k: 'Wo', v: 'Ein privater Bunny-Storage-Bereich in Frankfurt am Main, ohne Kopien an anderen Orten (siehe Hosting)' },
            ],
          },
          { p: 'Um automatisierte Anmeldungen zu verhindern, zählen wir Versuche pro IP-Adresse jeweils eine Minute lang. Der Zähler liegt nur im Arbeitsspeicher des Servers, unter einem gekürzten Einweg-Hash der Adresse, nie unter der Adresse selbst. Jeder Zählerstand wird innerhalb von zwei Minuten gelöscht und nie auf einen Datenträger geschrieben oder protokolliert. Rechtsgrundlage ist Art. 6 Abs. 1 lit. f DSGVO, unser berechtigtes Interesse am Schutz des Formulars.' },
          { p: 'Die Angabe deiner Adresse ist freiwillig. Ohne sie können wir dir zum Start nicht schreiben.' },
          { p: 'Du kannst deine Einwilligung jederzeit per E-Mail an privacy@bleib.dev widerrufen. Wir löschen deinen Eintrag und bestätigen es per E-Mail. Der Widerruf berührt nicht die Rechtmäßigkeit der Verarbeitung bis dahin.' },
        ],
      },
      { h: 'Lokaler Speicher', blocks: [{ p: 'Wenn du zwischen hellem und dunklem Design wechselst, merkt sich dein Browser die Wahl im lokalen Speicher. Sie bleibt in deinem Browser und wird nie an uns gesendet. Du kannst sie in den Browsereinstellungen löschen.' }] },
      {
        h: 'Hosting',
        blocks: [{ p: 'Diese Website und die Liste für frühen Zugang werden von der BunnyWay d.o.o., Dunajska cesta 165, Ljubljana, Slowenien (bunny.net), gehostet. Die Dateien der Website liegen in Frankfurt am Main, mit einer Kopie in Stockholm, und werden nur über Rechenzentren in der Europäischen Union ausgeliefert. Anmeldungen für frühen Zugang liegen nur in Frankfurt. Beim Aufruf einer Seite erhalten die Server von Bunny deine IP-Adresse und technische Angaben zur Anfrage, etwa die aufgerufene Adresse und Angaben zum Browser. Bunny benötigt diese Daten, um die Seite auszuliefern und die Website vor Angriffen zu schützen. In den Protokollen kürzt Bunny die IP-Adressen und löscht die Protokolle nach drei Tagen. Mit Bunny besteht ein Vertrag zur Auftragsverarbeitung nach Art. 28 DSGVO. Rechtsgrundlage ist Art. 6 Abs. 1 lit. f DSGVO, unser berechtigtes Interesse am sicheren und funktionsfähigen Betrieb der Website.' },
          { p: 'Die Nameserver für bleib.dev betreibt die Cloudflare, Inc., 101 Townsend St, San Francisco, CA 94107, USA. Sie beantworten nur, welcher Server für bleib.dev zuständig ist. Die Seiten selbst laufen nie über Cloudflare. Bei diesen Abfragen sieht Cloudflare in der Regel die Adresse des DNS-Dienstes deines Internetanbieters, nicht deine eigene. Für die Übermittlung in die USA gilt das EU-US Data Privacy Framework, nach dem Cloudflare zertifiziert ist. Rechtsgrundlage ist Art. 6 Abs. 1 lit. f DSGVO, unser berechtigtes Interesse an einer zuverlässigen Domain.' }],
      },
      {
        h: 'Kontakt',
        blocks: [{ p: 'Wenn du uns schreibst oder anrufst, nutzen wir deine Nachricht und Kontaktdaten, um dir zu antworten. Rechtsgrundlage ist Art. 6 Abs. 1 lit. b DSGVO bei vertragsbezogenen Anfragen und Art. 6 Abs. 1 lit. f DSGVO für unser berechtigtes Interesse an der Beantwortung sonstiger Anfragen. Wir löschen die Daten, sobald sie nicht mehr benötigt werden, sofern keine gesetzlichen Aufbewahrungspflichten bestehen.' }],
      },
      { h: 'Verantwortlicher', blocks: [{ address: [...OPERATOR_DE, 'E-Mail privacy@bleib.dev', 'Telefon +49 162 7850608'] }] },
      { h: 'Links zu anderen Websites', blocks: [{ p: 'Wenn du einem Link zu einer anderen Website folgst, gilt dort deren Datenschutzerklärung.' }] },
      {
        h: 'Deine Rechte',
        blocks: [{ p: 'Nach der DSGVO hast du das Recht auf Auskunft (Art. 15), Berichtigung (Art. 16), Löschung (Art. 17), Einschränkung der Verarbeitung (Art. 18) und Datenübertragbarkeit (Art. 20). Du kannst einer Verarbeitung auf Grundlage berechtigter Interessen widersprechen (Art. 21) und eine Einwilligung jederzeit widerrufen (Art. 7 Abs. 3). Du kannst dich bei einer Aufsichtsbehörde beschweren (Art. 77), zum Beispiel beim Bayerischen Landesamt für Datenschutzaufsicht, Promenade 18, 91522 Ansbach.' }],
      },
      { h: 'Änderungen', blocks: [{ p: 'Wir passen diesen Hinweis an, wenn sich etwas ändert. Stand: 27. November 2026.' }] },
    ],
  },
  appPrivacy: {
    title: 'Datenschutz in der App',
    description: 'Wie bleib und die Browser-Erweiterung mit deinem Gedächtnis umgehen.',
    intro: ['Dein Gedächtnis ist auf deinem Gerät verschlüsselt, und du bestimmst, was jede KI bekommt. Die Browser-Erweiterung kommt ohne bleib-Konto, Telemetrie, Nutzungsanalyse und automatische Absturzberichte aus. Wie Verschlüsselung, Passkeys, Belege und Sicherungen funktionieren, steht unter [Sicherheit](/de/sicherheit/).'],
    sections: [
      {
        h: 'Kurz gesagt',
        blocks: [
          {
            never: [
              'Dein Gedächtnis ist auf deinem Gerät verschlüsselt. Kein bleib-Server erhält es je.',
              'Kein Konto, kein Tracking, keine Nutzungsanalyse.',
              'Eine KI bekommt nur, was bleib in ihr Nachrichtenfeld einfügt, und kann es lesen, bevor du sendest. Bei privaten Angaben fragt bleib immer zuerst.',
              'Nie verkauft, nie für Werbung oder Kreditentscheidungen genutzt.',
            ],
          },
        ],
      },
      {
        h: 'Was die Erweiterung liest',
        blocks: [
          { p: 'bleib ist ab der Installation auf chatgpt.com, claude.ai und gemini.google.com aktiv und kann dort deine Entwürfe lesen. Unter Einstellungen → Chat-Zugriff kannst du es für jede dieser Seiten ausschalten, dann pausiert bleib dort. Während du importierst oder das Gedächtnis einer KI ausschaltest, liest es auch die Einstellungsseite, durch die es dich führt.' },
          { p: 'Auf diesen Seiten prüft bleib auf deinem Gerät, was du in den Entwurf schreibst. So findet es passende Erinnerungen, erkennt Vorlieben, die es speichern kann, und bemerkt vor dem Senden mögliche Geheimnisse wie Passwörter oder Kartennummern. Diese Prüfung läuft auf deinem Gerät und speichert nicht, was sie findet. Sagst du bleib, dass etwas kein Geheimnis ist, behält es bis zum Schließen des Browsers einen gesalzenen Fingerabdruck davon, damit es nicht noch einmal fragt.' },
          { p: 'Tippst du in bleib auf „ChatGPT fragen …“ (oder Claude, Gemini), schreibt bleib seine Importfrage in den Chat dieser KI und tippt einmal für dich auf Senden. Frage und Antwort bleiben in deinem Chat mit dieser KI, wie jede andere Nachricht dort. bleib liest nur die fertige Erinnerungsliste in der Antwort auf diese Frage. Private oder unsichere Erinnerungen warten unter „Überprüfen“, und du kannst jederzeit stoppen. Du kannst auch selbst eine Exportdatei auswählen oder eine Antwort einfügen. Der Import braucht keinen Zugriff auf die Zwischenablage. Alles wird auf deinem Gerät verarbeitet, nichts wird hochgeladen.' },
          { p: 'Vorschläge entstehen auf deinem Gerät, mit einer kleinen Klassifizierung in bleib, die auf diesem Gerät aus deinen Entscheidungen lernt. Nichts, was du schreibst, wird dafür irgendwohin gesendet.' },
          { p: 'Auf bleib.dev hat bleib ab der Installation Zugriff, damit dein Passkey funktioniert. Wählst du einen Passkey, speichert dein Browser ihn unter dem Namen bleib.dev, und dein Passwortmanager oder Sicherheitsschlüssel bewahrt ihn auf. Jedes Einrichten, Entsperren und Bestätigen mit Passkey öffnet eine kleine Seite auf bleib.dev, damit Passwortmanager wie Proton Pass und 1Password den Passkey übernehmen können. Wie bei jeder Seite dieser Website sieht der Server von bleib dabei deine IP-Adresse und die Uhrzeit des Aufrufs (siehe [Datenschutz der Website](/de/datenschutz/)). Keine Erinnerungen und kein Passkey-Geheimnis werden auf einem Server gespeichert oder an einen Server gesendet: Das Geheimnis bleibt in der Seite und geht direkt an bleib auf deinem Gerät. Ist bleib.dev nicht erreichbar, nutzt bleib die eigene Passkey-Abfrage deines Browsers. bleib.dev kann außerdem fragen, ob bleib installiert ist und in welcher Version. Mehr erfährt die Website nicht.' },
        ],
      },
      {
        h: 'Was bleib speichert',
        blocks: [
          { list: [
            'Deine Erinnerungen und Einträge zur Prüfung, jeweils mit ihrer Herkunft.',
            'Berechtigungen, Angaben zu den KIs, die du nutzt, und Belege für Freigaben.',
            'Arbeitsregeln, die du speicherst. Schaltest du für ein Programmier-Tool das Erkennen von Regeln ein, auch verschlüsselte Merkmale zum Abgleich und einen Fingerabdruck der Gesprächs-ID. Als Text behält bleib eine Regel erst, wenn du sie speicherst.',
          ] },
          { p: 'bleib verschlüsselt diese Daten in deinem Browser auf deinem Gerät. Kein bleib-Server erhält dein Gedächtnis oder deine Entwürfe.' },
          { p: 'In Chrome und Edge kannst du die automatische Sicherung einschalten. Dann schreibt bleib eine verschlüsselte Sicherung in einen Ordner, den du auswählst. In Firefox speicherst du jede Sicherung selbst. Sicherungen, Wiederherstellungspakete und Exporte landen nur dort, wo du sie speicherst. Dein Wiederherstellungspaket und ein Export sind für alle lesbar, die sie öffnen, also halte sie privat.' },
        ],
      },
      {
        h: 'Was KI-Anbieter sehen können',
        blocks: [
          { p: 'bleib wählt auf deinem Gerät nur das Nötige aus und speichert einen Beleg, bevor es etwas einfügt. Sobald bleib Angaben in das Nachrichtenfeld einer KI einfügt, kann der Anbieter sie lesen, auch bevor du auf Senden tippst. Du kannst sie aus dem Entwurf entfernen, doch der Anbieter kann sie dann schon gesehen haben. Für erhaltene Daten gilt die Datenschutzerklärung des jeweiligen Anbieters.' },
          { p: 'bleib fügt erkannte Alltagsangaben automatisch in deinen Entwurf ein, wenn es dein Konto bei ChatGPT, Claude oder Gemini und gegebenenfalls deinen Arbeitsbereich eindeutig erkennt. Kann bleib das Konto oder den Arbeitsbereich nicht sicher erkennen, fragt es zuerst nach. Um Konten auseinanderzuhalten, liest bleib Hinweise auf der Seite und speichert einen Einweg-Fingerabdruck des Kontohinweises im Beleg.' },
          { p: 'Zu den Alltagsangaben gehören der gewünschte Ton und die Länge von Antworten, Essensvorlieben sowie die Stadt, in der du wohnst oder arbeitest. Dazu zählen auch einfache Familienangaben ohne Namen, etwa wie alt deine Angehörigen sind, in welchen Städten sie wohnen oder welchen Familienstand du hast. Weitere Beispiele sind Reisevorlieben, Werkzeuge für die Arbeit, freie Zeiten in der Woche, Kurse und Mitgliedschaften in Bonusprogrammen ohne Mitgliedsnummer.' },
          { p: 'bleib fragt vor dem Einfügen nach, wenn es um Gesundheit, Namen von Menschen, die dir nahestehen, sensible Familienangelegenheiten, Religion, Politik, Sexualität oder persönliche Finanzen geht. Eine Straßenadresse und alles, was du als „Privat“ markierst, gibst du mit „Teilen“ in einer abgeschirmten bleib-Box frei.' },
          { p: 'Über das bleib-Symbol am Eingabefeld kannst du nachsehen, was hinzugefügt wurde, und Angaben entfernen. Wenn du dieselbe automatisch eingefügte Angabe bei derselben KI zweimal entfernst, merkt sich bleib, dass es sie dort künftig auslassen soll. Aktiviere unter Einstellungen → Vorschläge „Vor dem Hinzufügen von Alltagsangaben fragen“, wenn bleib bei jeder Angabe nachfragen soll.' },
          { p: 'Wenn du eine KI-App auf deinem Rechner verbindest, fragt bleib anfangs jedes Mal nach, und die App bekommt nur Angaben, die deine Freigaben erlauben. Bei privaten Angaben fragt bleib jedes Mal. Die App kann die Angaben behalten oder weitergeben.' },
        ],
      },
      {
        h: 'Arbeitsregeln in KI-Apps',
        blocks: [
          { p: 'Verbindest du ein Programmier-Tool und schaltest das Erkennen von Regeln ein, gibt der Hook des Tools jede Anfrage, die du abschickst, auf diesem Gerät an bleib weiter, zusammen mit einem Fingerabdruck der Gesprächs-ID. bleib sucht nach Anweisungen, die du wiederholst, und schlägt sie als Regeln vor. Nichts verlässt dein Gerät, und gespeichert wird eine Regel erst, wenn du sie freigibst.' },
          { p: 'Wenn du es erlaubst, hält bleib deine Alltagsregeln in der Regeldatei des Tools aktuell, etwa CLAUDE.md oder AGENTS.md. Diese Kopie ist lesbarer Text, deshalb kann das Tool sie auch lesen, wenn dein bleib gesperrt ist. Nimm das Häkchen heraus, um künftiges Schreiben zu stoppen, und entferne die Kopie mit bleib sync und --remove.' },
        ],
      },
      {
        h: 'Was bleib nie tut',
        blocks: [
          { never: [
            'Deine Daten verkaufen.',
            'Sie für Werbung nutzen oder an Werbetreibende oder Analysedienste weitergeben.',
            'Sie für Entscheidungen über Kredite oder Kreditwürdigkeit nutzen.',
          ] },
          { p: 'bleib nutzt deine Daten nur, um dein Wallet für dich zu betreiben.' },
          { p: 'Die Nutzung von Nutzerdaten durch bleib entspricht der [Nutzerdatenrichtlinie des Chrome Web Store](https://developer.chrome.com/docs/webstore/program-policies/user-data-faq), einschließlich ihrer Anforderungen an die [eingeschränkte Nutzung („Limited Use“)](https://developer.chrome.com/docs/webstore/program-policies/limited-use).' },
        ],
      },
      {
        h: 'Deine Daten verwalten',
        blocks: [{ p: 'Du kannst dein Gedächtnis prüfen und ändern und KI-Verbindungen in bleib trennen. Wenn du die Erweiterung entfernst, löscht der Browser ihre Daten. Speichere vorher dein Wiederherstellungspaket und eine verschlüsselte Sicherung. Gespeicherte Dateien wie Exporte und Sicherungen und Kopien in anderen Tools bleiben, wo sie sind. Lösche sie dort. Für Kopien, die ein KI-Anbieter oder eine verbundene App bereits hat, nutze deren eigene Einstellungen.' }],
      },
      {
        h: 'Kontakt',
        blocks: [{ p: `Schreib bei Fragen zu bleib und deinen Daten an privacy@bleib.dev. ${releaseUpdated.de}` }],
      },
    ],
  },
  terms: {
    title: 'Nutzungsbedingungen',
    description: 'Bedingungen für die bleib-Website und die Browser-Erweiterung sowie für das Online-Wallet und das ChatGPT-Plugin, sobald es sie gibt.',
    intro: [
      'Diese Nutzungsbedingungen gelten für bleib.dev und die kostenlose bleib-Browsererweiterung einschließlich ihrer Testversionen. Sie gelten auch für das geplante Online-Wallet unter my.bleib.dev und das geplante bleib-Plugin im ChatGPT-Verzeichnis. Für Tests dieser Dienste vor dem Start gelten sie ebenfalls.',
      releaseUpdated.de,
    ],
    sections: [
      {
        h: 'Wer bleib anbietet',
        blocks: [{ p: 'Ruan „Roux“ du Toit betreibt bleib. Schreib an hello@bleib.dev. Die Postanschrift findest du im [Impressum](/de/impressum/).' }],
      },
      {
        h: 'bleib nutzen',
        blocks: [{ p: 'Die Browser-Erweiterung ist kostenlos und funktioniert ohne bleib-Konto. Du brauchst einen kompatiblen Browser auf deinem Computer. Die KI-Verbindungen hängen auch von den Websites ab, die du freigibst. Ändert ein Anbieter seine Website, kann die Verbindung ausfallen.' }],
      },
      {
        h: 'Online-Wallet und ChatGPT-Plugin nutzen',
        blocks: [
          { p: 'Das Online-Wallet und das ChatGPT-Plugin sind noch nicht öffentlich verfügbar. Dieser Abschnitt gilt, sobald es sie gibt, und für alle, die sie vorher testen.' },
          { p: 'Du meldest dich mit einem Passkey im Online-Wallet von bleib an. Das bleib-Plugin aus dem ChatGPT-Verzeichnis verbindet sich mit diesem Wallet. Es kann unterstützte Vorlieben fürs Schreiben und Essen verwenden, die du freigibst. Unter „Aktivität“ siehst du, was geteilt wurde. Unter „KIs“ kannst du die Verbindung trennen.' },
          { p: 'Wenn ChatGPT das Plugin nutzt, erhält OpenAI die freigegebenen Vorlieben. Für diese Daten gelten die Bedingungen von OpenAI und deine Einstellungen in ChatGPT.' },
          { refs: [{ name: 'Datenschutzhinweise für das Online-Wallet', href: 'https://my.bleib.dev/privacy', v: 'Was bleib speichert, wofür und wie du das Plugin trennst oder dein bleib-Konto löschst.' }] },
          { p: 'Unter „Einstellungen“ kannst du ein verschlüsseltes Backup aus dem Online-Wallet exportieren. Bewahre dein Wiederherstellungspaket so auf, dass du es auch findest, wenn du keinen Zugriff mehr auf deinen Passkey oder deine Passphrase hast.' },
        ],
      },
      {
        h: 'Deine Inhalte und KI-Dienste',
        blocks: [
          { p: 'Durch die Nutzung von bleib überträgst du uns keine Rechte an deinen Inhalten. Speichere, importiere und teile nur Informationen, die du verwenden und weitergeben darfst.' },
          { p: 'Sobald bleib ein Detail in deinen Entwurf einfügt, kann der KI-Anbieter es lesen, noch bevor du auf „Senden“ drückst. Wenn du das Detail aus dem Entwurf entfernst, kann der Anbieter es bereits gelesen haben. Für die erhaltenen Informationen gelten die Nutzungsbedingungen und Datenschutzhinweise des Anbieters.' },
        ],
      },
      {
        h: 'Dein Wallet und deine Sicherungen',
        blocks: [{ p: 'Die Browser-Erweiterung speichert dein Wallet verschlüsselt auf deinem Gerät. Erstelle eine verschlüsselte Sicherung und bewahre dein Wiederherstellungspaket sicher auf, bevor du die Erweiterung entfernst oder das Browserprofil wechselst. Beim Entfernen der Erweiterung wird das Wallet aus diesem Browserprofil gelöscht. Wie bleib mit Daten umgeht, erfährst du unter [Datenschutz in der App](/de/datenschutz/app/) und [Datenschutz der Website](/de/datenschutz/).' }],
      },
      {
        h: 'Open-Source-Lizenzen',
        blocks: [{ p: 'Die mit der Software bereitgestellten Lizenzen regeln, wie du sie nutzen, ändern und weitergeben darfst. Die geltenden Open-Source-Lizenzen und Hinweise zu Software Dritter findest du auf der Seite [Entwickler](/de/entwickler/).' }],
      },
      {
        h: 'Deine gesetzlichen Rechte',
        blocks: [{ p: 'Deine gesetzlichen Rechte, insbesondere als Verbraucher, bleiben bestehen. Für die Haftung gelten die gesetzlichen Vorschriften.' }],
      },
    ],
  },
  impressum: {
    title: 'Impressum',
    description: 'Impressum der Website von bleib.',
    intro: ['Angaben gemäß § 5 DDG.'],
    sections: [
      { h: 'Anbieter', blocks: [{ address: OPERATOR_DE }] },
      { h: 'Kontakt', blocks: [{ address: ['E-Mail hello@bleib.dev', 'Telefon +49 162 7850608'] }] },
      { h: 'Verantwortlich für den Inhalt', blocks: [{ p: 'Nach § 18 Abs. 2 MStV.' }, { address: OPERATOR_DE }] },
      { h: 'Über bleib', blocks: [{ p: 'bleib ist kostenlos und quelloffen. Unter [Kompatibilität](/de/kompatibilitaet/) findest du die Browser-Anforderungen und den Stand der Veröffentlichung. bleib steht unter AGPL-3.0-or-later. Dateiformat, Spezifikation und SDK stehen unter Apache-2.0. Open-Source-Software und Modelle in bleib sind auf der Seite „Für Entwickler“ genannt.' }, { p: releaseUpdated.de }] },
    ],
  },
};

export const docs: Record<Lang, Docs> = { en, de };
