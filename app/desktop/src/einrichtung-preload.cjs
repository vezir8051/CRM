// Brücke für das Einrichtungsfenster: nur diese vier Aufrufe, sonst nichts. Muss CommonJS sein (Sandbox).
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('rapport', {
  alsServer: (trotzdem) => ipcRenderer.invoke('einrichtung:server', trotzdem === true),
  suchen: () => ipcRenderer.invoke('einrichtung:suchen'),
  verbinden: (adresse) => ipcRenderer.invoke('einrichtung:verbinden', adresse),
  /** Einmalige Kopplung mit dem Code vom Server-PC */
  koppeln: (adresse, code) => ipcRenderer.invoke('einrichtung:koppeln', adresse, code),
});
