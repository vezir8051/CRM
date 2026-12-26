# Rapport CRM: Regeln und Stand

Web-App für Personalvermittlung und Personalverleih in der Schweiz. Der Auftraggeber baut sie für seine
eigene Personalvermittlung. Er ist kein Programmierer.

## Wo was liegt

- `app/` ist das Produkt **Rapport CRM** (npm workspaces: `shared/` zod-Schemas und Typen, `api/` Fastify + Drizzle + PostgreSQL 16, `web/` React + Vite + Tailwind).
- `src/` im Hauptordner ist eine ältere Demo (PersoCRM auf Vercel). Nicht anfassen, ausser es wird verlangt.
- `docs/architektur/` Architektur und ADRs, `docs/regelwerk/` GAV-Sätze mit Quellen.
- `app/HOSTING.md` Hosting-Plan, `app/DATENSCHUTZ.md` Prüfbericht, `app/README.md` Start und Demo.
- Arbeitszweig: `claude/personnel-placement-crm-m4ijar`. Nur dorthin pushen. Kein Pull Request ohne Auftrag.

## So wird gearbeitet

- Antworten auf Deutsch in einfacher Sprache, kurze Sätze. Schweizer Schreibweise: kein ß, «Guillemets».
- Genau das Verlangte bauen, keine Zusatzfunktionen. Bei Unklarheit 1 kurze Frage.
- **Am Layout nichts ändern** und nichts entfernen, ausser es wird verlangt. Es gefällt so.
- Ziel ist wenig Tippen: Klicks, Vorbelegung, Auswahl statt Freitext.
- Bei grösseren Aufgaben zuerst einen Plan zeigen und auf das OK warten.
- Am Schluss kurz sagen, was sich geändert hat. Keine Screenshots schicken, ausser sie werden verlangt.
- Listen: sortierbar, filterbar, Seitengrösse wählbar. Datensätze tragen Erfassung und Mutation mit Datum und Visum.

## Pins (Test-Notizen)

Der Auftraggeber testet in der Demo und setzt Pins. Beginnt eine Nachricht mit «Test-Notizen Rapport CRM»,
gilt der Skill `pins-fixen` (`.claude/skills/pins-fixen/SKILL.md`): nur die markierten Stellen ändern, prüfen,
ein Commit, pushen, kurze Antwort pro Notiz.

## Datenschutz (hart)

- Nur erfundene Testdaten, als Test markiert. Keine echt aussehenden AHV-Nummern oder IBAN
  (Tests: `756.0000.0000.0x`, CH-IBAN mit Nullen als Bankteil).
- Echte Kandidaten erst, wenn Hosting, Sicherung und die Bewilligung nach AVG stehen.
- Keine Geheimnisse im Code, in Umgebungsvariablen im Repo oder im Chat erfragen. `app/.env` nie einchecken.
- Keine erfundenen Schweizer Sätze, GAV-Regeln oder Aufbewahrungsfristen. GAV-Werte nur aus den
  Bundesratsbeschlüssen (SECO) mit Quelle; berechnete Werte als berechnet kennzeichnen.
- Vorlagen liefert der Auftraggeber (Word, leer, ohne echte Personen). Keine Vorlagen aus fremden Systemen.
- Trennung nach Mandant und Filiale läuft über RLS in PostgreSQL (`crm_owner`, `crm_app` ohne BYPASSRLS).

## Befehle (im Ordner `app/`)

```
npm run typecheck          # alle drei Pakete
cd api && npx vitest run   # API-Tests (brauchen die lokale Datenbank)
npm run db:migrate         # Migrationen
npm run db:seed            # Testdaten neu (nach Tests wieder ausführen)
VITE_NOTIZEN=1 npx -w web vite build             # Web mit Pin-Werkzeug bauen
WEB_DIST=../web/dist npm run start -w api        # API liefert das Web aus, Port 3001
cd api && npm run generate -- --name xyz         # neue Migration (--custom für eigenes SQL)
cd desktop && npm run start                      # Desktop-Programm bauen und starten (nicht als root)
cd desktop && npm run paket                      # Windows-Installationsdatei nach desktop/dist/ (braucht curl, cabextract)
cd desktop && npm test                           # schnelle Tests der Desktop-Bausteine (Sicherung, Kopie, Speicherort)
```

