import { INSTALL } from '../config/install';
import { LAUNCH } from '../config/launch';

export type Lang = 'en' | 'de';

/**
 * The public repository doesn't exist yet. Until it does, "GitHub" links go to the
 * Developers page. Set this to the repository URL once it is public.
 */
export const GITHUB_URL: string = 'https://github.com/rouxdutoit/bleib';

export const routes = {
  home: { en: '/', de: '/de/' },
  why: { en: '/why-bleib/', de: '/de/warum-bleib/' },
  how: { en: '/how-it-works/', de: '/de/so-funktionierts/' },
  developers: { en: '/developers/', de: '/de/entwickler/' },
  pricing: { en: '/pricing/', de: '/de/preise/' },
  privacy: { en: '/privacy/', de: '/de/datenschutz/' },
  terms: { en: '/terms/', de: '/de/nutzungsbedingungen/' },
  impressum: { en: '/impressum/', de: '/de/impressum/' },
  appPrivacy: { en: '/privacy/app/', de: '/de/datenschutz/app/' },
  works: { en: '/works-with/', de: '/de/kompatibilitaet/' },
  permissions: { en: '/permissions/', de: '/de/berechtigungen/' },
  receipts: { en: '/receipts/', de: '/de/belege/' },
  standards: { en: '/standards/', de: '/de/standards/' },
  security: { en: '/security/', de: '/de/sicherheit/' },
  sync: { en: '/sync/', de: '/de/sync/' },
  install: { en: '/install/', de: '/de/installieren/' },
} as const;

export type RouteKey = keyof typeof routes;

export const launchRoutes = { sync: LAUNCH.sync, install: INSTALL.launched };

export const publishedRoutes = (Object.keys(routes) as RouteKey[]).filter(
  (key) => key !== 'sync' && key !== 'install' || launchRoutes[key],
);

