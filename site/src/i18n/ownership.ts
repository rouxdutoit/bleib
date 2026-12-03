import type { Lang } from './strings';

const ownership = {
  en: {
    hero: {
      title: 'Your AI memory belongs to you.',
      subtitle: 'A free, open-source, private memory wallet.',
      prompt: 'Find me a flight to Berlin.',
      memory: 'Aisle seat',
      context: 'I prefer an aisle seat.',
      answer: 'Flights with an aisle seat.',
      summary: 'You type a request for a flight to Berlin. bleib fills in the aisle-seat preference you’ve already allowed it to add in this account.',
    },
    scenes: {
      wallet: { title: 'Your memory stays with you.', detail: 'Encrypted on your device.' },
      sharing: { title: 'You decide who gets what.', detail: 'Share just what each chat needs.' },
      private: { title: 'Private until you say yes.', detail: '' },
      'memory-off': { title: 'Turn off built-in memory.', detail: 'Keep the context that makes AI useful.' },
    },
    close: {
      title: 'Your memory, whatever comes next.',
      subtitle: 'Even when AI needs fewer prompts, your context still matters.',
    },
  },
  de: {
    hero: {
      title: 'Dein KI-Gedächtnis gehört dir.',
      subtitle: 'Dein privater Speicher für KI-Erinnerungen. Kostenlos und Open Source.',
      prompt: 'Such mir einen Flug nach Berlin.',
      memory: 'Gangplatz',
      context: 'Ich sitze am liebsten am Gang.',
      answer: 'Flüge mit Gangplatz.',
      summary: 'Du tippst deine Anfrage für einen Flug nach Berlin. bleib ergänzt deinen Wunsch nach einem Gangplatz, den du für dieses Konto freigegeben hast.',
    },
    scenes: {
      wallet: { title: 'Dein Gedächtnis bleibt bei dir.', detail: 'Verschlüsselt auf deinem Gerät.' },
      sharing: { title: 'Du entscheidest, wer was erfährt.', detail: 'Teile nur, was der jeweilige Chat braucht.' },
      private: { title: 'Privat, bis du Ja sagst.', detail: '' },
      'memory-off': { title: 'Schalte das KI-Gedächtnis aus.', detail: 'Der Kontext für deine Chats bleibt bei dir.' },
    },
    close: {
      title: 'Dein Gedächtnis, egal was kommt.',
      subtitle: 'Auch wenn KI mit weniger Prompts auskommt, bleibt dein Kontext wichtig.',
    },
  },
} as const;

export const ownershipCopy = (lang: Lang) => ownership[lang];
