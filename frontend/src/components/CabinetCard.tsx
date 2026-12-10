import { useEffect } from 'react';
import { MapPin, PenLine, Pencil, X } from 'lucide-react';
import { fmtCoord, fullDate } from '../lib/format';
import {
  cabinetLabel,
  circuitColor,
  circuitLabel,
  circuitStats,
  formatPower,
  fuseOverload,
  OPERATIONS,
  OWNERSHIPS,
  PHASES,
  toRoman,
} from '../lib/network';
import { useNetwork } from '../lib/queries';
import type { Cabinet } from '../lib/types';
import { Photo } from './Photo';
import { PrintButton } from './PrintButton';
import { useOpenSections } from './Fold';
import { HistorySection } from './History';
import { SpecFold, SpecList, SpecRow, type OpenSections } from './Spec';

interface Props {
  cabinet: Cabinet;
  onEdit: () => void;
  onClose: () => void;
  onDrawCircuit?: (circuitId: string) => void;
  onSelectCircuit?: (circuitId: string) => void;
}

/** Karta szafy: wszystkie dane do przeczytania, bez pól formularza. Edycja przyciskiem „Edytuj”. */
export function CabinetCard({ cabinet, onEdit, onClose, onDrawCircuit, onSelectCircuit }: Props) {
  const { idx } = useNetwork();
  const sections = useOpenSections();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const rows = cabinet.circuits.map((c) => {
    const stats = circuitStats(c.id, idx);
    return { c, stats, overload: fuseOverload(stats, c.fuseA) };
  });
  const totalPoles = rows.reduce((n, r) => n + r.stats.poles, 0);
  const totalFixtures = rows.reduce((n, r) => n + r.stats.fixtures, 0);
  const totalPower = rows.reduce((n, r) => n + r.stats.powerW, 0);
  const overloaded = rows.filter((r) => r.overload);

  return (
    <aside className="panel" aria-label="Karta szafy SOU">
      <header className="panel-head">
        <h2 className="panel-title">
          <span className="panel-title-sou" aria-hidden="true" />
          <span className="tabular">{cabinetLabel(cabinet)}</span>
        </h2>
        <button className="btn btn-ghost btn-icon btn-sm" onClick={onClose} aria-label="Zamknij">
          <X size={16} strokeWidth={1.75} />
        </button>
      </header>

      {/* panel-form: ten sam układ co formularz edycji (sekcje od krawędzi do krawędzi) */}
      <div className="panel-form">
        <div className="panel-body">
          <Photo owner="cabinets" item={cabinet} />

          <div className="pole-card">
            <div className={cabinet.address ? 'pole-card-address' : 'pole-card-address panel-info-muted'}>
              <MapPin size={14} strokeWidth={1.75} />
              {[cabinet.address ?? 'Brak adresu', cabinet.name.trim()].filter(Boolean).join(' · ')}
            </div>
            <div className="stat-tiles">
              <div className={`stat-tile ${overloaded.length ? 'stat-tile-warn' : ''}`}>
                <div className="stat-tile-label">Obwody</div>
                <div className="stat-tile-value tabular">{rows.length}</div>
                <div className="stat-tile-sub tabular">
                  {overloaded.length
                    ? `przeciążenie: ${overloaded.map((r) => toRoman(r.c.number)).join(', ')}`
                    : rows.map((r) => toRoman(r.c.number)).join(' · ') || 'brak'}
                </div>
              </div>
              <div className="stat-tile">
                <div className="stat-tile-label">Słupy</div>
                <div className="stat-tile-value tabular">{totalPoles}</div>
                <div className="stat-tile-sub tabular">{totalFixtures} opraw</div>
              </div>
              <div className="stat-tile">
                <div className="stat-tile-label">Moc opraw</div>
                <div className="stat-tile-value tabular">{formatPower(totalPower)}</div>
                <div className="stat-tile-sub">
                  {cabinet.connectionPower ? `przył. ${cabinet.connectionPower}` : 'zainstalowana'}
                </div>
              </div>
            </div>
          </div>

          <CabinetSpec cabinet={cabinet} onDrawCircuit={onDrawCircuit} onSelectCircuit={onSelectCircuit} sections={sections} />
          <HistorySection owner="cabinets" id={cabinet.id} updatedAt={cabinet.updatedAt} sections={sections} />
        </div>
      </div>

      <div className="panel-foot">
        <div className="panel-actions">
          <button type="button" className="btn btn-primary" onClick={onEdit}>
            <Pencil size={14} strokeWidth={1.75} />
            Edytuj
          </button>
          <PrintButton cabinets={[cabinet]} />
        </div>
      </div>
    </aside>
  );
}