const en = {
  meta: {
    title: 'bleib: your AI memory wallet',
    description:
      'Your private memory wallet. Encrypted on your device. You decide what to share with each AI.',
  },
  skip: 'Skip to content',
  nav: {
    home: 'bleib home',
    github: 'GitHub',
    early: 'Get bleib',
    why: 'Why bleib',
    how: 'How it works',
    security: 'Security',
    developers: 'Developers',
    pricing: 'Pricing',
    langSwitch: 'Deutsch',
    langSwitchLabel: 'Diese Seite auf Deutsch',
    label: 'Main navigation',
    menu: 'Menu',
    themeToDark: 'Switch to dark mode',
    themeToLight: 'Switch to light mode',
  },
  hero: {
    eyebrow: 'In development',
    /** On launch day (config/install.ts `launched`). */
    eyebrowLaunch: 'Free · Open source · Private',
    status: 'In development',
    title: ['Own your', 'AI memory.'],
    sub: ['Your private memory wallet.'],
    addTo: 'Add to {browser}',
    leaveOut: 'Leave out {detail}',
  },
  launch: {
    open: 'Open bleib',
    worksWith: 'Works with',
    share: 'Get it for your computer',
    shareAlone: 'Get bleib for your computer',
    copied: 'Link copied',
    shareText: 'bleib: Own your AI memory.',
  },
  demo: {
    examples: 'Examples',
    title: 'bleib remembered',
    sub: 'Just what {ai} needs',
    attachment: 'About me',
  },
  story: {
    label: 'How bleib works',
    scenes: [
      {
        h: ['It’s yours', 'to change.'],
        p: 'Edit a detail, delete it or download a copy.',
        more: { to: 'how', hash: '#memory', label: 'How your memory is stored' },
      },
      {
        h: ['Just chat.'],
        p: 'Your preferences stick.',
        more: { to: 'how', hash: '#proposals', label: 'How bleib saves preferences' },
      },
      {
        h: ['Say it once.'],
        p: 'From ChatGPT to Gemini.',
        more: { to: 'works', hash: '', label: 'Works with your AI' },
      },
      {
        h: ['Private by default.'],
        p: 'Sensitive memories need your OK.',
        more: { to: 'permissions', hash: '', label: 'You decide what’s shared' },
      },
      {
        h: ['A receipt', 'for every use.'],
        p: 'See what was shared, where.',
        more: { to: 'receipts', hash: '', label: 'How receipts work' },
      },
      {
        h: ['Import your', 'AI memories.'],
        p: 'Own your copy, turn their memory off.',
        more: { to: 'how', hash: '#off', label: 'How to import your memories' },
      },
    ],
  },
  cards: {
    wallet: {
      title: 'Your bleib',
      rows: [
        { k: 'Activities', v: 'Sunday runs', icon: 'directions_run', from: 'Gemini' },
        { k: 'Writing', v: 'Short answers', icon: 'short_text', from: 'Claude' },
        { k: 'Home city', v: 'London', next: 'Munich', icon: 'language', from: 'ChatGPT' },
        { k: 'Private', v: 'Private detail hidden', icon: 'lock', from: 'ChatGPT' },
      ],
      fromLabel: 'From',
      footer: 'Every memory, encrypted.',
    },
    ask: {
      title: 'Share with Claude?',
      action: 'Share',
      done: 'Added',
      sub: 'Needs your OK',
      once: 'Just this once',
      fact: 'Health',
      secret: 'Mild asthma',
      label: 'Private detail',
      confirmed: 'Health detail added to this draft only.',
      draft: 'Plan my running week.',
    },
    receipt: {
      title: 'Sharing receipts',
      rows: [
        { ai: 'Gemini', shared: 'Vegetarian', time: 'Just now' },
        { ai: 'Claude', shared: 'British English', time: '20:15' },
        { ai: 'ChatGPT', shared: 'Window seat', time: 'Yesterday' },
      ],
      footer: 'Private history',
    },
    any: {
      /** Scene 3: choices about how any AI should answer, which you'd otherwise set again in every new one. */
      rows: [
        { k: 'Units', v: 'Metric, °C', icon: 'straighten' },
        { k: 'Spelling', v: 'British English', icon: 'language' },
        { k: 'Sources', v: 'Always cited', icon: 'menu_book' },
      ],
      usedBy: 'Now used by',
      providers: [
        { name: 'Claude', icon: '/providers/claude.svg', color: '/providers/claude-color.svg' },
        { name: 'Gemini', icon: '/providers/gemini.svg', color: '/providers/gemini-color.svg' },
        { name: 'ChatGPT', icon: '/providers/openai.svg', color: '' },
      ],
      caption: 'Different AI. Same memory.',
      added: 'Added from your bleib',
      /** One request per AI, in the providers' order (Claude, Gemini, ChatGPT); each gets the same bleib chip. */
    },
    off: { yours: 'Your bleib', import: 'Import from 3 AIs', importing: 'Importing…', imported: '318 memories imported', source: 'From 3 AIs', theirs: 'In each AI’s settings', setting: 'Memory' },
    propose: {
      app: 'Claude',
      said: 'I like short answers.',
      title: 'Saved to your bleib',
      sub: 'Encrypted memory',
      fact: 'Short answers',
      icon: 'short_text',
    },
  },
  finale: {
    h: 'One memory. Every AI.',
    p: 'Free, local, and open source.',
  },
  footer: {
    dictionary: { language: 'German', pronounced: 'pronounced', meaning: 'stay; remain.' },
    cols: { product: 'Product', project: 'Project', legal: 'Legal' },
    fine: 'AGPL-3.0-or-later · Specs Apache-2.0 · No cookies or analytics',
    label: 'Footer navigation',
    links: {
      why: 'Why bleib',
      how: 'How it works',
      works: 'Works with',
      permissions: 'Permissions',
      receipts: 'Receipts',
      standards: 'Standards',
      security: 'Security',
      sync: 'Sync',
      install: 'Install',
      developers: 'Developers',
      pricing: 'Pricing',
      privacy: 'Privacy',
      appPrivacy: 'App privacy',
      terms: 'Terms',
      impressum: 'Legal notice',
      github: 'GitHub',
    },
  },
};

