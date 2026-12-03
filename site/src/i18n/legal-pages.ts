import type { DocPage } from './pages';

const operator = ['Ruan “Roux” du Toit', 'Emeranstraße 23', '85622 Feldkirchen', 'Germany'];
const operatorDe = ['Ruan „Roux“ du Toit', 'Emeranstraße 23', '85622 Feldkirchen', 'Deutschland'];
const authority = 'https://www.lda.bayern.de/de/beschwerde.html';
const hostedPrivacy = 'https://my.bleib.dev/privacy';
const privacyContact = 'privacy@bleib.dev';
const support = 'hello@bleib.dev';

type LegalPages = Record<'privacy' | 'appPrivacy' | 'terms' | 'impressum', DocPage>;

export const legalEn: LegalPages = {
  privacy: {
    title: 'Website privacy',
    description: 'How bleib.dev uses personal data and how to exercise your rights.',
    intro: ['This notice covers bleib.dev, messages you send us and early-access email if signups are open. The [browser extension and local wallet](/privacy/app/) and the [hosted wallet](https://my.bleib.dev/privacy) have separate notices.', 'Version dated 3 December 2026.'],
    sections: [
      { h: 'Who is responsible', blocks: [{ address: [...operator, privacyContact, '+49 162 7850608'] }] },
      { h: 'When you visit', blocks: [
        { p: 'Our hosting and delivery provider is BunnyWay d.o.o. in Slovenia. Its servers receive your IP address and technical information such as the path requested, time and browser information. We process this data to deliver the site and to detect failures and abuse. Our legitimate interests are operating and securing the website, under Article 6(1)(f) GDPR. The technical information sent with a request is needed to serve the page.' },
        { p: 'Bunny operates the website delivery and may keep technical logs for a short period to investigate incidents. A relevant record may be kept for as long as needed to investigate a specific incident or meet a legal obligation. Cloudflare provides DNS for bleib.dev. DNS lookups can include your resolver’s IP address and the requested domain. The purpose is to make the site reachable, under Article 6(1)(f) GDPR.' },
      ] },
      { h: 'Browser storage and external links', blocks: [
        { p: 'If you choose light or dark mode, the site stores that choice on this browser until you change it or clear site data. This remembers the appearance you asked for under § 25(2)(2) TDDDG. The site does not use advertising cookies or audience analytics. Fonts and icons are served with the site.' },
        { p: 'The install page can check whether your browser has bleib and may receive the installed version from the extension. This is used to show the appropriate install action. When you follow a link to a store, an AI service or another website, that service handles your visit under its own notice.' },
      ] },
      { id: 'early-access', h: 'Early access and launch email', blocks: [
        { p: 'When signup is offered, giving us your address is optional. We use the address and chosen language to send a confirmation email. The link expires after 24 hours. Opening the link shows a page where you can confirm. Only after you confirm do we use your address to send the launch announcement. The launch email is based on your consent under Article 6(1)(a) GDPR and § 7 UWG. We use requested confirmation and short-lived abuse checks to prevent forged subscriptions and unsolicited mail, under Article 6(1)(f) GDPR.' },
        { p: 'The mail delivery provider receives your email address and the confirmation link so it can deliver the message. An address awaiting confirmation stays outside the launch list. For a confirmed signup, we keep the address, language, request and confirmation times and the version of the consent notice until the announcement is sent or you withdraw. We keep limited proof only when necessary to document consent or defend a claim, for as long as that need lasts.' },
        { p: 'Use the withdrawal instructions in the launch email or write to privacy@bleib.dev to leave the list. Withdrawal applies to future processing. If you did not ask for a confirmation email, you can ignore it or let us know.' },
      ] },
      { h: 'Support, security and legal enquiries', blocks: [
        { p: 'If you email or call, we use your contact details and what you tell us to reply and, where needed, fix a problem. The basis is Article 6(1)(b) GDPR for a contract enquiry or service request, Article 6(1)(f) for other enquiries and protecting the service, and Article 6(1)(c) where the law requires processing. Providing information is voluntary, although we may need enough to identify and answer your question. Please leave vault contents, passwords and recovery keys out of email.' },
        { p: 'Our communications providers handle messages on our behalf. We keep enquiries while dealing with them, then delete them when the relevant support, statutory recordkeeping or legal claims period ends.' },
      ] },
      { h: 'Recipients and transfers', blocks: [
        { p: 'Hosting, DNS and mail providers process only what their roles require. We provide data to an authority when a valid legal obligation requires it. Access by a provider or its support team can involve processing outside the European Economic Area. Where bleib transfers personal data outside the EEA, we rely on an applicable EU adequacy decision or European Commission standard contractual clauses and any additional protections needed for that transfer. Ask privacy@bleib.dev which safeguard applies to a transfer and for a copy or details.' },
      ] },
      { h: 'Your rights', blocks: [
        { p: 'Write to privacy@bleib.dev to request access, correction, erasure, restriction or portability where the conditions for the right apply. You can object to processing based on legitimate interests for reasons relating to your situation and can object to direct marketing at any time. You can withdraw consent at any time. We may ask for the minimum information needed to identify the relevant record or verify the request. We normally respond within one month.' },
        { p: 'You may complain to a data protection authority where you live or work or where the alleged infringement took place. Our local authority is the Bayerisches Landesamt für Datenschutzaufsicht (BayLDA). We do not make solely automated decisions producing legal or similarly significant effects from website or mailing-list data.' },
        { refs: [{ name: 'BayLDA complaint form', href: authority, v: 'Submit a data protection complaint.' }] },
      ] },
    ],
  },
  appPrivacy: {
    title: 'Browser extension and local wallet privacy',
    description: 'What local bleib reads, stores and hands to an AI or a connected app.',
    intro: ['This notice covers the bleib browser extension and local wallet, including the optional companion. A local wallet works without a bleib account. The [hosted wallet](https://my.bleib.dev/privacy) is a separate service.', 'Version dated 3 December 2026.'],
    sections: [
      { h: 'What the extension accesses', blocks: [
        { p: 'You choose separately whether bleib can access each supported AI site and its drafts. It uses that access to find relevant notes, show suggestions and check the beginning of a draft for likely credentials. The check is advisory. The AI provider can read the text in its own editor as soon as you type or paste it. When bleib replaces likely credentials, the change applies to the current draft. An exception you choose is stored as a salted fingerprint for the browser session.' },
        { p: 'When you start an import or ask bleib to change an AI’s memory setting, bleib reads the relevant page or response. The AI receives an import prompt when you send it on that provider’s site. Files you explicitly select and answers you paste are processed in the local wallet. Imported suggestions go through review. Unclassified suggestions are private pending review.' },
        { p: 'bleib may read provider account and workspace identifiers to distinguish sharing recipients. It retains a one-way fingerprint in the receipt. Automatic additions require a recipient that bleib can reliably identify and your existing permission for the chosen kind of detail. When the recipient is unclear, Add stays manual.' },
      ] },
      { h: 'What stays on your device', blocks: [
        { p: 'bleib encrypts saved notes, review items, permissions, receipts, and working rules in the wallet on your device. It uses browser or filesystem storage for the wallet and local session state to open and lock it. Your browser, operating system or password manager handles the passkey or device credential you choose. Your biometric data stays with the device or credential provider.' },
        { p: 'The browser extension does not send its wallet or drafts to bleib servers or include analytics or crash reporting. The install check can tell bleib.dev whether the extension is installed and which version. Storage and access on your device serve the wallet features and site access you request. Where § 25 TDDDG applies, required access supports the requested function. Optional access to an AI site or coding-tool prompts is enabled by you and can be switched off.' },
        { p: 'Saved records stay in your wallet until you delete them or clear the relevant profile. Session data expires or clears according to your lock and browser settings. Exports you choose may be readable. An encrypted backup and recovery kit are separate files and stay where you saved them until you remove them. If you choose Always Unlocked, someone with access to your browser profile may be able to open the wallet.' },
      ] },
      { h: 'Sharing with AI sites and local apps', blocks: [
        { p: 'An AI site can read approved text as soon as bleib adds it to its editor. Activity distinguishes what was cleared for insertion, confirmed as inserted and observed at Send. Undo edits the draft. The AI provider may already hold a copy. Your chosen provider processes what it receives under its own terms, privacy notice and settings.' },
        { p: 'If you connect a local AI app, it can read approved values through that connection and may store or forward them, including to a cloud model if the app uses one. Private approvals are for one disclosure. Decide who operates the app and where its requests go before allowing access.' },
        { p: 'Optional working-rule learning examines prompts you submit in the selected coding app on your device. It keeps matching features and a conversation fingerprint, and saves rule text when you approve it. A rule written to an app-specific file is readable outside the locked wallet by the app and other software with file access. Turn off rule sync to stop future writes and remove the generated copy using the tool’s removal command. Review any files created by older versions in shared folders.' },
      ] },
      { h: 'Control, deletion and requests', blocks: [
        { p: 'In bleib you can review or correct notes, export data, revoke site or app access and use Start Over to clear extension storage. Removing the extension removes its data from that browser profile. Remove separate backups, readable exports and tool files where you saved them. Use the AI provider’s controls for copies it already received.' },
        { p: 'Ruan du Toit operates bleib. For personal data we receive through support, the website or an optional hosted account, the relevant notice explains our purposes and legal bases. Contact privacy@bleib.dev about any data we hold. We cannot retrieve or correct the contents of a wallet kept only on your device. You can also complain to your local data protection authority or the BayLDA.' },
        { refs: [{ name: 'Website privacy and rights', href: '/privacy/', v: 'Controller contact and how to exercise your rights.' }] },
      ] },
    ],
  },
  terms: {
    title: 'Terms of use',
    description: 'Terms for the bleib website, local wallet, hosted wallet and ChatGPT plugin.',
    intro: ['These terms cover bleib.dev, the browser extension and local wallet, the hosted wallet at my.bleib.dev and the bleib entry in the ChatGPT directory when available.', 'Version dated 3 December 2026.'],
    sections: [
      { h: 'Provider and contact', blocks: [{ address: [...operator, support, '+49 162 7850608'] }, { p: 'For help or a complaint, email hello@bleib.dev. Contact privacy@bleib.dev for data protection requests.' }] },
      { h: 'Services and requirements', blocks: [
        { p: 'The extension and local wallet work without a bleib account. The extension requires a supported desktop browser. Browser integrations depend on access to the relevant AI site. The hosted wallet requires internet access and a compatible browser and passkey. For a particular AI connection you also need an eligible account with that provider.' },
        { p: 'These terms describe the free version and any features available to you now. Downloading, opening or connecting the free service does not start a subscription. If a paid service is offered, the seller, total price and taxes, billing interval, trial conversion, term, cancellation and withdrawal information will be shown before you place an order.' },
      ] },
      { h: 'Your data and AI connections', blocks: [
        { p: 'You retain your rights in your content. You authorise bleib to handle it as needed to do what you ask, including sending the selected information to a recipient you approve. Use the service only with information you have the right to store and share. Keep passwords, recovery keys and tokens out of memories. Use the hosted preview for ordinary information. Keep health and other specially protected information on your device unless a feature explicitly offers it with a separate advance consent choice.' },
        { p: 'An AI provider can read details placed in its editor before you press Send. Undo changes the draft and cannot retrieve a copy the provider already received. The ChatGPT directory plugin uses supported writing and meal preferences that you choose together. Each call may ask for either or both topics. The directory connection cannot save memories or access private notes. Disclosures are recorded in Activity. Disconnect stops new access. The AI provider’s terms apply to its own service and copies.' },
        { p: 'Use your own hosted account, keep your passkey and recovery kit secure, and respect other people’s accounts and preferences. Do not impersonate others, interfere with the service or use it to disclose someone else’s information unlawfully. bleib may limit a connection to protect an account or the service. When practical, we explain the reason and tell you how to ask us to review it.' },
      ] },
      { h: 'Backups, changes and ending use', blocks: [
        { p: 'You can stop using local bleib at any time. You can disconnect an AI and delete a hosted account in the wallet. Export a backup and keep your recovery kit before deleting an account, removing the extension or changing profiles if you want to keep your notes. If you lose your unlock methods and recovery kit, bleib cannot recover encrypted wallet contents for you.' },
        { p: 'AI providers and browsers can change their systems, and an integration may stop working. If bleib makes a material service change or ends an online feature, we will give the notice and export options required by law. Changes that require agreement apply only after the required agreement. Statutory duties to supply updates, fix defects, provide remedies or make content available still apply.' },
      ] },
      { h: 'Consumers and withdrawal', blocks: [
        { p: 'Mandatory consumer rights, including rights for defective digital products, remain in effect. Where you have a statutory right of withdrawal for an online contract, the ordinary withdrawal period is 14 days from conclusion. You can contact the provider above to make an unambiguous withdrawal statement. Where required, we provide the applicable withdrawal notice, model form and online withdrawal function. Withdrawing from a contract, cancelling a subscription, deleting an account and withdrawing privacy consent are separate actions.' },
        { p: 'Write to hello@bleib.dev if something goes wrong. If a consumer complaint cannot be resolved directly, we will give you the information about consumer conciliation required by applicable law. Liability and jurisdiction are governed by applicable law. Mandatory protections and courts available in your country of habitual residence remain available where the law provides for them.' },
      ] },
      { h: 'Licences and privacy', blocks: [
        { p: 'The licences supplied with the software govern your rights to use, modify and redistribute it. These terms do not limit the rights those licences grant.' },
        { refs: [{ name: 'Open-source licences', href: '/developers/', v: 'Project and third-party notices.' }, { name: 'Local product privacy', href: '/privacy/app/', v: 'Browser extension and local wallet.' }, { name: 'Hosted privacy', href: hostedPrivacy, v: 'Hosted account and AI connectors.' }] },
      ] },
    ],
  },
  impressum: {
    title: 'Legal notice',
    description: 'Provider information and contact for bleib.',
    intro: ['Provider information under § 5 DDG.'],
    sections: [
      { h: 'Operator and contact', blocks: [{ address: [...operator, support, '+49 162 7850608'] }] },
      { h: 'Responsible for editorial content', blocks: [{ p: 'Under § 18(2) MStV.' }, { address: operator }] },
      { h: 'Privacy and terms', blocks: [{ refs: [{ name: 'Website privacy', href: '/privacy/', v: 'Personal data, contact and rights.' }, { name: 'Terms of use', href: '/terms/', v: 'Product terms and consumer rights.' }] }] },
    ],
  },
};

