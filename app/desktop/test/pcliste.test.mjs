// Schnelle Tests: Liste der verbundenen PCs und die Regel beim Einspielen
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MAX_PCS, geheimGut, pcsAus, pcsNachEinspielen } from '../src/pcliste.js';

const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const G1 = Buffer.alloc(32, 1).toString('base64');
const G2 = Buffer.alloc(32, 2).toString('base64');

test('Liste aufräumen: nur gültige Einträge, keine Doppelten, höchstens 50', () => {
  const roh = [{ id: id(1), name: ' BUERO-1\u0007(anna) ', am: '2026-12-26T10:00:00.000Z', visum: 'R-CH!' }, { id: id(1), name: 'doppelt' }, { id: 'keine-nummer' }, null, 'text', { id: id(2) }];
  assert.deepEqual(pcsAus(roh), [{ id: id(1), name: 'BUERO-1 (anna)', am: '2026-12-26T10:00:00.000Z', visum: 'RCH' }, { id: id(2), name: 'PC', am: null, visum: '' }]);
  assert.deepEqual(pcsAus(undefined), []);
  assert.deepEqual(pcsAus('kaputt'), []);
  assert.equal(pcsAus(Array.from({ length: 80 }, (_, i) => ({ id: id(i) }))).length, MAX_PCS);
  assert.equal(pcsAus([{ id: id(3), name: 'x'.repeat(200) }])[0].name.length, 60);
});

test('Geheimnis: 32 Bytes als Base64', () => {
  assert.equal(geheimGut(G1), true);
  for (const x of ['', 'abc', undefined, null, 42, Buffer.alloc(16).toString('base64'), `${G1}x`]) assert.equal(geheimGut(x), false);
});

test('Einspielen am gleichen Server: Die heutige Liste bleibt, ein entfernter PC kommt nicht zurück', () => {
  const r = pcsNachEinspielen({ aktuell: { pcGeheim: G1, pcs: [{ id: id(1) }] }, sicherung: { pcGeheim: G1, pcs: [{ id: id(1) }, { id: id(2) }] }, ersetzt: false, eigeneKennung: true });
  assert.equal(r.pcGeheim, G1);
  assert.deepEqual(r.pcs.map((p) => p.id), [id(1)]);
  assert.equal(r.ausSicherung, false);
});

test('«Dieser PC ersetzt den Server»: Geheimnis und Liste kommen aus der Sicherung', () => {
  const r = pcsNachEinspielen({ aktuell: { pcGeheim: G1, pcs: [{ id: id(9) }] }, sicherung: { pcGeheim: G2, pcs: [{ id: id(1) }, { id: id(2) }] }, ersetzt: true, eigeneKennung: false });
  assert.equal(r.pcGeheim, G2);
  assert.deepEqual(r.pcs.map((p) => p.id), [id(1), id(2)]);
  assert.equal(r.ausSicherung, true);
});

test('Eigene Sicherung nach Verlust der Schlüssel (hier ist kein PC verbunden): aus der Sicherung', () => {
  const r = pcsNachEinspielen({ aktuell: { pcGeheim: G1, pcs: [] }, sicherung: { pcGeheim: G2, pcs: [{ id: id(1) }] }, ersetzt: false, eigeneKennung: true });
  assert.equal(r.pcGeheim, G2);
  assert.equal(r.ausSicherung, true);
});

test('Alle PCs entfernt (gleiches Geheimnis), dann eine ältere eigene Sicherung: Die Liste bleibt leer', () => {
  const r = pcsNachEinspielen({ aktuell: { pcGeheim: G1, pcs: [] }, sicherung: { pcGeheim: G1, pcs: [{ id: id(1) }] }, ersetzt: false, eigeneKennung: true });
  assert.deepEqual(r.pcs, []);
  assert.equal(r.pcGeheim, G1);
  assert.equal(r.ausSicherung, false);
});

test('Fremde Sicherung ohne Haken (Probe an einem anderen PC): Die eigene Liste bleibt', () => {
  const r = pcsNachEinspielen({ aktuell: { pcGeheim: G1, pcs: [] }, sicherung: { pcGeheim: G2, pcs: [{ id: id(1) }] }, ersetzt: false, eigeneKennung: false });
  assert.equal(r.pcGeheim, G1);
  assert.deepEqual(r.pcs, []);
});

test('Sicherung von Version 0.5 (ohne Liste) oder mit kaputtem Geheimnis: Die heutige Liste bleibt, auch mit Haken', () => {
  for (const sicherung of [{}, undefined, { pcGeheim: 'kaputt', pcs: [{ id: id(1) }] }]) {
    const r = pcsNachEinspielen({ aktuell: { pcGeheim: G1, pcs: [{ id: id(5) }] }, sicherung, ersetzt: true, eigeneKennung: false });
    assert.equal(r.pcGeheim, G1);
    assert.deepEqual(r.pcs.map((p) => p.id), [id(5)]);
  }
});

// Der Client speichert seinen Schlüssel für immer, der Server rechnet ihn bei jedem Aufbau neu: Ändert sich die Ableitung,
// erkennt der Server nach einem Update keinen PC mehr. Darum feste Prüfwerte (Eingaben sind keine Geheimnisse).
test('Schlüssel-Ableitung hat feste Prüfwerte (PC-Schlüssel und Code-Schlüssel)', { skip: !process.features.typescript && 'dieses Node liest keine .ts-Dateien' }, async () => {
  const { pcSchluessel, codeSchluessel } = await import('../../api/src/netz/kopplung.ts');
  assert.equal(pcSchluessel(Buffer.alloc(32, 7), '00000000-0000-4000-8000-000000000001').toString('hex'), '996a09446427a963b7d6f0067cb44b7054d4031a4cecdcc5b0fcb00bf1d429c8');
  assert.equal((await codeSchluessel('0123456789')).toString('hex'), '88b50e7418590c930f17a7ea1b88afe571620737c863d5450658d4733d0ad7ec');
});
