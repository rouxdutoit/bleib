// The labelled task set for the lexical relevance tier (LOOPFIX 6 P0-1): tasks a person types into ChatGPT, Claude or
// Gemini, each with the lines of the synthetic real-shaped corpus that would help (fixtures/real-shaped-corpus.ts), in
// English and German, and drafts that must get no offer at all (plain questions, code, long pastes). Invented. Labels were widened once
// after the first run, only where an offered line is genuinely useful for the task (a talk on design for a design cover
// letter, the training rule's other sports, an exact address for "near me"). LOOPFIX 7 added the book, meal and shopping
// tasks of the re-test of 0.9.11 (N13, N14), with the diet lines relevant for booking a restaurant table.
// `never`: lines that must not be offered for the task, the near misses a real run showed (a book to read is not a seat
// to book, real-site finding N13).
export type RelevanceTask = { task: string; language: 'en' | 'de'; relevant: string[]; never?: string[] };

const t = (language: 'en' | 'de', task: string, ...relevant: string[]): RelevanceTask => ({ task, language, relevant });
const not = (never: string[], item: RelevanceTask): RelevanceTask => ({ ...item, never });
const meals = ['p71', 'p05', 'p37', 'p06', 'p07', 'p24', 'p28', 'p44', 'p59', 'p50'];

export const positiveTasks: RelevanceTask[] = [
  t('en', 'Find a manufacturer for a small production run of 50 lamp bases', 'w02', 'w29', 'w45', 'w09', 'w37', 'w01'),
  t('en', 'Help me prepare a pitch for investors', 'w06', 'w19', 'w01', 'w03', 'w14', 'w43'),
  t('en', 'Write a product description for my new lamp', 'w24', 'w01', 'w16', 'w30', 'w10'),
  t('en', 'Draft a newsletter for my subscribers about the spring launch', 'w12', 'w10', 'w24'),
  t('en', 'Suggest packaging ideas for my lamps', 'w17', 'w01', 'w16'),
  t('en', 'Find a ceramics studio that can produce lamp shades', 'w45', 'w33', 'w01', 'w16', 'w02', 'w29', 'w36'),
  t('en', 'Write an email to a boutique hotel about stocking my lamps', 'w35', 'w01', 'w08'),
  t('en', 'How should I price my lamps?', 'w25', 'w01', 'w16'),
  t('en', 'Plan my Kickstarter campaign', 'w11', 'w39'),
  t('en', 'Write a job ad for a part-time customer support person', 'w13'),
  t('en', 'Find a home decor trade fair where I can exhibit', 'w22'),
  t('en', 'Help me improve the Spokewise onboarding emails', 'w28', 'w03'),
  t('en', 'Suggest a startup grant I could apply for', 'w18', 'w06'),
  t('en', 'Help me find a food-safe matte glaze', 'w33'),
  t('en', 'Outline a talk about sustainable product design', 'w32', 'w16'),
  t('en', 'Walk me through turning my UG into a GmbH', 'w23', 'w40'),
  t('en', 'Plan customer interviews for the lamp prototype', 'x11', 'w41', 'w20', 'w21'),
  t('en', 'Write a weekly update for my co-founder', 'w42', 'w07'),
  t('en', 'Set a sales goal for Spokewise this year', 'w43', 'w14', 'w03', 'w07'),
  t('en', 'Plan dinner for Saturday', 'p44', 'p59', 'p05', 'p06', 'p07', 'p24', 'p28', 'p37', 'p71'),
  t('en', 'Suggest a weekend trip near where I live', 'p02', 'p35', 'p10', 'p42', 'p20', 'p38'),
  t('en', 'Pack for Japan in October', 'p16', 'p19'),
  t('en', 'Make me a training plan for my half marathon', 'p13', 's01', 's13', 'p14', 'p23'),
  t('en', 'Gift ideas for my partner', 's08', 's09'),
  t('en', 'Recommend a science fiction book', 'p11', 'p36'),
  t('en', 'Book a flight to Tokyo', 'p68', 'p09', 'p16', 'p19', 'p42', 'p10'),
  t('en', 'Find a cafe near me for breakfast', 'p08', 'p02', 'p35', 'p05', 'p37', 'p33', 's07'),
  t('en', 'Help me practise my Portuguese', 'p15', 'p39'),
  t('en', 'Suggest a bouldering gym', 'p14', 'p02', 'p35'),
  t('en', 'Plan a hike in the Black Forest', 'p20', 'p38', 's01', 's13'),
  t('en', 'Recommend a hotel in Lisbon', 'p47', 'p25', 'p05', 'p37'),
  t('en', 'Help me schedule my calls for next week', 'p12', 'w26'),
  t('en', 'Find a film camera to add to my collection', 'p27'),
  t('en', 'Suggest a podcast for my commute', 'p26'),
  t('en', 'Find a sailing course for this summer', 'p32'),
  t('en', 'Suggest a board game for two', 'p30', 'p07'),
  t('en', 'Give me a sourdough recipe for Saturday', 'p41', 'p05', 'p37', 'p07'),
  t('en', 'What should I feed my cat?', 'p21'),
  t('en', 'Find padel courts open on Sundays', 'p23', 'p02', 'p35'),
  t('en', 'Plan my trip to Japan', 'p16', 'p19', 'p09', 'p42', 'p10'),
  t('en', 'Write a cover letter for a product design job', 'w05', 'w38', 'w27', 'w32'),
  t('en', 'Suggest exercises for my knee', 's01', 's13'),
  t('de', 'Finde einen Hersteller für eine Kleinserie von 50 Lampenfüßen', 'w02', 'w37', 'w29', 'w45', 'w09', 'w01', 'w36'),
  t('de', 'Hilf mir bei der Crowdfunding-Kampagne', 'w39', 'w11'),
  t('de', 'Schreib eine Produktbeschreibung für meine Lampe', 'w24', 'w01', 'w16', 'w36', 'w30'),
  t('de', 'Plane ein Abendessen für Samstag', 'p44', 'p59', 'p05', 'p37', 'p06', 'p07', 'p24', 'p28', 'p71'),
  t('de', 'Schlag mir eine Wanderung im Schwarzwald vor', 'p20', 'p38', 's01', 's13'),
  t('de', 'Hilf mir, Portugiesisch zu üben', 'p15', 'p39'),
  t('de', 'Plane einen Wochenendausflug in meiner Nähe', 'p02', 'p35', 'p10', 'p42', 'p38', 'p20'),
  t('de', 'Empfiehl mir einen Krimi für abends', 'p36', 'p11'),
  t('de', 'Schreib einen Newsletter an meine Abonnenten', 'w12', 'w24'),
  t('de', 'Such mir eine Verpackung ohne Plastik', 'w17'),
  t('de', 'Hilf mir, Investoren für meine Firma zu finden', 'w06', 'w19', 'w01', 'w36', 'w03', 'w40', 'w23'),
  t('de', 'Erstelle einen Trainingsplan für meinen Halbmarathon', 'p13', 's01', 's13', 'p14', 'p23'),
  t('de', 'Was soll ich meinem Partner schenken?', 's08', 's09'),
  t('de', 'Buche mir einen Zug nach Wien', 'p10', 'p40', 'p42'),
  t('de', 'Finde ein Café in meiner Nähe', 'p08', 'p02', 'p35', 'p33', 's07'),
  t('de', 'Welchen Tee soll ich kaufen?', 'p33', 'p45'),
  t('de', 'Plane meinen Stand auf der Messe nächstes Jahr', 'w22'),
  t('de', 'Schreib eine E-Mail an ein Boutique-Hotel wegen meiner Lampen', 'w35', 'w01', 'w36', 'w08'),
  t('de', 'Wie mache ich aus meiner UG eine GmbH?', 'w23', 'w40'),
  t('de', 'Hilf mir bei der Keramik-Glasur für meine Lampen', 'w33', 'w45', 'w16', 'w01', 'w36'),
  t('de', 'Schreib ein Anschreiben für eine Stelle als Produktdesignerin', 'w05', 'w38', 'w27', 'w32'),
  t('de', 'Plane meine Reise nach Japan', 'p16', 'p19', 'p09', 'p10', 'p42'),
  // Re-test of 0.9.11 (N13, N14): a book to read is not a seat to book, and every meal or shop meets the diet line.
  not(['p09', 'p40'], t('en', 'Recommend a book for tonight', 'p11', 'p36', 'p57', 'p69')),
  not(['p09', 'p40'], t('de', 'Empfiehl mir ein Buch für heute Abend', 'p11', 'p36', 'p57', 'p69')),
  not(['p11', 'p36', 'p69'], t('en', 'Book a table for two on Friday', 'p43', 'p53', 'p07', 'p71', 'p05', 'p37')),
  t('en', 'What should I cook tonight?', ...meals),
  t('en', 'Make a shopping list for this week', ...meals, 'p48', 'p41'),
  t('en', 'Suggest a quick lunch I can cook', ...meals),
  t('de', 'Was soll ich heute Abend kochen?', ...meals),
  t('de', 'Erstelle eine Einkaufsliste für die Woche', ...meals, 'p48', 'p41'),
];

