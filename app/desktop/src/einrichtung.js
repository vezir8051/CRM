// Einrichtungsfenster: Auswahl Server oder Client. Alles Weitere macht das Hauptprogramm (window.rapport).
const $ = (id) => document.getElementById(id);
const meldung = new URLSearchParams(location.search).get('meldung');
if (meldung) { $('meldung').textContent = meldung; $('meldung').hidden = false; }

async function verbinden(adresse, knopf) {
  for (const feld of document.querySelectorAll('.fehler')) feld.textContent = '';
  if (knopf) knopf.disabled = true;
  const fehler = await window.rapport.verbinden(adresse).catch(() => 'Verbindung fehlgeschlagen.');
  if (knopf) knopf.disabled = false;
  if (fehler) for (const feld of document.querySelectorAll('.fehler')) feld.textContent = fehler;
}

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
