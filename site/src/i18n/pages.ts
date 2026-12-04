import { GITHUB_URL, routes, type Lang, type RouteKey } from './strings';
import type { IconName } from '../components/icons';
import { INSTALL } from '../config/install';
import { LAUNCH } from '../config/launch';
import { connectorSection, desktopConnectCommands, launchPages, phoneSection, postQuantum, syncFeature } from './launch-pages';
import { legalDe, legalEn } from './legal-pages';

/**
 * Subpage content (Fazit-style layout: big title and intro, then two-column sections with
 * the heading on the left). Block types:
 *   p       paragraph            list   bullet list         code   command line
 *   never   icon list with hairlines (commitments)          rows   key / value list
 *   tiles   two-up tiles with an optional tag               address  postal lines
 *   compare a checklist: what bleib does, each with a tick (no claims about other products)
 *   commands terminal lines as pills, each with a Copy button
 *   memory  a sample of what an AI remembers: grouped details, each with the everyday question it came from
 */
/** `ai` shows that AI's own logo beside the title and detail (ProviderLogo). */
export type Tile = { t: string; d: string; icon?: IconName; tag?: string; ai?: string; href?: string };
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
  | { compare: { head: string; yes: string; rows: string[] } }
  | { plans: PlansBlock }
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

/** Launch-day plans on Pricing (components/Plans.astro). */
export interface PlansBlock {
  free: { name: string; price: string; per: string; points: string[] };
  /** No paywall on the site: prices as information, and `how` says the trial starts in the app. */
  paid: { name: string; price: string; per: string; alt: string; lede: string; points: string[]; how: string };
}

export interface Section {
  id?: string;
  /** Use a switch value (or its negation), or one of the legacy pricing conditions. Unset means always. */
  when?: boolean | 'before' | 'paid';
  h: string;
  blocks: Block[];
  visual?: 'chat' | 'memory-off';
}

export function showSection({ when }: Section): boolean {
  if (when === undefined) return true;
  if (typeof when === 'boolean') return when;

  const paid = INSTALL.launched && INSTALL.connectors;
  return !LAUNCH.free && when === (paid ? 'paid' : 'before');
}

export interface DocPage {
  title: string;
  description: string;
  intro: string[];
  /** Hub links shown under the intro (How it works). */
  hub?: { to: RouteKey; t: string; d: string; icon: IconName }[];
  cta?: { label: string; href: string };
  visual?: 'wallet' | 'portability' | 'permissions' | 'receipt';
  sections: Section[];
}

type Docs = Record<Exclude<RouteKey, 'home'>, DocPage>;

const SECURITY_MAIL = 'mailto:security@bleib.dev?subject=bleib%20security';

