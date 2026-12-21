import { buildApp } from './app';

const app = await buildApp({ secureCookie: process.env.NODE_ENV === 'production' });
const port = Number(process.env.PORT ?? 3001);
await app.listen({ port, host: '127.0.0.1' });
console.log(`API läuft auf http://127.0.0.1:${port}`);