- PostgreSQL in der Sandbox bei Bedarf starten: `pg_ctlcluster 16 main start`.
- Testbenutzer (`@example.com`, Passwort = `SEED_PASSWORD` in `app/.env`): `vha` Berater Zürich, `lbr` Berater Bern,
  `sme` Backoffice, `adm` Administration.
- Browser-Tests mit Playwright gegen Port 3001. Nach einem neuen Web-Build den Server neu starten.
- Die Demo beim Auftraggeber (`app/live.cmd`, Windows + Docker) holt jeden Push auf den Arbeitszweig von selbst.
  Die erste Zeile der Commit-Meldung sieht er im Fenster: verständlich auf Deutsch schreiben.

## Stand (26.12.2026)

Fertig und getestet:
- Schritte 1 bis 7 des Auftrags: Grundgerüst, Kandidat, Kunde, Startseite, Vakanzen, Bewerbung, Suche, Verleih,
  Festvermittlung, Korrespondenz, Datenfreigabe, Statistik, Mahnwesen History, Datenschutz.
- GAV-Sätze wählbar mit Lohnklassen, Word-Vorlagen mit Platzhaltern (auch `{{firma.name}}`).
- Sperren greifen: Verleih, Vermittlung (Kunde › Konditionen), Vorschuss, Lohn (Kandidat › Lohnparameter).
- Klick links übernimmt Firma oder Kandidat in «Verleih – Neu», «Festvermittlung – Neu» und «Bewerbung».
- Als App installierbar (`web/public/manifest.webmanifest`, Symbole): eigenes Fenster und Symbol. Bewusst ohne Offline-Speicher.
- **Desktop-Software** (`app/desktop/`, eigenes Paket ausserhalb der Workspaces): Electron-Fenster, eingebautes PostgreSQL 16,
  API und Web-App in einer Installationsdatei für Windows. Daten und Schlüssel liegen in `%APPDATA%\Rapport CRM`.
  Erster Start fragt «Dieser PC ist der Server» oder «Mit Server verbinden» (gleiches Büronetz). Server: API auf Port 47311
  im Netz, Netzsuche über UDP 47312, Freigabe in der Windows-Firewall (Geräte im gleichen Netz), läuft ohne Fenster weiter.
  Client: keine Datenbank, das Fenster arbeitet über eine Weiterleitung auf 127.0.0.1 mit dem Server-PC.
  Am Server-PC «Datei › Daten und Sicherung»: Speicherort der Datenbank ändern (nur feste NTFS-Platte, eigener
  Unterordner «Rapport CRM Daten»), Sicherung als EINE verschlüsselte Datei `.rcs` (Server hält kurz an, kalte Kopie
  des Datenbank-Ordners samt Schlüsseln, Passwort vom Benutzer, Datei wird zurückgelesen), Sicherung einspielen (erst
  auspacken und prüfen, dann Ordner tauschen, alte Daten bleiben als Kopie; `wartung.json` lässt den nächsten Start
  einen unterbrochenen Tausch fertig machen oder zurückstellen). Fehlt der Datenordner beim Start, meldet
  das Programm das und legt nie still eine leere Datenbank an (`einstellung.datenbankDa`).
  **Eigene Benutzer (Version 0.4.0, Schritt 4a):** Das Desktop-Programm lädt keine Testdaten und keine Testbenutzer mehr.
  Ist die Datenbank leer, fragt der Server-PC nach Firma, Filiale und dem eigenen Konto (Fenster `src/konto.*`; angelegt
  wird es vom Skript `api/src/db/einrichten.ts` als Eigentümer der Datenbank, Auftrag über die Standardeingabe; das erste
  Konto hat die Rollen Administration und Backoffice). Liegen noch Testdaten der Demo darin (Mandant mit `is_test`), fragt
  das Programm, bevor es sie löscht. Im CRM: Zahnrad › «Benutzer» (`web/src/pages/Benutzer.tsx`, Routen
  `api/src/routes/benutzer.ts`: anlegen, Rolle, Filiale, sperren, Passwort zurücksetzen; nur Recht
  `einstellungen.verwalten`) und Zahnrad › «Passwort ändern» für alle. Passwörter: mindestens 12 Zeichen. Die App-Rolle
  darf Benutzer und Mitgliedschaften nur im eigenen Mandanten ändern (RLS, Migration 0020). Die Docker-Demo und die Tests
  der API arbeiten weiter mit den Testdaten (`npm run db:seed`).
  **Sichere Anmeldung (Version 0.5.0, Schritt 4b):** Sperre nach Fehlversuchen pro Konto UND PC (`api/src/auth/sperre.ts`,
  Migration 0021): 5 in 15 Minuten pro Konto und Quelle («lokal» = Server-PC, sonst Adresse des PCs), höchstens 20 pro
  Konto von anderen PCs, der Server-PC ist davon ausgenommen. Jeder Versuch wird vor der Prüfung gebucht (gleichzeitige
  Versuche kommen nicht vorbei). Die Anmeldung antwortet bei jedem Misserfolg gleich mit 401; die Anmeldeseite zählt selbst
  mit. Adressen werden nach Erfolg und nach 15 Minuten gelöscht (`DATENSCHUTZ.md`). Ein neues Passwort oder «sperren» gilt
  auch für eine Anmeldung, die gerade läuft (gemeinsame Sperre `kontoSperre`). «Daten und Sicherung» nur für die
  Administration: Das Hauptprogramm liest die Anmeldung des Hauptfensters und fragt die eigene API (`adminFehlt` in
  `main.js`), beim Öffnen, bei jedem Aufruf, nach jeder Rückfrage und vor dem Anhalten. Ausnahme: Im offenen Fenster nach
  einem Einspielen bleiben «Sicherung wählen» und «Einspielen» 2 Stunden möglich, bis sich wieder jemand anmeldet.
  **Verschlüsselte Verbindung (Version 0.6.0, Schritt 4c):** Zwischen den PCs läuft alles über TLS 1.2 mit einem eigenen
  Schlüssel pro PC (PSK, `ECDHE-PSK-CHACHA20-POLY1305`; TLS 1.3 mit PSK geht in diesem Electron nicht; keine Zertifikate,
  kein neues Paket). Die API selbst hört nur noch auf 127.0.0.1:47310 (Fenster am Server-PC). Im Netz hört der Zugang
  `api/src/netz/tor.ts` auf 47311: Er nimmt nur verbundene PCs an, Klartext bekommt feste Antworten (`/api/health` und sonst
  426 «braucht die neue Version») und erreicht die API nie. Ein neuer PC wird einmal mit einem Code verbunden
  (`api/src/netz/kopplung.ts`: 10 Zeichen, 10 Minuten, ein PC, nur ein offener Code). Am Server-PC: «Datei › Verbundene PCs»
  (Fenster `src/pcs.*`, nur Administration: Code erzeugen, Liste, PC entfernen wirkt sofort). Die Liste der PCs und das
  Geheimnis dazu liegen in der Datei `schluessel` des Servers (nicht in der Datenbank) und sind in der Sicherung
  (`src/pcliste.js`: nach dem Einspielen bleibt die heutige Liste; nur «Dieser PC ersetzt den Server» oder eine verlorene
  Schlüssel-Datei nimmt die Liste aus der Sicherung). Ein offener Code gilt nicht mehr, sobald das Fenster zugeht oder
  niemand mehr als Administration angemeldet ist. Der Client hat seinen Schlüssel in der Datei `verbindung` (Windows-Schutz DPAPI). Kennt der Server den PC
  nicht mehr, sagt das Programm das und fragt neu nach einem Code. Sperre nach Fehlversuchen: Quelle ist jetzt der
  verbundene PC (`pc:<id>`), nicht mehr die Adresse. Update von 0.5: zuerst der Server-PC, dann jeder andere PC einmal mit
  eigenem Code (das Programm sagt es an beiden Orten). Harte Regel im Code: auf einem Client-TLS-Socket nach einem Fehler
  nie `getProtocol()`, `getSession()` oder `isSessionReused()` rufen (Absturz in Electrons Node).
  Bausteine: `src/kalt.js` (Zustand der Datenbank prüfen, kopieren), `src/sicherung.js` (Dateiformat), `src/ziel.js`
  (Regeln für Ordner und Laufwerk), Fenster `src/daten.*`. Tests: `npm test` (schnell) und `test/rauch.cjs`.
  GitHub baut und prüft bei jeder Änderung in `app/desktop/` auf Windows (`.github/workflows/desktop-demo.yml`,
  Test `desktop/test/rauch.cjs` mit Server und Client auf einem Rechner). Releases kann eine Claude-Sitzung nicht anlegen:
  Download über «Artifacts» beim Lauf.

