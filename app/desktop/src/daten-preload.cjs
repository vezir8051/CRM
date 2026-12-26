// Brücke für das Fenster «Daten und Sicherung»: nur diese Aufrufe, sonst nichts. Muss CommonJS sein (Sandbox).
const { contextBridge, ipcRenderer } = require('electron');

const ruf = (name) => (...werte) => ipcRenderer.invoke(`daten:${name}`, ...werte);
contextBridge.exposeInMainWorld('rapport', {
  stand: ruf('stand'),
  speicherortAendern: ruf('speicherort'),
  zielWaehlen: ruf('ziel'),
  passwortSetzen: ruf('passwort'),
  sichern: ruf('sichern'),
  sicherungWaehlen: ruf('waehlen'),
  einspielen: ruf('einspielen'),
  kopieLoeschen: ruf('kopieLoeschen'),
  beiFortschritt: (melden) => ipcRenderer.on('daten:fortschritt', (_e, text) => melden(String(text))),
});
