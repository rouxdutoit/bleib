# Verbinde bleib mit deinen KI-Apps

Nutze die MCP-Testversion in Chrome unter Linux. Lass Chrome mit dem Profil geöffnet, in dem dein bleib liegt. Du brauchst Node.js ab Version 20 und eine dieser Apps.

| App | Name für den Installationsbefehl |
| --- | --- |
| Claude Desktop | `claude-desktop` |
| Claude Code | `claude-code` |
| Codex CLI | `codex` |
| Cursor | `cursor` |
| Gemini CLI | `gemini` |

1. Richte bleib ein und speichere beide Dateien für die Wiederherstellung. Öffne **Einstellungen → KI und Programme**.
2. Installiere die lokale Verbindung aus dem bereitgestellten Testpaket. Hier ist der Befehl für Claude Code.
   ```sh
   npx --package /pfad/zu/bleib-wallet-0.2.0.tgz bleib connect claude-code
   ```
   Sobald diese Version auf npm verfügbar ist, kannst du `npx @bleib/wallet connect claude-code` verwenden.
3. Wähle **App verbinden** und füge den Code aus dem Terminal ein. Wähle **Claude Code verbinden** und erlaube die Verbindung im Browser. Falls die App noch keine Verbindung findet, starte Chrome neu und entsperre bleib. Behalte den Verbindungscode für dich.
4. Starte deine KI-App neu. Bitte sie bei einer konkreten Aufgabe, bleib zu fragen, etwa: „Schau vor dem Frühstücksvorschlag in bleib nach, welchen Tee ich mag.“ Sobald die Anfrage in der Symbolleiste erscheint, schau dir die Angaben an. Wähle **Einmal erlauben** oder aktiviere bei alltäglichen Angaben **Diese Kategorien immer hinzufügen**. Bitte die App danach, die Anfrage zu wiederholen.

Unter **Aktivität** siehst du, welche Angaben die App bekommen hat. Bei privaten Angaben fragt bleib jedes Mal. Die App kann die freigegebenen Angaben behalten oder weitergeben. Unter **Einstellungen → KI und Programme** kannst du die App trennen. Wenn du sie später wieder verbinden möchtest, ergänze den Installationsbefehl um `--rotate-key` und füge den neuen Code ein.

Wenn die App meldet, dass bleib gesperrt ist, entsperre es in Chrome und lass die Anfrage wiederholen. Falls deine Erweiterung eine eigene ID hat, gib sie mit `--extension-id` an. Die ID findest du unter `chrome://extensions`. Der Installer enthält auch die Pfade für macOS, Windows und Firefox. Im Pilot wurde die Verbindung mit einem Testclient in Chrome unter Linux geprüft. ChatGPT Desktop verwendet einen eigenen Weg über lokale Plugins.