export const legalDe: LegalPages = {
  privacy: {
    title: 'Datenschutz auf der Website',
    description: 'Wie bleib.dev personenbezogene Daten verwendet und wie du deine Rechte ausübst.',
    intro: ['Dieser Hinweis gilt für bleib.dev, für Nachrichten an uns und bei geöffneter Anmeldung für die Startmail. Für die [Browser-Erweiterung und das lokale Wallet](/de/datenschutz/app/) und das [Online-Wallet](https://my.bleib.dev/privacy) gibt es eigene Hinweise.', 'Fassung vom 3. Dezember 2026.'],
    sections: [
      { h: 'Wer verantwortlich ist', blocks: [{ address: [...operatorDe, privacyContact, '+49 162 7850608'] }] },
      { h: 'Wenn du die Website aufrufst', blocks: [
        { p: 'Unser Hosting- und Auslieferungsdienst ist BunnyWay d.o.o. in Slowenien. Seine Server erhalten deine IP-Adresse und technische Angaben wie den angefragten Pfad, die Uhrzeit und Browserinformationen. Wir verarbeiten diese Daten, um die Seite auszuliefern sowie Fehler und Missbrauch zu erkennen. Unsere berechtigten Interessen sind der Betrieb und die Absicherung der Website nach Art. 6 Abs. 1 lit. f DSGVO. Die technischen Angaben einer Anfrage sind für die Auslieferung erforderlich.' },
        { p: 'Bunny liefert die Website aus und kann technische Protokolle kurzzeitig zur Untersuchung von Störungen führen. Die für einen konkreten Vorfall nötigen Angaben können bis zum Ende seiner Bearbeitung oder einer gesetzlichen Aufbewahrungspflicht gespeichert werden. Cloudflare stellt den DNS-Dienst für bleib.dev bereit. DNS-Abfragen können die IP-Adresse deines DNS-Dienstes und die angefragte Domain enthalten. Die Rechtsgrundlage für den Betrieb des DNS-Dienstes ist Art. 6 Abs. 1 lit. f DSGVO.' },
      ] },
      { h: 'Browserspeicher und externe Links', blocks: [
        { p: 'Wählst du ein helles oder dunkles Design, speichert diese Website die Auswahl in deinem Browser, bis du sie änderst oder die Website-Daten löschst. So bleibt das von dir gewählte Design erhalten (§ 25 Abs. 2 Nr. 2 TDDDG). Die Website verwendet keine Werbe-Cookies und keine Reichweitenanalyse. Schriften und Symbole werden mit der Website ausgeliefert.' },
        { p: 'Die Installationsseite kann prüfen, ob bleib bereits installiert ist, und von der Erweiterung ihre Versionsnummer erhalten. So zeigt sie die passende Installationsaktion an. Wenn du einem Link zu einem Store, einem KI-Dienst oder einer anderen Website folgst, gelten dort die Datenschutzhinweise des jeweiligen Dienstes.' },
      ] },
      { id: 'early-access', h: 'Früher Zugang und Startmail', blocks: [
        { p: 'Wenn die Anmeldung offen ist, kannst du freiwillig deine Adresse angeben. Wir verwenden sie und die gewählte Sprache für eine Bestätigungsmail. Der Link läuft nach 24 Stunden ab. Er öffnet eine Seite, auf der du die Anmeldung bestätigen kannst. Erst nach deiner Bestätigung verwenden wir deine Adresse für die Startmail. Grundlage der Startmail ist deine Einwilligung nach Art. 6 Abs. 1 lit. a DSGVO und § 7 UWG. Die angeforderte Bestätigung und kurzzeitige Missbrauchsprüfungen verhindern fremde Anmeldungen und unerwünschte Mails. Grundlage dafür ist Art. 6 Abs. 1 lit. f DSGVO.' },
        { p: 'Unser Versanddienst erhält deine E-Mail-Adresse und den Bestätigungslink für den Versand. Eine noch unbestätigte Adresse kommt nicht auf die Versandliste. Bei bestätigten Anmeldungen speichern wir die Adresse, Sprache, Zeitpunkte von Anfrage und Bestätigung sowie die Fassung des Einwilligungshinweises bis zum Versand der Startmail oder bis zu deinem Widerruf. Notwendige Nachweise bewahren wir nur so lange auf, wie wir die Einwilligung belegen oder einen Anspruch abwehren müssen.' },
        { p: 'Nutze den Abmeldehinweis in der Startmail oder schreib an privacy@bleib.dev, um deine Einwilligung zu widerrufen. Der Widerruf gilt für die Zukunft. Wenn du keine Bestätigungsmail angefordert hast, kannst du sie ignorieren oder uns Bescheid sagen.' },
      ] },
      { h: 'Support, Sicherheit und rechtliche Anfragen', blocks: [
        { p: 'Wenn du uns schreibst oder anrufst, verwenden wir deine Kontaktdaten und deine Angaben, um zu antworten und bei Bedarf ein Problem zu beheben. Grundlage ist Art. 6 Abs. 1 lit. b DSGVO bei vertraglichen oder vorvertraglichen Anfragen, lit. f bei anderen Anfragen und zur Absicherung des Dienstes und lit. c bei gesetzlichen Pflichten. Du entscheidest, welche Angaben du machst. Wir benötigen gegebenenfalls genügend Informationen, um die Anfrage zuzuordnen und zu beantworten. Schick uns keine Wallet-Inhalte, Passwörter oder Wiederherstellungsschlüssel per E-Mail.' },
        { p: 'Unsere Kommunikationsdienste bearbeiten Nachrichten in unserem Auftrag. Wir behalten Anfragen während der Bearbeitung. Danach löschen wir sie, wenn der maßgebliche Zeitraum für Support, gesetzliche Aufbewahrung oder Rechtsansprüche abgelaufen ist.' },
      ] },
      { h: 'Empfänger und Übermittlungen', blocks: [
        { p: 'Hosting-, DNS- und E-Mail-Dienste verarbeiten die für ihre Aufgaben erforderlichen Daten. Behörden erhalten Daten, wenn eine wirksame gesetzliche Pflicht dazu besteht. Beim Zugriff durch einen Dienstleister oder seinen Support kann eine Verarbeitung außerhalb des Europäischen Wirtschaftsraums stattfinden. Bei Übermittlungen durch bleib stützen wir uns auf einen anwendbaren Angemessenheitsbeschluss der EU oder auf die Standardvertragsklauseln der Europäischen Kommission und notwendige ergänzende Schutzmaßnahmen. Unter privacy@bleib.dev erfährst du, welche Garantien im konkreten Fall gelten und wie du eine Kopie oder nähere Angaben erhältst.' },
      ] },
      { h: 'Deine Rechte', blocks: [
        { p: 'Unter privacy@bleib.dev kannst du Auskunft, Berichtigung, Löschung, Einschränkung oder Datenübertragbarkeit verlangen, wenn die Voraussetzungen des jeweiligen Rechts vorliegen. Du kannst einer Verarbeitung aufgrund berechtigter Interessen aus Gründen deiner besonderen Situation und Direktwerbung jederzeit widersprechen. Eine Einwilligung kannst du jederzeit widerrufen. Wir fragen gegebenenfalls nur die zur Zuordnung oder Prüfung nötigen Informationen ab. In der Regel antworten wir innerhalb eines Monats.' },
        { p: 'Du kannst dich bei einer Datenschutzaufsicht an deinem Wohn- oder Arbeitsort oder am Ort des mutmaßlichen Verstoßes beschweren. Die für uns örtliche Aufsicht ist das Bayerische Landesamt für Datenschutzaufsicht (BayLDA). Aus Website- oder Versandlistendaten treffen wir keine ausschließlich automatisierten Entscheidungen mit rechtlicher oder ähnlich erheblicher Wirkung.' },
        { refs: [{ name: 'Beschwerdeformular des BayLDA', href: authority, v: 'Eine Datenschutzbeschwerde einreichen.' }] },
      ] },
    ],
  },
  appPrivacy: {
    title: 'Datenschutz in der Browser-Erweiterung und im lokalen Wallet',
    description: 'Was das lokale bleib liest, speichert und an eine KI oder verbundene App weitergibt.',
    intro: ['Dieser Hinweis gilt für die Browser-Erweiterung und das lokale Wallet einschließlich der optionalen Begleit-App. Das lokale Wallet funktioniert ohne bleib-Konto. Das [Online-Wallet](https://my.bleib.dev/privacy) ist ein eigener Dienst.', 'Fassung vom 3. Dezember 2026.'],
    sections: [
      { h: 'Worauf die Erweiterung zugreift', blocks: [
        { p: 'Du erlaubst bleib den Zugriff auf jede unterstützte KI-Website und ihre Entwürfe einzeln. Damit findet bleib passende Notizen, zeigt Vorschläge und prüft den Anfang eines Entwurfs auf mögliche Zugangsdaten. Die Prüfung gibt Hinweise. Der KI-Anbieter kann sein Eingabefeld lesen, sobald du Text eingibst oder einfügst. Wenn bleib mögliche Zugangsdaten ersetzt, ändert es den aktuellen Entwurf. Eine von dir gewählte Ausnahme bleibt für die Browsersitzung als gesalzener Fingerabdruck gespeichert.' },
        { p: 'Wenn du einen Import startest oder bleib bittest, die Gedächtniseinstellung einer KI zu ändern, liest bleib die dafür nötige Seite oder Antwort. Wenn du die Importfrage auf der Seite des Anbieters abschickst, erhält die KI die Frage. Dateien, die du auswählst, und Antworten, die du einfügst, verarbeitet das Wallet lokal. Du prüfst die Vorschläge beim Import. Noch nicht eingeordnete Vorschläge bleiben bis zur Prüfung privat.' },
        { p: 'bleib kann Kennungen für Konto und Arbeitsbereich lesen, um Empfänger auseinanderzuhalten. Im Beleg speichert es einen Einweg-Fingerabdruck. Automatische Ergänzungen setzen voraus, dass bleib den Empfänger eindeutig erkennt und du die Art von Angaben bereits dafür freigegeben hast. Bei unklarem Empfänger kannst du Angaben selbst hinzufügen.' },
      ] },
      { h: 'Was auf deinem Gerät bleibt', blocks: [
        { p: 'bleib verschlüsselt gespeicherte Notizen, Vorschläge zur Prüfung, Berechtigungen, Belege und Arbeitsregeln im Wallet auf deinem Gerät. Es nutzt Browser- oder Dateispeicher für das Wallet und lokale Sitzungsdaten zum Öffnen und Sperren. Dein Browser, Betriebssystem oder Passwortmanager verwaltet den gewählten Passkey oder die Geräteanmeldung. Biometrische Daten bleiben beim Gerät oder beim Anbieter des Anmeldeverfahrens.' },
        { p: 'Die Browser-Erweiterung überträgt ihr Wallet und ihre Entwürfe nicht an bleib-Server. Sie enthält keine Nutzungsanalyse oder automatische Absturzberichte. Die Installationsprüfung kann bleib.dev melden, ob die Erweiterung installiert ist und welche Version du hast. Datenzugriffe auf deinem Gerät und der lokale Speicher dienen den von dir gewünschten Funktionen. Soweit § 25 TDDDG gilt, dienen erforderliche Zugriffe der ausdrücklich angeforderten Funktion. Optionale KI-Website-Zugriffe und der Zugriff auf Prompts aus Programmier-Tools werden von dir eingeschaltet und lassen sich wieder ausschalten.' },
        { p: 'Gespeicherte Einträge bleiben im Wallet, bis du sie oder das betreffende Profil löschst. Sitzungsdaten laufen nach den Sperr- und Browsereinstellungen ab oder werden von diesen gelöscht. Gewählte Exporte können lesbar sein. Verschlüsselte Sicherungen und Wiederherstellungspakete liegen als eigene Dateien dort, wo du sie speicherst, bis du sie entfernst. Bei „Immer entsperrt“ können auch andere mit Zugang zu deinem Browserprofil das Wallet möglicherweise öffnen.' },
      ] },
      { h: 'Weitergabe an KI-Websites und lokale Apps', blocks: [
        { p: 'Die KI-Website kann freigegebenen Text lesen, sobald bleib ihn einfügt. Unter „Aktivität“ siehst du, was zum Einfügen freigegeben wurde, was bleib als eingefügt bestätigt und wo es das Senden beobachtet hat. Rückgängig ändert den Entwurf. Der Anbieter kann bereits eine Kopie haben. Für erhaltene Angaben gelten seine Bedingungen, Datenschutzhinweise und deine Einstellungen bei ihm.' },
        { p: 'Eine verbundene lokale KI-App kann freigegebene Angaben über ihre Verbindung lesen, speichern oder weiterleiten. Das kann bei einer App mit Cloud-Modell auch an dessen Anbieter geschehen. Eine private Freigabe gilt für eine Weitergabe. Prüfe vor dem Verbinden, wer die App betreibt und wohin sie Anfragen sendet.' },
        { p: 'Wenn du das Erkennen von Arbeitsregeln einschaltest, prüft bleib die abgeschickten Prompts im ausgewählten Programmier-Tool auf deinem Gerät. Es behält Abgleichmerkmale und einen Gesprächsfingerabdruck und speichert den Regeltext erst nach deiner Freigabe. Eine Regel in einer App-Datei ist auch bei gesperrtem Wallet für die App und andere Programme mit Dateizugriff lesbar. Schalte die Regel-Synchronisierung aus, um neue Schreibvorgänge zu stoppen, und entferne die erzeugte Kopie mit dem Löschbefehl des Tools. Prüfe auch Dateien, die ältere Versionen in gemeinsamen Ordnern angelegt haben.' },
      ] },
      { h: 'Kontrolle, Löschung und Anfragen', blocks: [
        { p: 'Du kannst Notizen prüfen und ändern, Daten exportieren, Website- oder App-Zugriffe widerrufen und den Erweiterungsspeicher mit „Neu anfangen“ löschen. Wenn du die Erweiterung entfernst, löscht der Browser ihre Profil-Daten. Entferne eigene Sicherungen, lesbare Exporte und Tool-Dateien dort, wo du sie abgelegt hast. Nutze für Kopien eines KI-Anbieters dessen eigene Einstellungen.' },
        { p: 'Ruan du Toit betreibt bleib. Für personenbezogene Daten, die wir über den Support, die Website oder ein freiwillig eröffnetes Online-Konto erhalten, stehen Zwecke und Rechtsgrundlagen im jeweiligen Datenschutzhinweis. Schreib für Auskunft zu diesen Daten an privacy@bleib.dev. Auf ein rein lokales Wallet können wir für Auskunft und Berichtigung nicht zugreifen. Du kannst dich bei deiner Datenschutzaufsicht oder dem BayLDA beschweren.' },
        { refs: [{ name: 'Website-Datenschutz und deine Rechte', href: '/de/datenschutz/', v: 'Wer verantwortlich ist und wie du deine Rechte ausübst.' }] },
      ] },
    ],
  },
  terms: {
    title: 'Nutzungsbedingungen',
    description: 'Bedingungen für die bleib-Website, das lokale Wallet, das Online-Wallet und das ChatGPT-Plugin.',
    intro: ['Diese Bedingungen gelten für bleib.dev, die Browser-Erweiterung, das lokale Wallet, das Online-Wallet auf my.bleib.dev und das bleib-Plugin im ChatGPT-Verzeichnis, sobald es dort verfügbar ist.', 'Fassung vom 3. Dezember 2026.'],
    sections: [
      { h: 'Anbieter und Kontakt', blocks: [{ address: [...operatorDe, support, '+49 162 7850608'] }, { p: 'Bei Fragen oder Beschwerden schreib an hello@bleib.dev. Für Anfragen zum Datenschutz erreichst du uns unter privacy@bleib.dev.' }] },
      { h: 'Dienste und Voraussetzungen', blocks: [
        { p: 'Die Erweiterung und das lokale Wallet funktionieren ohne bleib-Konto. Die Erweiterung braucht einen unterstützten Desktop-Browser. Verbindungen im Browser hängen vom Zugriff auf die jeweilige KI-Website ab. Das Online-Wallet erfordert Internetzugang, einen kompatiblen Browser und einen Passkey. Für eine bestimmte KI-Verbindung brauchst du auch ein geeignetes Konto beim jeweiligen Anbieter.' },
        { p: 'Diese Bedingungen beschreiben die kostenlose Version und die aktuell für dich verfügbaren Funktionen. Mit dem Download, Öffnen oder Verbinden des kostenlosen Dienstes beginnt kein Abonnement. Wenn ein kostenpflichtiger Dienst angeboten wird, siehst du vor der Bestellung den Verkäufer, den Gesamtpreis einschließlich Steuern, das Abrechnungsintervall, den Übergang von der Testphase zur Zahlung, die Laufzeit sowie die Kündigungs- und Widerrufsinformationen.' },
      ] },
      { h: 'Deine Daten und KI-Verbindungen', blocks: [
        { p: 'Deine Rechte an deinen Inhalten bleiben bei dir. Du erlaubst bleib die Verarbeitung, die zur Ausführung deiner Anfragen nötig ist, einschließlich der Weitergabe gewählter Angaben an den von dir freigegebenen Empfänger. Verwende nur Informationen, die du speichern und weitergeben darfst. Speichere keine Passwörter, Wiederherstellungsschlüssel oder Tokens als Erinnerungen. Nutze das Online-Wallet in der Vorschau für gewöhnliche Angaben. Bewahre Gesundheitsdaten und andere besonders geschützte Angaben auf deinem Gerät auf, es sei denn, eine Funktion bietet dir dafür vorab eine gesonderte Einwilligung an.' },
        { p: 'Der KI-Anbieter kann Angaben lesen, sobald bleib sie in sein Eingabefeld einfügt, auch vor dem Senden. Rückgängig ändert den Entwurf. Bereits erhaltene Kopien kann bleib nicht zurückholen. Das Plugin im ChatGPT-Verzeichnis verwendet unterstützte Vorlieben fürs Schreiben und Essen, die du gemeinsam freigibst. Jeder Aufruf kann eines oder beide Themen abfragen. Die Verzeichnisverbindung kann weder Erinnerungen speichern noch private Notizen abrufen. Weitergaben stehen unter „Aktivität“. Wenn du die Verbindung trennst, endet der Zugriff für die Zukunft. Für den KI-Dienst und dessen Kopien gelten die Bedingungen des KI-Anbieters.' },
        { p: 'Nutze dein eigenes Online-Konto, schütze Passkey und Wiederherstellungspaket und respektiere die Konten und Einstellungen anderer. Gib dich nicht als jemand anderes aus, störe den Dienst nicht und gib fremde Daten nicht unrechtmäßig weiter. Zum Schutz eines Kontos oder des Dienstes kann bleib eine Verbindung begrenzen. Soweit möglich, erklären wir den Grund und wie du die Entscheidung überprüfen lassen kannst.' },
      ] },
      { h: 'Sicherungen, Änderungen und Ende der Nutzung', blocks: [
        { p: 'Du kannst jederzeit aufhören, das lokale bleib zu nutzen. Im Online-Wallet kannst du KIs trennen und dein Konto löschen. Wenn du deine Notizen behalten möchtest, exportiere eine Sicherung und bewahre dein Wiederherstellungspaket auf, bevor du das Konto löschst, die Erweiterung entfernst oder das Profil wechselst. Wenn alle Möglichkeiten zum Entsperren und das Wiederherstellungspaket verloren sind, kann bleib verschlüsselte Wallet-Inhalte nicht für dich wiederherstellen.' },
        { p: 'KI-Anbieter und Browser können ihre Systeme ändern. Dadurch kann eine Verbindung ausfallen. Bei einer wesentlichen Änderung oder Einstellung einer Online-Funktion halten wir die gesetzlichen Informationspflichten ein und stellen die gesetzlich erforderlichen Exportmöglichkeiten bereit. Änderungen, die eine Zustimmung erfordern, gelten erst nach der erforderlichen Zustimmung. Gesetzliche Pflichten zur Aktualisierung, Mängelbehebung, Abhilfe und Bereitstellung von Inhalten bleiben bestehen.' },
      ] },
      { h: 'Verbraucherrechte und Widerruf', blocks: [
        { p: 'Zwingende Verbraucherrechte, auch bei mangelhaften digitalen Produkten, bleiben bestehen. Wenn für einen online geschlossenen Vertrag ein gesetzliches Widerrufsrecht besteht, beträgt die reguläre Widerrufsfrist 14 Tage ab Vertragsschluss. Du kannst gegenüber dem oben genannten Anbieter eine eindeutige Widerrufserklärung abgeben. Soweit erforderlich, stellen wir die Widerrufsbelehrung, das Musterformular und die elektronische Widerrufsfunktion bereit. Vertragswiderruf, Kündigung eines Abos, Kontolöschung und Widerruf einer Datenschutzeinwilligung sind unterschiedliche Vorgänge.' },
        { p: 'Schreib bei Problemen an hello@bleib.dev. Können wir einen Verbraucherstreit nicht direkt lösen, informieren wir dich nach den geltenden Vorschriften über die Verbraucherschlichtung. Für Haftung und Gerichtsstand gilt das anwendbare Recht. Zwingende Schutzvorschriften und Gerichtsstände in deinem Land des gewöhnlichen Aufenthalts bleiben erhalten, soweit das Gesetz sie vorsieht.' },
      ] },
      { h: 'Lizenzen und Datenschutz', blocks: [
        { p: 'Die mit der Software bereitgestellten Lizenzen regeln, wie du sie nutzen, ändern und weitergeben darfst. Die Nutzungsbedingungen schränken diese Lizenzrechte nicht ein.' },
        { refs: [{ name: 'Open-Source-Lizenzen', href: '/de/entwickler/', v: 'Projektlizenz und Hinweise zu Software Dritter.' }, { name: 'Datenschutz der lokalen Produkte', href: '/de/datenschutz/app/', v: 'Browser-Erweiterung und lokales Wallet.' }, { name: 'Datenschutz im Online-Wallet', href: hostedPrivacy, v: 'Online-Konto und KI-Verbindungen.' }] },
      ] },
    ],
  },
  impressum: {
    title: 'Impressum',
    description: 'Anbieterangaben und Kontakt für bleib.',
    intro: ['Anbieterangaben nach § 5 DDG.'],
    sections: [
      { h: 'Anbieter und Kontakt', blocks: [{ address: [...operatorDe, support, '+49 162 7850608'] }] },
      { h: 'Verantwortlich für redaktionelle Inhalte', blocks: [{ p: 'Nach § 18 Abs. 2 MStV.' }, { address: operatorDe }] },
      { h: 'Datenschutz und Nutzungsbedingungen', blocks: [{ refs: [{ name: 'Website-Datenschutz', href: '/de/datenschutz/', v: 'Personenbezogene Daten, Kontakt und Rechte.' }, { name: 'Nutzungsbedingungen', href: '/de/nutzungsbedingungen/', v: 'Bedingungen und Verbraucherrechte.' }] }] },
    ],
  },
};
