// Stellt den Ordner out/ zusammen: Web-App, API (gebündelt), Datenbank-Programme, Hauptprogramm.
// Aufruf: node bauen.mjs          (für diesen Computer, zum Ausprobieren)
//         node bauen.mjs --win    (für das Windows-Paket)
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readdirSync, renameSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const hier = dirname(fileURLToPath(import.meta.url));
const app = join(hier, '..');
const out = join(hier, 'out');
const ziel = process.argv.includes('--win') ? 'windows-x64' : `${process.platform === 'win32' ? 'windows' : process.platform}-${process.arch}`;
const PG_VERSION = '16.16.0-beta.19'; // PostgreSQL 16, wie auf dem Server
const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });

// 1. Web-App (Demo: mit Test-Notizen)
execFileSync(npm, ['exec', '-w', 'web', '--', 'vite', 'build', '--outDir', join(out, 'web'), '--emptyOutDir'], {
  cwd: app, stdio: 'inherit', shell: process.platform === 'win32', env: { ...process.env, VITE_NOTIZEN: '1' },
});

// 2. API: Server, Migration und erste Einrichtung je als eine Datei. Die Ordner bleiben wie im Quellcode,
//    damit die Pfade zu drizzle/, data/ und gavWerte.json stimmen.
const gebuendelt = {
  bundle: true, platform: 'node', format: 'esm', target: 'node22', logLevel: 'warning',
  outExtension: { '.js': '.mjs' }, external: ['pg-native', 'electron'],
  banner: { js: "import { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url);" },
};
await build({
  ...gebuendelt, absWorkingDir: app,
  entryPoints: ['api/src/server.ts', 'api/src/db/migrate.ts', 'api/src/db/einrichten.ts'],
  outbase: 'api/src', outdir: join(out, 'api/src'),
});
cpSync(join(app, 'api/drizzle'), join(out, 'api/drizzle'), { recursive: true });
cpSync(join(app, 'api/data'), join(out, 'api/data'), { recursive: true });
for (const ordner of ['api/src', 'api/src/db']) cpSync(join(app, 'api/src/db/gavWerte.json'), join(out, ordner, 'gavWerte.json'));

// 3. Hauptprogramm und Symbol
await build({ ...gebuendelt, absWorkingDir: hier, entryPoints: ['src/main.js'], outfile: join(out, 'main.mjs') });
cpSync(join(app, 'web/public/icon-512.png'), join(out, 'icon.png'));
// Einrichtungsfenster, Fenster «Firma und eigenes Konto», Fenster «Daten und Sicherung» und Start-Hilfe des Servers: einzelne Dateien, unverändert (das Preload muss CommonJS bleiben)
for (const d of ['einrichtung.html', 'einrichtung.js', 'einrichtung-preload.cjs', 'konto.html', 'konto.js', 'konto-preload.cjs', 'pcs.html', 'pcs.js', 'pcs-preload.cjs', 'daten.html', 'daten.js', 'daten-preload.cjs', 'api-start.mjs']) cpSync(join(hier, 'src', d), join(out, d));

// 4. PostgreSQL-Programme für das Zielsystem (aus dem npm-Paket, einmal geladen und dann aus .cache/)
const cache = join(hier, '.cache');
const paket = `embedded-postgres-${ziel}-${PG_VERSION}.tgz`;
if (!existsSync(join(cache, paket))) {
  mkdirSync(cache, { recursive: true });
  execFileSync(npm, ['pack', `@embedded-postgres/${ziel}@${PG_VERSION}`, '--pack-destination', cache], { stdio: 'inherit', shell: process.platform === 'win32' });
}
const tmp = join(out, 'pg-tmp');
mkdirSync(tmp);
execFileSync('tar', ['-xzf', join(cache, paket), '-C', tmp]);
if (!ziel.startsWith('windows')) execFileSync(process.execPath, [join(tmp, 'package/scripts/hydrate-symlinks.js')]);
cpSync(join(tmp, 'package/native'), join(out, 'pg'), { recursive: true, verbatimSymlinks: true });
rmSync(tmp, { recursive: true, force: true });
// Nicht gebraucht: Oberflächen-Bibliotheken und Entwickler-Dateien
for (const d of readdirSync(join(out, 'pg/bin'))) if (/^wx|^testplug/i.test(d)) rmSync(join(out, 'pg/bin', d));
for (const d of readdirSync(join(out, 'pg/lib'))) if (/\.(lib|a)$/i.test(d)) rmSync(join(out, 'pg/lib', d));

// Windows: PostgreSQL braucht die Laufzeit-Bibliotheken von Microsoft (Visual C++). Sie kommen direkt aus dem
// Installationspaket von Microsoft und liegen neben den Programmen. So fehlt auf keinem Computer etwas.
// Braucht curl und cabextract.
if (ziel.startsWith('windows')) {
  const vc = join(cache, 'vc');
  const noetig = ['vcruntime140.dll', 'vcruntime140_1.dll', 'msvcp140.dll'];
  if (!noetig.every((d) => existsSync(join(vc, d)))) {
    mkdirSync(join(vc, 'roh'), { recursive: true });
    execFileSync('curl', ['-sSfL', '-o', join(vc, 'vc_redist.x64.exe'), 'https://aka.ms/vs/17/release/vc_redist.x64.exe']);
    execFileSync('cabextract', ['-q', '-d', join(vc, 'roh'), join(vc, 'vc_redist.x64.exe')]);
    for (const teil of readdirSync(join(vc, 'roh'))) {
      try { execFileSync('cabextract', ['-q', '-d', vc, '-F', '*.dll_amd64', join(vc, 'roh', teil)], { stdio: 'ignore' }); } catch { /* kein Archiv */ }
    }
    for (const d of noetig) renameSync(join(vc, `${d}_amd64`), join(vc, d));
  }
  for (const d of noetig) cpSync(join(vc, d), join(out, 'pg/bin', d));
}

console.log(`Fertig: ${out} (${ziel})`);
