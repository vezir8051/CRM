/* Ansichten der Menüpunkte. Kandidat und Kunde arbeiten mit dem aktiven Datensatz (oder «Neu»). */
import { Navigate, useNavigate, useParams, useSearchParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import type { Kandidat, Kopf, Kunde } from '@crm/shared';
import { api, ApiError } from '@/lib/api';
import { findMenu, type Hauptpunkt, type Unterpunkt } from '@/lib/menu';
import { can, useMe } from '@/lib/session';
import { useT } from '@/lib/i18n';
import { useBearbeitung } from '@/lib/bearbeitung';
import { useKontakte, useVorschau } from '@/lib/daten';
import { Platzhalter, WorkArea, type Aktionen } from '@/components/WorkArea';
import { DataTable } from '@/components/DataTable';
import { HistoryAnsicht } from '@/components/HistoryAnsicht';
import { KandidatStammdatenForm } from './kandidat/Stammdaten';
import { KandidatProfilForm } from './kandidat/Profil';
import { KandidatVorschauAnsicht } from './kandidat/Vorschau';
import { KundeStammdatenForm } from './kunde/Stammdaten';
import { KundeProfilAnsicht } from './kunde/Profil';
import { KundeVorschauAnsicht } from './kunde/Vorschau';

export function BereichPage() {
  const t = useT();
  const { bereich, unter } = useParams();
  const { haupt, unter: u } = findMenu(bereich, unter);
  if (!haupt) return <Navigate to="/" replace />;
  if (!u) return <Navigate to={`/${haupt.key}/${haupt.start}`} replace />;
  if (haupt.bezug) return <DatensatzAnsicht key={`${haupt.key}/${u.key}`} haupt={haupt} u={u} />;
  return (
    <WorkArea teile={[t(haupt.label)]} ansicht={t(u.label)} knoepfe={false}>
      <Platzhalter schritt={u.schritt} />
    </WorkArea>
  );
}

const BEARBEITBAR = { kandidat: ['stammdaten', 'profil'], kunde: ['stammdaten'] } as const;

function DatensatzAnsicht({ haupt, u }: { haupt: Hauptpunkt; u: Unterpunkt }) {
  const t = useT();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const { data: me } = useMe();
  const art = haupt.bezug!;
  const darfSchreiben = can(me, `${art}.schreiben`);
  const neu = params.get('neu') === '1' && u.key === 'stammdaten' && darfSchreiben;
  const aktivId = art === 'kandidat' ? me?.prefs.aktiverKandidatId : me?.prefs.aktiverKundeId;
  const kopf = useQuery({ queryKey: ['kopf', art, aktivId], queryFn: () => api<Kopf>(`/${art}/${aktivId}/kopf`), enabled: !!aktivId && !neu, retry: false });
  const neuAktion = darfSchreiben ? () => navigate(`/${art}/stammdaten?neu=1`) : undefined;
  const wort = art === 'kandidat' ? 'Kandidaten' : 'Kunden';

  if (neu) return <Bearbeiten art={art} id={null} neu ansicht={u} teile={[t('Neu')]} />;

  if (!aktivId || (kopf.error instanceof ApiError && kopf.error.status === 404))
    return (
      <WorkArea teile={[t(haupt.label)]} ansicht={t(u.label)} aktionen={{ neu: neuAktion }} lohninfo={art === 'kandidat'}>
        <p className="rounded-ui border border-line bg-surface px-4 py-6 text-center text-muted">Bitte links einen {wort} wählen oder mit «Neu» erfassen.</p>
      </WorkArea>
    );
  if (!kopf.data) return <div className="p-4 text-muted">Laden …</div>;
  const teile = [kopf.data.nr, kopf.data.name];

  if ((BEARBEITBAR[art] as readonly string[]).includes(u.key)) return <Bearbeiten art={art} id={kopf.data.id} neu={false} ansicht={u} teile={teile} />;

  const rahmen = (inhalt: React.ReactNode, aktionen: Aktionen = {}) => (
    <WorkArea teile={teile} ansicht={t(u.label)} aktionen={{ neu: neuAktion, ...aktionen }} lohninfo={art === 'kandidat'}>
      {inhalt}
    </WorkArea>
  );
  switch (u.key) {
    case 'vorschau':
      return rahmen(<Vorschau art={art} id={kopf.data.id} />);
    case 'history':
      return rahmen(<HistoryAnsicht art={art} id={kopf.data.id} reiter={art === 'kandidat'} mitKontakt={art === 'kunde'} />);
    case 'profil':
      return rahmen(<KundeProfilAnsicht />);
    case 'kontakte':
      return rahmen(<Kontakte kundeId={kopf.data.id} />);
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

function Kontakte({ kundeId }: { kundeId: string }) {
  const [params] = useSearchParams();
  const sel = params.get('kontakt');
  const q = useKontakte(kundeId);
  return (
    <>
      <DataTable
        titel="Kontakte"
        zeilen={q.data ?? []}
        laedt={q.isLoading}
        zeileAktiv={(r) => r.id === sel}
        spalten={[
          { key: 'name', label: 'Name', wert: (r) => `${r.nachname} ${r.vorname}` },
          { key: 'funktion', label: 'Funktion', wert: (r) => r.funktion },
          { key: 'abteilung', label: 'Abteilung', wert: (r) => r.abteilung },
          { key: 'telefon', label: 'Telefon', wert: (r) => r.telefon },
        ]}
        leer="Keine Kontakte"
      />
      <p className="mt-2 text-[12px] text-muted">Die Detailansicht der Kontakte folgt mit Teil 2b.</p>
    </>
  );
}
