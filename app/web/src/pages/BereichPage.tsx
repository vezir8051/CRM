/* Ansichten der Menüpunkte. Kandidat und Kunde arbeiten mit dem aktiven Datensatz (oder «Neu»). */
import { useState } from 'react';
import { Navigate, useNavigate, useParams, useSearchParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import type { Kandidat, Kopf, Kunde } from '@crm/shared';
import { api, ApiError } from '@/lib/api';
import { findMenu, type Hauptpunkt, type Unterpunkt } from '@/lib/menu';
import { can, useMe } from '@/lib/session';
import { useT } from '@/lib/i18n';
import { useBearbeitung } from '@/lib/bearbeitung';
import { useVorschau } from '@/lib/daten';
import { Platzhalter, WorkArea, type Aktionen } from '@/components/WorkArea';
import { AktivitaetDialog } from '@/layout/AktivitaetDialog';
import { HistoryAnsicht } from '@/components/HistoryAnsicht';
import { KandidatStammdatenForm } from './kandidat/Stammdaten';
import { KandidatProfilForm } from './kandidat/Profil';
import { KandidatVorschauAnsicht } from './kandidat/Vorschau';
import { KundeStammdatenForm } from './kunde/Stammdaten';
import { KundeProfilAnsicht } from './kunde/Profil';
import { KundeVorschauAnsicht } from './kunde/Vorschau';
import { DiversesForm, QualifikationenForm, WerdegangForm } from './kandidat/Teile';
import { LohnparameterForm, QuellensteuerForm } from './kandidat/Lohn';
import { FaktorzuteilungForm, KonditionenForm, SonstigesForm } from './kunde/Teile';
import { KontakteAnsicht } from './kunde/Kontakte';
import { VakanzenAnsicht } from './kunde/Vakanzen';
import { BewerbungAssistent, BewerbungenHistory } from './Bewerbung';
import { VerleihHistory, VerleihNeu, VorschussAnsicht } from './Verleih';
import { FestNeu, VermittlungHistory } from './Vermittlung';
import { DokumentErstellen, VorlagenAnsicht } from './Korrespondenz';
import { DatenfreigabeBackoffice, DatenfreigabeHistory, MahnwesenHistory, StatistikAnsicht } from './Schritt6';
import { KostenstellenAnsicht, LohndatenAnsicht } from './Zeilen';
import { useTeil } from '@/lib/teil';
import { ErfassungMutation } from '@/components/felder';
import { useErstesFeld } from '@/components/form';
import { LOHN_TEILE, teilSchema } from '@crm/shared';

export function BereichPage() {
  const t = useT();
  const { bereich, unter } = useParams();
  const { haupt, unter: u } = findMenu(bereich, unter);
  if (!haupt) return <Navigate to="/" replace />;
  if (!u) return <Navigate to={`/${haupt.key}/${haupt.start}`} replace />;
  if (haupt.key === 'kunde' && u.key === 'history') return <KundenHistory haupt={haupt} u={u} />;
  if (haupt.bezug) return <DatensatzAnsicht key={`${haupt.key}/${u.key}`} haupt={haupt} u={u} />;
  if (haupt.key === 'bewerbung') return u.key === 'bewerbung' ? <BewerbungAssistent /> : <BewerbungenHistory />;
  if (haupt.key === 'verleih') return u.key === 'neu' ? <VerleihNeu /> : u.key === 'vorschuss' ? <VorschussAnsicht /> : <VerleihHistory />;
  if (haupt.key === 'vermittlung') return u.key === 'neu' ? <FestNeu /> : <VermittlungHistory />;
  if (haupt.key === 'statistik') return <StatistikAnsicht key={u.key} bereich={u.key === 'listen' ? 'allgemein' : u.key === 'kunden' ? 'kunden' : 'mitarbeiter'} />;
  if (haupt.key === 'sonstiges' && u.key === 'freigabe') return <DatenfreigabeBackoffice />;
  if (haupt.key === 'sonstiges' && u.key === 'freigabe-history') return <DatenfreigabeHistory />;
  if (haupt.key === 'faktura') return <MahnwesenHistory />;
  if (haupt.key === 'korrespondenz') return u.key === 'vorlagen' ? <VorlagenAnsicht /> : <DokumentErstellen />;
  return (
    <WorkArea teile={[t(haupt.label)]} ansicht={t(u.label)} knoepfe={false}>
      <Platzhalter schritt={u.schritt} />
    </WorkArea>
  );
}

const BEARBEITBAR = { kandidat: ['stammdaten', 'profil'], kunde: ['stammdaten'] } as const;

/** «Neu» erfasst hier einen Eintrag zur gewählten Firma, nicht eine neue Firma */
function KundenHistory({ haupt, u }: { haupt: Hauptpunkt; u: Unterpunkt }) {
  const { data: me } = useMe();
  const [neu, setNeu] = useState(0);
  const [offen, setOffen] = useState(false);
  const oeffnen = () => {
    setNeu((n) => n + 1);
    setOffen(true);
  };
  return (
    <>
      <DatensatzAnsicht haupt={haupt} u={u} neu={can(me, 'aktivitaet.schreiben') ? oeffnen : undefined} />
      <AktivitaetDialog key={neu} open={offen} onClose={() => setOffen(false)} nurKunde />
    </>
  );
}

function DatensatzAnsicht({ haupt, u, neu: neuEigen }: { haupt: Hauptpunkt; u: Unterpunkt; neu?: () => void }) {
  const t = useT();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const { data: me } = useMe();
  const art = haupt.bezug!;
  const darfSchreiben = can(me, `${art}.schreiben`);
  const neu = params.get('neu') === '1' && u.key === 'stammdaten' && darfSchreiben;
  const aktivId = art === 'kandidat' ? me?.prefs.aktiverKandidatId : me?.prefs.aktiverKundeId;
  const kopf = useQuery({ queryKey: ['kopf', art, aktivId], queryFn: () => api<Kopf>(`/${art}/${aktivId}/kopf`), enabled: !!aktivId && !neu, retry: false });
  const neuAktion = neuEigen ? neuEigen : darfSchreiben ? () => navigate(`/${art}/stammdaten?neu=1`) : undefined;
  const wort = art === 'kandidat' ? 'Kandidaten' : 'Kunden';

  if (neu) return <Bearbeiten key="neu" art={art} id={null} neu ansicht={u} teile={[t('Neu')]} />;

  if (!aktivId || (kopf.error instanceof ApiError && kopf.error.status === 404))
    return (
      <WorkArea teile={[t(haupt.label)]} ansicht={t(u.label)} aktionen={{ neu: neuAktion }} lohninfo={art === 'kandidat'}>
        <p className="rounded-ui border border-line bg-surface px-4 py-6 text-center text-muted">Bitte links einen {wort} wählen oder mit «Neu» erfassen.</p>
      </WorkArea>
    );
  if (!kopf.data) return <div className="p-4 text-muted">Laden …</div>;
  const teile = [kopf.data.nr, kopf.data.name];

  if ((BEARBEITBAR[art] as readonly string[]).includes(u.key)) return <Bearbeiten key={kopf.data.id} art={art} id={kopf.data.id} neu={false} ansicht={u} teile={teile} />;
  if (u.recht && !can(me, u.recht))
    return (
      <WorkArea teile={teile} ansicht={t(u.label)} knoepfe={false}>
        <p className="rounded-ui border border-line bg-surface px-4 py-6 text-center text-muted">Diese Angaben sieht nur das Backoffice.</p>
      </WorkArea>
    );
  if (teilSchema(art, u.key)) return <TeilBearbeiten key={kopf.data.id} art={art} id={kopf.data.id} teil={u.key} teile={teile} ansicht={t(u.label)} />;
  if (art === 'kunde' && u.key === 'kontakte') return <KontakteAnsicht key={kopf.data.id} kundeId={kopf.data.id} teile={teile} ansicht={t(u.label)} />;
  if (art === 'kunde' && u.key === 'vakanzen') return <VakanzenAnsicht key={kopf.data.id} kundeId={kopf.data.id} teile={teile} ansicht={t(u.label)} />;
  if (art === 'kunde' && u.key === 'kostenstellen') return <KostenstellenAnsicht kundeId={kopf.data.id} teile={teile} ansicht={t(u.label)} />;
  if (art === 'kandidat' && u.key === 'lohndaten') return <LohndatenAnsicht kandidatId={kopf.data.id} teile={teile} ansicht={t(u.label)} />;

  const rahmen = (inhalt: React.ReactNode, aktionen: Aktionen = {}) => (
    <WorkArea teile={teile} ansicht={t(u.label)} aktionen={{ neu: neuAktion, ...aktionen }} lohninfo={art === 'kandidat'}>
      {inhalt}
    </WorkArea>
  );
  switch (u.key) {
    case 'vorschau':
      return rahmen(<Vorschau art={art} id={kopf.data.id} />);
    case 'history':
      return rahmen(<HistoryAnsicht key={kopf.data.id} art={art} id={kopf.data.id} reiter={art === 'kandidat'} mitKontakt={art === 'kunde'} />);
    case 'profil':
      return rahmen(<KundeProfilAnsicht />);
    default:
      return rahmen(<Platzhalter schritt={u.schritt} />);
  }
}

function Vorschau({ art, id }: { art: 'kandidat' | 'kunde'; id: string }) {
  const v = useVorschau(art, id);
  if (v.isError) return <p role="alert" className="text-danger">{v.error.message}</p>;
  if (!v.data) return <p className="text-muted">Laden …</p>;
  return 'kandidat' in v.data ? <KandidatVorschauAnsicht v={v.data} /> : <KundeVorschauAnsicht v={v.data} />;
}

function Bearbeiten({ art, id, neu, ansicht, teile }: { art: 'kandidat' | 'kunde'; id: string | null; neu: boolean; ansicht: Unterpunkt; teile: (string | number)[] }) {
  const t = useT();
  const navigate = useNavigate();
  const { data: me } = useMe();
  const b = useBearbeitung(art, id, neu, ansicht.key);
  const darf = can(me, `${art}.schreiben`);
  const form = useErstesFeld(neu && !!b.entwurf);
  const aktionen: Aktionen = {
    neu: darf && !neu ? () => navigate(`/${art}/stammdaten?neu=1`) : undefined,
    speichern: darf ? b.speichern : undefined,
    dirty: b.dirty,
    busy: b.busy,
  };
  let inhalt: React.ReactNode = <p className="text-muted">Laden …</p>;
  if (b.q.isError) inhalt = <p role="alert" className="text-danger">{b.q.error.message}</p>;
  else if (b.entwurf) {
    const set = b.set as never;
    if (art === 'kandidat') {
      const k = b.entwurf as Kandidat;
      inhalt = ansicht.key === 'profil' ? <KandidatProfilForm k={k} set={set} neu={neu} /> : <KandidatStammdatenForm k={k} set={set} fehler={b.fehler} />;
    } else inhalt = <KundeStammdatenForm k={b.entwurf as Kunde} set={set} fehler={b.fehler} neu={neu} />;
  }
  return (
    <WorkArea teile={teile} ansicht={neu ? `${t(art === 'kandidat' ? 'Kandidat' : 'Kunde')} erfassen` : t(ansicht.label)} aktionen={aktionen} lohninfo={art === 'kandidat'} meldung={b.meldung}>
      <form
        ref={form}
        onSubmit={(e) => {
          e.preventDefault();
          b.speichern();
        }}
      >
        <fieldset disabled={!darf} className="contents">
          {inhalt}
        </fieldset>
      </form>
    </WorkArea>
  );
}

const TEIL_FORMS: Record<string, (p: { d: never; set: never; fehler: Record<string, string> }) => React.ReactNode> = {
  qualifikationen: QualifikationenForm,
  werdegang: WerdegangForm,
  diverses: DiversesForm,
  lohnparameter: LohnparameterForm,
  quellensteuer: QuellensteuerForm,
  konditionen: KonditionenForm,
  sonstiges: SonstigesForm,
  faktorzuteilung: FaktorzuteilungForm,
};

/** Unteransicht als Formular-Block (Teil 2b) */
function TeilBearbeiten({ art, id, teil, teile, ansicht }: { art: 'kandidat' | 'kunde'; id: string; teil: string; teile: (string | number)[]; ansicht: string }) {
  const { data: me } = useMe();
  const b = useTeil(art, id, teil);
  const darf = can(me, `${art}.schreiben`) && (art !== 'kandidat' || !LOHN_TEILE.includes(teil) || can(me, 'lohn.schreiben'));
  const Form = TEIL_FORMS[teil]!;
  return (
    <WorkArea teile={teile} ansicht={ansicht} lohninfo={art === 'kandidat'} meldung={b.meldung} aktionen={{ speichern: darf ? b.speichern : undefined, dirty: b.dirty, busy: b.busy }}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          b.speichern();
        }}
      >
        <fieldset disabled={!darf} className="contents">
          {b.q.isError ? (
            <p role="alert" className="text-danger">{b.q.error.message}</p>
          ) : !b.entwurf ? (
            <p className="text-muted">Laden …</p>
          ) : (
            <>
              <Form d={b.entwurf as never} set={b.set as never} fehler={b.fehler} />
              <div className="grid gap-2.5 px-1 sm:grid-cols-3">
                {b.audit ? <ErfassungMutation d={b.audit} /> : <p className="text-[12px] text-muted">Noch nicht gespeichert.</p>}
              </div>
            </>
          )}
        </fieldset>
      </form>
    </WorkArea>
  );
}