Offen:
- **Plan Offerten und Verträge** (gezeigt, OK steht aus): 1. Führung «Das fehlt» im Formular, 2. Offerte als eigenes
  Dokument, daraus mit einem Klick Einsatz oder Festvermittlung, 3. wählen statt tippen (Vakanz, Arbeitszeit, Garantie,
  Honorar), 4. Vorlagen-Kontrolle.
- **Lohnsperre:** hält heute auch die Faktura zurück, weil die Freigabe beides zusammen macht. Entscheid steht aus.
- **«Keine Mahnung verschicken»** blockiert nichts: es gibt noch keinen Mahnlauf.
- **Desktop «Daten und Sicherung» (Version 0.3.0, auf Windows bei GitHub geprüft), bewusst offen gelassen:**
  Die Kopie von vor dem Einspielen lässt sich nur löschen, nicht vom Programm wieder einsetzen. Nach «Ohne diese
  Daten starten» gibt es keinen Knopf, einen vorhandenen Datenordner wieder anzuhängen (nur über eine Sicherung).
  Einspielen heisst der Datei vertrauen: nur eigene Sicherungen. Nicht geprüft sind eine echte zweite Festplatte,
  USB-Datenträger, NAS, ein Windows-Konto ohne Administrator-Rechte und zwei echte PCs.