type Strings = typeof en;

const de: Strings = {
  meta: {
    title: 'bleib: dein Wallet für dein KI-Gedächtnis',
    description:
      'Dein privates Wallet für KI-Erinnerungen. Verschlüsselt auf deinem Gerät. Du entscheidest, was du mit welcher KI teilst.',
  },
  skip: 'Zum Inhalt springen',
  nav: {
    home: 'bleib Startseite',
    github: 'GitHub',
    early: 'Hol dir bleib',
    why: 'Warum bleib',
    how: 'So funktioniert’s',
    security: 'Sicherheit',
    developers: 'Entwickler',
    pricing: 'Preise',
    langSwitch: 'English',
    langSwitchLabel: 'This page in English',
    label: 'Hauptnavigation',
    menu: 'Menü',
    themeToDark: 'Dunkles Design einschalten',
    themeToLight: 'Helles Design einschalten',
  },
  hero: {
    eyebrow: 'In Entwicklung',
    eyebrowLaunch: 'Kostenlos · Open Source · Privat',
    status: 'In Entwicklung',
    title: ['Dein', 'KI-Gedächtnis', 'gehört dir.'],
    sub: ['Entscheide, was du behältst.', 'Teile nur, was nötig ist.'],
    addTo: 'Zu {browser} hinzufügen',
    leaveOut: '{detail} weglassen',
  },
  launch: {
    open: 'bleib öffnen',
    worksWith: 'Funktioniert mit',
    share: 'Hol es dir für deinen Computer',
    shareAlone: 'Hol dir bleib für deinen Computer',
    copied: 'Link kopiert',
    shareText: 'bleib: Dein KI-Gedächtnis gehört dir.',
  },
  demo: {
    examples: 'Beispiele',
    title: 'bleib hat’s gemerkt',
    sub: 'Nur das Nötige für {ai}',
    attachment: 'Über mich',
  },
  story: {
    label: 'So funktioniert bleib',
    scenes: [
      {
        h: ['Deine Erinnerungen.', 'Deine Entscheidung.'],
        p: 'Ändere oder lösche ein Detail, oder lade eine Kopie herunter.',
        more: { to: 'how', hash: '#memory', label: 'So wird dein Gedächtnis gespeichert' },
      },
      {
        h: ['Einfach chatten.'],
        p: 'Deine Vorlieben bleiben bei dir.',
        more: { to: 'how', hash: '#proposals', label: 'So speichert bleib deine Vorlieben' },
      },
      {
        h: ['Brauchst du eine Idee fürs Abendessen?'],
        p: 'Du hast ChatGPT gesagt, dass du vegetarisch isst? Jetzt ist das auch in Gemini verfügbar.',
        more: { to: 'works', hash: '', label: 'Funktioniert mit deiner KI' },
      },
      {
        h: ['Privat, bis du', 'Ja sagst.'],
        p: 'Sensible Erinnerungen brauchen dein OK.',
        more: { to: 'permissions', hash: '', label: 'Du entscheidest, was geteilt wird' },
      },
      {
        h: ['Ein Beleg', 'für jede Nutzung.'],
        p: 'Sieh genau, was bleib geteilt hat und mit wem.',
        more: { to: 'receipts', hash: '', label: 'So funktionieren Belege' },
      },
      {
        h: ['Importiere deine', 'KI-Erinnerungen.'],
        p: 'Behalte deine eigene Kopie. Schalte das KI-Gedächtnis aus.',
        more: { to: 'how', hash: '#off', label: 'So importierst du Erinnerungen' },
      },
    ],
  },
  cards: {
    wallet: {
      title: 'Dein bleib',
      rows: [
        { k: 'Aktivitäten', v: 'Läuft sonntags', icon: 'directions_run', from: 'Gemini' },
        { k: 'Schreiben', v: 'Kurze Antworten', icon: 'short_text', from: 'Claude' },
        { k: 'Wohnort', v: 'London', next: 'München', icon: 'language', from: 'ChatGPT' },
        { k: 'Privat', v: 'Private Angabe ausgeblendet', icon: 'lock', from: 'ChatGPT' },
      ],
      fromLabel: 'Von',
      footer: 'Jede Erinnerung verschlüsselt.',
    },
    ask: {
      title: 'Mit Claude teilen?',
      action: 'Teilen',
      done: 'Hinzugefügt',
      sub: 'Braucht dein OK',
      once: 'Nur dieses Mal',
      fact: 'Gesundheit',
      secret: 'Leichtes Asthma',
      label: 'Private Angabe',
      confirmed: 'Gesundheitsangabe nur diesem Entwurf hinzugefügt.',
      draft: 'Plane meine Laufwoche.',
    },
    receipt: {
      title: 'Deine Belege',
      rows: [
        { ai: 'Gemini', shared: 'Vegetarisch', time: 'Jetzt' },
        { ai: 'Claude', shared: 'Auf Deutsch', time: '20:15' },
        { ai: 'ChatGPT', shared: 'Fensterplatz', time: 'Gestern' },
      ],
      footer: 'Privater Verlauf',
    },
    any: {
      rows: [
        { k: 'Einheiten', v: 'Metrisch, °C', icon: 'straighten' },
        { k: 'Sprache', v: 'Auf Deutsch', icon: 'language' },
        { k: 'Quellen', v: 'Immer angeben', icon: 'menu_book' },
      ],
      usedBy: 'Gerade genutzt von',
      providers: [
        { name: 'Claude', icon: '/providers/claude.svg', color: '/providers/claude-color.svg' },
        { name: 'Gemini', icon: '/providers/gemini.svg', color: '/providers/gemini-color.svg' },
        { name: 'ChatGPT', icon: '/providers/openai.svg', color: '' },
      ],
      caption: 'Andere KI. Dasselbe Gedächtnis.',
      added: 'Aus deinem bleib hinzugefügt',
    },
    off: { yours: 'Dein bleib', import: 'Import aus 3 KIs', importing: 'Wird importiert …', imported: '318 Erinnerungen importiert', source: 'Aus 3 KIs', theirs: 'In den Einstellungen jeder KI', setting: 'Gedächtnis' },
    propose: {
      app: 'Claude',
      said: 'Ich mag kurze Antworten.',
      title: 'In deinem bleib gespeichert',
      sub: 'Verschlüsselt gespeichert',
      fact: 'Kurze Antworten',
      icon: 'short_text',
    },
  },
  finale: {
    h: 'Ein Gedächtnis. Jede KI.',
    p: 'Kostenlos, lokal und Open Source.',
  },
  footer: {
    dictionary: { language: 'Deutsch', pronounced: 'Aussprache', meaning: 'dableiben; erhalten bleiben.' },
    cols: { product: 'Produkt', project: 'Projekt', legal: 'Rechtliches' },
    fine: 'AGPL-3.0-or-later · Spezifikationen Apache-2.0 · Keine Cookies, keine Analyse',
    label: 'Fußzeilennavigation',
    links: {
      why: 'Warum bleib',
      how: 'So funktioniert’s',
      works: 'Kompatibilität',
      permissions: 'Berechtigungen',
      receipts: 'Belege',
      standards: 'Standards',
      security: 'Sicherheit',
      sync: 'Synchronisieren',
      install: 'Installieren',
      developers: 'Entwickler',
      pricing: 'Preise',
      privacy: 'Datenschutz',
      appPrivacy: 'Datenschutz in der App',
      terms: 'Nutzungsbedingungen',
      impressum: 'Impressum',
      github: 'GitHub',
    },
  },
};

export const strings: Record<Lang, Strings> = { en, de };

export function t(lang: Lang): Strings {
  return strings[lang];
}

export function otherLang(lang: Lang): Lang {
  return lang === 'en' ? 'de' : 'en';
}