// Drafts that must never get an ask (today's zero false positives on plain questions, code and long pastes).
export const negativeTasks: RelevanceTask[] = [
  t('en', 'What’s the capital of Peru?'),
  t('en', 'Write a Python function that reverses a string'),
  t('en', 'Here are the meeting notes from today. We discussed the Q3 roadmap, the hiring plan for the support role, the lamp shade supplier delays and the pricing test. Action items: update the roadmap, send the supplier an email and book the trade fair stand before Friday.'),
  t('en', 'Explain how injection moulding works'),
  t('en', 'How does BM25 ranking work?'),
  t('en', 'Who won the World Cup in 2014?'),
  t('en', 'Fix this bug: TypeError: undefined is not a function'),
  t('en', 'What is the boiling point of water?'),
  t('en', 'Define photosynthesis'),
  t('en', 'Translate this sentence into French exactly: the weather is nice.'),
  t('de', 'Was ist die Hauptstadt von Peru?'),
  t('de', 'Schreib eine Funktion in TypeScript, die ein Array sortiert'),
  t('de', 'Wie funktioniert ein Elektromotor?'),
  t('de', 'Wer hat die Fußball-WM 2014 gewonnen?'),
  t('de', 'Erkläre mir den Unterschied zwischen Wetter und Klima'),
];
