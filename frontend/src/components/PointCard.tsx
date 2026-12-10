import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { MapPin, Pencil, QrCode, X } from 'lucide-react';
import { fullDate, fmtCoord, timeAgo } from '../lib/format';
import { distanceMeters, formatDistance, nearestPoint } from '../lib/geo';
import {
  autoMountHeight,
  cabinetLabel,
  circuitColor,
  circuitLabel,
  circuitStats,
  descendants,
  feedOrigin,
  FIXTURE_OWNERSHIPS,
  fixtureSummary,
  fixtureTypeText,
  fuseOverload,
  pathFromCabinet,
  poleLabel,
  pointTitle,
  POLE_TYPES,
} from '../lib/network';
import { useNetwork } from '../lib/queries';
import type { Point } from '../lib/types';
import { Photo } from './Photo';
import { PrintButton } from './PrintButton';
import { useOpenSections } from './Fold';
import { HistorySection } from './History';
import { SpecFold, SpecList, SpecRow, withUnit, type OpenSections } from './Spec';

interface Props {
  point: Point;
  onEdit: () => void;
  onClose: () => void;
  onSelectPoint?: (p: Point) => void;
}

/** Karta słupa: wszystkie dane do przeczytania, bez pól formularza. Edycja przyciskiem „Edytuj”. */
export function PointCard({ point, onEdit, onClose, onSelectPoint }: Props) {
  const { idx } = useNetwork();
  const sections = useOpenSections();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const circuit = point.circuitId ? idx.circuits.get(point.circuitId) : undefined;
  const stats = circuit ? circuitStats(circuit.id, idx) : null;
  const overload = stats && circuit ? fuseOverload(stats, circuit.fuseA) : null;
  const fx = fixtureSummary(point.fixtures);
  const phases = point.fixtures.some((f) => f.phase) ? point.fixtures.map((f) => f.phase ?? '—').join(' · ') : '—';

  return (
    <aside className="panel" aria-label="Karta słupa">
      <header className="panel-head">
        <h2 className="panel-title">
          {circuit && <span className="panel-title-dot" style={{ background: circuitColor(circuit.number) }} />}
          <span className="tabular">{poleLabel(point, idx) ?? (point.name || 'Słup')}</span>
          <span className={`badge ${point.status === 'planned' ? 'badge-orange' : 'badge-teal'}`}>
            {point.status === 'planned' ? 'Projektowany' : 'Istniejący'}
          </span>
        </h2>
        <button className="btn btn-ghost btn-icon btn-sm" onClick={onClose} aria-label="Zamknij">
          <X size={16} strokeWidth={1.75} />
        </button>
      </header>

      {/* panel-form: ten sam układ co formularz edycji (sekcje od krawędzi do krawędzi) */}
      <div className="panel-form">
        <div className="panel-body">
          <Photo owner="points" item={point} />

          {/* Najważniejsze w jednym rzucie oka */}
          <div className="pole-card">
            <div className={point.address ? 'pole-card-address' : 'pole-card-address panel-info-muted'}>
              <MapPin size={14} strokeWidth={1.75} />
              {[point.address ?? 'Brak adresu', point.name.trim()].filter(Boolean).join(' · ')}
            </div>
            <div className="stat-tiles">
              <div className="stat-tile">
                <div className="stat-tile-label">Oprawy</div>
                <div className="stat-tile-value">{fx.main}</div>
                <div className="stat-tile-sub">{fx.sub}</div>
              </div>
              <div className="stat-tile">
                <div className="stat-tile-label">Fazy</div>
                <div className="stat-tile-value tabular">{phases}</div>
              </div>
              <div className={`stat-tile ${overload ? 'stat-tile-warn' : ''}`}>
                <div className="stat-tile-label">Zabezpieczenie</div>
                <div className="stat-tile-value tabular">{circuit?.fuseA != null ? `${circuit.fuseA} A` : '—'}</div>
                <div className="stat-tile-sub">
                  {overload ? `przeciążenie ${overload.phase}` : circuit ? circuitLabel(circuit) : 'bez obwodu'}
                </div>
              </div>
            </div>
          </div>

          <PointSpec point={point} onSelectPoint={onSelectPoint} sections={sections} />
          <HistorySection owner="points" id={point.id} updatedAt={point.updatedAt} sections={sections} />
        </div>
      </div>

      <div className="panel-foot">
        <div className="panel-actions">
          <button type="button" className="btn btn-primary" onClick={onEdit}>
            <Pencil size={14} strokeWidth={1.75} />
            Edytuj
          </button>
          <Link className="btn btn-secondary" to={`/admin/qr?p=${point.id}`}>
            <QrCode size={14} strokeWidth={1.75} />
            QR
          </Link>
          <PrintButton points={[point]} />
        </div>
      </div>
    </aside>
  );
}