const en: Docs = {
  ...launchPages.en,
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
    visual: 'wallet',
    description: 'Keep your memory on your device and share only what each request needs.',
    intro: [
      'bleib keeps your memory on your device. Each AI gets only what it needs for the request.',
      ...(!INSTALL.launched ? ['bleib is in development.'] : []),
    ],
    hub: [
      { to: 'permissions', t: 'Permissions', d: 'When bleib asks before sharing.', icon: 'check' },
      { to: 'receipts', t: 'Receipts', d: 'What bleib shared and with whom.', icon: 'fingerprint' },
      { to: 'works', t: 'Works with', d: INSTALL.launched ? 'ChatGPT and Claude.' : 'ChatGPT, Claude and Gemini.', icon: 'code' },
      { to: 'standards', t: 'Standards', d: 'The open formats bleib uses.', icon: 'verified_user' },
    ],
    sections: [
      {
        id: 'memory',
        h: 'Your memory',
        blocks: [{ p: 'Your preferences and the things you want your AIs to know, all in one place. Your memory is encrypted on your device, and it’s always yours to read and change.' }],
      },
      {
        id: 'devices',
        when: LAUNCH.sync,
        h: 'On your other devices',
        blocks: [{ p: syncFeature.en }],
      },
      {
        id: 'proposals',
        h: 'Save as you go',
        blocks: [
          { p: 'Mention “I prefer aisle seats” in a chat, and bleib saves it quietly, with a × right there to undo it. A few everyday preferences save this way: your seat, diet, drinks, units, answer length and tone.' },
          { p: 'Some AI memory writes itself from your chats. In bleib, nothing is saved without you seeing it, and you decide what stays.' },
          { p: 'Anything else asks first, in place: “Save to bleib?” That includes health, money, people, places and anything bleib isn’t sure about. What you save this way stays private: bleib asks before it shares it.' },
          { p: 'You can also bring in what ChatGPT, Claude and Gemini remember about you. When you start an import, bleib asks each AI you choose what it remembers. You review what comes back. You can also paste an answer into bleib. Or use each one’s own data export (Google Takeout for Gemini) and drop the file into bleib. bleib reads it on your device, and you keep what’s right.' },
        ],
      },
      {
        id: 'off',
        visual: 'memory-off',
        h: 'Switch their memory off',
        blocks: [
          { p: 'Once your memories are in your bleib, you can switch off the memory in ChatGPT, Claude and Gemini. After your one tap, bleib brings that AI’s memory settings to the front and switches it off there while you watch, then checks that it’s really off. If the page has changed, bleib points at the switch and you switch it off yourself.' },
          { p: 'Bring your memories in first, so nothing is lost. Switching off isn’t deleting: what that AI already saved stays in your account there until you delete it in its settings. bleib never deletes anything for you.' },
        ],
      },
      {
        id: 'permissions',
        visual: 'chat',
        h: 'Share just enough',
        blocks: [{ p: 'bleib finds the smallest useful part of your memory on your device and suggests it just above the message box. Nothing goes in until you tap Add. Once you’ve added the same kind of detail twice in an account, you can choose Always add, and bleib adds that kind to new chats there by itself. Private and sensitive details always ask.' }],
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
        blocks: [{ p: 'Start typing your first request in a new chat. If something in your bleib fits, bleib suggests it just above the message box. Tap Add, and it goes into your draft as a short “About me” line you can remove. You decide when to send it. If a site changes, bleib pauses until it recognises the page again.' }],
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
        h: 'What bleib does',
        blocks: [{
          compare: {
            head: 'bleib',
            yes: 'Yes',
            rows: [
              INSTALL.launched ? 'One memory for ChatGPT and Claude' : 'One memory for ChatGPT, Claude and Gemini',
              'Encrypted on your device',
              'You choose per chat',
              'A receipt for every share',
              'Free and open source',
            ],
          },
        }],
      },
      {
        id: 'recovery',
        h: 'Get your memory back',
        blocks: [{ p: `When bleib offers to protect your bleib, save both files: your recovery kit and an encrypted backup. Keep them somewhere other than this computer. You need both to restore your bleib in a new browser. The recovery kit is plain text that opens your bleib, so keep it private.${LAUNCH.sync ? '' : ' Until you’ve saved them, your memories live only on this device.'}` }],
      },
    ],
  },
  works: {
    title: 'Works with your AI',
    visual: INSTALL.launched ? undefined : 'portability',
    description: INSTALL.launched ? 'Use your memory in ChatGPT, Claude and supported AI apps.' : 'Use your memory in ChatGPT, Claude and Gemini.',
    intro: [INSTALL.launched ? 'Use the bleib extension on a computer with Chrome or Edge 116 or later, or Firefox 140 or later. Passkeys in Firefox need version 150 or later. Safari is coming later.' : 'The bleib browser extension is in development for Chrome and Edge 116 or later and Firefox 140 or later, on a computer. Passkeys in Firefox need version 150 or later. It works on recognised pages on these three sites, and it works in the EU.'],
    sections: [
      {
        h: 'In your browser',
        blocks: [
          {
            tiles: [
              { t: 'ChatGPT', d: 'chatgpt.com', ai: 'ChatGPT' },
              { t: 'Claude', d: 'claude.ai', ai: 'Claude' },
              ...(!INSTALL.launched ? [{ t: 'Gemini', d: 'gemini.google.com', ai: 'Gemini' }] : []),
            ],
          },
          { p: 'On these sites bleib can save everyday preferences, each with a × to undo, and suggest a line about you for each new chat. If a site changes, bleib pauses until it recognises the page again.' },
          ...(INSTALL.launched ? [
            { p: 'Support for the Gemini consumer app is coming later.' },
            { p: `[Install bleib](${routes.install.en}).` },
          ] : []),
        ],
      },
      {
        when: INSTALL.walletCli,
        h: 'AI apps on your computer',
        blocks: [
          { p: 'The bleib companion connects supported AI apps to the extension on the same computer. Each app starts on Ask, and you decide what it may see.' },
          ...(LAUNCH.sync ? [{ p: 'Connected apps use your synced memory through the extension on that computer. They never get your sync credentials.' }] : []),
          { p: INSTALL.launched
            ? `[See supported apps and how to set them up.](${routes.install.en}#desktop-apps)`
            : `[See how to connect an app.](${routes.developers.en})` },
        ],
      },
      {
        when: !INSTALL.walletCli,
        h: 'In pilot: AI apps on your computer',
        blocks: [{ p: 'With the bleib command-line tool, Claude Desktop, Claude Code, Codex, Cursor and Gemini CLI can ask your bleib for what a task needs. Each app starts on Ask, and your memory stays in your bleib. The tool isn’t published yet.' }],
      },
      phoneSection('en'),
      connectorSection('en'),
    ],
  },
  permissions: {
    title: 'Permissions',
    visual: 'permissions',
    description: 'Choose what each AI can get from your memory.',
    intro: ['bleib checks what a request needs on your device and suggests only the relevant minimum. You can add suggestions yourself or allow eligible everyday details for a verified AI account and workspace. Private details need fresh approval each time.'],
    sections: [
      {
        h: 'Your choices',
        blocks: [
          { p: 'bleib shows the details it would add, just above the message box. You can add them or leave them out.' },
          {
            rows: [
              { k: 'Add', v: 'Adds the details to this message, once. The first time with each AI account, this is the only choice.' },
              { k: 'Always add', v: 'Offered once you’ve added the same kind of detail twice in the same account and workspace. bleib then adds that kind to new chats there by itself. Unused for 90 days, it switches off.' },
              { k: 'Allow Once', v: 'For private or sensitive details: you check them in bleib and share them for this request only.' },
            ],
          },
        ],
      },
      {
        h: 'bleib always asks about sensitive information',
        blocks: [{ p: 'Health, money, relationships, location, contact details, identity and sign-in details always need your approval for each request. So does anything you mark private or bleib can’t confidently classify. Switching to another account or workspace asks again. Saving follows the same rule: a few everyday preferences save quietly, with a × to undo, and everything else asks first.' }],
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
        blocks: [{ p: 'Activity distinguishes what bleib cleared for your draft, what it confirmed was inserted, and where it observed Send. If the draft changes at the last moment, bleib may have saved a receipt but couldn’t add the text. Activity then shows “Insertion not confirmed”. The receipt stays if you remove the line, whether or not you press Send.' }],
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
    intro: ['bleib uses open standards so other tools can connect and you can check how your memory is stored and shared.'],
    sections: [
      {
        h: 'Connecting AI',
        blocks: [{ p: INSTALL.walletCli ? 'AI apps on your computer connect to the bleib extension through the Model Context Protocol (MCP), using the bleib command-line tool.' : 'AI apps on your computer connect to bleib through the Model Context Protocol (MCP), using the bleib command-line tool, now in pilot.' }],
      },
      {
        h: 'Storing your memory',
        blocks: [{ p: `${LAUNCH.postQuantum ? postQuantum.en.storage : 'bleib seals each memory, your receipts and your backups with age (X25519), in your browser.'} The key that opens them is stored wrapped with AES-256-GCM, under a key derived from your passphrase with Argon2id, or from your passkey’s PRF output with HKDF-SHA-256. bleib reads the data exports from ChatGPT, Claude and Gemini on your device.` }],
      },
      {
        h: 'Exporting receipts',
        blocks: [{ p: 'Receipt exports use categories from the W3C Data Privacy Vocabulary and draw on ISO/IEC TS 27560 for consent records.' }],
      },
    ],
  },
  security: {
    title: 'Security and privacy',
    visual: 'wallet',
    description: 'How bleib keeps your memory yours: encryption, passkeys, receipts and backups, in plain words.',
    intro: [LAUNCH.sync ? 'The browser extension keeps your memory encrypted on your device and works without a bleib server. You can turn on encrypted sync between your devices. The hosted web app is a separate service. Both the extension and the web app keep receipts for information cleared for sharing.' : 'The browser extension keeps your wallet encrypted on your device and works without a bleib server. The hosted wallet is a separate service. Both keep receipts for information cleared for sharing.'],
    cta: { label: 'Report a vulnerability', href: SECURITY_MAIL },
    sections: [
      {
        h: 'Encrypted on your device',
        blocks: [{ p: `${LAUNCH.postQuantum ? `bleib seals each memory, your permissions, your receipts and your backups in your browser with age, an open encryption format, using post-quantum hybrid keys (ML-KEM-768 together with X25519). They are designed to stay sealed even if someone copies them today and a quantum computer arrives later. ${postQuantum.en.why}` : 'bleib locks each memory, your permissions and your receipts with age, an open encryption format, before it writes them to your browser.'} The extension keeps these records in your browser profile. Your recovery kit can open a backup. If you choose Always Unlocked, anyone with access to that browser profile may be able to open the wallet.${LAUNCH.postQuantum ? ` ${postQuantum.en.connections}` : ''}` }],
      },
      {
        when: LAUNCH.sync,
        h: 'Sync',
        blocks: [
          { p: 'The sync server cannot see your private keys, memories, which memory is which, receipt contents or device names. It can see that your account exists, your devices’ public keys, the size, timing and order of encrypted changes, and network details such as your IP address while you’re connected.' },
          { p: `[See how sync works](${routes.sync.en}).` },
        ],
      },
      {
        h: 'Passphrase or passkey',
        blocks: [{ p: 'You open your bleib with a passphrase, a passkey or both. A passkey lives in your password manager or on your security key, under the name bleib.dev. The browser extension keeps its memory on your device. In Firefox, passkeys need version 150 or later.' }],
      },
      {
        h: 'A receipt for every share',
        blocks: [{ p: 'Before adding approved details to a chat, the extension records what it cleared, for which AI and when. Activity distinguishes a prepared receipt, a confirmed insertion and an observed Send. Receipts are linked so bleib can check the integrity of the history it has.' }],
      },
      {
        h: 'Backups you hold',
        blocks: [{ p: 'Your recovery kit and an encrypted backup are files you save yourself, somewhere other than this computer. You need both to restore your bleib in a new browser, and bleib keeps no copy of either. In Chrome and Edge, bleib can also back up to a folder you choose. The recovery kit opens your bleib, so keep it private.' }],
      },
      {
        h: 'If bleib disappears',
        blocks: [{ p: `${LAUNCH.sync ? 'If bleib stopped tomorrow, sync would stop. Everything in the extension on your devices would keep working.' : 'bleib needs no server of ours to work. If bleib stopped tomorrow, the extension on your computer would keep working.'} Export everything saves your memories and receipts as a readable file. Your backup uses age, so the free age tool can open it with your recovery kit. ${INSTALL.launched ? 'The site, the extension and the docs are on GitHub.' : 'The site, the wallet and the docs are on GitHub, and the extension’s code joins them with its first public release.'}` }],
      },
      {
        h: 'What bleib trusts',
        blocks: [{ p: 'The extension relies on your browser and the user account on your device. Someone who controls them can read what bleib shows while your wallet is unlocked.' }],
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
    intro: [INSTALL.walletCli ? 'bleib is free and open source. AI apps on your computer can use MCP to connect to the bleib browser extension.' : INSTALL.launched ? 'bleib is a free, open-source browser extension. AI apps on your computer can connect through MCP, in pilot.' : 'bleib is free, open source and in development. It starts as a browser extension. AI apps on your computer can connect through MCP, in pilot.'],
    cta: { label: 'View on GitHub', href: GITHUB_URL },
    sections: [
      // Once @bleib/wallet is on npm (INSTALL.walletCli), the desktop apps connect with one line instead.
      INSTALL.walletCli ? {
        h: 'Connect your desktop AI apps',
        blocks: [
          { p: 'Run the matching command on Linux or macOS with Node.js 22.12 or later. Setup prepares a local MCP connector over stdio, registers a Native Messaging host and prints a code.' },
          { commands: desktopConnectCommands },
          { p: 'Enter that code in your bleib extension under Settings → AIs and tools → Connect an app. The extension owns the encrypted wallet, asks for approval and records receipts. You choose what each app may see.' },
        ],
      } : {
        h: 'In pilot: connect your AI apps',
        blocks: [
          { p: 'The bleib command-line tool connects Claude Desktop, Claude Code, Codex, Cursor and Gemini CLI to your bleib through MCP. Each app gets its own connection and starts on Ask, and you approve what it may see.' },
          { p: 'Coding tools can also notice instructions you repeat and suggest them as working rules. You approve each one. If you allow it, bleib keeps your everyday rules in the tool’s own rules file, which the tool can read even while your bleib is locked.' },
          { p: 'Agents never unlock bleib, widen their own access or approve themselves.' },
          { p: 'The tool is in pilot and not yet published. Follow along on GitHub, and tell us what you need.' },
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
              { k: 'File format, spec and SDK', v: 'Apache-2.0 for the import format and rule packs. The wallet file format and SDK follow.' },
            ],
          },
          { p: 'Under the AGPL, operators who offer a modified version over a network must offer its corresponding source to users. The import format and rule-pack specifications are published separately under Apache-2.0 in the spec folder on GitHub. The wallet file format and the SDK will follow there.' },
        ],
      },
      {
        h: 'Get involved',
        blocks: [{ p: 'The site, the wallet and the docs are on GitHub at github.com/rouxdutoit/bleib. The extension’s code joins them with its first public release. Open an issue, send a pull request, or write to hello@bleib.dev. Please report security issues to security@bleib.dev, not in public.' }],
      },

    ],
  },
  pricing: {
    title: 'Pricing',
    description: LAUNCH.free ? 'Everything in bleib is free, including sync.' : 'The extension is free and stays free. A paid plan for every AI app and your phone is coming.',
    intro: [LAUNCH.free ? 'Everything in bleib is free, including sync. There’s no paid plan and no trial.' : 'bleib is free and open source. Your memory, AI connections, permissions, receipts, imports and backups are free.'],
    sections: [
      {
        when: LAUNCH.free,
        h: 'Our promises',
        blocks: [
          { never: ['Free never limits your privacy.', 'You can always export your memory.', 'bleib is open source.'] },
          ...(LAUNCH.postQuantum ? [{ p: postQuantum.en.short }] : []),
        ],
      },
      {
        when: 'paid',
        h: 'Plans',
        blocks: [{
          plans: {
            free: {
              name: 'Free',
              price: '€0',
              per: 'forever',
              points: ['The extension for Chrome, Edge and Firefox', 'ChatGPT, Claude and Gemini on the web', 'One AI app, such as ChatGPT on your phone', 'Receipts, backups and export'],
            },
            paid: {
              name: 'bleib everywhere',
              price: '€40',
              per: 'a year',
              alt: 'or €5 a month',
              lede: 'bleib inside every AI app, and on your phone.',
              points: ['Everything in Free', 'Every AI app you use, on your computer and phone', LAUNCH.postQuantum ? postQuantum.en.short : 'Encrypted on your device. Only your key opens it'],
              how: 'Try it free for 14 days in bleib, no card needed. bleib asks when you first use it.',
            },
          },
        }],
      },
      {
        when: 'paid',
        h: 'Where your memory goes',
        blocks: [{ list: [
          'In the extension: your memory never reaches our servers. bleib adds what you allow to the chat, on your computer.',
          'In the hosted wallet: your device encrypts the full wallet before upload. The service stores approved connector selections encrypted and can read the words it returns to an AI. See the [hosted privacy notice](https://my.bleib.dev/privacy).',
          'Either way, each AI gets the least it needs, and you get a receipt. Free never limits your privacy.',
        ] }],
      },
      {
        when: 'paid',
        h: 'Our promises',
        blocks: [
          { never: [
            'The extension stays free, forever.',
            'We give you 60 days’ notice before any price change.',
            'Your 14-day trial needs no card.',
            'If you stop paying, your export keeps working.',
          ] },
        ],
      },
      {
        when: 'before',
        h: 'Coming: bleib everywhere',
        blocks: [{ p: 'A paid plan is planned for hosted bleib and supported AI apps. Your device encrypts the full hosted wallet before upload. The service stores approved connector selections encrypted, can read the words it returns to an AI, and records the release. See the [hosted privacy notice](https://my.bleib.dev/privacy).' }],
      },
      {
        when: 'before',
        h: 'Our promises',
        blocks: [
          { p: 'When the paid plan comes, we promise:' },
          { never: [
            'The extension will stay free, forever.',
            'We’ll give you 60 days’ notice before any price change.',
            'You’ll get a 14-day trial, with no card needed.',
            'If you stop paying, your export will keep working.',
          ] },
        ],
      },
    ],
  },
  ...legalEn,
};

const de: Docs = {
  ...launchPages.de,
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
    visual: 'wallet',
    description: 'Dein Gedächtnis bleibt auf deinem Gerät. Du teilst nur, was die KI für die Anfrage braucht.',
    intro: [
      'bleib bewahrt dein Gedächtnis auf deinem Gerät auf. Jede KI bekommt nur das, was sie für die jeweilige Anfrage braucht.',
      ...(!INSTALL.launched ? ['bleib ist in Entwicklung.'] : []),
    ],
    hub: [
      { to: 'permissions', t: 'Berechtigungen', d: 'Wann bleib dich vor dem Teilen fragt.', icon: 'check' },
      { to: 'receipts', t: 'Belege', d: 'Was bleib mit wem geteilt hat.', icon: 'fingerprint' },
      { to: 'works', t: 'Kompatibilität', d: INSTALL.launched ? 'ChatGPT und Claude.' : 'ChatGPT, Claude und Gemini.', icon: 'code' },
      { to: 'standards', t: 'Standards', d: 'Die offenen Formate von bleib.', icon: 'verified_user' },
    ],
    sections: [
      {
        id: 'memory',
        h: 'Dein Gedächtnis',
        blocks: [{ p: 'Deine Vorlieben und alles, was deine KIs über dich wissen sollen, an einem Ort. Dein Gedächtnis ist auf deinem Gerät verschlüsselt, und du kannst es jederzeit lesen und ändern.' }],
      },
      {
        id: 'devices',
        when: LAUNCH.sync,
        h: 'Auf deinen anderen Geräten',
        blocks: [{ p: syncFeature.de }],
      },
      {
        id: 'proposals',
        h: 'Beim Schreiben speichern',
        blocks: [
          { p: 'Schreib im Chat zum Beispiel „Ich buche immer einen Gangplatz“, und bleib speichert es im Hintergrund. Mit dem × daneben machst du es direkt rückgängig. So speichert bleib ein paar alltägliche Vorlieben: Sitzplatz, Ernährung, Getränke, Maßeinheiten, Antwortlänge und Ton.' },
          { p: 'Manches KI-Gedächtnis schreibt sich aus deinen Chats von selbst. In bleib wird nichts gespeichert, ohne dass du es siehst, und du entscheidest, was bleibt.' },
          { p: 'Bei allem anderen fragt bleib vorher, direkt im Chat: „In bleib speichern?“ Das gilt für Gesundheit, Geld, Menschen, Orte und alles, was bleib nicht sicher einordnen kann. Was du so speicherst, bleibt privat: Bevor bleib es teilt, fragt es dich.' },
          { p: 'Du kannst auch mitnehmen, was ChatGPT, Claude und Gemini über dich wissen. Wenn du einen Import startest, fragt bleib die KIs, die du auswählst, was sie gespeichert haben. Du prüfst die Antworten. Du kannst eine Antwort auch selbst in bleib einfügen. Oder du nutzt den Datenexport des Anbieters (bei Gemini Google Takeout) und ziehst die Datei in bleib. bleib liest alles auf deinem Gerät, und du behältst, was stimmt.' },
        ],
      },
      {
        id: 'off',
        visual: 'memory-off',
        h: 'Schalte ihr Gedächtnis aus',
        blocks: [
          { p: 'Sind deine Erinnerungen in deinem bleib, kannst du das Gedächtnis in ChatGPT, Claude und Gemini ausschalten. Nach deinem einen Tipp holt bleib die Gedächtnis-Einstellungen der KI nach vorn und schaltet es dort vor deinen Augen aus, dann prüft bleib, ob es wirklich aus ist. Hat sich die Seite geändert, zeigt bleib dir den Schalter, und du schaltest es selbst aus.' },
          { p: 'Hol deine Erinnerungen zuerst in dein bleib, dann geht nichts verloren. Ausschalten ist nicht löschen: Was die KI schon gespeichert hat, bleibt dort in deinem Konto, bis du es in ihren Einstellungen löschst. bleib löscht nie etwas für dich.' },
        ],
      },
      {
        id: 'permissions',
        visual: 'chat',
        h: 'Nur das Nötige teilen',
        blocks: [{ p: 'bleib sucht auf deinem Gerät den kleinsten nützlichen Teil deines Gedächtnisses und schlägt ihn direkt über dem Nachrichtenfeld vor. Nichts kommt hinein, bevor du auf „Hinzufügen“ tippst. Hast du Angaben derselben Art in einem Konto zweimal hinzugefügt, kannst du „Immer hinzufügen“ wählen. Dann ergänzt bleib diese Art dort in neuen Chats von selbst. Bei privaten und sensiblen Angaben fragt bleib immer.' }],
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
        blocks: [{ p: 'Schreib in einem neuen Chat deine erste Anfrage. Passt etwas aus deinem bleib, schlägt bleib es direkt über dem Nachrichtenfeld vor. Tippst du auf „Hinzufügen“, kommt es als kurze „Über mich“-Zeile in deinen Entwurf. Du kannst sie entfernen, und du entscheidest, wann du ihn abschickst. Ändert sich eine Seite, pausiert bleib, bis es sie wieder erkennt.' }],
      },
      {
        id: 'receipts',
        h: 'Ein Beleg für jede Freigabe',
        blocks: [{ p: 'Unter „Aktivitäten“ in bleib siehst du, was bleib wann für welche KI eingefügt hat.' }],
      },
      {
        id: 'limits',
        h: 'Geteilt beim Einfügen',
        blocks: [{ p: 'Die Website kann den Text lesen, sobald bleib ihn einfügt. Du kannst ihn aus deinem Entwurf entfernen. Die Website kann ihn dann schon gesehen haben.' }],
      },
      {
        id: 'compare',
        h: 'Was bleib macht',
        blocks: [{
          compare: {
            head: 'bleib',
            yes: 'Ja',
            rows: [
              INSTALL.launched ? 'Ein Gedächtnis für ChatGPT und Claude' : 'Ein Gedächtnis für ChatGPT, Claude und Gemini',
              'Verschlüsselt auf deinem Gerät',
              'Du entscheidest pro Chat',
              'Ein Beleg für jede Freigabe',
              'Kostenlos und quelloffen',
            ],
          },
        }],
      },
      {
        id: 'recovery',
        h: 'Dein Gedächtnis zurückholen',
        blocks: [{ p: `Wenn bleib anbietet, dein bleib zu schützen, speichere beide Dateien: dein Wiederherstellungspaket und eine verschlüsselte Sicherung. Bewahre sie außerhalb dieses Computers auf. Um dein bleib in einem neuen Browser wiederherzustellen, brauchst du beide. Das Wiederherstellungspaket ist eine lesbare Textdatei, die dein bleib öffnet, also halte es privat.${LAUNCH.sync ? '' : ' Bis du beide gespeichert hast, liegen deine Erinnerungen nur auf diesem Gerät.'}` }],
      },
    ],
  },
  works: {
    title: 'Funktioniert mit deiner KI',
    visual: INSTALL.launched ? undefined : 'portability',
    description: INSTALL.launched ? 'Nutze dein Gedächtnis in ChatGPT, Claude und unterstützten KI-Apps.' : 'Nutze dein Gedächtnis in ChatGPT, Claude und Gemini.',
    intro: [INSTALL.launched ? 'Nutze die bleib-Erweiterung auf dem Computer in Chrome oder Edge ab Version 116 oder in Firefox ab Version 140. Für Passkeys in Firefox brauchst du mindestens Version 150. Safari kommt später.' : 'Die Browser-Erweiterung ist in Entwicklung, für Chrome und Edge ab Version 116 und Firefox ab Version 140 auf dem Computer. Passkeys in Firefox brauchen Version 150 oder neuer. Sie funktioniert auf Seiten dieser drei Anbieter, die bleib erkennt, auch in der EU.'],
    sections: [
      {
        h: 'Im Browser',
        blocks: [
          {
            tiles: [
              { t: 'ChatGPT', d: 'chatgpt.com', ai: 'ChatGPT' },
              { t: 'Claude', d: 'claude.ai', ai: 'Claude' },
              ...(!INSTALL.launched ? [{ t: 'Gemini', d: 'gemini.google.com', ai: 'Gemini' }] : []),
            ],
          },
          { p: 'Auf diesen Seiten kann bleib alltägliche Vorlieben speichern, jede mit einem × zum Rückgängigmachen, und für jeden neuen Chat eine Zeile über dich vorschlagen. Ändert sich eine Seite, pausiert bleib, bis es sie wieder erkennt.' },
          ...(INSTALL.launched ? [
            { p: 'Unterstützung für die Gemini-App folgt später.' },
            { p: `[bleib installieren](${routes.install.de}).` },
          ] : []),
        ],
      },
      {
        when: INSTALL.walletCli,
        h: 'KI-Apps auf deinem Computer',
        blocks: [
          { p: 'Die Begleitsoftware verbindet unterstützte KI-Apps mit der bleib-Erweiterung auf demselben Computer. Anfangs fragt bleib bei jeder Freigabe nach. Du entscheidest, was jede App sehen darf.' },
          ...(LAUNCH.sync ? [{ p: 'Verbundene Apps nutzen dein synchronisiertes Gedächtnis über die Erweiterung auf diesem Computer. Sie bekommen keine Zugangsdaten für die Synchronisierung.' }] : []),
          { p: INSTALL.launched
            ? `[Sieh nach, welche Apps du verbinden kannst und wie das geht.](${routes.install.de}#desktop-apps)`
            : `[So verbindest du eine App.](${routes.developers.de})` },
        ],
      },
      {
        when: !INSTALL.walletCli,
        h: 'Im Pilotbetrieb: KI-Apps auf deinem Rechner',
        blocks: [{ p: 'Mit dem Befehlszeilenprogramm von bleib können Claude Desktop, Claude Code, Codex, Cursor und Gemini CLI bei deinem bleib anfragen, was eine Aufgabe braucht. Anfangs fragt bleib bei jeder App jedes Mal nach, und dein Gedächtnis bleibt in deinem bleib. Das Programm ist noch nicht veröffentlicht.' }],
      },
      phoneSection('de'),
      connectorSection('de'),
    ],
  },
  permissions: {
    title: 'Berechtigungen',
    visual: 'permissions',
    description: 'Entscheide, was jede KI aus deinem Gedächtnis sehen darf.',
    intro: ['bleib prüft auf deinem Gerät, was eine Anfrage braucht, und schlägt nur das Nötige vor. Du kannst Vorschläge selbst hinzufügen oder passende alltägliche Angaben für ein geprüftes KI-Konto mit eindeutigem Arbeitsbereich erlauben. Private Angaben brauchen jedes Mal eine neue Freigabe.'],
    sections: [
      {
        h: 'Du entscheidest',
        blocks: [
          { p: 'bleib zeigt dir direkt über dem Nachrichtenfeld, welche Angaben es hinzufügen würde. Du kannst sie hinzufügen oder weglassen.' },
          {
            rows: [
              { k: 'Hinzufügen', v: 'Fügt die Angaben einmal in diese Nachricht ein. Beim ersten Mal mit einem KI-Konto ist das die einzige Wahl.' },
              { k: 'Immer hinzufügen', v: 'Gibt es, sobald du Angaben derselben Art im selben Konto und Arbeitsbereich zweimal hinzugefügt hast. Dann ergänzt bleib diese Art dort in neuen Chats von selbst. Nach 90 Tagen ohne Nutzung schaltet es sich ab.' },
              { k: 'Einmal erlauben', v: 'Für private oder sensible Angaben: Du prüfst sie in bleib und teilst sie nur für diese Anfrage.' },
            ],
          },
        ],
      },
      {
        h: 'Bei sensiblen Angaben fragt bleib jedes Mal',
        blocks: [{ p: 'Bei Gesundheit, Geld, Beziehungen, Aufenthaltsort, Kontaktdaten, Identität und Anmeldedaten braucht bleib für jede Anfrage deine Zustimmung. Das gilt auch für alles, was du als privat markierst oder was bleib nicht sicher einordnen kann. Wechselst du zu einem anderen Konto oder Arbeitsbereich, fragt bleib neu. Beim Speichern gilt dieselbe Regel: Ein paar alltägliche Vorlieben speichert bleib im Hintergrund, mit einem × zum Rückgängigmachen. Bei allem anderen fragt es vorher.' }],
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
        blocks: [{ p: 'Aktivitäten zeigen getrennt, was bleib für deinen Entwurf freigegeben hat, was nachweislich eingefügt wurde und wann bleib das Senden beobachtet hat. Ändert sich der Entwurf im letzten Moment, kann es einen Beleg geben, obwohl bleib den Text nicht einfügen konnte. Unter „Aktivitäten“ steht dann „Einfügen nicht bestätigt“. Entfernst du die Zeile, bleibt der Beleg erhalten, egal ob du abschickst.' }],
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
    intro: ['Mit offenen Standards können andere Tools andocken. Du kannst nachvollziehen, wie bleib dein Gedächtnis speichert und teilt.'],
    sections: [
      {
        h: 'KI verbinden',
        blocks: [{ p: INSTALL.walletCli ? 'KI-Apps auf deinem Computer verbinden sich über das Model Context Protocol (MCP) mit der bleib-Erweiterung. Dafür nutzen sie das Befehlszeilenprogramm von bleib.' : 'KI-Apps auf deinem Rechner verbinden sich über das Model Context Protocol (MCP) mit bleib, mit dem Befehlszeilenprogramm von bleib, das gerade im Pilotbetrieb ist.' }],
      },
      {
        h: 'Dein Gedächtnis speichern',
        blocks: [{ p: `${LAUNCH.postQuantum ? postQuantum.de.storage : 'bleib versiegelt jede Erinnerung, deine Belege und deine Sicherungen in deinem Browser mit age (X25519).'} Der Schlüssel dazu liegt mit AES-256-GCM verschlüsselt vor, unter einem Schlüssel, den Argon2id aus deiner Passphrase ableitet oder HKDF-SHA-256 aus dem PRF-Ergebnis deines Passkeys. Die Datenexporte von ChatGPT, Claude und Gemini liest bleib auf deinem Gerät.` }],
      },
      {
        h: 'Belege exportieren',
        blocks: [{ p: 'Beim Export nutzt bleib Kategorien aus dem W3C Data Privacy Vocabulary. Das Format für Freigaben orientiert sich an ISO/IEC TS 27560.' }],
      },
    ],
  },
  security: {
    title: 'Sicherheit und Datenschutz',
    visual: 'wallet',
    description: 'Wie bleib dein Gedächtnis bei dir hält: Verschlüsselung, Passkeys, Belege und Sicherungen, in einfachen Worten.',
    intro: [LAUNCH.sync ? 'Die Browser-Erweiterung speichert dein Gedächtnis verschlüsselt auf deinem Gerät und funktioniert ohne bleib-Server. Du kannst die verschlüsselte Synchronisierung zwischen deinen Geräten einschalten. Die Web-App ist ein eigener Dienst. Sowohl die Erweiterung als auch die Web-App speichern Belege für freigegebene Angaben.' : 'Die Browser-Erweiterung speichert dein Wallet verschlüsselt auf deinem Gerät und funktioniert ohne bleib-Server. Das Online-Wallet ist ein eigener Dienst. Beide speichern Belege für Angaben, die zur Weitergabe freigegeben wurden.'],
    cta: { label: 'Sicherheitslücke melden', href: SECURITY_MAIL },
    sections: [
      {
        h: 'Verschlüsselt auf deinem Gerät',
        blocks: [{ p: `${LAUNCH.postQuantum ? `bleib versiegelt jede Erinnerung, deine Berechtigungen, deine Belege und deine Sicherungen in deinem Browser mit age, einem offenen Verschlüsselungsformat, und Post-Quanten-Hybridschlüsseln (ML-KEM-768 zusammen mit X25519). Sie sind so gebaut, dass sie verschlossen bleiben, auch wenn jemand sie heute kopiert und später ein Quantencomputer kommt. ${postQuantum.de.why}` : 'bleib verschließt jede Erinnerung, deine Berechtigungen und deine Belege mit age, einem offenen Verschlüsselungsformat, bevor es sie in deinem Browser speichert.'} Die Erweiterung behält diese Daten in deinem Browserprofil. Mit deinem Wiederherstellungspaket kannst du eine Sicherung öffnen. Wählst du „Immer entsperrt“, können auch andere mit Zugriff auf dieses Browserprofil das Wallet möglicherweise öffnen.${LAUNCH.postQuantum ? ` ${postQuantum.de.connections}` : ''}` }],
      },
      {
        when: LAUNCH.sync,
        h: 'Synchronisierung',
        blocks: [
          { p: 'Der Sync-Server kann weder deine privaten Schlüssel noch deine Erinnerungen, ihre Zuordnung, die Inhalte deiner Belege oder die Gerätenamen sehen. Er sieht, dass es dein Konto gibt, die öffentlichen Schlüssel deiner Geräte, die Menge, den Zeitpunkt und die Reihenfolge verschlüsselter Änderungen sowie Netzwerkdaten wie deine IP-Adresse, solange du verbunden bist.' },
          { p: `[So funktioniert die Synchronisierung](${routes.sync.de}).` },
        ],
      },
      {
        h: 'Passphrase oder Passkey',
        blocks: [{ p: 'Du öffnest dein bleib mit einer Passphrase, einem Passkey oder beidem. Ein Passkey liegt in deinem Passwortmanager oder auf deinem Sicherheitsschlüssel, unter dem Namen bleib.dev. Die Browser-Erweiterung behält ihr Gedächtnis auf deinem Gerät. In Firefox brauchen Passkeys Version 150 oder neuer.' }],
      },
      {
        h: 'Ein Beleg für jede Freigabe',
        blocks: [{ p: 'Bevor die Erweiterung freigegebene Angaben in einen Chat einfügt, erfasst sie, was sie wann und für welche KI freigegeben hat. Unter „Aktivität“ siehst du, ob der Beleg vorbereitet, das Einfügen bestätigt oder das Senden beobachtet wurde. Die Belege sind miteinander verknüpft, damit bleib die vorhandene Historie prüfen kann.' }],
      },
      {
        h: 'Sicherungen in deiner Hand',
        blocks: [{ p: 'Dein Wiederherstellungspaket und eine verschlüsselte Sicherung sind Dateien, die du selbst speicherst, nicht auf diesem Computer. Um dein bleib in einem neuen Browser wiederherzustellen, brauchst du beide, und bleib behält von keiner eine Kopie. In Chrome und Edge kann bleib auch in einen Ordner sichern, den du auswählst. Das Wiederherstellungspaket öffnet dein bleib, also halte es privat.' }],
      },
      {
        h: 'Wenn es bleib nicht mehr gibt',
        blocks: [{ p: `${LAUNCH.sync ? 'Gäbe es bleib morgen nicht mehr, würde die Synchronisierung aufhören. In der Erweiterung auf deinen Geräten würde alles weiter funktionieren.' : 'bleib braucht keinen Server von uns, um zu funktionieren. Gäbe es bleib morgen nicht mehr, liefe die Erweiterung auf deinem Computer weiter.'} „Alles exportieren“ speichert deine Erinnerungen und Belege als lesbare Datei. Deine Sicherung nutzt age, deshalb öffnet das freie Programm age sie mit deinem Wiederherstellungspaket. ${INSTALL.launched ? 'Die Website, die Erweiterung und die Dokumentation liegen auf GitHub.' : 'Die Website, das Wallet und die Dokumentation liegen auf GitHub, der Code der Erweiterung kommt mit ihrer ersten öffentlichen Version dazu.'}` }],
      },
      {
        h: 'Worauf bleib sich verlässt',
        blocks: [{ p: 'Die Erweiterung verlässt sich auf deinen Browser und dein Benutzerkonto auf dem Gerät. Wer sie kontrolliert, kann sehen, was bleib anzeigt, solange dein Wallet entsperrt ist.' }],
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
    intro: [INSTALL.walletCli ? 'bleib ist kostenlos und quelloffen. KI-Apps auf deinem Computer können sich über MCP mit der bleib-Erweiterung verbinden.' : INSTALL.launched ? 'bleib ist eine kostenlose, quelloffene Browser-Erweiterung. KI-Apps auf deinem Computer können sich über MCP verbinden, im Pilotbetrieb.' : 'bleib ist kostenlos, quelloffen und in Entwicklung. Es startet als Browser-Erweiterung. KI-Apps auf deinem Rechner können sich über MCP verbinden, im Pilotbetrieb.'],
    cta: { label: 'Auf GitHub anzeigen', href: GITHUB_URL },
    sections: [
      // Once @bleib/wallet is on npm (INSTALL.walletCli), the desktop apps connect with one line instead.
      INSTALL.walletCli ? {
        h: 'KI-Apps auf deinem Rechner verbinden',
        blocks: [
          { p: 'Führe unter Linux oder macOS mit Node.js ab Version 22.12 den passenden Befehl aus. Die Einrichtung bereitet einen lokalen MCP-Connector über stdio vor, registriert einen Native-Messaging-Host und zeigt einen Code an.' },
          { commands: desktopConnectCommands },
          { p: 'Gib den Code in der bleib-Erweiterung ein unter Einstellungen → KIs und Tools → App verbinden. Die Erweiterung verwaltet das verschlüsselte Wallet, fragt nach deiner Freigabe und schreibt Belege. Du entscheidest, was jede App sehen darf.' },
        ],
      } : {
        h: 'Im Pilotbetrieb: KI-Apps verbinden',
        blocks: [
          { p: 'Das Befehlszeilenprogramm von bleib verbindet Claude Desktop, Claude Code, Codex, Cursor und Gemini CLI über MCP mit deinem bleib. Jede App bekommt eine eigene Verbindung, anfangs fragt bleib jedes Mal nach, und du gibst frei, was sie sehen darf.' },
          { p: 'Programmier-Tools können außerdem Anweisungen erkennen, die du wiederholst, und sie als Arbeitsregeln vorschlagen. Jede gibst du selbst frei. Wenn du es erlaubst, hält bleib deine Alltagsregeln in der Regeldatei des Tools aktuell. Das Tool kann sie auch lesen, wenn dein bleib gesperrt ist.' },
          { p: 'Agents entsperren bleib nie, erweitern ihren Zugriff nie selbst und geben sich nie selbst frei.' },
          { p: 'Das Programm ist im Pilotbetrieb und noch nicht veröffentlicht. Verfolge die Entwicklung auf GitHub und sag uns, was du brauchst.' },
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
              { k: 'Dateiformat, Spezifikation und SDK', v: 'Apache-2.0 für Importformat und Regelpakete. Wallet-Dateiformat und SDK folgen.' },
            ],
          },
          { p: 'Nach der AGPL müssen Betreiber, die eine veränderte Version über ein Netzwerk anbieten, den Nutzern den zugehörigen Quellcode anbieten. Die Spezifikationen für Importformat und Regelpakete stehen gesondert unter Apache-2.0 im Ordner spec auf GitHub. Wallet-Dateiformat und SDK folgen dort.' },
        ],
      },
      {
        h: 'Mitmachen',
        blocks: [{ p: 'Die Website, das Wallet und die Dokumentation liegen auf GitHub unter github.com/rouxdutoit/bleib. Der Code der Erweiterung kommt mit ihrer ersten öffentlichen Version dazu. Eröffne ein Issue, schick einen Pull Request oder schreib an hello@bleib.dev. Sicherheitslücken bitte an security@bleib.dev melden, nicht öffentlich.' }],
      },

    ],
  },
  pricing: {
    title: 'Preise',
    description: LAUNCH.free ? 'In bleib ist alles kostenlos, auch die Synchronisierung.' : 'Die Erweiterung ist kostenlos und bleibt es. Ein Bezahltarif für jede KI-App und dein Handy kommt später.',
    intro: [LAUNCH.free ? 'In bleib ist alles kostenlos, auch die Synchronisierung. Es gibt weder einen Bezahltarif noch eine Testphase.' : 'bleib ist kostenlos und quelloffen. Dein Gedächtnis, KI-Verbindungen, Berechtigungen, Belege, Importe und Sicherungen sind kostenlos.'],
    sections: [
      {
        when: LAUNCH.free,
        h: 'Was wir versprechen',
        blocks: [
          { never: ['Alle Datenschutzfunktionen sind kostenlos.', 'Du kannst dein Gedächtnis jederzeit exportieren.', 'bleib ist quelloffen.'] },
          ...(LAUNCH.postQuantum ? [{ p: postQuantum.de.short }] : []),
        ],
      },
      {
        when: 'paid',
        h: 'Tarife',
        blocks: [{
          plans: {
            free: {
              name: 'Kostenlos',
              price: '0 €',
              per: 'für immer',
              points: ['Die Erweiterung für Chrome, Edge und Firefox', 'ChatGPT, Claude und Gemini im Web', 'Eine KI-App, etwa ChatGPT auf deinem Handy', 'Belege, Sicherungen und Export'],
            },
            paid: {
              name: 'bleib überall',
              price: '40 €',
              per: 'im Jahr',
              alt: 'oder 5 € im Monat',
              lede: 'bleib in jeder KI-App und auf deinem Handy.',
              points: ['Alles aus Kostenlos', 'Jede KI-App, die du nutzt, auf Computer und Handy', LAUNCH.postQuantum ? postQuantum.de.short : 'Auf deinem Gerät verschlüsselt. Nur dein Schlüssel öffnet es'],
              how: 'Teste es 14 Tage kostenlos in bleib, ohne Karte. bleib fragt, wenn du es zum ersten Mal nutzt.',
            },
          },
        }],
      },
      {
        when: 'paid',
        h: 'Wohin dein Gedächtnis geht',
        blocks: [{ list: [
          'In der Erweiterung: Dein Gedächtnis erreicht unsere Server nie. bleib fügt, was du erlaubst, auf deinem Computer in den Chat ein.',
          'Im Online-Wallet: Dein Gerät verschlüsselt das ganze Wallet vor dem Hochladen. Der Dienst speichert freigegebene Angaben verschlüsselt für die jeweilige KI-Verbindung und kann den Text lesen, den er an eine KI weitergibt. Mehr steht in den [Datenschutzhinweisen zum Online-Wallet](https://my.bleib.dev/privacy).',
          'So oder so bekommt jede KI das Wenigste, was sie braucht, und du bekommst einen Beleg. Kostenlos heißt nie weniger Privatsphäre.',
        ] }],
      },
      {
        when: 'paid',
        h: 'Unsere Versprechen',
        blocks: [
          { never: [
            'Die Erweiterung bleibt kostenlos, für immer.',
            'Vor jeder Preisänderung sagen wir dir 60 Tage vorher Bescheid.',
            'Für deine 14 Tage zum Testen brauchst du keine Karte.',
            'Wenn du nicht mehr zahlst, funktioniert dein Export weiter.',
          ] },
        ],
      },
      {
        when: 'before',
        h: 'Bald: bleib überall',
        blocks: [{ p: 'Für das Online-Wallet und unterstützte KI-Apps ist ein Bezahltarif geplant. Dein Gerät verschlüsselt das ganze Online-Wallet vor dem Hochladen. Der Dienst speichert freigegebene Angaben verschlüsselt, kann den Text lesen, den er an eine KI weitergibt, und erfasst die Freigabe. Mehr steht in den [Datenschutzhinweisen zum Online-Wallet](https://my.bleib.dev/privacy).' }],
      },
      {
        when: 'before',
        h: 'Unsere Versprechen',
        blocks: [
          { p: 'Wenn der Bezahltarif kommt, versprechen wir:' },
          { never: [
            'Die Erweiterung wird kostenlos bleiben, für immer.',
            'Vor jeder Preisänderung werden wir dir 60 Tage vorher Bescheid sagen.',
            'Du wirst 14 Tage ohne Karte testen können.',
            'Wenn du nicht mehr zahlst, wird dein Export weiter funktionieren.',
          ] },
        ],
      },
    ],
  },
  ...legalDe,
};

export const docs: Record<Lang, Docs> = { en, de };
