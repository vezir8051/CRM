// Einrichtungsfenster: Auswahl Server oder Client. Alles Weitere macht das Hauptprogramm (window.rapport).
const $ = (id) => document.getElementById(id);
const meldung = new URLSearchParams(location.search).get('meldung');
if (meldung) { $('meldung').textContent = meldung; $('meldung').hidden = false; }

async function verbinden(adresse, knopf) {
  $('fehler').textContent = '';
  if (knopf) knopf.disabled = true;
  const fehler = await window.rapport.verbinden(adresse).catch(() => 'Verbindung fehlgeschlagen.');
  if (knopf) knopf.disabled = false;
  if (fehler) $('fehler').textContent = fehler;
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
    const t = document.createElement('span'); t.textContent = s.adresse.replace('http://', '');
    k.append(b, t);
    k.addEventListener('click', () => verbinden(s.adresse, k));
    $('liste').append(k);
  }
}

$('server').addEventListener('click', () => { $('server').disabled = true; window.rapport.alsServer(); });
$('client').addEventListener('click', () => { $('start').hidden = true; $('suche').hidden = false; suchen(); });
$('zurueck').addEventListener('click', () => { $('suche').hidden = true; $('start').hidden = false; });
$('nochmal').addEventListener('click', suchen);
$('hand').addEventListener('submit', (e) => { e.preventDefault(); const a = $('adresse').value.trim(); if (a) verbinden(a, e.submitter); });
