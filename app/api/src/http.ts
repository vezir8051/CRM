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

export function need(req: FastifyRequest, recht: Recht) {
  if (!req.auth.rechte.includes(recht)) throw new Problem(403, 'Keine Berechtigung', `Dafür fehlt das Recht «${recht}».`);
}

export const IdParam = z.object({ id: z.uuid() });
