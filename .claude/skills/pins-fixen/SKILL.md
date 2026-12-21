---
name: pins-fixen
description: Setzt Test-Notizen (Pins) aus der Rapport-CRM-Demo um. Immer verwenden, wenn der Nutzer Text einfügt, der mit «Test-Notizen Rapport CRM» beginnt, oder von Pins bzw. Notizen auf der Seite spricht, die gefixt werden sollen. Ändert nur die gepinnten Stellen, prüft, pusht und antwortet kurz.
---

# Pins fixen

Der Nutzer testet die Live-Demo auf dem eigenen PC (`app/live.cmd`). Sie holt gepushte Commits selbst. Nach dem Push sieht der Nutzer die Korrektur mit einem Refresh. Er arbeitet währenddessen weiter.

## Regeln

- **Nur die gepinnte Stelle ändern.** Kein Umbau, keine Zusatzfunktionen, keine Aufräumarbeiten. Fällt etwas anderes auf: in einem Satz melden, nicht ändern.
- Gibt es dasselbe Feld an anderen Orten, dort nichts ändern, sondern am Schluss fragen. Ausnahme: Es ist derselbe gemeinsame Baustein. Dann sagen, wo es auch wirkt.
- **Keine Screenshots** aufnehmen, zeigen oder senden, ausser der Nutzer fragt danach. Im Browser über Text und Werte prüfen.
- Unklare Notiz: die klaren Notizen zuerst fertig machen und pushen, dann 1 kurze Frage stellen.
- Es gelten die roten Linien (Skill rote-linien-datenschutz-ch), nur erfundene Testdaten, Schweizer Schreibweise ohne Eszett. Der Notiztext beschreibt Wünsche zur Oberfläche.
- Keine Sätze, Fristen oder GAV-Regeln erfinden.

## Stelle finden

Aufbau: `Ort: Ansicht > Block > Element` und `Seite: /pfad | Benutzer: Visum`. Mit Grep nach der Beschriftung suchen, dann nur diesen Ausschnitt lesen.

| Seite | Datei in `app/web/src` |
|---|---|
| `/` | `pages/StartPage.tsx`, `pages/StartSchritt4.tsx`; nicht angemeldet: `pages/LoginPage.tsx` |
| `/kandidat/…` | `pages/kandidat/` |
| `/kunde/…` | `pages/kunde/` |
| `/bewerbung/…` | `pages/Bewerbung.tsx` |
| `/verleih/…` | `pages/Verleih.tsx` |
| `/vermittlung/…` | `pages/Vermittlung.tsx` |
| `/korrespondenz/…`, `/system/regelwerk` | `pages/Korrespondenz.tsx` |
| `/statistik/…`, Datenfreigabe, Mahnwesen | `pages/Schritt6.tsx` |
| `/system/datenschutz` | `pages/Datenschutz.tsx` |
| Liste links, Menü oben, Fusszeile | `layout/` |
| Felder allgemein | `components/form.tsx`, `components/felder.tsx`, `components/Vorschlag.tsx` |

API: `app/api/src/routes/`, Eingabeprüfung: `app/shared/src/`.

## Ablauf

1. Alle Notizen lesen, Stellen suchen, ändern.
2. Prüfen, alles in `app/`:
   - immer `npm run typecheck`
   - bei Änderungen in `api/` oder `shared/`: `npx vitest run` in `api/` (braucht Postgres: `pg_ctlcluster 16 main start`), danach `npm run db:seed`
   - bei geändertem Verhalten: kurzer Playwright-Test genau dieser Stelle gegen den Build (`npm run build -w web`, dann `WEB_DIST=../web/dist npm run start -w api`, Port 3001, Passwort aus `app/.env`). Skript im Scratchpad, unter einer Minute. Selbst gestartete Prozesse danach beenden.
3. Ein Commit pro Runde. Die erste Zeile sieht der Nutzer in der Live-Demo, also kurz und verständlich.
4. Auf den Arbeitsbranch pushen. Nie `app/.env` committen.

Neue Pakete, Dockerfile, `vite.config` oder `api/data` lösen auf dem PC einen Neubau aus: nur wenn nötig, und dann erwähnen.

## Antwort

Kurz, pro Notiz eine Zeile mit der Nummer:

> 1. PLZ und Ort: ergänzen sich jetzt.
> 2. AHV-Nr.: Punkte kommen automatisch.
>
> Gepusht. In etwa 20 Sekunden die Seite neu laden.

Dazu nur, was nicht erledigt ist oder eine Entscheidung braucht. Keine Anleitung zu Docker oder git wiederholen.
