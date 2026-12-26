// Brücke für das Fenster «Firma und eigenes Konto»: nur dieser eine Aufruf. Muss CommonJS sein (Sandbox).
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('rapport', {
  /** Antwort: '' = angelegt (das Fenster schliesst sich), sonst der Text, was nicht stimmt */
  anlegen: (daten) => ipcRenderer.invoke('konto:anlegen', daten),
});
