// Fenster «Verbundene PCs»: Liste zeigen, Code für einen neuen PC holen, PC entfernen. Die Arbeit macht das Hauptprogramm.
const $ = (id) => document.getElementById(id);
let pcs = [];
let sort = { feld: 'name', ab: false };
let seite = 0;
let codeOffen = false;
let laeuft = false;

function melden(text, art = '') {
  $('meldung').textContent = text;
  $('meldung').className = art;
}
const datum = (iso) => { const d = new Date(iso); return !iso || Number.isNaN(d.getTime()) ? '' : d.toLocaleString('de-CH', { dateStyle: 'medium', timeStyle: 'short' }); };
const uhrzeit = (ms) => new Date(ms).toLocaleTimeString('de-CH', { hour: '2-digit', minute: '2-digit' });

function liste() {
  const f = $('filter').value.trim().toLowerCase();
  const gefiltert = pcs.filter((p) => !f || [p.name, p.visum, datum(p.am)].some((t) => String(t).toLowerCase().includes(f)));
  gefiltert.sort((a, b) => { const c = String(a[sort.feld] ?? '').localeCompare(String(b[sort.feld] ?? ''), 'de-CH', { numeric: true }); return sort.ab ? -c : c; });
  const groesse = Number($('groesse').value);
  const maxSeite = Math.max(0, Math.ceil(gefiltert.length / groesse) - 1);
  seite = Math.min(seite, maxSeite);
  const sichtbar = gefiltert.slice(seite * groesse, (seite + 1) * groesse);
  $('bereich').textContent = gefiltert.length ? `${seite * groesse + 1} - ${seite * groesse + sichtbar.length} von ${gefiltert.length}` : '0 von 0';
  $('zurueck').disabled = seite === 0;
  $('vor').disabled = seite >= maxSeite;
  $('leer').hidden = pcs.length > 0;
  $('liste').replaceChildren(...sichtbar.map((p) => {
    const tr = document.createElement('tr');
    for (const text of [p.name, datum(p.am), p.visum]) { const td = document.createElement('td'); td.textContent = text; tr.append(td); }
    const td = document.createElement('td');
    td.className = 'rechts';
    const k = document.createElement('button');
    k.type = 'button'; k.className = 'knopf leise klein'; k.textContent = 'Entfernen'; k.dataset.pc = p.id;
    k.setAttribute('aria-label', `${p.name} entfernen`);
    k.addEventListener('click', () => arbeit(() => window.rapport.entfernen(p.id)));
    td.append(k);
    tr.append(td);
    return tr;
  }));
}

function zeigen(s) {
  // Nicht mehr als Administration angemeldet: Der Code gilt nicht mehr und verschwindet, die stille Abfrage hört auf
  if (s?.gesperrt) { codeOffen = false; $('mitCode').hidden = true; $('ohneCode').hidden = false; $('code').textContent = ''; }
  if (!s || !s.ok) return;
  pcs = s.pcs;
  codeOffen = !!s.code;
  $('ohneCode').hidden = codeOffen;
  $('mitCode').hidden = !codeOffen;
  if (s.code) { $('code').textContent = s.code.text; $('bis').textContent = `Gültig bis ${uhrzeit(s.code.bis)} Uhr, für einen PC.`; }
  if (s.meldung) melden(s.meldung, s.meldungGut ? 'gut' : 'schlecht');
  liste();
}

/** Einen Aufruf ausführen: Knöpfe sperren, Ergebnis zeigen */
async function arbeit(aufruf) {
  if (laeuft) return;
  laeuft = true;
  for (const k of document.querySelectorAll('button')) k.disabled = true;
  const ergebnis = await aufruf().catch((e) => ({ ok: false, meldung: `Das hat nicht geklappt: ${e.message}` }));
  for (const k of document.querySelectorAll('button')) k.disabled = false;
  laeuft = false;
  if (ergebnis?.stand) zeigen(ergebnis.stand); else { zeigen(ergebnis); liste(); }
  melden(ergebnis?.meldung ?? '', ergebnis?.ok ? 'gut' : 'schlecht');
}

$('neu').addEventListener('click', () => arbeit(() => window.rapport.code()));
$('verwerfen').addEventListener('click', () => arbeit(() => window.rapport.verwerfen()));
$('filter').addEventListener('input', () => { seite = 0; liste(); });
$('groesse').addEventListener('change', () => { seite = 0; liste(); });
$('zurueck').addEventListener('click', () => { seite -= 1; liste(); });
$('vor').addEventListener('click', () => { seite += 1; liste(); });
for (const k of document.querySelectorAll('[data-sort]')) k.addEventListener('click', () => { sort = { feld: k.dataset.sort, ab: sort.feld === k.dataset.sort ? !sort.ab : false }; liste(); });

let stoerung = false; // die letzte stille Abfrage ging nicht: Ihre Meldung verschwindet wieder, sobald es klappt
const laden = () => window.rapport.stand().then((s) => {
  zeigen(s);
  if (s && !s.ok) { melden(s.meldung, 'schlecht'); stoerung = true; } else if (s && stoerung) { stoerung = false; if (!s.meldung) melden(''); }
}, () => {});
laden();
// Solange ein Code offen ist: nachsehen, ob der neue PC verbunden ist oder der Code abgelaufen ist
setInterval(() => { if (codeOffen && !laeuft) laden(); }, 3000);
