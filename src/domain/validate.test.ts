import { describe, expect, it } from 'vitest';
import { formatAhvNr, formatIban, isAhvNr, isIban, isQstTarif } from './validate';

describe('validate', () => {
  it('AHV-Nummer mit Prüfziffer', () => {
    expect(isAhvNr('756.9217.0769.85')).toBe(true);
    expect(isAhvNr('7569217076985')).toBe(true);
    expect(isAhvNr('756.9217.0769.84')).toBe(false);
    expect(isAhvNr('123.4567.8901.23')).toBe(false);
    expect(formatAhvNr('7569217076985')).toBe('756.9217.0769.85');
  });
  it('IBAN mit Prüfsumme', () => {
    expect(isIban('CH93 0076 2011 6238 5295 7')).toBe(true);
    expect(isIban('CH93 0076 2011 6238 5295 8')).toBe(false);
    expect(isIban('DE89 3704 0044 0532 0130 00')).toBe(true);
    expect(formatIban('ch9300762011623852957')).toBe('CH93 0076 2011 6238 5295 7');
  });
  it('QST-Tarifcode', () => {
    expect(isQstTarif('A0N')).toBe(true);
    expect(isQstTarif('c2y')).toBe(true);
    expect(isQstTarif('A')).toBe(false);
  });
});
