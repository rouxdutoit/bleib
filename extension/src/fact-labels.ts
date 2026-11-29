import type { SymbolName } from './ui/icons';

type Detail = readonly [en: string, de: string, symbol: SymbolName];

const kindLabels = {
  activities: ['Activities', 'Aktivitäten', 'directions_run'],
  contact: ['Contact details', 'Kontaktdaten', 'call'],
  credentials: ['Sign-in details', 'Zugangsdaten', 'lock'],
  education: ['Education', 'Bildung', 'school'],
  finances: ['Money', 'Finanzen', 'paid'],
  health: ['Health', 'Gesundheit', 'favorite'],
  identity: ['Identity', 'Identität', 'badge'],
  location: ['Location', 'Orte', 'location_on'],
  preferences: ['Preferences', 'Vorlieben', 'tune'],
  private: ['Private detail', 'Private Angabe', 'lock'],
  relationships: ['People', 'Menschen', 'person'],
  schedule: ['Schedule', 'Termine', 'schedule'],
  work: ['Work', 'Beruf', 'work'],
  'working-rules': ['Working rules', 'Arbeitsregeln', 'checklist'],
} satisfies Record<string, Detail>;

const diets = [
  [/^(?:i(?: am|['’]m) (?:a )?vegetarian|ich (?:bin|esse) (?:vegetarier(?:in)?|vegetarisch))$/u, ['Vegetarian', 'Vegetarisch', 'eco']],
  [/^(?:i(?: am|['’]m) (?:a )?vegan|ich (?:bin|esse) (?:veganer(?:in)?|vegan))$/u, ['Vegan', 'Vegan', 'eco']],
] satisfies [RegExp, Detail][];

const preferences = [
  [/^(?:i|we) (?:usually )?cook for (?:two|2)$|^(?:ich koche|wir kochen) (?:meistens |normalerweise )?für (?:zwei|2)$/u, ['Cooks for two', 'Kocht für zwei', 'group']],
  [/^(?:(?:an? |the )?aisle seats?|(?:einen? )?gangplatz)$/u, ['Aisle seat', 'Gangplatz', 'airline_seat']],
  [/^(?:(?:an? |the )?window seats?|(?:einen? )?fensterplatz)$/u, ['Window seat', 'Fensterplatz', 'airline_seat']],
  [/^(?:rail|train) travel$/u, ['Train travel', 'Bahnreisen', 'flight']],
  [/^(?:budget hotels|günstige hotels|hotels under [€$£]\d{1,5})$/u, ['Budget hotels', 'Günstige Hotels', 'flight']],
  [/^quiet hotels$/u, ['Quiet hotels', 'Ruhige Hotels', 'flight']],
  [/^quiet rooms$/u, ['Quiet rooms', 'Ruhige Zimmer', 'flight']],
  [/^dark chocolate$/u, ['Dark chocolate', 'Dunkle Schokolade', 'restaurant']],
  [/^(?:short answers|kurze antworten)$/u, ['Short answers', 'Kurze Antworten', 'tune']],
  [/^metric units$/u, ['Metric units', 'Metrische Einheiten', 'tune']],
  [/^(?:green tea|grünen? tee)$/u, ['Green tea', 'Grüner Tee', 'local_cafe']],
  [/^(?:cold tea|iced tea|eiskalten? tee)$/u, ['Cold tea', 'Kalter Tee', 'local_cafe']],
  [/^(?:(?:black|mint|peppermint|chamomile|oolong|jasmine|hot|decaf|herbal) tea|tea|tee|my (?:preferred|favorite|favourite) tea is (?:jasmine|mint|oolong|saffron|cardamom))$/u,
    ['Tea', 'Tee', 'local_cafe']],
  [/^(?:coffee|kaffee)$/u, ['Coffee', 'Kaffee', 'local_cafe']],
] satisfies [RegExp, Detail][];

function knownDetail(fact: string, kind: string | undefined, exact: boolean): Detail | undefined {
  if (kind === 'health') {
    if (/^(?:i have|ich habe) asthma$/u.test(fact)) return ['Asthma', 'Asthma', 'favorite'];
    if (/^(?:i have|ich habe) diabetes$/u.test(fact)) return ['Diabetes', 'Diabetes', 'favorite'];
  }
  if (kind !== 'preferences') return;
  const value = fact.replace(/^(?:i (?:prefer|like|love|always (?:book|choose))|ich (?:bevorzuge|mag|(?:buche|wähle) immer)) /u, '');
  // The sharing preview must retain, for example, the exact budget or variety of tea.
  if (exact && (/^hotels under /u.test(value) || /tea$/u.test(value) && !/^(?:green|cold|iced) tea$|^tea$/u.test(value) ||
      /^my (?:preferred|favorite|favourite) tea /u.test(value))) return;
  return diets.find(([pattern]) => pattern.test(fact))?.[1] ?? preferences.find(([pattern]) => pattern.test(value))?.[1];
}

const fallbackDetail = (kind: string | undefined) =>
  kind && Object.hasOwn(kindLabels, kind) ? kindLabels[kind as keyof typeof kindLabels] : kindLabels.private;

// The fixed, translated label of one of the wallet's closed facts or its projected form, if it is one.
export function knownFactLabel(fact: string, kind: string | undefined, language: 'en' | 'de', exact = false) {
  const known = knownDetail(fact.normalize('NFKC').trim().replace(/[.!]$/u, '').toLowerCase(), kind, exact);
  return known && { text: known[language === 'de' ? 1 : 0], symbol: known[2] };
}

// A category's own name, for a detail whose words are not shown (a private detail, a receipt without text).
export function kindDetailLabel(kind: string | undefined, language: 'en' | 'de') {
  const detail = fallbackDetail(kind);
  return { text: detail[language === 'de' ? 1 : 0], symbol: detail[2] };
}

// Accept the wallet's closed facts or their projected forms. Only fixed, translated labels reach the pill.
export function factLabel(fact: string, kind: string | undefined, language: 'en' | 'de', exactFallback = false) {
  const known = knownFactLabel(fact, kind, language, exactFallback);
  if (!known && exactFallback && fact) return { text: fact, symbol: fallbackDetail(kind)[2] };
  return known ?? kindDetailLabel(kind, language);
}
