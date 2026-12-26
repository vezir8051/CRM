# Rapport CRM (Schritt 1: Grundgerüst)

Web-App für Personalvermittlung und Personalverleih (Schweiz). React + TypeScript, Fastify, PostgreSQL.
Alle Daten sind erfundene Testdaten und als Test markiert.

## Aufbau

- `shared/` Rechte, Eingabeschemas (zod), Antworttypen
- `api/` Fastify, Drizzle, Migrationen in `api/drizzle/`, Seed mit Testdaten
- `web/` React, Vite, Tailwind

## Demo auf dem eigenen Computer (nur Docker nötig)

1. Docker Desktop installieren und starten.
2. Im Ordner `app/`: `docker compose up --build`
3. Im Log das Passwort suchen (Zeile «Passwort: …»), dann http://localhost:8080 öffnen.
   Benutzer: `sme@example.com` (Backoffice), `vha@example.com` (Berater Zürich), `lbr@example.com` (Berater Bern).

Nur erfundene Testdaten. Passwörter und Schlüssel werden beim ersten Start zufällig erzeugt und bleiben im
Docker-Volume. Ein Neustart setzt die Testdaten zurück. Beenden: `docker compose down` (mit `-v` alles löschen).

**Live-Demo (Windows):** `live.cmd` doppelklicken. Startet die Demo und holt neue Korrekturen alle 15 Sekunden von GitHub.
Danach genügt ein Neuladen der Seite; angefangene Eingaben bleiben bis dahin stehen. Testdaten bleiben über Neustarts erhalten.
Braucht Docker Desktop (offen) und Git. Teile: `live.ps1`, `docker-compose.live.yml`, Ziel `live` im `Dockerfile`.

**Test-Notizen:** In der Demo unten rechts «Pin setzen» (oder Alt+N), Stelle anklicken, Notiz schreiben. «Notizen» →
«Alle kopieren» gibt alles als Text. Die Notizen liegen nur im Browser. Produktion baut ohne `VITE_NOTIZEN`, dann ist der Code nicht enthalten.

## Desktop-Software für Windows (Demo)

Der Ordner `desktop/` macht aus dem CRM ein eigenes Programm mit eigenem Fenster. Es beginnt mit einer leeren Datenbank
und eigenen Benutzern. Die Verbindung im Büronetz ist verschlüsselt. Trotzdem weiter nur erfundene Testdaten erfassen,
bis Sicherung und Bewilligung stehen.

Beim ersten Start wählt man:

- **Dieser PC ist der Server:** Die Datenbank liegt auf diesem PC (`%APPDATA%\Rapport CRM`, dort entstehen beim ersten
  Start auch Passwörter und Schlüssel). Die anderen PCs im gleichen Büronetz greifen über Port 47311 zu (verschlüsselt,
  nur verbundene PCs); das Fenster des Server-PCs selbst arbeitet über Port 47310, der nur auf diesem PC hört. Windows fragt
  einmal nach der Freigabe in der Firewall (für Geräte im gleichen Netz: den Server-PC nicht in fremde Netze mitnehmen). Das Programm läuft weiter, wenn das Fenster zu ist
  (Symbol bei der Uhr). Der PC muss eingeschaltet und der Windows-Benutzer angemeldet sein.
- **Mit Server verbinden:** Der PC sucht den Server im Büronetz (oder man gibt die Adresse ein) und arbeitet mit dessen
  Daten. Er hat keine eigene Datenbank. Beim ersten Mal fragt er nach einem Code vom Server-PC.

Die Wahl lässt sich im Menü «Datei › Verbindung ändern» neu treffen.

**Verschlüsselte Verbindung und verbundene PCs (ab 0.6.0):** Zwischen den PCs und dem Server läuft TLS 1.2 mit einem
eigenen Schlüssel pro PC (ohne Zertifikat). Nur verbundene PCs erreichen das Programm. Ein neuer PC wird einmal verbunden:
Am Server-PC als Administration «Datei › Verbundene PCs › Neuen PC verbinden» wählen, das Programm zeigt einen Code aus
10 Zeichen (gültig 10 Minuten, für einen PC; das Fenster offen lassen, bis der neue PC verbunden ist: Wird es geschlossen
oder meldet sich die Administration ab, gilt der Code nicht mehr). Am neuen PC «Mit Server verbinden» wählen, den Server anklicken und den Code
eintippen. Danach verbindet sich der PC von selbst, und der Server weist sich bei jedem Aufbau mit dem Schlüssel aus: Ein
fremdes Gerät im Netz bekommt keine Passwörter und keine Daten. Im selben Fenster lässt sich ein PC wieder entfernen (er
ist sofort getrennt). Die Liste der verbundenen PCs liegt in der Schlüssel-Datei des Server-PCs, nicht in der Datenbank.
Die Sperre nach Fehlversuchen zählt am Desktop pro verbundenem PC. Verbunden ist der PC, nicht der Windows-Benutzer:
Solange Rapport CRM auf einem verbundenen PC läuft, erreichen auch andere Programme und andere Windows-Benutzer dieses PCs
die Anmeldeseite (Adresse 127.0.0.1). Daten gibt es erst nach der Anmeldung im CRM.