- **Desktop, eigene Benutzer (4a), bewusst offen gelassen:** Vergisst die einzige Administration ihr Passwort, gibt es
  keinen Weg zurück (ausser einer Sicherung). Weitere Filialen lassen sich im Programm noch nicht anlegen. Benutzer lassen
  sich sperren, nicht löschen. Eine Sicherung mit Testdaten der Demo lässt sich einspielen, aber nicht mehr benutzen
  (das Programm sagt es und fragt beim nächsten Start, ob es die Testdaten löschen soll).
- **Desktop, sichere Anmeldung (4b), bewusst offen gelassen:** Hinter einer gemeinsamen Adresse (Docker-Demo, später ein
  Proxy) gilt die Sperre wie früher pro Konto (im Desktop-Programm zählt seit 4c der verbundene PC). Wer die tägliche
  Sicherung macht, braucht ein Konto mit Rolle «Administration». Vergisst die einzige Administration ihr Passwort, geht
  auch keine Sicherung mehr (Weg von Hand im README). Die Zeilen der Anmeldungen ohne Adresse werden nie gelöscht
  (Löschfrist ist ein offener Entscheid). Keine Bremse gegen eine Flut von Anfragen aus dem Büronetz.
- **Desktop, verschlüsselte Verbindung (4c), bewusst offen gelassen:** Ein verlorener oder ersetzter PC muss am Server-PC
  von Hand entfernt werden. Verbunden ist der PC, nicht der Windows-Benutzer: Die Weiterleitung auf 127.0.0.1 steht jedem
  Programm und jedem Windows-Benutzer dieses PCs offen (Daten gibt es erst nach der Anmeldung im CRM). Notizen (Pins), die im Fenster am Server-PC gespeichert waren, sind nach dem Update einmal weg
  (das Fenster hat eine neue Adresse). Keine Bremse gegen falsche Codes (der Code hat 50 Bit und gilt 10 Minuten). Nicht
  geprüft: zwei echte PCs, ein echter 0.5-Client gegen den neuen Server, der Ersatz-Server mit Häkchen von Anfang bis Ende.
- **Desktop, danach:** 4d Zertifikat für die Installationsdatei ist zurückgestellt: Der Auftraggeber kauft es selbst, und
  das «kommt noch lange nicht». Bis dahin zeigt Windows beim Installieren «Unbekannter Herausgeber». 0.6.0 ist vorerst die
  letzte Version des Desktop-Plans.
- **Hosting:** Wunsch ist ein eigener Server im Betrieb mit eigenem VPN fürs Handy und Sicherung auf Datenträger im
  täglichen Wechsel (`app/HOSTING.md`, Abschnitt 7). Gerät und Router sind offen.
- **Gepinnt:** E-Mail und Passwort der Anmeldung sind vorläufig und werden am Schluss geändert
  (eigene Benutzer statt Testbenutzer).
- Der Auftraggeber macht selbst: Outlook/Entra-Registrierung, Platzhalter in seinen Word-Vorlagen.
