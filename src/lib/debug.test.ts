import { describe, expect, it } from 'vitest';
import { createSeed } from '@/data/seed';
import { checkIntegrity } from './debug';

describe('checkIntegrity', () => {
  it('meldet für die Demodaten keine verwaisten Verknüpfungen', () => {
    expect(checkIntegrity(createSeed('2026-10-27'))).toEqual([]);
  });

  it('findet Verweise auf ein gelöschtes Unternehmen', () => {
    const d = createSeed('2026-10-27');
    const firma = d.jobs[0].companyId;
    d.companies = d.companies.filter((c) => c.id !== firma);
    const befunde = checkIntegrity(d);
    expect(befunde.length).toBeGreaterThan(0);
    expect(befunde.every((b) => b.problem === 'Unternehmen fehlt' || b.problem === 'Bezug fehlt')).toBe(true);
    expect(befunde.some((b) => b.bereich === 'Vakanz')).toBe(true);
  });
});
