// Fenster «Daten und Sicherung»: zeigt den Stand und stösst die Arbeiten an. Die Arbeit selbst macht das Hauptprogramm.
const $ = (id) => document.getElementById(id);
let passwortMin = 12;
let passwortGesetzt = false;
let gewaehlt = false;
let laeuft = false;

function melden(text, art = '') {
  $('meldung').textContent = text;
  $('meldung').className = art;
}
const datum = (iso) => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? '?' : d.toLocaleString('de-CH', { dateStyle: 'medium', timeStyle: 'short' }); };
const name = (pfad) => String(pfad).split(/[\\/]/).pop();

function passwortFeld(offen) {
  $('passwortDa').hidden = offen || !passwortGesetzt;
  $('passwortNeu').hidden = !offen;
  $('passwortLassen').hidden = !passwortGesetzt;
  $('pw1Text').textContent = `Neues Passwort (mindestens ${passwortMin} Zeichen)`;
}

let letzterStand = null; // der letzte gültige Stand: nach einer Ablehnung gelten wieder dessen Sperren der Knöpfe
function zeigen(s) {
  if (!s || !s.datenOrdner) s = letzterStand;
  if (!s) return;
  letzterStand = s;
  passwortMin = s.passwortMin;
  passwortGesetzt = s.passwortGesetzt;
  $('datenOrdner').textContent = s.datenOrdner;
  $('zielOrdner').textContent = s.sicherungOrdner || 'Noch kein Ordner gewählt';
  $('passwortText').textContent = s.passwortSeit ? `Das Passwort ist festgelegt (seit ${datum(s.passwortSeit).split(',')[0]}).` : 'Das Passwort ist festgelegt.';
  passwortFeld(!passwortGesetzt);
  $('letzte').textContent = s.letzte ? `${datum(s.letzte.am)} (${name(s.letzte.datei)})` : 'noch keine';
  $('sichern').disabled = !s.sicherungOrdner || !s.passwortGesetzt;
  $('kopie').hidden = !s.kopie;
  if (s.kopie) { $('kopieOrdner').textContent = s.kopie.ordner; $('kopieAm').textContent = s.kopie.am ? datum(s.kopie.am) : 'älter'; }
}

/** Eine Arbeit ausführen: Knöpfe sperren, Ergebnis zeigen, Stand neu laden */
async function arbeit(aufruf, text) {
  if (laeuft) return null;
  laeuft = true;
  for (const k of document.querySelectorAll('button, input')) k.disabled = true;
  melden(text);
  const ergebnis = await aufruf().catch((e) => ({ ok: false, meldung: `Das hat nicht geklappt: ${e.message}` }));
  for (const k of document.querySelectorAll('button, input')) k.disabled = false;
  laeuft = false;
  zeigen(ergebnis?.stand ?? await window.rapport.stand().catch(() => null));
  melden(ergebnis?.meldung ?? '', ergebnis?.ok ? 'gut' : 'schlecht');
  return ergebnis;
}

window.rapport.beiFortschritt((text) => { if (laeuft) melden(text); });
$('speicherort').addEventListener('click', () => arbeit(() => window.rapport.speicherortAendern(), ''));
$('ziel').addEventListener('click', () => arbeit(() => window.rapport.zielWaehlen(), ''));
$('passwortAendern').addEventListener('click', () => { passwortFeld(true); $('pw1').focus(); });
$('passwortLassen').addEventListener('click', () => { $('pw1').value = ''; $('pw2').value = ''; passwortFeld(false); melden(''); });
$('passwortNeu').addEventListener('submit', (e) => {
  e.preventDefault();
  const pw = $('pw1').value;
  if ([...pw.normalize('NFC')].length < passwortMin) return melden(`Das Passwort braucht mindestens ${passwortMin} Zeichen.`, 'schlecht');
  if (pw !== $('pw2').value) return melden('Die beiden Passwörter sind nicht gleich.', 'schlecht');
  $('pw1').value = '';
  $('pw2').value = '';
  return arbeit(() => window.rapport.passwortSetzen(pw), '');
});
$('sichern').addEventListener('click', () => arbeit(() => window.rapport.sichern(), 'Die Sicherung wird erstellt …'));
$('waehlen').addEventListener('click', async () => {
  const wahl = await arbeit(() => window.rapport.sicherungWaehlen(), '');
  if (!wahl?.ok) { gewaehlt = false; $('einspielForm').hidden = true; return; }
  if (!wahl.gewaehlt) return; // abgebrochen: Die frühere Wahl bleibt
  gewaehlt = true;
  $('einspielForm').hidden = false;
  $('gewaehlt').textContent = wahl.beschreibung;
  $('pwE').value = '';
  $('pwE').focus();
});
$('einspielForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const pw = $('pwE').value;
  if (!gewaehlt) return;
  if (!pw) { melden('Bitte das Passwort der Sicherung eingeben.', 'schlecht'); $('pwE').focus(); return; }
  $('pwE').value = '';
  const ergebnis = await arbeit(() => window.rapport.einspielen(pw), 'Das Passwort wird geprüft …');
  if (ergebnis?.ok && ergebnis.meldung) { gewaehlt = false; $('einspielForm').hidden = true; } else $('pwE').focus();
});
$('kopieLoeschen').addEventListener('click', () => arbeit(() => window.rapport.kopieLoeschen(), ''));

// Kommt statt des Stands eine Meldung (zum Beispiel: nicht mehr als Administration angemeldet), diese zeigen
window.rapport.stand().then((s) => { zeigen(s); if (s && !s.ok) melden(s.meldung, 'schlecht'); });
