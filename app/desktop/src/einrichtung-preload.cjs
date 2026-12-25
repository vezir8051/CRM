// Brücke für das Einrichtungsfenster: nur diese drei Aufrufe, sonst nichts. Muss CommonJS sein (Sandbox).
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('rapport', {
  alsServer: () => ipcRenderer.invoke('einrichtung:server'),
  suchen: () => ipcRenderer.invoke('einrichtung:suchen'),
  verbinden: (adresse) => ipcRenderer.invoke('einrichtung:verbinden', adresse),
});
