import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import fastifyStatic from '@fastify/static';
import { buildApp } from './app';

const prod = process.env.NODE_ENV === 'production';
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
console.log(`Rapport CRM läuft auf http://${host}:${port}${webDist ? ' (mit Web-App)' : ''}`);
