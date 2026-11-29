// What ChatGPT answers to bleib's import prompt for the fictional person in the store screenshots: a rich, everyday
// memory (food, travel, work, routines, how AIs should answer, two health details), in English and German, returned
// as ChatGPT returns it, one JSON code block. Store screenshot 2 pastes it through the import sheet, so the parser,
// the review and the reveal all run their real path.
const people = {
  en: {
    about: ['My name is Mika.', 'I work as a product designer at a small studio.'],
    preferences: [
      'I prefer short answers.',
      'I prefer a warm, casual tone.',
      'I like steps as numbered lists.',
      'I write in British English.',
      'I use metric units.',
    ],
    memories: [
      'I live with my partner in Lisbon.',
      'I am vegetarian.',
      'I cook for two most weeknights.',
      'I love spicy food, especially Thai curries.',
      'I drink oat flat whites.',
      'I always book a window seat.',
      'I travel with carry-on only.',
      'I love travelling by train.',
      'I run three mornings a week.',
      'I am training for a 10k in March.',
      'I am learning Japanese.',
      'I use Figma and Notion at work.',
      'I have a dog called Miso.',
      'I read before bed.',
      'I have asthma.',
      'I am allergic to penicillin.',
    ],
  },
  de: {
    about: ['Ich heiße Mika.', 'Ich arbeite im Produktdesign in einem kleinen Studio.'],
    preferences: [
      'Ich bevorzuge kurze Antworten.',
      'Ich mag einen lockeren, freundlichen Ton.',
      'Ich mag Schritte als nummerierte Liste.',
      'Ich schreibe auf Deutsch.',
      'Ich nutze metrische Einheiten.',
    ],
    memories: [
      'Ich wohne mit meinem Partner in Lissabon.',
      'Ich esse vegetarisch.',
      'Ich koche meistens für zwei.',
      'Ich esse gern scharf, am liebsten Thai-Curry.',
      'Ich trinke Kaffee mit Hafermilch.',
      'Ich buche immer einen Fensterplatz.',
      'Ich reise nur mit Handgepäck.',
      'Ich reise am liebsten mit dem Zug.',
      'Ich laufe drei Mal pro Woche morgens.',
      'Ich trainiere für einen 10-km-Lauf im März.',
      'Ich lerne Japanisch.',
      'Ich nutze Figma und Notion bei der Arbeit.',
      'Ich habe einen Hund namens Miso.',
      'Ich lese vor dem Schlafen.',
      'Ich habe Asthma.',
      'Ich bin allergisch gegen Penicillin.',
    ],
  },
};

export const answerItems = language => people[language];

export const chatgptAnswer = language => '```json\n' + JSON.stringify({
  format: 'bleib-import', version: 1, source: 'chatgpt', language, ...people[language],
}, null, 2) + '\n```';
