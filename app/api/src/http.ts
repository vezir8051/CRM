/* Gemeinsame Bausteine der HTTP-Schicht */
import type { FastifyRequest } from 'fastify';
import { z } from 'zod';
import type { Recht } from '@crm/shared';
import type { Ctx } from './db/client';
import type { Auth } from './auth/session';

/** Fehler nach RFC 9457 (Problem Details) */
export class Problem extends Error {
  constructor(public status: number, public title: string, public detail?: string) {
    super(title);
  }
}

export const ctxOf = (a: Auth): Ctx => ({ tenantId: a.tenantId, userId: a.userId, branchIds: a.branchIds, lohn: a.rechte.includes('lohn.lesen') });
export const auditNew = (a: Auth) => ({ erfasstVisum: a.visum, mutiertVisum: a.visum });

/** Alle genannten Rechte sind nötig */
export function need(req: FastifyRequest, ...rechte: Recht[]) {
  const fehlt = rechte.find((r) => !req.auth.rechte.includes(r));
  if (fehlt) throw new Problem(403, 'Keine Berechtigung', `Dafür fehlt das Recht «${fehlt}».`);
}
/** Eines der genannten Rechte genügt */
export function needEines(req: FastifyRequest, ...rechte: Recht[]) {
  if (!rechte.some((r) => req.auth.rechte.includes(r))) throw new Problem(403, 'Keine Berechtigung', `Dafür fehlt eines der Rechte ${rechte.map((r) => `«${r}»`).join(', ')}.`);
}
/** Suchmuster für ILIKE: Platzhalter im Text entschärfen */
export const like = (v: string) => `%${v.replace(/[\\%_]/g, '\\$&')}%`;

export const veraltet = () => new Problem(409, 'Datensatz wurde inzwischen geändert', 'Bitte neu laden und die Änderung wiederholen.');
/** Gesperrte Zeile vor der Änderung prüfen: 404, wenn sie fehlt; 409, wenn sie seit dem Laden geändert wurde (m = mutiert am) */
export function pruefeStand<T extends { m: Date }>(alt: T | undefined, stand: string, name: string): asserts alt is T {
  if (!alt) throw new Problem(404, `${name} nicht gefunden`);
  if (alt.m.toISOString() !== new Date(stand).toISOString()) throw veraltet();
}
/** Heute in der Schweiz (JJJJ-MM-TT) */
export const heute = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Zurich' }).format(new Date());

/** Dateiname aus dem Kopf x-dateiname, ohne Pfad- und Steuerzeichen */
export function dateiname(req: FastifyRequest, ersatz: string) {
  let roh = ersatz;
  try {
    roh = decodeURIComponent(String(req.headers['x-dateiname'] ?? ersatz));
  } catch {
    // ungültig kodierter Name: Ersatzname
  }
  return roh.replace(/[\\/:*?"<>|\x00-\x1F]/g, '_').slice(0, 150) || ersatz;
}

export const IdParam = z.object({ id: z.uuid() });
