import { useQuery } from '@tanstack/react-query';
import { api } from '../lib/api';
import { fullDate, timeAgo } from '../lib/format';
import {
  cabinetLabel,
  circuitLabel,
  FIXTURE_OWNERSHIPS,
  FIXTURE_TYPES,
  OPERATIONS,
  OWNERSHIPS,
  pointTitle,
  POLE_TYPES,
  type NetworkIndex,
} from '../lib/network';
import { useNetwork } from '../lib/queries';
import type { ChangeRow, PhotoOwner } from '../lib/types';
import { SpecFold, type OpenSections } from './Spec';

const LABELS: Record<string, string> = {
  name: 'Opis / lokalizacja',
  content: 'Treść po skanie',
  circuitId: 'Obwód',
  parentId: 'Zasilany z',
  number: 'Numer',
  inventoryId: 'Nr inwentarzowy',
  status: 'Stan',
  poleType: 'Typ słupa',
  poleTypeOther: 'Typ słupa – opis',
  height: 'Wysokość',
  armLength: 'Wysięgnik – długość',
  armHeight: 'Wysięgnik – wysokość',
  armType: 'Wysięgnik – typ',
  cableLength: 'Kabel – długość',
  cableType: 'Typ kabla',
  position: 'Położenie',
  suffix: 'Indeks',
  phase: 'Faza',
  powerW: 'Moc',
  type: 'Typ',
  model: 'Opis typu',
  mountHeight: 'Wys. zawieszenia',
  ownership: 'Własność',
  colorTempK: 'Barwa',
  lumens: 'Strumień',
  manufacturer: 'Producent',
  lensType: 'Typ soczewki',
  notes: 'Notatki',
  operation: 'Eksploatacja',
  connectionPower: 'Moc przyłączeniowa',
  clockType: 'Typ zegara',
  description: 'Opis',
  fuseA: 'Zabezpieczenie',
};
const UNITS: Record<string, string> = {
  height: 'm', armLength: 'm', armHeight: 'm', cableLength: 'm', mountHeight: 'm',
  powerW: 'W', colorTempK: 'K', lumens: 'lm', fuseA: 'A',
};
const ROLES: Record<string, string> = { admin: 'admin', scanner: 'skaner' };

const label = (list: { value: string; label: string }[], v: unknown) => list.find((o) => o.value === v)?.label ?? String(v);

function value(d: ChangeRow['diff'][number], v: unknown, idx: NetworkIndex): string {
  if (v == null || v === '') return '—';
  switch (d.field) {
    case 'status':
      return v === 'planned' ? 'Projektowany' : 'Istniejący';
    case 'poleType':
      return label(POLE_TYPES, v);
    case 'type':
      return label(FIXTURE_TYPES, v);
    case 'ownership': // oprawa (z grupą) i szafa mają różne słowniki
      return label(d.group ? FIXTURE_OWNERSHIPS : OWNERSHIPS, v);
    case 'operation':
      return label(OPERATIONS, v);
    case 'circuitId': {
      const c = idx.circuits.get(String(v));
      return c ? `${cabinetLabel(c.cabinet)} · ${circuitLabel(c)}` : 'usunięty obwód';
    }
    case 'parentId': {
      const p = idx.points.get(String(v));
      return p ? pointTitle(p, idx) : 'usunięty słup';
    }
  }
  const text = typeof v === 'number' ? String(v).replace('.', ',') : String(v);
  const unit = UNITS[d.field];
  return unit ? `${text} ${unit}` : text.length > 60 ? `${text.slice(0, 60)}…` : text;
}

/** Zdjęcie, oprawa i obwód: sama informacja o dodaniu / usunięciu zamiast wartości. */
const PRESENCE: Record<string, [added: string, removed: string, changed: string]> = {
  photoKey: ['dodane', 'usunięte', 'zmienione'],
  fixture: ['dodana', 'usunięta', 'zmieniona'],
  circuit: ['dodany', 'usunięty', 'zmieniony'],
};
function presence(d: ChangeRow['diff'][number]): string | null {
  const words = PRESENCE[d.field];
  if (!words) return null;
  return d.from == null ? words[0] : d.to == null ? words[1] : words[2];
}
const isWhole = (d: ChangeRow['diff'][number]) => d.field === 'fixture' || d.field === 'circuit';

function Entry({ row, idx }: { row: ChangeRow; idx: NetworkIndex }) {
  // dodana / usunięta oprawa lub obwód: jeden wiersz zamiast każdego pola z osobna
  const whole = new Set(row.diff.filter(isWhole).map((d) => d.group));
  const rows = row.diff.filter((d) => isWhole(d) || !whole.has(d.group));
  return (
    <li className="history-item">
      <div className="history-head">
        <span className="tabular">{fullDate(row.changedAt)}</span>
        <span className="spec-hint">{ROLES[row.role] ?? row.role}</span>
      </div>
      {row.action === 'create' && <div className="history-row">Utworzono</div>}
      {rows.map((d, i) => {
        const p = presence(d);
        const name = d.field === 'photoKey' ? 'Zdjęcie' : isWhole(d) ? '' : (LABELS[d.field] ?? d.field);
        return (
          <div key={i} className="history-row">
            <span className="history-field">{[d.group, name].filter(Boolean).join(' · ')}</span>
            {p ? <span>{p}</span> : <span className="tabular">{value(d, d.from, idx)} → {value(d, d.to, idx)}</span>}
          </div>
        );
      })}
    </li>
  );
}

function HistoryList({ owner, id }: { owner: PhotoOwner; id: string }) {
  const { idx } = useNetwork();
  const history = useQuery({ queryKey: ['history', owner, id], queryFn: () => api.history(owner, id) });
  if (history.isLoading) return <p className="spec-note">Wczytywanie…</p>;
  if (history.isError) return <p className="spec-note">Nie udało się wczytać historii: {history.error.message}</p>;
  if (!history.data?.length) return <p className="spec-note">Brak zapisanych zmian (historia działa od 10.12.2026).</p>;
  return (
    <ul className="history">
      {history.data.map((row) => (
        <Entry key={row.id} row={row} idx={idx} />
      ))}
    </ul>
  );
}

/**
 * Sekcja „Historia zmian” na karcie (nie trafia do wydruku). Lista pobiera się dopiero po rozwinięciu sekcji,
 * a po zapisie formularza karta montuje się od nowa, więc widać świeże wpisy.
 */
export function HistorySection({ owner, id, updatedAt, sections }: { owner: PhotoOwner; id: string; updatedAt: string; sections: OpenSections }) {
  return (
    <SpecFold id="history" title="Historia zmian" summary={`Ostatnia zmiana ${timeAgo(updatedAt)}`} sections={sections}>
      <HistoryList owner={owner} id={id} />
    </SpecFold>
  );
}
