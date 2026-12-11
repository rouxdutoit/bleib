# Verbinde bleib mit deinen KI-Apps

Nutze die MCP-Testversion in Chrome oder Microsoft Edge. Lass den Browser mit dem Profil geöffnet, in dem dein bleib liegt. Du brauchst Node.js ab Version 22.12 und eine dieser Apps.

| App | Name für den Installationsbefehl |
| --- | --- |
| Claude Desktop | `claude-desktop` |
| Claude Code | `claude-code` |
| Codex CLI | `codex` |
| Cursor | `cursor` |
| Gemini CLI | `gemini` |

1. Richte bleib ein und speichere dein Wiederherstellungspaket. Öffne **Einstellungen → KIs und Programme**.
2. Installiere die lokale Verbindung aus dem bereitgestellten Testpaket, das `npm pack` in `wallet/` erstellt. Hier ist der Befehl für Claude Code.
   ```sh
   npx --package /pfad/zu/bleib-wallet-0.10.1.tgz bleib connect claude-code
   ```
   Ergänze in Edge `--browser edge --extension-id DEINE_EDGE_ERWEITERUNGS_ID`. Die ID steht unter **App verbinden** oder im Entwicklermodus unter `edge://extensions`. Sobald diese Version auf npm verfügbar ist, kannst du den angezeigten Pilotbefehl aus bleib verwenden.
3. Wähle **App verbinden** und füge den Code aus dem Terminal ein. Falls du den Befehl für diese App schon einmal ausgeführt hast, ergänze `--show-code`, damit der Code noch einmal erscheint. Wähle **Claude Code verbinden** und erlaube die Verbindung im Browser. Falls die App noch keine Verbindung findet, starte den Browser neu und entsperre bleib. Behalte den Verbindungscode für dich.
4. Starte deine KI-App neu. Bitte sie bei einer konkreten Aufgabe, bleib zu fragen, etwa: „Schau vor dem Frühstücksvorschlag in bleib nach, welchen Tee ich mag.“ Sobald die Anfrage in der Symbolleiste erscheint, schau dir die Angaben an. Wähle **Einmal erlauben** oder aktiviere bei alltäglichen Angaben **Diese Kategorien immer hinzufügen**. Bitte die App danach, die Anfrage zu wiederholen.

Unter **Aktivität** siehst du, welche Angaben die App bekommen hat. Bei privaten Angaben fragt bleib jedes Mal. Die App kann die freigegebenen Angaben behalten oder weitergeben. Unter **Einstellungen → KIs und Programme** kannst du die App trennen, dann greift sie nicht mehr auf deine Erinnerungen zu. Um bleib samt Prompt-Hook und Regeln auch aus der App auf diesem Computer zu entfernen, führe `bleib disconnect <app>` mit dem Namen aus der Tabelle genauso aus wie den Installationsbefehl. Für Edge ergänze `--browser edge`. Die Regeln von bleib verschwinden aus der App, sobald sie für keinen Browser mehr mit bleib verbunden ist. Sobald keine App mehr bleib nutzt, entfernt `bleib uninstall` die Verbindung und die Browser-Registrierung. Unter Windows bleiben die Browser-Einträge in der Registrierung vorerst stehen. Für einen neuen Code ergänze den Installationsbefehl um `--rotate-key`. Die App verwendet den neuen Code sofort, deshalb wähle unter **Einstellungen → KIs und Programme** die App, wähle **Trennen**, verbinde sie erneut und füge den neuen Code ein. Bis dahin akzeptiert bleib noch den alten Code.

Apps unter demselben Benutzerkonto auf deinem Computer können füreinander handeln: Eine App, die Befehle ausführt, könnte die Verbindung einer anderen App nutzen. Lass bleib deshalb bei Apps, die Befehle ausführen, wie Claude Code, Codex, Cursor und Gemini CLI, jedes Mal fragen.

Nach einem Update von Node.js führst du denselben Installationsbefehl noch einmal aus. bleib aktualisiert dann seinen Eintrag in der App und nennt die geänderte Datei. Falls bleib meldet, dass die App schon einen Eintrag hat, den bleib nicht geschrieben hat, entferne diesen Eintrag und führe den Befehl noch einmal aus.

Bei Codex CLI erlaubt der Installationsbefehl außerdem die drei Werkzeuge von bleib in Codex. Codex fragt nicht nach, bevor es bleib verwendet. bleib fragt dich, bevor Codex etwas sieht, außer du hast für Codex „Immer hinzufügen“ gewählt. Bei privaten Angaben wie Gesundheit oder Geld fragt bleib jedes Mal. Um die Verbindung und diese Einstellung zu entfernen, führe `bleib disconnect codex` genauso aus wie den Installationsbefehl. Für Edge ergänze `--browser edge`.

Wenn eine App bleib nicht erreicht, führe `bleib doctor` aus. Der Befehl ändert nichts. Jede Zeile mit „Check“ erklärt, was du tun kannst. Die meisten nennen einen Befehl, der das Problem behebt; manche erfordern zuerst einen manuellen Schritt.

Wenn die App meldet, dass bleib gesperrt ist, entsperre dein bleib im verbundenen Browser und lass die Anfrage wiederholen. Bei einer signierten Chrome-Erweiterung gib die ID mit `--extension-id` an. Du findest sie unter `chrome://extensions`. In der [Dokumentation zur Verbindung](../architecture/mcp.md) stehen die unterstützten Systeme und die Testergebnisse. ChatGPT Desktop verwendet einen eigenen Weg über lokale Plugins.
