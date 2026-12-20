import { broadcastResponseToMainFrame } from '@azure/msal-browser/redirect-bridge';

broadcastResponseToMainFrame().catch(() => {
  document.body.textContent = 'Anmeldung konnte nicht abgeschlossen werden. Dieses Fenster kann geschlossen werden.';
});