/** Sekcje karty słupa. Bez onSelectPoint linki są zwykłym tekstem (wydruk). */
export function PointSpec({
  point,
  onSelectPoint,
  sections,
}: {
  point: Point;
  onSelectPoint?: (p: Point) => void;
  sections?: OpenSections;
}) {
  const { idx, points: allPoints } = useNetwork();
  const circuit = point.circuitId ? idx.circuits.get(point.circuitId) : undefined;
  const stats = circuit ? circuitStats(circuit.id, idx) : null;
  const overload = stats && circuit ? fuseOverload(stats, circuit.fuseA) : null;
  const parent = point.parentId ? idx.points.get(point.parentId) : undefined;
  const path = circuit ? pathFromCabinet(point, idx).slice(0, -1) : [];
  const fedNext = idx.children.get(point.id) ?? [];
  const fedAll = descendants(point.id, idx).size;
  const origin = feedOrigin(point, idx);
  const estimatedCable = origin ? Math.round(distanceMeters(origin, point)) : null;
  const nearest = nearestPoint(point, allPoints, point.id);
  const fx = fixtureSummary(point.fixtures);
  const mountAuto = autoMountHeight(point.height, point.armHeight);
  const poleType =
    point.poleType === 'other' ? point.poleTypeOther || 'Inny' : POLE_TYPES.find((t) => t.value === point.poleType)?.label;

  const status = point.status === 'planned' ? 'Projektowany' : 'Istniejący';
  const powerSummary = circuit
    ? [
        cabinetLabel(circuit.cabinet),
        circuitLabel(circuit),
        parent ? `z ${parent.number ?? '?'}` : 'z szafy',
        point.cableType ?? circuit.cableType,
      ]
        .filter(Boolean)
        .join(' · ')
    : 'Nieprzypisany do obwodu';
  const poleSummary = [status, point.inventoryId, poleType, withUnit(point.height, 'm')].filter(Boolean).join(' · ');
  const armSummary = [
    point.armLength != null && `dł. ${withUnit(point.armLength, 'm')}`,
    point.armHeight != null && `wys. ${withUnit(point.armHeight, 'm')}`,
    point.armType,
  ]
    .filter(Boolean)
    .join(' · ');
  const locationSummary = [
    point.address?.split(',')[0].trim(),
    nearest && `najbliższy ${nearest.point.number ?? pointTitle(nearest.point, idx)} (${formatDistance(nearest.distance)})`,
  ]
    .filter(Boolean)
    .join(' · ');

  const link = (p: Point) =>
    onSelectPoint ? (
      <button type="button" className="spec-link tabular" onClick={() => onSelectPoint(p)}>
        {pointTitle(p, idx)}
      </button>
    ) : (
      <span className="tabular">{pointTitle(p, idx)}</span>
    );

  return (
    <>
      <SpecFold id="power" title="Zasilanie" summary={powerSummary} sections={sections}>
        {circuit ? (
          <>
            <div className="path">
              <span className="path-node path-sou">{cabinetLabel(circuit.cabinet)}</span>
              <span className="path-node path-circuit">{circuitLabel(circuit)}</span>
              {path.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  className="path-node path-link tabular"
                  onClick={() => onSelectPoint?.(p)}
                  disabled={!onSelectPoint}
                >
                  {p.number ?? '?'}
                </button>
              ))}
              <span className="path-node path-current tabular">{point.number ?? '?'}</span>
            </div>
            <SpecList>
              <SpecRow label="Szafa SOU">
                {cabinetLabel(circuit.cabinet)}
                {circuit.cabinet.name && ` · ${circuit.cabinet.name}`}
              </SpecRow>
              <SpecRow label="Obwód">
                {circuitLabel(circuit)}
                {circuit.description && ` · ${circuit.description}`}
              </SpecRow>
              <SpecRow
                label="Zabezpieczenie"
                hint={overload && <span className="spec-warn">możliwe przeciążenie {overload.phase}</span>}
              >
                {circuit.fuseA != null && `${circuit.fuseA} A`}
              </SpecRow>
              <SpecRow label="Numer w obwodzie">{point.number && <span className="tabular">{point.number}</span>}</SpecRow>
              <SpecRow label="Zasilany z">{parent ? link(parent) : `bezpośrednio z ${cabinetLabel(circuit.cabinet)}`}</SpecRow>
              <SpecRow label="Zasila dalej">
                {fedNext.length > 0 && (
                  <span className="spec-links">
                    {fedNext.map((p) => (
                      <span key={p.id}>{link(p)}</span>
                    ))}
                    {fedAll > fedNext.length && <span className="spec-hint">razem {fedAll} słupów w dół linii</span>}
                  </span>
                )}
              </SpecRow>
              <SpecRow label="Kabel – długość" hint={point.cableLength == null && estimatedCable != null && 'szacunek z mapy'}>
                {point.cableLength != null ? withUnit(point.cableLength, 'm') : estimatedCable != null && `≈ ${estimatedCable} m`}
              </SpecRow>
              <SpecRow label="Typ kabla" hint={!point.cableType && circuit.cableType && 'z obwodu'}>
                {point.cableType ?? circuit.cableType}
              </SpecRow>
            </SpecList>
          </>
        ) : (
          <p className="spec-note">Słup nie jest przypisany do obwodu. Przypisz go w edycji (sekcja Zasilanie).</p>
        )}
      </SpecFold>

      <SpecFold
        id="fixtures"
        title="Oprawy"
        summary={`${fx.main}${fx.sub ? ` · ${fx.sub}` : ''}`}
        aside={point.fixtures.length || undefined}
        sections={sections}
      >
        {point.fixtures.length === 0 && <p className="spec-note">Brak opraw.</p>}
        {point.fixtures.map((f, i) => (
          <div key={f.id} className="spec-item">
            <div className="spec-item-head">
              <span className="tabular">Oprawa {f.suffix ?? (point.fixtures.length > 1 ? i + 1 : '')}</span>
              <span className="spec-item-tags tabular">
                {[f.phase, f.powerW != null ? `${f.powerW} W` : null, f.type ? fixtureTypeText(f) : null]
                  .filter(Boolean)
                  .join(' · ') || 'bez parametrów'}
              </span>
            </div>
            <SpecList>
              <SpecRow label="Wys. zawieszenia" hint={f.mountHeight == null && mountAuto != null && 'słup + wysięgnik'}>
                {f.mountHeight != null ? withUnit(f.mountHeight, 'm') : withUnit(mountAuto, 'm')}
              </SpecRow>
              <SpecRow label="Własność">{FIXTURE_OWNERSHIPS.find((o) => o.value === f.ownership)?.label}</SpecRow>
              <SpecRow label="Barwa">{withUnit(f.colorTempK, 'K')}</SpecRow>
              <SpecRow label="Strumień">{withUnit(f.lumens, 'lm')}</SpecRow>
              <SpecRow label="Producent">{f.manufacturer}</SpecRow>
              <SpecRow label="Typ soczewki">{f.lensType}</SpecRow>
            </SpecList>
          </div>
        ))}
      </SpecFold>

      <SpecFold id="pole" title="Słup" summary={poleSummary} sections={sections}>
        <SpecList>
          <SpecRow label="Stan">{point.status === 'planned' ? 'Projektowany' : 'Istniejący'}</SpecRow>
          <SpecRow label="Nr inwentarzowy">{point.inventoryId && <span className="tabular">{point.inventoryId}</span>}</SpecRow>
          <SpecRow label="Typ słupa">{poleType}</SpecRow>
          <SpecRow label="Wysokość">{withUnit(point.height, 'm')}</SpecRow>
          <SpecRow label="Opis / lokalizacja">{point.name}</SpecRow>
        </SpecList>
      </SpecFold>

      <SpecFold id="arm" title="Wysięgnik" summary={armSummary} sections={sections}>
        <SpecList>
          <SpecRow label="Długość">{withUnit(point.armLength, 'm')}</SpecRow>
          <SpecRow label="Wysokość">{withUnit(point.armHeight, 'm')}</SpecRow>
          <SpecRow label="Typ">{point.armType}</SpecRow>
        </SpecList>
      </SpecFold>

      <SpecFold id="location" title="Lokalizacja" summary={locationSummary} sections={sections}>
        <SpecList>
          <SpecRow label="Adres">{point.address}</SpecRow>
          <SpecRow label="Współrzędne">
            <span className="tabular">
              {fmtCoord(point.lat)}, {fmtCoord(point.lng)}
            </span>
          </SpecRow>
          <SpecRow label="Najbliższy słup">
            {nearest && (
              <>
                {link(nearest.point)}
                <span className="spec-hint tabular"> · {formatDistance(nearest.distance)}</span>
              </>
            )}
          </SpecRow>
        </SpecList>
      </SpecFold>

      <SpecFold
        id="content"
        title="Treść po skanie"
        summary={point.content?.trim().split('\n')[0] || 'Brak treści'}
        sections={sections}
      >
        {point.content ? <p className="spec-text">{point.content}</p> : <p className="spec-note">Brak treści.</p>}
      </SpecFold>

      <SpecFold
        id="details"
        title="Szczegóły"
        summary={`${point.scanCount} ${point.scanCount === 1 ? 'skan' : 'skanów'} · daty, ID`}
        sections={sections}
      >
        <SpecList>
          <SpecRow label="Skany">
            <span className="tabular">{point.scanCount}</span>
            {point.lastScanAt && <span title={fullDate(point.lastScanAt)}> · ostatni {timeAgo(point.lastScanAt)}</span>}
          </SpecRow>
          <SpecRow label="Źródło">{point.source ? 'import z GESUT' : 'dodany ręcznie'}</SpecRow>
          <SpecRow label="Utworzono">{fullDate(point.createdAt)}</SpecRow>
          <SpecRow label="Zmieniono">{fullDate(point.updatedAt)}</SpecRow>
          <SpecRow label="ID">
            <span className="panel-id">{point.id}</span>
          </SpecRow>
        </SpecList>
      </SpecFold>
    </>
  );
}
