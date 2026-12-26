/* Benutzer verwalten und eigenes Passwort (von API, Web und der ersten Einrichtung geteilt) */
import { z } from 'zod';
import { ROLLEN, type Rolle } from './rechte';

export const PASSWORT_MIN = 12;
const neuesPasswort = z.string().min(PASSWORT_MIN, `Das Passwort braucht mindestens ${PASSWORT_MIN} Zeichen.`).max(200, 'Das Passwort ist zu lang.');
const ROLLEN_NAMEN = Object.keys(ROLLEN) as [Rolle, ...Rolle[]];

const person = {
  name: z.string().trim().min(2, 'Name fehlt').max(100),
  /** Kürzel der Person, steht bei Erfassung und Mutation */
  visum: z.string().trim().toUpperCase().regex(/^[A-ZÄÖÜ0-9]{2,5}$/, 'Kürzel: 2 bis 5 Buchstaben oder Ziffern'),
  email: z.string().trim().toLowerCase().pipe(z.email('E-Mail ist ungültig').max(200)),
};

const stamm = {
  ...person,
  rollen: z.array(z.enum(ROLLEN_NAMEN)).min(1, 'Mindestens eine Rolle wählen').max(ROLLEN_NAMEN.length).refine((r) => new Set(r).size === r.length, 'Rolle doppelt'),
  /** Stammfiliale: neue Datensätze gehören dorthin */
  filialeId: z.uuid('Filiale wählen'),
  /** true = sieht nur die Daten der eigenen Filiale, false = alle Filialen */
  nurEigeneFiliale: z.boolean(),
};

export const BenutzerNeuInput = z.strictObject({ ...stamm, passwort: neuesPasswort });
export type BenutzerNeuInput = z.infer<typeof BenutzerNeuInput>;
export const BenutzerAendernInput = z.strictObject({ ...stamm, aktiv: z.boolean(), /** «mutiert am» beim Laden: schützt vor dem Überschreiben fremder Änderungen */ stand: z.iso.datetime({ offset: true }) });
export type BenutzerAendernInput = z.infer<typeof BenutzerAendernInput>;
export const PasswortSetzenInput = z.strictObject({ passwort: neuesPasswort });
export const PasswortAendernInput = z.strictObject({ alt: z.string().min(1, 'Bisheriges Passwort fehlt').max(200), neu: neuesPasswort });

/** Erste Einrichtung am Server-PC: Firma, erste Filiale und das eigene Konto (Administration) */
export const ErsteinrichtungInput = z.strictObject({
  firma: z.string().trim().min(2, 'Name der Firma fehlt').max(100),
  filiale: z.string().trim().min(2, 'Name der Filiale fehlt').max(60),
  ...person,
  passwort: neuesPasswort,
});
export type ErsteinrichtungInput = z.infer<typeof ErsteinrichtungInput>;

export interface BenutzerZeile {
  id: string;
  name: string;
  visum: string;
  email: string;
  /** false = gesperrt: keine Anmeldung */
  aktiv: boolean;
  rollen: string[];
  filialeId: string;
  filiale: string;
  nurEigeneFiliale: boolean;
  erfasstAm: string;
  erfasstVisum: string;
  mutiertAm: string;
  mutiertVisum: string;
}
