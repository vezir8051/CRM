import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import fastifyStatic from '@fastify/static';
import { buildApp, ohneWerte } from './app';
import { adressenLoeschen } from './auth/sperre';

const prod = process.env.NODE_ENV === 'production';
// Ohne trustProxy: Sonst könnte jeder mit dem Kopf «X-Forwarded-For» behaupten, er sei der Server-PC (Sperre pro PC).
const app = await buildApp({ secureCookie: prod });

// Im Container liefert die API auch die gebaute Web-App aus (gleiche Adresse: Cookie sameSite=strict bleibt gültig)
const webDist = process.env.WEB_DIST ? resolve(process.env.WEB_DIST) : null;
if (webDist) {
  if (!existsSync(`${webDist}/index.html`)) throw new Error(`WEB_DIST ohne index.html: ${webDist}`);
  await app.register(fastifyStatic, { root: webDist, wildcard: false, index: false });
  // Alle übrigen GET-Pfade ausser /api gehören zur Web-App (Client-Routing)
  app.setNotFoundHandler((req, reply) => {
    if ((req.method !== 'GET' && req.method !== 'HEAD') || req.url.startsWith('/api/')) return reply.status(404).type('application/problem+json').send({ status: 404, title: 'Nicht gefunden' });
    return reply.header('cache-control', 'no-cache').sendFile('index.html');
  });
}

app.addHook('onSend', async (req, reply) => {
  reply.header('x-content-type-options', 'nosniff');
  reply.header('referrer-policy', 'same-origin');
  reply.header('x-frame-options', 'DENY');
  if (prod) reply.header('strict-transport-security', 'max-age=31536000');
  if (req.url.startsWith('/api/')) reply.header('cache-control', 'no-store');
});

const port = Number(process.env.PORT ?? 3001);
const host = process.env.HOST ?? '127.0.0.1';
await app.listen({ port, host });
// Desktop-Programm als Server im Büronetz: Die anderen PCs kommen über einen eigenen, verschlüsselten Zugang (NETZ_PORT).
// Die API selbst hört dann nur auf diesem PC. Ohne NETZ_PORT (Docker, Entwicklung) bleibt alles wie bisher.
if (process.env.NETZ_PORT) {
  if (host !== '127.0.0.1') throw new Error('Mit NETZ_PORT darf die API selbst nur auf 127.0.0.1 hören');
  await (await import('./netz/tor')).netzFuerDesktop(app);
}
console.log(`Rapport CRM läuft auf http://${host}:${port}${webDist ? ' (mit Web-App)' : ''}`);

// Adressen von Fehlversuchen löschen, sobald sie für die Sperre nicht mehr zählen: beim Start und alle 10 Minuten
const raeumen = () => adressenLoeschen().catch((e) => console.error(ohneWerte(e)));
void raeumen();
setInterval(raeumen, 10 * 60_000).unref();
