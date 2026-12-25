// Baut die Windows-Installationsdatei nach dist/. Vorher: node bauen.mjs --win
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
// Auf Linux und macOS würde electron-builder für das Deinstallationsprogramm Wine starten. Stattdessen den
// eingebauten Weg ohne Wine nehmen (liest das Deinstallationsprogramm direkt aus der Datei).
if (process.platform !== 'win32') require('app-builder-lib/out/util/macosVersion').isMacOsCatalina = () => true;
const { Arch, Platform, build } = require('electron-builder');

const dateien = await build({ targets: Platform.WINDOWS.createTarget('nsis', Arch.x64) });
console.log(dateien.join('\n'));
