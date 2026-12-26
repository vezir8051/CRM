// Einrichtungsfenster: Auswahl Server oder Client. Alles Weitere macht das Hauptprogramm (window.rapport).
const $ = (id) => document.getElementById(id);
const meldung = new URLSearchParams(location.search).get('meldung');
if (meldung) { $('meldung').textContent = meldung; $('meldung').hidden = false; }

let codeAdresse = ''; // der Server, für den gerade der Code gefragt ist

/** Server gewählt: Ist dieser PC dort schon verbunden, geht es ohne Code weiter (das Hauptprogramm schliesst das Fenster).
 *  Sonst fragt der Abschnitt «code» einmal nach dem Code vom Server-PC. */
async function verbinden(adresse, knopf) {
  for (const feld of document.querySelectorAll('.fehler')) feld.textContent = '';
  if (knopf) knopf.disabled = true;
  const antwort = await window.rapport.verbinden(adresse).catch(() => 'Verbindung fehlgeschlagen.');
  if (knopf) knopf.disabled = false;
  if (antwort && typeof antwort === 'object' && antwort.schritt === 'code') {
    codeAdresse = antwort.adresse;
    $('codeTitel').textContent = `Mit dem Server «${antwort.name}» verbinden`;
    for (const id of ['start', 'suche', 'doppelt']) $(id).hidden = true;
    $('code').hidden = false;
    $('codeFeld').value = '';
    $('codeFeld').focus();
    return;
  }
  if (antwort) for (const feld of document.querySelectorAll('.fehler')) feld.textContent = String(antwort);
}

$('codeForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  $('codeFehler').textContent = '';
  $('codeKnopf').disabled = true;
  $('codeKnopf').textContent = 'Wird verbunden …';
  const fehler = await window.rapport.koppeln(codeAdresse, $('codeFeld').value).catch(() => 'Das hat nicht geklappt. Bitte nochmals versuchen.');
  if (!fehler) return; // das Hauptprogramm schliesst dieses Fenster und startet das CRM
  $('codeFehler').textContent = fehler;
  $('codeKnopf').disabled = false;
  $('codeKnopf').textContent = 'Verbinden';
  $('codeFeld').focus();
});
$('codeZurueck').addEventListener('click', () => { $('code').hidden = true; $('suche').hidden = false; suchen(); });

async function suchen() {
  $('stand').textContent = 'Server wird im Büronetz gesucht …';
  $('liste').replaceChildren();
  $('nochmal').disabled = true;
  const gefunden = await window.rapport.suchen().catch(() => []);
  $('nochmal').disabled = false;
  $('stand').textContent = gefunden.length ? 'Gefunden. Bitte den Server anklicken:' : 'Kein Server gefunden. Läuft Rapport CRM auf dem Server-PC?';
  for (const s of gefunden) {
    const k = document.createElement('button');
    k.type = 'button'; k.className = 'wahl'; k.dataset.server = s.id;
    const b = document.createElement('b'); b.textContent = s.name;
    const t = document.createElement('span');
    // Zwei Geräte melden sich als derselbe Server: nicht raten, die Adresse soll vom Server-PC kommen
    t.textContent = s.mehrdeutig
      ? 'Zwei Geräte melden sich als dieser Server. Adresse am Server-PC nachsehen (Hilfe › Adresse für andere PCs) und unten eintippen.'
      : s.adresse.replace('http://', '');
    k.disabled = !!s.mehrdeutig;
    k.append(b, t);
    k.addEventListener('click', () => verbinden(s.adresse, k));
    $('liste').append(k);
  }
}

// «Server»: Zuerst prüft das Programm, ob im Büronetz schon ein Server läuft. Wenn ja, nachfragen.
$('server').addEventListener('click', async () => {
  $('server').disabled = true;
  $('client').disabled = true;
  $('pruefung').textContent = 'Es wird geprüft, ob im Büronetz schon ein Server läuft …';
  const schonDa = await window.rapport.alsServer(false).catch(() => []);
  $('pruefung').textContent = '';
  if (!schonDa.length) return; // das Hauptprogramm macht weiter und schliesst dieses Fenster
  $('start').hidden = true;
  $('doppelt').hidden = false;
  $('doppeltText').textContent = `Im Büronetz läuft schon ein Server («${schonDa[0].name}»). Nur ein PC im Büro ist der Server.`;
});
// Kein direktes Verbinden von hier: Die Liste zeigt Name und Adresse, dort wird gewählt
$('doppeltZeigen').addEventListener('click', () => { $('doppelt').hidden = true; $('suche').hidden = false; suchen(); });
$('trotzdem').addEventListener('click', () => { $('trotzdem').disabled = true; window.rapport.alsServer(true); });
$('doppeltZurueck').addEventListener('click', () => { $('doppelt').hidden = true; $('start').hidden = false; $('server').disabled = false; $('client').disabled = false; });
$('client').addEventListener('click', () => { $('start').hidden = true; $('suche').hidden = false; suchen(); });
$('zurueck').addEventListener('click', () => { $('suche').hidden = true; $('start').hidden = false; });
$('nochmal').addEventListener('click', suchen);
$('hand').addEventListener('submit', (e) => { e.preventDefault(); const a = $('adresse').value.trim(); if (a) verbinden(a, e.submitter); });

// Der Server ist schon bekannt (Update von einer älteren Version oder «Neu verbinden»): gleich dorthin
const vorgabe = new URLSearchParams(location.search).get('adresse');
if (vorgabe) {
  $('start').hidden = true;
  $('suche').hidden = false;
  $('stand').textContent = 'Der bisherige Server wird geprüft …';
  $('adresse').value = vorgabe.replace('http://', '');
  verbinden(vorgabe, null).then(() => { if ($('code').hidden) suchen(); });
}
