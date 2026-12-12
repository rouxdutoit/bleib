import type { Kind } from './domain.js';
import { plainQuotes } from './plain-text.js';

// Open-text topics for memories as the AIs keep them: ChatGPT's export is mostly "I have asked
// about …" history and founder or work lines, with a few genuinely sensitive ones. Closed templates (picker.ts,
// everyday-facts.ts) still decide slots; these word lists decide only the category, whether a line is a past question,
// and whether it is sensitive enough to stay Private. Private is for health, money, IDs, an exact address, relationships,
// contact details and credentials, never a bin for what bleib can't place (founder).

const statement = (text: string) => plainQuotes(text).normalize('NFKC').trim().replace(/\s+/gu, ' ');
const B = '(?<![\\p{L}\\p{N}])';
const E = '(?![\\p{L}\\p{N}])';
const words = (source: string) => new RegExp(`${B}(?:${source})${E}`, 'iu');
// German joins words ("Knieoperation", "Steuernummer"), so its stems may run on, but they still start at a word.
const stems = (source: string) => new RegExp(`${B}(?:${source})`, 'iu');

// "I have asked about …", "I have investigated …", "The user asked …", "Ich habe mich nach … erkundigt": what someone
// asked an AI once, kept by ChatGPT as chat history. Rarely useful as standing context.
const askedEn = /^(?:(?:the )?user (?:has )?|i(?: have|['’]ve)? |has |have )(?:also |previously |recently |often |repeatedly |once |frequently )*(?:(?:asked|inquired|enquired|queried|requested|sought|been asking)(?: (?:chatgpt|claude|gemini|you|the assistant))? (?:about|how|whether|what|which|if|why|where|when|who|for (?:help|advice|tips|ideas|recommendations|information|suggestions|a list|examples))|wanted to know|investigated|researched|explored|looked (?:into|up)|been (?:researching|exploring|looking into|investigating)|searched for|compared|brainstormed)\b/iu;
// The wider shapes a real export keeps as chat history: "I have requested short outreach pitches.",
// "I have discussed an example involving …", "I stated in October 2026 that …", "I have used Munich as an example city."
// A talk with someone in the person's life ("discussed the move with my landlord") is not a chat with an AI.
const askedEnWide = /^(?:(?:the )?user (?:has )?|i(?: have|['’]ve)? |has |have )(?:also |previously |recently |often |repeatedly |once )*(?:requested\b|discussed\b(?!.*\bwith (?:my|our|his|her|their)\b)|(?:stated|mentioned|said|noted|explained|indicated)(?: to (?:chatgpt|claude|gemini|you|the assistant))? (?:in|on|during|earlier|before|last|at one point)\b|used .{1,80} as (?:an? )?(?:example|illustration|sample|test case)\b)/iu;
const askedDe = /^(?:(?:der |die )?(?:nutzer|nutzerin|benutzer|benutzerin) hat |ich habe |hat )(?:mich |sich )?(?:auch |schon |früher |kürzlich |mehrfach |oft |einmal )*(?:(?:nach|über|zu|wegen) .{2,160} )?(?:gefragt|erfragt|erkundigt|recherchiert|informiert|untersucht|nachgefragt|nachgeschlagen|verglichen|gesucht)\b/iu;
const askedDeLead = /^(?:ich habe|hat) (?:mich |sich )?(?:auch |schon |früher |kürzlich )*(?:gefragt|recherchiert|untersucht|nachgefragt|mich erkundigt|mich informiert)\b/iu;

// German, with its verb last: "Ich habe kurze Pitches angefordert.", "Ich habe ein Beispiel mit einer Bäckerei besprochen.",
// "Ich habe im Oktober 2026 gesagt, dass …", "Ich habe München als Beispielstadt verwendet.", "Ich habe mir … angesehen."
const askedDeWide = /^(?:(?:der |die )?(?:nutzer|nutzerin|benutzer|benutzerin) hat |ich habe |hat )(?:(?!.*\bmit (?:meine[mr]?|unsere[mr]?|seine[mr]?|ihre[mr]?)\b).{2,160} (?:angefordert|angefragt|besprochen|diskutiert|verglichen|durchgespielt|gebrainstormt)|(?:mir|sich) .{2,160} (?:angesehen|angeschaut|durchgelesen)|(?:im|am|letzte[nm]?|vor) .{2,40} (?:gesagt|erwähnt|angegeben|geschrieben)|.{2,80} als (?:ein |eine |einen )?beispiel\p{L}* (?:verwendet|benutzt|genommen|genutzt|gewählt))\b/iu;
export function pastQuestion(text: string) {
  const content = statement(text);
  return [askedEn, askedEnWide, askedDe, askedDeLead, askedDeWide].some(pattern => pattern.test(content));
}

// What is left of a past question once its "I have asked about" lead is gone, so its topic can still be filed.
export function pastQuestionTopic(text: string) {
  return statement(text).replace(/^(?:(?:the )?user (?:has )?|i(?: have|['’]ve)? |has |have )(?:\p{L}+ ){0,2}?(?:asked|inquired|enquired|investigated|researched|explored|looked (?:into|up)|sought|requested|wanted to know|searched for|compared|queried|brainstormed|discussed)(?: (?:about|for|into|whether|how|what|which|if|why|where))?\s*/iu, '');
}

// Sensitive by its words, whatever the category: each list names the kind it keeps Private.
const sensitiveTopics: [Kind, RegExp][] = [
  ['credentials', words('passwords?|passphrases?|api keys?|access tokens?|recovery codes?|pin code|2fa codes?|seed phrase')],
  ['credentials', stems('passwort|kennwort|zugangsdaten|wiederherstellungscode|api[- ]?schlüssel|zugriffstoken|zugangstoken')],
  ['health', words([
    'surgery|surgeries|operations? on|operated on|injur(?:y|ies|ed)|torn (?:acl|ligament|meniscus|muscle)|fractured?|broke my (?:arm|leg|wrist|ankle|foot|hand|collarbone)',
    'sprained|dislocated|concussion|diagnos(?:is|ed)|prescri(?:bed|ption)|medications?|medicine|meds|antidepressants?|insulin|chemo(?:therapy)?|radiotherapy',
    'therap(?:y|ist)|physio(?:therapy|therapist)?|psychiatrist|psychologist|counsell?ing|mental health|depression|depressed|anxiety|panic attacks?|burn-?out',
    'adhd|autis(?:m|tic)|bipolar|ptsd|ocd|eating disorder|anorexia|bulimia|insomnia|sleep apnoea|sleep apnea|migraines?|epilep(?:sy|tic)|asthma(?:tic)?',
    'diabet(?:es|ic)|cancer|tumou?r|hiv|hepatitis|arthritis|arthrosis|chronic (?:pain|illness|condition)|back pain|herniated|slipped disc|blood pressure|cholesterol',
    'ibs|irritable bowel(?: syndrome)?|(?:my|our|his|her|their|your) (?:\\p{L}[\\p{L}-]* ){0,4}conditions?(?! for booking)|(?:medical|underlying|pre-existing|long-term|digestive|bladder) conditions?',
    'heart (?:condition|disease|attack)|stroke|allerg(?:y|ies|ic)|intoleran(?:t|ce)|coeliac|celiac|pregnan(?:t|cy)|ivf|miscarriage|fertility|menopause|contracepti(?:on|ve)',
    'disabilit(?:y|ies)|disabled|wheelchair|hearing aid|blind in|rehab(?:ilitation)?|hospital(?:ised|ized)?|doctor|dentist|gp appointment|my health|health (?:issue|condition|problem)s?',
    'antihistamines?|hay fever|side effects|symptoms?|illness|sick leave|knee (?:problem|injury|pain)|bad knee|recovering from|recovery from',
  ].join('|'))],
  // German joins a condition onto its cause ("Erdnussallergie", "Laktoseintoleranz"): these endings count mid-word.
  ['health', stems('\\p{L}*(?:allergi|unverträglich|intoleranz|erkrankung|krankheit)')],
  ['health', stems('reizdarm|reizkolon|blasenleiden|blasenbeschwerden|(?:mein|dein|sein|ihr|unser)(?:e[mnrs]?)? (?:gesundheitliche[emnrs]? )?(?:beschwerden|leiden)|operation|knie-?op|verletz|gebroch|bänderriss|kreuzband|meniskus|diagnos|medikament|therap|psychiat|psycholog(?:e|in)(?![\\p{L}])|depress|angststörung|panikattack|burnout|migräne|epilep|asthma|diabet|krebs|tumor|allergi|allergisch|unverträglich|zöliakie|schwanger|krankheit|erkrank|chronisch|rückenschmerz|bandscheib|blutdruck|bluthochdruck|herzinfarkt|schlaganfall|behinder|rollstuhl|hörgerät|reha(?![\\p{L}])|krankenhaus|arzt|ärzt|zahnarzt|gesundheit|symptom|krankgeschrieben')],
  // Health, including medication names and classes, reproductive health, treatment and common diagnoses.
  ['health', words([
    "statins?|sertraline|metformin|(?:anti[- ]?depressants?)|ibuprofen|inhalers?|ozempic|wegovy|semaglutide|mounjaro|lithium|beta[- ]blockers?|testosterone|hrt|ssris?|opioids?|on prep|on the pill",
    "(?:i am|i'm|i am currently|i'm currently) expecting(?: a (?:baby|child))?(?! to\\b| an? (?!baby\\b|child\\b))|\\d+ weeks along|trying for a (?:baby|child)|breastfeed(?:ing)?|abortion|postpartum",
    "aa meetings?|alcoholics anonymous|(?:in|my) recovery|(?:am|i'm) sober|see a shrink|my analyst|self[- ]harm|suicid\\p{L}*|my mental state|addict(?:ion|ed)?|alcoholic|smoke weed",
    "crohn(?:'s)?|multiple sclerosis|(?:have|with|diagnosed with) ms|lupus|neurodivergen\\p{L}*|dyslex\\p{L}*|endometriosis|pcos|psoriasis|on the spectrum|long[- ]covid|gout|deaf|tinnitus|colou?r blind|stoma|pacemakers?|cpap|immunocompromised|copd|eczema|heart murmur|schizophrenia|parkinson(?:'s)?|in remission",
    "overweight|weight loss|vertigo|dementia|low[- ]fodmap|prediabet\\p{L}*|i\\.b\\.s\\.?|lactose[- ]free|gluten[- ]free|can't eat gluten|step[- ]free access|gut issues|my gut|weak bladder|prostate|medical reasons|health reasons",
  ].join('|'))],
  ['health', stems('glutenfrei|laktosefrei|fodmap[- ]arm|ich vertrage kein|meine[mnsr]? (?:darm|verdauung)|dialyse|bestrahlung')],
  ['health', words('pille|tabletten|morbus crohn|multiple sklerose|(?:habe|mit) ms|adhs|ich stille|ich erwarte(?: \\p{L}+){0,4} (?:ein kind|ein baby)|ein kind zu bekommen|in behandlung|ich bin trocken|seit (?:einem jahr|jahren) clean|anonyme[nr]? alkoholiker[nr]?|psychologischer betreuung|keine laktose|laktosefrei\\p{L}*|meine[rn]? (?:blase|prostata|knie)|meines zuckers|am herzen|long covid')],
  ['health', stems('sertralin|metformin|antidepressiv|statin|betablocker|hormontherap|antibabypille|fehlgeburt|abtreib|kinderwunsch|suizidgedanken|selbstverletz|alkoholiker|suchtbehandl|neurodermitis|legasthen|endometrios|schuppenflecht|autis|rheuma|gicht|schwerhör|herzschrittmacher|essstörung|schlafstörung|übergewichtig|zwangsstörung|magenproblem|kiffe')],
  // Religion and belief, ethnicity, politics and unions, genetic and identifying biometric data, and sex life.
  ['identity', /^(?:i (?:don't eat|do not eat|never eat|avoid) (?:[\p{L} ]+ (?:or|and) )?pork\b|ich (?:(?:meide|vermeide) schweinefleisch|esse (?:[\p{L} ]+ und )?kein schweinefleisch)\b)/iu],
  ['identity', words([
    "muslims?|catholics?|christians?|jewish|jews?|hindus?|buddhists?|sikhs?|atheists?|agnostics?|jehovah's witness(?:es)?|my religious beliefs?|my philosophical beliefs?|secular humanist|ramadan|shabbat|mosques?|synagogues?|hijabs?|sabbath|keep kosher|eat (?:only )?halal|(?:go to|attend|leave|left) (?:a |the )?church|i pray",
    "i(?: am|'m) (?:an? )?(?:gay|lesbian|bisexual|asexual|pansexual|heterosexual|trans(?:gender)?(?: woman| man)?|queer|non[- ]binary|polyamorous|transitioning)|(?:gay|queer)[- ](?:bars?|friendly)|use (?:they/them|he/they|she/they)|i date (?:men|women)|bdsm|i came out|gender identity|sex life",
    "trade unions?|union (?:member|rep(?:resentative)?)|shop stewards?|works council|member of ver\\.di|(?:green|labour|labor|liberal|conservative|republican|democratic) party|i vote(?:d)?|i(?: am|'m) (?:an? )?(?:socialist|conservative|communist|libertarian)|donate to the (?:spd|cdu|greens|labour)|climate protests?",
    "i(?: am|'m) (?:black|white|roma|romani|african american|asian)|i(?: am|'m) of \\p{L}+ origin|my (?:ethnic(?:ity| origin)|racial background)|genetic (?:tests?|data|profile|results?|markers?)|my dna|my genome|biometric (?:identification|data|profile)|my (?:fingerprints?|iris scan|faceprint|voiceprint)",
    "convicted of|on probation|i(?: am|'m) undocumented",
  ].join('|'))],
  ['identity', words('muslim[ae]?|katholisch|evangelisch|christlich|jüdisch|juden?|jüdin|hindu|buddhist(?:in)?|atheist(?:in)?|ramadan|sabbat|halal|koscher|ich bete|heilige messe|ich bin (?:homosexuell|heterosexuell|asexuell|pansexuell|eine? trans (?:frau|mann))|ich lebe polyamor|ich stehe auf (?:männer|frauen)|ich habe mich .{0,30}geoutet|ich wähle grün|mitglied der grünen|(?:in der|mitglied der) afd|bei ver\\.di|ig metall|\\p{L}+er herkunft|ich bin (?:schwarz|weiß|roma|romni)|auf bewährung|mein(?:e[mnrs]?)? (?:dna|genom|fingerabdrücke?|irisscan|weltanschauung)')],
  ['identity', stems('moschee|synagoge|kopftuch|(?:zur|in die|aus der) kirche|religionszugehörigkeit|geschlechtsidentität|sexualleben|queerfreundlich|gewerkschaft|betriebsrat|spd-mitglied|klimademo|ethnische herkunft|vorbestraft|gentest|genetische daten|biometrische daten')],
  ['identity', words('halal|kosher|religious reasons|fasting for (?:my )?faith|fasting until sunset|fastenzeit|fastenbrechen|religiöse[nr]? gründe[n]?|freitagsgebet|gottesdienst|mormons?|sexual orientation|(?:gay|lesbian|bisexual|asexual|pansexual|heterosexual|homosexual|queer|non[- ]binary)')],
  ['identity', stems('religiös(?:em|en) gründ|homosexuell|heterosexuell|bisexuell|asexuell|pansexuell|nicht-binär')],
  ['relationships', words("i have a (?:boyfriend|girlfriend|partner|husband|wife)|ich habe (?:einen (?:freund|partner)|eine (?:freundin|partnerin))|i live with (?:my )?(?:partner|wife|husband|girlfriend|boyfriend|family|kids|children|parents)|i am married|i'm married")],
  ['finances', words("on benefits|broke until payday|bürgergeld|hartz iv")],
  ['finances', words([
    'salary|salaries|my rent|rent is|my income|i earn|earning \\p{Sc}?\\d|net worth|my savings|savings of|my debts?|in debt|loans?|mortgage|credit card(?: number)?|credit score',
    'bank account|account number|iban|bic|sort code|routing number|tax (?:return|id|number|bill|debt)|social security|pension pot|overdraft|bankrupt(?:cy)?|alimony|child support',
  ].join('|'))],
  ['finances', stems('gehalt|meine miete|miete (?:ist|beträgt)|mein einkommen|ich verdiene|schulden|kredit(?:karte|würdig)?|hypothek|darlehen|kontonummer|iban|steuer-?id|steuernummer|steuererklärung|privatinsolvenz|insolvenz|unterhalt(?:szahlung\\p{L}*)?(?![\\p{L}])|rente(?:n|nversicherung)?(?![\\p{L}])|vermögen|ersparnisse|dispo(?:kredit)?(?![\\p{L}])')],
  ['identity', words('passport(?: number)?|id card number|identity card|national id|driver[\'’]?s licen[cs]e(?: number)?|social security number|ssn|date of birth|born on|my birthday is|birthday is on|pronouns|sexual orientation|i am (?:gay|lesbian|bisexual|trans|transgender|queer|non-binary)|my religion|i am (?:muslim|christian|jewish|hindu|buddhist|atheist)|i vote for|political views?|criminal record'
    // Citizenship and residency are Private by default (founder, 30 Nov): status, permits, visas, asylum and applying for them.
    + '|citizenship|citizen of|(?:i am|i[\'’]m) an? (?!senior )(?:\\p{L}+ )?citizen|nationality|naturali[sz](?:ation|ed|e|ing)|residen(?:ce|cy) (?:permit|status|card|title)'
    + '|permanent residen(?:ce|cy|t)|green card|work permit|visas?(?![ -]?(?:card|karte))|immigration(?: status)?|immigrant|asylum(?: seeker)?|refugee(?: status)?')],
  ['identity', stems('reisepass|personalausweis|ausweisnummer|führerschein|geburtsdatum|geboren am|mein geburtstag ist|pronomen|sexuelle orientierung|ich bin (?:schwul|lesbisch|bisexuell|trans|queer|nicht-binär)|meine religion|ich wähle (?:die )?(?:partei|cdu|csu|spd|grüne|afd|fdp|linke)|vorstrafe'
    + '|staatsbürger|staatsangehörig|einbürger|aufenthalts(?:titel|erlaubnis|genehmigung|status|recht)|niederlassungserlaubnis|daueraufenthalt|arbeitserlaubnis|visum|visa(?![\\p{L}]|[ -]?(?:card|karte))|asyl|flüchtlingsstatus')],
  ['contact', words('my (?:email|e-mail)(?: address)?|my (?:phone|mobile|cell)(?: number)?|my address|i live at|postcode|post code|zip code|[\\p{L}.+-]+@[\\p{L}-]+\\.[\\p{L}]{2,}|\\+?\\d[\\d ()-]{7,}\\d')],
  ['contact', stems('meine (?:e-?mail|telefonnummer|handynummer|adresse|anschrift)|postleitzahl|plz')],
  ['relationships', words([
    'my (?:partner|wife|husband|girlfriend|boyfriend|fiancée?|spouse|ex|son|daughter|child|children|kids?|mother|father|mum|mom|dad|parents|sister|brother|grandmother|grandfather|family)',
    'divorce[ds]?|separat(?:ed|ion)|dating|marriage|married to|custody|affair|breakup|break-up|widowed|my late (?:wife|husband|mother|father|brother|sister|son|daughter|partner)',
  ].join('|'))],
  ['relationships', stems('mein(?:e[mnr]?)? (?:partner|partnerin|frau|mann|freundin|freund|verlobte|sohn|tochter|kind|kinder|mutter|vater|mama|papa|eltern|schwester|bruder|oma|opa|familie)|scheidung|geschieden|getrennt von|sorgerecht|verheiratet mit|verwitwet|trennung|fremdgeh|verstorbene[rn]? (?:vater|mutter|partner)')],
];

// House numbers, bare postcodes, and streets people say they live on need Share.
const streetAddress = /(?<![\p{L}\p{N}])\d{1,5}[a-z]? [\p{L}\p{M} .'-]{2,50} (?:street|st\.?|road|rd\.?|avenue|ave\.?|lane|drive|way|boulevard|court|close|square)(?!\p{L})|[\p{L}\p{M}-]{2,40}(?:straße|strasse|str\.|weg|gasse|allee|platz|ring|damm|ufer) \d{1,5}[a-z]?(?![\p{L}\p{N}])/iu;
const streetOnly = /^i (?:live|reside) on \p{L}|(?:^| )\p{L}[\p{L}\p{M}' -]{1,60} (?:street|road|avenue|lane|drive|boulevard|court|close|square)(?=[.!]?$)|[\p{L}\p{M}-]{2,40}(?:straße|strasse|str\.|gasse|allee)(?=[.!]?$)|^ich (?:wohne|lebe) (?:in|an|auf) .{1,60} (?:straße|strasse|gasse|allee|weg|platz|ufer|ring|damm)[.!]?$/iu;
const postcode = /^(?:(?:i (?:live|reside) in|ich (?:wohne|lebe) in) )?\d{5}(?:-\d{4})?(?: [\p{L}\p{M} '-]{2,60})?[.!]?$|(?<![\p{L}\p{N}])(?:gir 0aa|[a-z]{1,2}\d[a-z\d]? \d[a-z]{2})(?![\p{L}\p{N}])/iu;
const loyaltyId = words('(?:loyalty|rewards?|frequent[- ]flyer|membership|member) (?:id|number|no\\.)|mitgliedsnummer|vielfliegernummer|bahnbonus[- ]nummer|bonusprogrammnummer' +
  '|(?:miles (?:&|and|und) more|flying blue|aeroplan|avios|mileageplus|bahnbonus|world of hyatt|marriott bonvoy|hilton honors) (?:[A-Z]{0,4}[0-9][A-Z0-9-]{3,}|number|nummer)');

export function sensitiveTopic(text: string, ignorePlainFamily = false): Kind | undefined {
  const content = statement(text);
  if ([streetAddress, streetOnly, postcode].some(pattern => pattern.test(content))) return 'contact';
  if (loyaltyId.test(content)) return 'identity';
  return sensitiveTopics.find(([kind, pattern]) => !(ignorePlainFamily && kind === 'relationships') && pattern.test(content))?.[0];
}

// Building a company and doing the work: founders' lines are Work, never Preferences.
const workEn = words([
  'startup|start-up|company|companies|business(?:es)?|brand|founder|co-?founder|founding|venture|enterprise|saas|b2b|b2c|d2c|e-?commerce|marketplace|shopify',
  'product(?:s|ion)?|prototype|mvp|launch(?:ed|ing)?|roadmap|go-to-market|pricing|customers?|clients?|users? research|user interviews?|pitch(?: deck)?|investors?|funding|seed round|pre-seed|series a|angel',
  'manufactur(?:er|ers|ing|e)|factory|factories|supplier|suppliers|sourcing|wholesale|retail(?:er|ers)?|distributor|distribution|logistics|inventory|small (?:batch|run)|production run|batch of',
  'revenue|margins?|profit|invoice|invoicing|accounting|bookkeeping|vat|gmbh|ug|ltd|llc|incorporat(?:e|ed|ion)|trademark|patent|contract(?:s|or)?|freelanc(?:e|er|ing)|agency',
  'marketing|seo|newsletter|landing page|website|web app|mobile app|app store|domain|branding|logo|packaging|crowdfunding|kickstarter|grant application|accelerator|incubator',
  'hiring|hire|recruit(?:ing)?|team|colleagues?|employees?|staff|co-?workers?|manager|boss|employer|job|career|resume|cv|cover letter|interview(?:s|ing)?|promotion|salary negotiation',
  'meeting|stand-?up|deadline|project|projects|client work|consulting|consultant|workshop|conference|keynote|presentation|slides|okrs?|kpis?|strategy|stakeholders?',
  'code|coding|programming|developer|engineer(?:ing)?|software|typescript|javascript|python|rust|golang|react|backend|frontend|api|database|deploy(?:ment)?|devops|repository|github',
  'design(?:er|ing)?|ux|ui|figma|copywriting|writing (?:a|my) (?:book|newsletter)|editor|publisher|portfolio|workspace|office|cowork(?:ing)?|remote work|work(?:ing)? on|my work',
  // Product wants, worries and findings ("I want <product> users to …", "the demo", "stock data").
  'users|end users|user base|shop owners|demos?|partner (?:shops|stores|brands|companies|businesses|cafés|cafes)|stock data|inventory data|product data|sample data|(?:in)?accurate data|data quality',
  'availability|target (?:market|group|audience|segment)|segments?|competitors?|use cases?|features?|pilots?|beta testers?|ai agents?|ai (?:tools?|models?|products?|startups?)|llms?|large language models?|generative ai|artificial intelligence|machine learning',
  'subscriptions?|waitlist|wait list|showroom|negotiat(?:e|es|ing|ion)|minimum order|terms and conditions|booking page|redesign(?:ing)?|manuals?|charges|stockists?|atelier|sell(?:s|ing)?|sales|prices?|channels?|trade fairs?|exhibit(?:ion)?|onboarding|paying (?:\\p{L}+ )?(?:customers|users|shops|stores|clients)|\\d+ (?:shops|stores|customers|users|clients|subscribers|orders)|keep the books|bookkeeper|tax advis[eo]r|quality checks?|orders|shipping|warehouse|stock levels|samples?|moq|lead times?|wholesale',
].join('|'));
const workDe = stems([
  'startup|firma|firmen|unternehmen|gründ|mitgründ|geschäft|marke(?![\\p{L}])|produkt|prototyp|markteinführung|kunden|kundin|investor|finanzierung|förderung|hersteller|herstell',
  'fabrik|lieferant|zulieferer|großhandel|einzelhandel|vertrieb|lager(?:bestand)?|kleinserie|serienfertigung|fertigung|umsatz|marge|gewinn|rechnung|buchhaltung|gmbh|ug(?![\\p{L}])',
  'markenrecht|patent|vertrag|freiberuf|selbstständig|agentur|marketing|webseite|website|app(?![\\p{L}])|verpackung|logo|crowdfunding|einstell|bewerb|team|kolleg|mitarbeit',
  'chef(?:in)?(?![\\p{L}])|arbeitgeber|beruf|karriere|lebenslauf|anschreiben|vorstellungsgespräch|meeting|besprechung|frist|projekt|beratung|berater|workshop|konferenz|präsentation|strategie',
  'programmier|entwickl|software|datenbank|design|büro|homeoffice|arbeit|verkauf|läden|atelier|showroom|warteliste|abonnement',
  '\\p{L}*-?nutzer|lagerdaten|produktdaten|beispieldaten|demo(?![\\p{L}])|zielgruppe|wettbewerb|ki-agent|ki-modell|ki-werkzeug|künstliche intelligenz|partnerläden|ladenbesitzer',
].join('|'));

export function workTopic(text: string) {
  const content = statement(text);
  return workEn.test(content) || workDe.test(content);
}

// Everyday lines with no closed template: reading habits, calls, routines, learning, places, plans. Their kind only; none
// of them is Private.
const everydayTopics: [Kind, RegExp][] = [
  ['schedule', words('(?:don[\'’]t|do not|never) (?:take|do|have) (?:calls?|meetings?)|calls? on (?:mondays|tuesdays|wednesdays|thursdays|fridays|saturdays|sundays|weekends)|available (?:on|in the|after|before)|weekly (?:shop|routine)|every (?:monday|tuesday|wednesday|thursday|friday|saturday|sunday)|on (?:mondays|tuesdays|wednesdays|thursdays|fridays|saturdays|sundays)|in the mornings?|time zone|timezone')],
  ['schedule', stems('keine (?:anrufe|telefonate|meetings)|freitags|montags|dienstags|mittwochs|donnerstags|samstags|sonntags|wocheneinkauf|zeitzone|erreichbar')],
  ['education', words('learning|studying|study|course|degree|university|college|school|lessons?|tutor|exam|certificate|bootcamp|b1|b2|c1|a2')],
  ['education', stems('lerne|lernen|studier|studium|kurs|universität|hochschule|schule|unterricht|prüfung|zertifikat')],
  ['location', words('live in|lives in|based in|moved to|grew up (?:in|near|around|outside)|from (?:germany|austria|switzerland|the uk|the us|canada|spain|portugal|italy|france)|located in|my (?:city|town|neighbou?rhood|area)')],
  ['location', stems('wohne in|lebe in|ziehe nach|umgezogen|aufgewachsen in|komme aus|befinde mich')],
  ['activities', words('volunteer(?:s|ing)?|cycle|read(?:ing)?|books?|novels?|science fiction|sci-fi|fantasy|podcasts?|films?|movies?|music|concerts?|museums?|travel(?:l?ing)?|trips?|holiday|vacation|hik(?:e|es|ing)|running|run|marathon|cycling|bike|swimming|yoga|gym|climbing|gardening|cooking|baking|photography|painting|drawing|knitting|ceramics|pottery|chess|gaming|games|camping|skiing|surfing|sailing|tennis|football|guitar|piano|meditat(?:e|ion)|journal(?:ing)?|plann(?:ing|ed) (?:a|my) trip')],
  ['activities', stems('lese|lesen|bücher|roman|krimi|podcast|film|musik|konzert|museum|reise|urlaub|wander|laufen|jogg|radfahr|fahrrad|schwimm|yoga|fitness|kletter|garten|koche|kochen|back|fotograf|mal(?:e|en)(?![\\p{L}])|strick|töpfer|schach|spiele|camping|ski|surf|segel|tennis|fußball|gitarre|klavier|meditier')],
  ['preferences', words('prefer|like|love|enjoy|favou?rite|hate|dislike|avoid|always|usually|coffee|tea|food|vegetarian|vegan|spicy|answers?|replies|tone|bullet points|british english|american english|metric|imperial|my name is|call me|i go by')],
  ['preferences', stems('bevorzug|mag |mag$|liebe|lieblings|gern|hasse|meide|immer|kaffee|tee(?![\\p{L}])|essen|vegetarisch|vegan|scharf|antwort|ton(?![\\p{L}])|stichpunkt|ich heiße|nenn mich')],
];

export function everydayTopic(text: string): Kind | undefined {
  const content = statement(text);
  return everydayTopics.find(([, pattern]) => pattern.test(content))?.[0];
}

// "My name is Mika." is how to address someone, not a secret: an everyday identity line. A birthday, an ID
// or pronouns still are Private by sensitiveTopic.
const nameLead = /^(?:my name is|my first name is|i(?: am|['’]m) called|call me|i go by|mein name ist|mein vorname ist|ich heiße|nenn mich)\s+(.+?)[.!]?$/iu;
const nameValue = /^\p{Lu}[\p{L}'’-]{1,30}(?: \p{Lu}[\p{L}'’-]{1,30})?$/u;
export function everydayName(text: string) {
  const name = nameLead.exec(statement(text))?.[1];
  return Boolean(name && nameValue.test(name));
}
