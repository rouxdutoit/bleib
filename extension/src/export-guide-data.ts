export const exportGuides = {
  // https://help.openai.com/en/articles/7260999-exporting-your-chatgpt-history-and-data
  chatgpt: { url: 'https://chatgpt.com/#settings/DataControls', instructions: [
    ['Open Settings, then Data Controls, and choose Export Data.', 'Öffne die Einstellungen, dann „Datenkontrollen“, und wähle „Daten exportieren“.'],
    ['Choose Export and confirm. Download your ZIP from the email.', 'Wähle „Exportieren“ und bestätige. Lade die ZIP-Datei aus der E-Mail herunter.'],
  ] },
  // https://support.claude.com/en/articles/9450526-export-your-claude-data
  claude: { url: 'https://claude.ai/settings/privacy', instructions: [
    ['Open Settings, then Privacy, and choose Export data.', 'Öffne die Einstellungen, dann „Datenschutz“, und wähle „Daten exportieren“.'],
    ['Open the email and download the ZIP while signed in to Claude.', 'Lade die ZIP-Datei aus der E-Mail herunter, während du bei Claude angemeldet bist.'],
  ] },
  // https://support.google.com/gemini/answer/16920332
  gemini: { url: 'https://takeout.google.com/', instructions: [
    ['Deselect all products. Select My Activity, then choose only Gemini Apps under All activity data included.', 'Hebe die Auswahl für alle Produkte auf. Wähle „Meine Aktivitäten“ und unter „Alle Aktivitätsdaten eingeschlossen“ nur „Gemini-Apps“.'],
    ['Choose Next step, select ZIP and create the export. Download it when Google emails you.', 'Wähle „Nächster Schritt“ und dann ZIP. Erstelle den Export und lade ihn herunter, sobald die E-Mail von Google da ist.'],
  ] },
} as const;