**Update von 0.5 oder älter:** Zuerst den Server-PC aktualisieren, dann jeden anderen PC. Die neue Version am Server-PC
erst installieren, wenn jemand von der Administration da ist. Der Server-PC erklärt die Umstellung beim ersten Start einmal
(«Beenden» ändert noch nichts an den Daten, der Server läuft dann aber nicht: Bis zur Umstellung kann niemand arbeiten). Jeder andere PC fragt nach dem Update einmal nach
einem Code; Adresse und Einstellungen bleiben. Ein PC mit alter Version sieht nur den Hinweis «Dieser PC braucht die neue
Version». Test-Notizen (Pins), die im Fenster des Server-PCs gespeichert waren, sind nach dem Update dort einmal weg:
vorher als Text herauskopieren.

**Eigene Benutzer:** Ist die Datenbank leer, fragt der Server-PC beim Start nach Firma, Filiale und dem eigenen Konto
(Name, Kürzel, E-Mail, Passwort mit mindestens 12 Zeichen). Dieses Konto hat die Rollen Administration und Backoffice.
Weitere Benutzer legt es im Programm an: Zahnrad oben rechts › «Benutzer» (anlegen, Rolle und Filiale wählen, sperren,
Passwort zurücksetzen). Jede Person ändert ihr Passwort selbst unter Zahnrad › «Passwort ändern». Testbenutzer gibt es
im Desktop-Programm nicht mehr. Liegen nach einem Update noch die Testdaten der Demo (bis Version 0.3) in der Datenbank,
fragt das Programm beim Start, ob es sie löschen und leer beginnen soll; ohne Zustimmung beendet es sich und löscht nichts.

**Anmeldung und Sperre:** Nach 5 Fehlversuchen in 15 Minuten ist ein Konto an dem PC gesperrt, von dem die Versuche
kamen (am Desktop: der verbundene PC, sonst die Netzadresse); an den anderen PCs geht die Anmeldung weiter. Von allen anderen PCs zusammen sind es höchstens 20 Fehlversuche pro
Konto. Am Server-PC selbst zählt nur die Grenze 5: Aus dem Netz kann ihn niemand aussperren. Während der Sperre gilt auch
das richtige Passwort nicht, die Meldung ist dieselbe wie bei einem falschen Passwort (so verrät sie kein Konto). Setzt
die Administration ein neues Passwort (Zahnrad › «Benutzer»), geht die Anmeldung sofort wieder.

Am Server-PC gibt es im Menü «Datei › Daten und Sicherung» (nur, wenn im Hauptfenster ein Konto mit der Rolle
«Administration» angemeldet ist; das Programm prüft das bei jedem Schritt; wer die tägliche Sicherung macht, braucht
also so ein Konto):

- **Speicherort der Daten:** Die Datenbank kann auf eine andere Festplatte in diesem PC umziehen (eigener Unterordner
  «Rapport CRM Daten», Zugriff nur für den eigenen Windows-Benutzer, das System und Administratoren). Netzlaufwerke,
  bekannte Cloud-Ordner und andere Dateisysteme als NTFS lehnt das Programm ab, USB-Datenträger soweit Windows den
  Anschluss meldet. Fehlt der Ordner beim Start (Laufwerk nicht angeschlossen), meldet das Programm das und legt nie
  still eine leere Datenbank an.
- **Sicherung erstellen:** eine einzige Datei `Rapport-CRM-Sicherung-<Datum>.rcs`, verschlüsselt mit dem
  Sicherungs-Passwort (AES-256-GCM in Blöcken, Schlüssel aus dem Passwort mit scrypt). Der Server hält dafür kurz an,
  weil der ganze Datenbank-Ordner in Ruhe gelesen wird. In der Datei stecken auch die Schlüssel zur Datenbank. Die
  fertige Datei wird zur Kontrolle ganz zurückgelesen. Das Passwort gehört auf Papier: Ohne es lässt sich nichts
  einspielen. Unverschlüsselt am Anfang der Datei stehen: Datum, Version, Name und Kennung des Servers, Angaben zur
  Version der Datenbank und die Grösse.
