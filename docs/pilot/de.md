# bleib ausprobieren

## Aufruf

Ich baue bleib, damit du einer zweiten KI nicht noch einmal erklären musst, was du der ersten schon erzählt hast. Ich suche 20 Menschen, die jede Woche mindestens zwei dieser KIs nutzen: ChatGPT, Claude und Gemini. Wir probieren bleib für etwas aus, das du sowieso machst, und sprechen kurz in Woche 1, 2 und 4. Wenn das zu dir passt, schreib mir gern, welche beiden KIs du nutzt.

## Direktnachricht

Hey, ich probiere bleib gerade mit einer kleinen Gruppe aus. Damit kannst du selbst gewählte Angaben in einen neuen KI-Chat einfügen. Nutzt du jede Woche zwei KIs? Dann würde ich mich freuen, wenn du bleib bei einer echten Aufgabe ausprobierst und mir sagst, ob es dir geholfen hat. Wir richten es zusammen ein und sprechen in Woche 1, 2 und 4. Du kannst jederzeit aufhören.

## Bevor wir anfangen

bleib hat kein Tracking. Deine Erinnerungen und Belege bleiben verschlüsselt auf deinem Gerät. Sobald du „Über mich“ einfügst, kann die Chatseite den Text lesen, auch vor dem Abschicken. Ich halte fest, welche Aufgabe du ausprobiert hast, welche Antwort dir lieber war, ob du bleib von dir aus genutzt hast und was dich überrascht oder dir geholfen hat. Dafür nutze ich ein Kürzel. Deine Kontaktdaten für die Gespräche bewahre ich getrennt auf. Wenn du möchtest, kannst du mir Zahlen aus deinem bleib zeigen. Chattexte, Exportdateien und deine Wiederherstellungsdaten behältst du für dich. Du kannst Fragen überspringen, jederzeit aufhören oder mich bitten, meine Gesprächsnotizen zu löschen. Möchtest du so mitmachen?

## Gemeinsam einrichten

1. **Chrome am Computer.** Entpacke `bleib-0.9.0-chrome-pilot.zip` in einen Ordner, den du behalten kannst. Öffne `chrome://extensions`, schalte den **Entwicklermodus** ein und klicke auf **Entpackte Erweiterung laden**. Wähle den Ordner mit der Datei `manifest.json`. Für ein Update legst du zuerst eine Sicherung an. Ersetze dann die Dateien im selben Ordner und klicke bei bleib auf **Neu laden**. Die ID der Testversion lautet `nnipflgljfkimiemoooapbdcldpidiep`.
2. **Firefox am Computer (ab Version 140).** Entpacke `bleib-0.9.0-firefox-amo.xpi` wie eine ZIP-Datei. Öffne `about:debugging#/runtime/this-firefox`, wähle **Temporäres Add-on laden** und öffne die entpackte Datei `manifest.json`. Bewahre den entpackten Ordner auf. Firefox entfernt das temporäre Add-on beim Neustart. Verwende zum Ausprobieren ein Beispiel-Wallet und sichere beide Dateien vor dem Schließen.
3. **Später über die Stores.** Chrome Web Store `[Link nach Freigabe]`. Firefox Add-ons `[Link nach Freigabe]`. Speichere und prüfe zuerst die Sicherung und das Wiederherstellungspaket. Installiere bleib aus dem Store. Wenn sich ein neues bleib öffnet, stelle es mit beiden Dateien wieder her. Prüfe deine Erinnerungen und Belege, bevor du die Testversion entfernst.
4. **Öffne bleib über die Symbolleiste.** Richte eine Passphrase ein. In Chrome kannst du alternativ einen unterstützten Passkey verwenden. Lade die verschlüsselte Sicherung und das Wiederherstellungspaket einzeln herunter und bestätige, dass du beide Dateien hast. Bewahre sie sicher außerhalb des Browserprofils auf. Erlaube unter **Einstellungen → KI und Programme** den Zugriff für jede KI, die du ausprobieren möchtest, und aktiviere den Entwurfscheck.

[Verbinde bleib mit deinen KI-Apps](mcp-de.md)

## Fünf Aufgaben

