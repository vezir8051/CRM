// Brücke für das Fenster «Verbundene PCs»: nur diese Aufrufe, sonst nichts. Muss CommonJS sein (Sandbox).
const { contextBridge, ipcRenderer } = require('electron');

const ruf = (name) => (...werte) => ipcRenderer.invoke(`pcs:${name}`, ...werte);
contextBridge.exposeInMainWorld('rapport', {
  stand: ruf('stand'),
  code: ruf('code'),
  verwerfen: ruf('verwerfen'),
  entfernen: ruf('entfernen'),
});