- **Sicherung einspielen:** Die Datei wird zuerst in einen neuen Ordner ausgepackt und geprüft. Erst dann hält der
  Server an und tauscht die Ordner. Die Daten von vorher bleiben als Kopie liegen (`datenbank.vor-einspielen-<Datum>`,
  immer nur die vom letzten Einspielen, im Fenster löschbar; das Programm setzt sie nicht selbst wieder ein). Startet
  die Datenbank aus der Sicherung nicht, kommt der Stand von vorher zurück. Auf einem neuen PC: Programm installieren,
  als Server einrichten, ein Konto anlegen, Sicherung einspielen (danach gelten die Konten aus der Sicherung). Ersetzt der neue PC den alten Server, in der Rückfrage das Häkchen
  setzen: Dann finden ihn die anderen PCs wieder (sie fragen vor dem Wechsel nach), und die verbundenen PCs aus der
  Sicherung gelten wieder (danach «Datei › Verbundene PCs» prüfen). Ohne Häkchen bleibt die Liste des PCs, auf dem
  eingespielt wird: Ein entfernter PC kommt mit einer alten Sicherung nicht zurück (Ausnahme: Die Schlüssel-Datei ging
  verloren, dann gilt die Liste aus der eigenen Sicherung). Eine Sicherung enthält neu auch das
  Geheimnis für die Schlüssel der PCs: Wer Datei und Sicherungs-Passwort hat, könnte sich als Server ausgeben. Nur eigene Sicherungen einspielen: Eine fremde Sicherung bestimmt den
  ganzen Inhalt der Datenbank.

**Passwort der einzigen Administration vergessen:** Im Programm gibt es dafür keinen Weg, und ohne Anmeldung als
Administration auch keine Sicherung. Darum am besten ein zweites Konto mit der Rolle «Administration» anlegen. Der Weg
von Hand, wenn es doch passiert (braucht eine Sicherung und ihr Passwort): Rapport CRM am Server-PC beenden, den Ordner
`datenbank` (in `%APPDATA%\Rapport CRM` oder am gewählten Speicherort) umbenennen, das Programm starten, «Ohne diese
Daten starten» wählen, ein neues Konto anlegen und die Sicherung einspielen. Danach gelten die Konten aus der Sicherung.
Das hilft also nur mit einer Sicherung aus der Zeit, als das Passwort noch bekannt war; was danach erfasst wurde, fehlt
dann. Mit einer neueren Sicherung gilt wieder das vergessene Passwort.

```
cd desktop
npm ci
npm run start     # bauen und starten (Linux: nicht als root, PostgreSQL verweigert das)
npm run paket     # Windows-Installationsdatei nach dist/ (braucht curl und cabextract)
npm test          # schnelle Tests: Sicherungsdatei, Kopie der Datenbank, Regeln für den Speicherort
```

GitHub baut die Installationsdatei bei jeder Änderung in `desktop/` und prüft sie auf einem Windows-Rechner mit einem
Server und einem Client, samt Sicherung, Einspielen und Umzug der Daten (Actions › «Desktop-Demo»). Die geprüfte Datei liegt beim Lauf unter «Artifacts». Sie ist noch
nicht signiert: Windows fragt beim Installieren nach («Weitere Informationen» › «Trotzdem ausführen»).

## Lokal starten

1. PostgreSQL 16 oder neuer. Rollen und Datenbank anlegen (Passwörter selbst wählen):
   ```sql
   CREATE ROLE crm_owner LOGIN PASSWORD '…';
   CREATE ROLE crm_app LOGIN PASSWORD '…' NOBYPASSRLS;
   CREATE DATABASE crm OWNER crm_owner;
   ```
2. `.env.example` nach `.env` kopieren und Werte eintragen.
3. `npm install`, dann `npm run db:migrate` und `npm run db:seed`.
4. `npm run dev` (API auf 127.0.0.1:3001, Web auf http://localhost:5180).

Testbenutzer (Passwort = `SEED_PASSWORD`): `vha@example.com` (Berater Zürich), `lbr@example.com` (Berater Bern),
`sme@example.com` (Backoffice, alle Filialen), `adm@example.com` (Admin).

## Container (Staging/Produktion)

```sh
docker build -t rapport-crm .
docker run --rm --env-file prod.env rapport-crm migrate   # vor jedem Start einer neuen Version
docker run -d -p 3001:3001 --env-file prod.env rapport-crm  # API + Web-App auf Port 3001
```

`prod.env` braucht `DATABASE_URL`, `DATABASE_URL_OWNER`, `SESSION_SECRET`, `DATA_KEY` (beim Anbieter als Secret, nie im Repo).
Testdaten nur in Staging: `docker run --rm --env-file staging.env -e SEED_ERLAUBT=ja rapport-crm seed`.
Hinter einem Firmen-Proxy: `docker build --secret id=npm_ca,src=ca.crt …`. Plan und Anbieterwahl: `HOSTING.md`.

## Sicherheit

- Mandant und Filiale über Row Level Security (`app.tenant_id`, `app.branch_ids` pro Transaktion)
- Sitzung als httpOnly-Cookie, in der DB nur als SHA-256; Sperre nach 5 Fehlversuchen in 15 Minuten pro Konto und PC,
  höchstens 20 pro Konto von anderen PCs (`api/src/auth/sperre.ts`)
- Erfassungs- und Mutationsdatum mit Visum auf allen Stammdaten

## Prüfen

`npm run typecheck`, `npm test` (braucht laufende Datenbank; setzt die Testdaten neu).