1. **Importieren.** Probiere den geführten Import oder wähle unter **Überprüfen** einen heruntergeladenen Export aus. Du kannst auch selbst eine Antwort deiner KI kopieren und einfügen. Schau nach, welche Erinnerungen bleib übernehmen will, prüfe private Angaben und probiere nach einem Dateiimport **Import rückgängig machen** aus.
2. **Zum Chat hinzufügen.** Starte bei deiner anderen KI einen neuen Chat für eine Aufgabe aus deinem Alltag. Entferne einen Vorschlag, den du nicht brauchst. Füge den Rest hinzu und öffne den Beleg unter **Aktivität**. Vergleiche das Ergebnis mit deiner gewohnten Vorgehensweise. Wähle bei der ersten alltäglichen Angabe **Hinzufügen**. Damit fügst du sie einmal in diesen Entwurf ein. Wenn du passende Angaben derselben Art zweimal einzeln hinzugefügt hast, kann bleib beim nächsten passenden Vorschlag **Immer hinzufügen** anbieten. Dafür muss bleib dasselbe Konto weiterhin eindeutig erkennen. Wenn du die Option wählst, kann bleib die ausgewählten Angaben in späteren Entwürfen in diesem Konto ergänzen, wenn sie zur Aufgabe passen. Ist das Konto unklar, wählst du jedes Mal **Hinzufügen**. Bei privaten Angaben fragt bleib immer nach. Unter **Einstellungen → KIs und Programme** kannst du eine bestehende Freigabe pausieren oder wieder einschalten.
3. **Speichern.** Öffne **Dein bleib** und klick auf **+**, um eine Vorliebe zu speichern. Schick dann eine andere Alltagsvorliebe in einem unterstützten Chat ab. Fragt bleib **In bleib speichern?**, wähle **Speichern**. Auf der Seite erscheint danach nichts. Öffne bleib über die Symbolleiste, wähle unter **Kürzlich gespeichert** bei der Vorliebe **Rückgängig** und prüfe, ob sie aus deinem bleib verschwunden ist.
4. **Vor dem Abschicken prüfen.** Schreib den erfundenen Schlüssel `ghp_0123456789abcdef0123456789abcdef0123` in einen Testentwurf. Warte auf den Hinweis und ersetze den Schlüssel durch einen Platzhalter. Lass den Entwurf ungesendet.
5. **Sichern.** Speichere unter **Einstellungen → Sicherung und Wiederherstellung** die verschlüsselte Sicherung und das Wiederherstellungspaket. Stelle dein bleib in einem frischen Browserprofil wieder her. Vergleiche eine Erinnerung und den Fingerabdruck des letzten Belegs.

## Bekannte Grenzen

- bleib unterstützt erkannte Chatseiten von ChatGPT, Claude und Gemini in Chrome und Firefox am Computer. Nach einem Update der Anbieter, ohne Anmeldung oder bei einer unbekannten Chatansicht können Funktionen fehlen.
- Der Entwurfscheck kann ein Geheimnis übersehen oder harmlosen Text markieren. Lies deinen Entwurf vor dem Abschicken durch.
- Die Chatseite kann Angaben lesen, sobald sie im Entwurf stehen. Wenn du eine Angabe entfernst oder den Zugriff entziehst, bleiben Kopien erhalten, die die KI bereits hat.
- Passkeys brauchen Chrome und ein kompatibles Gerät oder einen kompatiblen Sicherheitsschlüssel. In Firefox nutzt du eine Passphrase und sicherst deine Dateien von Hand. Dein bleib liegt in einem Browserprofil. Zum Wechseln brauchst du Sicherung und Wiederherstellungspaket.

## Rückmeldung und Hilfe

Nach den fünf Aufgaben kannst du die [kurzen Feedbackfragen](feedback-de.md) beantworten. Wenn du uns freiwillig bei der Auswertung echter Entwürfe helfen möchtest, findest du hier die [separaten Fragen zur Datenspende](real-drafts-de.md).

Wenn du in der Testphase Hilfe brauchst, schreib an [support@bleib.dev](mailto:support@bleib.dev).

## Fragen für die Gespräche

**Woche 1.** Welche Antwort würdest du verwenden und warum? An welcher Stelle warst du unsicher? Wurde etwas gespeichert oder geteilt, womit du nicht gerechnet hast?

**Woche 2.** Hast du bleib diese Woche von dir aus genutzt, bevor ich mich gemeldet habe? Erzähl mir vom letzten Mal. Hast du es auch in deiner anderen KI genutzt? Was hast du gemacht, wenn du eine Angabe brauchtest und bleib dir nicht geholfen hat?

**Woche 4.** Wann hast du bleib zuletzt genutzt? Für welche Aufgabe bist du zurückgekommen? Hättest du deine Erinnerungen auch auf einem anderen Gerät gebraucht? Was würde dir fehlen, wenn du bleib nicht mehr nutzt?
