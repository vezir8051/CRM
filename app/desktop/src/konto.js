// Fenster «Firma und eigenes Konto»: erste Einrichtung auf der leeren Datenbank. Anlegen macht das Hauptprogramm.
const $ = (id) => document.getElementById(id);
const PASSWORT_MIN = 12;

// Vorschlag fürs Kürzel: «Vera Hartmann» wird VHA. Wer es selbst ändert, behält seine Eingabe.
let kuerzelVonHand = false;
function kuerzelAus(name) {
  const w = name.trim().split(/\s+/).filter(Boolean);
  const roh = w.length > 1 ? w[0].slice(0, 1) + w[w.length - 1].slice(0, 2) : (w[0] ?? '').slice(0, 3);
  return roh.toUpperCase().replace(/[^A-ZÄÖÜ0-9]/g, '');
}
$('name').addEventListener('input', () => { if (!kuerzelVonHand) $('visum').value = kuerzelAus($('name').value); });
$('visum').addEventListener('input', () => { kuerzelVonHand = true; $('visum').value = $('visum').value.toUpperCase(); });

function pruefen() {
  if ($('firma').value.trim().length < 2) return 'Bitte den Namen der Firma eingeben.';
  if ($('filiale').value.trim().length < 2) return 'Bitte den Namen der Filiale eingeben.';
  if ($('name').value.trim().length < 2) return 'Bitte Vorname und Name eingeben.';
  if (!/^[A-Za-zÄÖÜäöü0-9]{2,5}$/.test($('visum').value.trim())) return 'Das Kürzel hat 2 bis 5 Buchstaben oder Ziffern.';
  if (!/^\S+@\S+\.\S+$/.test($('email').value.trim())) return 'Bitte eine gültige E-Mail eingeben.';
  if ($('passwort').value.length < PASSWORT_MIN) return `Das Passwort braucht mindestens ${PASSWORT_MIN} Zeichen.`;
  if ($('passwort').value !== $('nochmal').value) return 'Die beiden Passwörter sind nicht gleich.';
  return '';
}

$('form').addEventListener('submit', async (e) => {
  e.preventDefault();
  let fehler = pruefen();
  $('fehler').textContent = fehler;
  if (fehler) return;
  $('anlegen').disabled = true;
  $('anlegen').textContent = 'Wird angelegt …';
  fehler = await window.rapport.anlegen({
    firma: $('firma').value, filiale: $('filiale').value, name: $('name').value, visum: $('visum').value, email: $('email').value, passwort: $('passwort').value,
  }).catch(() => 'Das hat nicht geklappt. Bitte nochmals versuchen.');
  if (!fehler) return; // das Hauptprogramm schliesst dieses Fenster und startet das CRM
  $('fehler').textContent = fehler;
  $('anlegen').disabled = false;
  $('anlegen').textContent = 'Anlegen und starten';
});

$('zurueck').addEventListener('click', () => { window.rapport.zurueck(); });
