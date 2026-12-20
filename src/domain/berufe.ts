/* Häufige Berufe in Vermittlung und Personalverleih (Schweiz).
   Freie Eingabe bleibt möglich. Die Branchenzuordnung für die
   GAV-Hinweise macht gavForBeruf() über Stichwörter. */

export const BERUFE = [
  // Bau
  'Maurer/in EFZ', 'Baupraktiker/in EBA', 'Bauarbeiter/in', 'Polier/in', 'Vorarbeiter/in Bau', 'Strassenbauer/in EFZ',
  'Grundbauer/in EFZ', 'Baumaschinenführer/in', 'Kranführer/in', 'Bauhilfsarbeiter/in', 'Gleisbauer/in',
  // Gebäudehülle, Ausbau
  'Dachdecker/in EFZ', 'Fassadenbauer/in EFZ', 'Abdichter/in EFZ', 'Gerüstbauer/in EFZ', 'Maler/in EFZ',
  'Gipser/in-Trockenbauer/in EFZ', 'Plattenleger/in EFZ', 'Zimmermann/Zimmerin EFZ', 'Schreiner/in EFZ',
  'Schreinerpraktiker/in EBA', 'Möbelmonteur/in',
  // Gebäudetechnik, Elektro, Metall
  'Elektroinstallateur/in EFZ', 'Montage-Elektriker/in EFZ', 'Elektroplaner/in EFZ', 'Telematiker/in EFZ',
  'Sanitärinstallateur/in EFZ', 'Heizungsinstallateur/in EFZ', 'Lüftungsanlagenbauer/in EFZ', 'Spengler/in EFZ',
  'Haustechnikpraktiker/in EBA', 'Servicetechniker/in Heizung', 'Metallbauer/in EFZ', 'Metallbaupraktiker/in EBA',
  'Schlosser/in', 'Stahlbauer/in',
  // Industrie, Technik
  'Polymechaniker/in EFZ', 'Produktionsmechaniker/in EFZ', 'Automatiker/in EFZ', 'Konstrukteur/in EFZ',
  'Anlagen- und Apparatebauer/in EFZ', 'Schweisser/in', 'CNC-Fräser/in', 'CNC-Dreher/in', 'Mechatroniker/in',
  'Elektroniker/in EFZ', 'Servicetechniker/in', 'Produktionsmitarbeiter/in', 'Montagemitarbeiter/in',
  'Maschinenführer/in', 'Betriebsunterhalt', 'Hauswart/in',
  // Logistik, Transport
  'Logistiker/in EFZ', 'Lagermitarbeiter/in', 'Staplerfahrer/in', 'Chauffeur/in Kat. B', 'Chauffeur/in Kat. C/CE',
  'Kurier/in', 'Disponent/in',
  // Gastro, Hotellerie, Reinigung, Sicherheit
  'Koch/Köchin EFZ', 'Küchenangestellte/r EBA', 'Küchenhilfe', 'Servicefachangestellte/r', 'Restaurationsfachfrau/-mann EFZ',
  'Hotelfachfrau/-mann EFZ', 'Barmitarbeiter/in', 'Reinigungsfachfrau/-mann EFZ', 'Reinigungsmitarbeiter/in',
  'Unterhaltsreiniger/in', 'Sicherheitsfachfrau/-mann', 'Sicherheitsangestellte/r',
  // Gesundheit
  'Pflegefachfrau/-mann HF', 'Fachfrau/Fachmann Gesundheit EFZ', 'Pflegehelfer/in SRK', 'Medizinische/r Praxisassistent/in',
  'Fachfrau/Fachmann Betreuung EFZ',
  // Büro, Verwaltung, Verkauf
  'Kauffrau/Kaufmann EFZ', 'Sachbearbeiter/in', 'Sachbearbeiter/in Treuhand', 'Buchhalter/in', 'Lohnbuchhalter/in',
  'HR-Fachfrau/-mann', 'Assistent/in', 'Empfang/Telefonzentrale', 'Detailhandelsfachfrau/-mann EFZ', 'Verkaufsberater/in',
  'Verkaufsleiter/in', 'Kundendienst', 'Marketing Manager/in',
  // ICT
  'Informatiker/in EFZ', 'ICT-Supporter/in', 'Softwareentwickler/in', 'Systemadministrator/in', 'Data Analyst/in',
  // Kader, Planung
  'Projektleiter/in Hochbau', 'Bauleiter/in', 'Zeichner/in EFZ Architektur', 'Gebäudetechnikplaner/in EFZ',
] as const;
