// Startet den Programm-Server. Ist das Hauptprogramm weg (auch nach einem Absturz), beendet er sich selbst:
// sonst bliebe er liegen und würde den Port für den nächsten Start besetzen.
process.on('disconnect', () => process.exit(0));
await import('./api/src/server.mjs');
// Erst jetzt hält der Server seinen Port: Das Hauptprogramm wartet auf diese Meldung
process.send?.('bereit');