/** Sekcje karty szafy. Bez callbacków nie ma przycisków rysowania i zaznaczania (wydruk). */
export function CabinetSpec({
  cabinet,
  onDrawCircuit,
  onSelectCircuit,
  sections,
}: Omit<Props, 'onEdit' | 'onClose'> & { sections?: OpenSections }) {
  const { idx } = useNetwork();
  const cabinetSummary = [
    cabinet.name.trim(),
    OWNERSHIPS.find((o) => o.value === cabinet.ownership)?.label,
    cabinet.connectionPower,
    cabinet.clockType,
  ]
    .filter(Boolean)
    .join(' · ');
  const rows = cabinet.circuits.map((c) => {
    const stats = circuitStats(c.id, idx);
    return { c, stats, overload: fuseOverload(stats, c.fuseA) };
  });

  return (
    <>
      <SpecFold id="cabinet" title="Szafa" summary={cabinetSummary} sections={sections}>
        <SpecList>
          <SpecRow label="Numer">
            <span className="tabular">{cabinet.number}</span>
          </SpecRow>
          <SpecRow label="Opis / lokalizacja">{cabinet.name}</SpecRow>
          <SpecRow label="Własność">{OWNERSHIPS.find((o) => o.value === cabinet.ownership)?.label}</SpecRow>
          <SpecRow label="Eksploatacja">{OPERATIONS.find((o) => o.value === cabinet.operation)?.label}</SpecRow>
          <SpecRow label="Moc przyłączeniowa">{cabinet.connectionPower}</SpecRow>
          <SpecRow label="Typ zegara">{cabinet.clockType}</SpecRow>
        </SpecList>
      </SpecFold>

      <SpecFold
        id="circuits"
        title="Obwody"
        summary={[
          `${rows.length}`,
          rows.map((r) => toRoman(r.c.number)).join(' · '),
          rows.some((r) => r.overload) ? 'przeciążenie' : '',
        ]
          .filter(Boolean)
          .join(' · ')}
        aside={rows.length || undefined}
        sections={sections}
      >
        {rows.length === 0 && <p className="spec-note">Brak obwodów. Dodaj je w edycji.</p>}
        {rows.map(({ c, stats, overload }) => (
          <div key={c.id} className="spec-item">
            <div className="spec-item-head">
              <span className="circuit-swatch" style={{ background: circuitColor(c.number) }} />
              <span className="tabular">{circuitLabel(c)}</span>
              <span className="spec-item-tags">{c.description}</span>
              <span className="spacer" />
              {onDrawCircuit && (
                <button
                  type="button"
                  className="btn btn-ghost btn-icon btn-sm"
                  onClick={() => onDrawCircuit(c.id)}
                  title="Rysuj obwód na mapie: każde kliknięcie dodaje kolejny słup"
                  aria-label={`Rysuj obwód ${toRoman(c.number)} na mapie`}
                >
                  <PenLine size={14} strokeWidth={1.75} />
                </button>
              )}
            </div>
            <SpecList>
              <SpecRow
                label="Zabezpieczenie"
                hint={
                  overload && (
                    <span className="spec-warn">
                      przeciążenie {overload.phase}: {overload.amps.toFixed(1).replace('.', ',')} A
                    </span>
                  )
                }
              >
                {c.fuseA != null && `${c.fuseA} A`}
              </SpecRow>
              <SpecRow label="Kabel obwodu">{c.cableType}</SpecRow>
              <SpecRow label="Słupy / oprawy">
                <span className="tabular">
                  {stats.poles} / {stats.fixtures}
                </span>
                {onSelectCircuit && stats.poles > 0 && (
                  <button type="button" className="spec-link spec-link-inline" onClick={() => onSelectCircuit(c.id)}>
                    zaznacz słupy
                  </button>
                )}
              </SpecRow>
              <SpecRow label="Moc">{stats.powerW > 0 && formatPower(stats.powerW)}</SpecRow>
              <SpecRow label="Fazy">
                {stats.powerW > 0 && (
                  <span className="tabular">{PHASES.map((ph) => `${ph} ${formatPower(stats.phaseW[ph])}`).join(' · ')}</span>
                )}
              </SpecRow>
              <SpecRow label="Kabel łącznie">
                {stats.poles > 0 && `${stats.cableEstimated ? '≈ ' : ''}${Math.round(stats.cableM)} m`}
              </SpecRow>
            </SpecList>
          </div>
        ))}
      </SpecFold>

      <SpecFold
        id="location"
        title="Lokalizacja"
        summary={cabinet.address?.split(',')[0].trim() || 'Brak adresu'}
        sections={sections}
      >
        <SpecList>
          <SpecRow label="Adres">{cabinet.address}</SpecRow>
          <SpecRow label="Współrzędne">
            <span className="tabular">
              {fmtCoord(cabinet.lat)}, {fmtCoord(cabinet.lng)}
            </span>
          </SpecRow>
        </SpecList>
      </SpecFold>

      <SpecFold id="notes" title="Notatki" summary={cabinet.notes?.trim().split('\n')[0] || 'Brak notatek'} sections={sections}>
        {cabinet.notes ? <p className="spec-text">{cabinet.notes}</p> : <p className="spec-note">Brak notatek.</p>}
      </SpecFold>

      <SpecFold id="details" title="Szczegóły" summary={'Daty, ID'} sections={sections}>
        <SpecList>
          <SpecRow label="Utworzono">{fullDate(cabinet.createdAt)}</SpecRow>
          <SpecRow label="Zmieniono">{fullDate(cabinet.updatedAt)}</SpecRow>
          <SpecRow label="ID">
            <span className="panel-id">{cabinet.id}</span>
          </SpecRow>
        </SpecList>
      </SpecFold>
    </>
  );
}
