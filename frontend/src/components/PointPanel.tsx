import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Crosshair, Info, MapPin, Navigation, Plus, QrCode, Trash2, X } from 'lucide-react';
import { api } from '../lib/api';
import { fullDate, timeAgo } from '../lib/format';
import { distanceMeters, formatDistance, nearestPoint } from '../lib/geo';
import {
  autoMountHeight,
  cabinetLabel,
  circuitColor,
  circuitLabel,
  circuitStats,
  compareNumbers,
  descendants,
  feedOrigin,
  fixtureSummary,
  FIXTURE_OWNERSHIPS,
  FIXTURE_TYPES,
  fuseOverload,
  nextPhase,
  nextSuffix,
  PHASES,
  pathFromCabinet,
  poleLabel,
  pointTitle,
  POLE_TYPES,
  streetLine,
  suggestNumber,
  suggestPhase,
  toRoman,
} from '../lib/network';
import { useNetwork } from '../lib/queries';
import type { FixtureInput, FixtureOwnership, Phase, Point, PointInput, PointStatus, PoleType } from '../lib/types';
import { useToast } from './Toast';
import { FuseSelect } from './FuseSelect';
import { Photo } from './Photo';
import { PointCard } from './PointCard';
import type { PreparedPhoto } from '../lib/image';
import { Section, useOpenSections } from './Fold';

export interface Coords {
  lat: number;
  lng: number;
}

export interface PointDefaults {
  circuitId?: string | null;
  parentId?: string | null;
}

interface Props {
  /** null = tworzenie nowego słupa */
  point: Point | null;
  coords: Coords;
  onCoordsChange: (c: Coords) => void;
  onClose: () => void;
  onSaved?: (p: Point) => void;
  /** Kliknięcie w słup (najbliższy, droga zasilania). */
  onSelectPoint?: (p: Point) => void;
  /** Wartości startowe dla nowego słupa. */
  defaults?: PointDefaults;
  /** Wskazanie słupa poprzedzającego na mapie (dostępne tylko na mapie). */
  onRequestPick?: (cb: (p: Point) => void) => void;
  onCancelPick?: () => void;
  picking?: boolean;
}

type FixtureRow = FixtureInput & { key: number };
let rowKey = 0;
const toRow = (f: FixtureInput): FixtureRow => ({
  key: ++rowKey,
  suffix: f.suffix,
  phase: f.phase,
  powerW: f.powerW,
  type: f.type,
  model: f.model,
  mountHeight: f.mountHeight ?? null,
  ownership: f.ownership ?? null,
  colorTempK: f.colorTempK ?? null,
  lumens: f.lumens ?? null,
  manufacturer: f.manufacturer ?? null,
  lensType: f.lensType ?? null,
});
const numOrNull = (v: string) => (v === '' ? null : Number(v));

/**
 * Panel słupa: domyślnie karta do przeczytania, „Edytuj” przełącza na formularz. Nowy słup od razu w formularzu.
 * Formularz montuje się od nowa przy każdym wejściu, więc „Anuluj” porzuca niezapisane zmiany.
 */
export function PointPanel(props: Props) {
  const { point, coords, onCoordsChange, onSaved } = props;
  const [editing, setEditing] = useState(!point);
  // Przeciągnięcie pinezki na mapie zmienia położenie, więc pokazujemy formularz z przyciskiem „Zapisz”.
  const moved = !!point && (point.lat !== coords.lat || point.lng !== coords.lng);

  if (point && !editing && !moved)
    return <PointCard point={point} onEdit={() => setEditing(true)} onClose={props.onClose} onSelectPoint={props.onSelectPoint} />;
  return (
    <PointForm
      {...props}
      onCancelEdit={
        point
          ? () => {
              setEditing(false);
              onCoordsChange({ lat: point.lat, lng: point.lng });
            }
          : undefined
      }
      onSaved={(p) => {
        setEditing(false);
        onSaved?.(p);
      }}
    />
  );
}

function PointForm({
  point,
  coords,
  onCoordsChange,
  onClose,
  onSaved,
  onSelectPoint,
  defaults,
  onRequestPick,
  onCancelPick,
  picking,
  onCancelEdit,
}: Props & { onCancelEdit?: () => void }) {
  const qc = useQueryClient();
  const toast = useToast();
  const { idx, points: allPoints, cabinets } = useNetwork();

  const initialCircuit = point ? point.circuitId : defaults?.circuitId ?? null;
  const initialParent = point ? point.parentId : defaults?.parentId ?? null;

  const [name, setName] = useState(point?.name ?? '');
  const [content, setContent] = useState(point?.content ?? '');
  const [cabinetId, setCabinetId] = useState<string | null>(
    (initialCircuit && idx.circuits.get(initialCircuit)?.cabinetId) || null,
  );
  const [circuitId, setCircuitId] = useState<string | null>(initialCircuit);
  const [parentId, setParentId] = useState<string | null>(initialParent);
  const [number, setNumber] = useState(
    point?.number ?? suggestNumber(initialCircuit, initialParent, idx).preferred ?? '',
  );
  // Dla nowego słupa numer podąża za podpowiedzią, dopóki użytkownik go nie zmieni.
  const [numberTouched, setNumberTouched] = useState(!!point);
  const [inventoryId, setInventoryId] = useState(point?.inventoryId ?? '');
  const [status, setStatus] = useState<PointStatus>(point?.status ?? 'existing');
  const [poleType, setPoleType] = useState<PoleType | null>(point?.poleType ?? null);
  const [poleTypeOther, setPoleTypeOther] = useState(point?.poleTypeOther ?? '');
  const [height, setHeight] = useState(point?.height != null ? String(point.height) : '');
  const [armLength, setArmLength] = useState(point?.armLength != null ? String(point.armLength) : '');
  const [armHeight, setArmHeight] = useState(point?.armHeight != null ? String(point.armHeight) : '');
  const [armType, setArmType] = useState(point?.armType ?? '');
  const [cableLength, setCableLength] = useState(point?.cableLength != null ? String(point.cableLength) : '');
  const [cableType, setCableType] = useState(point?.cableType ?? '');
  const [fixtures, setFixtures] = useState<FixtureRow[]>(() =>
    point
      ? point.fixtures.map(toRow)
      : [toRow({ suffix: null, phase: suggestPhase(initialParent, idx), powerW: null, type: null, model: '' })],
  );
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** Zmieniona wartość zabezpieczenia; należy do obwodu, więc ważna tylko dla obwodu, przy którym ją wybrano. */
  const [fuseEdit, setFuseEdit] = useState<{ circuitId: string; value: number | null } | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && !picking && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, picking]);

  const cabinet = cabinetId ? idx.cabinets.get(cabinetId) : undefined;
  const circuit = circuitId ? idx.circuits.get(circuitId) : undefined;
  const fuse = circuit ? (fuseEdit?.circuitId === circuit.id ? fuseEdit.value : circuit.fuseA) : null;
  const fuseChanged = !!circuit && fuse !== circuit.fuseA;
  const circuitPoles = circuit ? idx.byCircuit.get(circuit.id)?.length ?? 0 : 0;
  const stats = circuit ? circuitStats(circuit.id, idx) : null;
  const overload = stats && fuseOverload(stats, fuse);
  const suggestion = useMemo(() => suggestNumber(circuitId, parentId, idx, point?.id), [circuitId, parentId, idx, point?.id]);

  // Kandydaci na słup poprzedzający: ten sam obwód, bez siebie i słupów, które ten słup zasila (cykl).
  const parentOptions = useMemo(() => {
    if (!circuitId) return [];
    const blocked = point ? descendants(point.id, idx) : new Set<string>();
    if (point) blocked.add(point.id);
    return (idx.byCircuit.get(circuitId) ?? [])
      .filter((p) => !blocked.has(p.id))
      .sort((a, b) => compareNumbers(a.number, b.number));
  }, [circuitId, idx, point]);

  const nearest = nearestPoint(coords, allPoints, point?.id);
  const moved = !!point && (point.lat !== coords.lat || point.lng !== coords.lng);
  const addressText = !point
    ? 'Zostanie pobrany po zapisie'
    : moved
      ? 'Zaktualizuje się po zapisie'
      : point.address ?? 'Nie udało się ustalić adresu';

  const origin = feedOrigin({ circuitId, parentId }, idx);
  const estimatedCable = origin ? Math.round(distanceMeters(origin, coords)) : null;
  const path = point && point.circuitId === circuitId ? pathFromCabinet(point, idx).slice(0, -1) : [];
  const parentPoint = parentId ? idx.points.get(parentId) : undefined;
  const fedCount = point ? descendants(point.id, idx).size : 0;

  const fullLabel = cabinet && circuit ? `${cabinet.number}/${toRoman(circuit.number)}/${number || '?'}` : null;
  const title = point ? poleLabel(point, idx) ?? (point.name || 'Słup') : 'Nowy słup';

  function applySuggestion(cId: string | null, pId: string | null) {
    if (!numberTouched) setNumber(suggestNumber(cId, pId, idx, point?.id).preferred ?? '');
  }

  function changeCabinet(id: string) {
    const next = id || null;
    setCabinetId(next);
    const circs = next ? idx.cabinets.get(next)?.circuits ?? [] : [];
    const c = circs.length === 1 ? circs[0].id : null;
    setCircuitId(c);
    setParentId(null);
    applySuggestion(c, null);
  }

  function changeCircuit(id: string) {
    const c = id || null;
    setCircuitId(c);
    setParentId(null);
    applySuggestion(c, null);
  }

  function changeParent(id: string | null) {
    setParentId(id);
    applySuggestion(circuitId, id);
  }

  function pickOnMap() {
    onRequestPick?.((p) => {
      if (point && (p.id === point.id || descendants(point.id, idx).has(p.id))) {
        toast('Nie można podpiąć pod słup, który ten słup zasila', 'red');
        return;
      }
      const c = p.circuitId ? idx.circuits.get(p.circuitId) : undefined;
      if (!c) {
        toast('Wskazany słup nie jest przypisany do obwodu', 'red');
        return;
      }
      setCabinetId(c.cabinetId);
      setCircuitId(c.id);
      setParentId(p.id);
      applySuggestion(c.id, p.id);
    });
  }

  function updateFixture(key: number, patch: Partial<FixtureInput>) {
    setFixtures((list) => list.map((f) => (f.key === key ? { ...f, ...patch } : f)));
  }

  function addFixture() {
    setFixtures((list) => {
      const phase = list.length ? nextPhase(list[list.length - 1].phase) : suggestPhase(parentId, idx);
      const template = list[list.length - 1];
      // Druga oprawa na słupie → indeksy literowe (15a, 15b).
      const withSuffixes = list.map((f, i) => (list.length === 1 && i === 0 && !f.suffix ? { ...f, suffix: 'a' } : f));
      const suffix = list.length ? nextSuffix(withSuffixes.map((f) => f.suffix)) : null;
      return [
        ...withSuffixes,
        // wysokość zawieszenia nie przechodzi: ręczna wartość to wyjątek dla konkretnej oprawy
        toRow({ ...template, suffix, phase, mountHeight: null, model: template?.model ?? '', powerW: template?.powerW ?? null, type: template?.type ?? null }),
      ];
    });
  }

  function buildInput(): PointInput {
    const length = cableLength.trim() === '' ? null : Number(cableLength.replace(',', '.'));
    return {
      name: name.trim(),
      content,
      lat: coords.lat,
      lng: coords.lng,
      circuitId,
      parentId: circuitId ? parentId : null,
      number: number.trim() || null,
      inventoryId: inventoryId.trim() || null,
      status,
      poleType,
      poleTypeOther,
      height: height === '' ? null : Number(height),
      armLength: armLength === '' ? null : Number(armLength),
      armHeight: armHeight === '' ? null : Number(armHeight),
      armType: armType.trim() || null,
      cableLength: length != null && Number.isFinite(length) ? length : null,
      cableType: cableType.trim() || null,
      fixtures: fixtures.map(({ key: _key, ...f }) => ({
        ...f,
        suffix: f.suffix?.trim() || null,
        manufacturer: f.manufacturer?.trim() || null,
        lensType: f.lensType?.trim() || null,
      })),
    };
  }
  // Stan formularza z ostatniego zapisu: porównanie pokazuje „niezapisane zmiany”, także w zwiniętych sekcjach.
  const [savedJson, setSavedJson] = useState(() => JSON.stringify(buildInput()));
  const dirty = !!point && (fuseChanged || JSON.stringify(buildInput()) !== savedJson);

  /** Zdjęcie wybrane przy tworzeniu słupa; wysyłamy je po zapisie, gdy słup ma już id. */
  const [stagedPhoto, setStagedPhoto] = useState<PreparedPhoto | null>(null);

  const save = useMutation({
    mutationFn: async () => {
      // Zabezpieczenie zapisujemy w obwodzie (wspólne dla wszystkich jego słupów).
      if (circuit && fuseChanged) await api.updateCircuit(circuit.id, { fuseA: fuse });
      const input = buildInput();
      const saved = await (point ? api.updatePoint(point.id, input) : api.createPoint(input));
      setSavedJson(JSON.stringify(input));
      const photoFailed =
        !point && !!stagedPhoto && !(await api.uploadPhoto('points', saved.id, stagedPhoto.full, stagedPhoto.thumb).catch(() => null));
      return { saved, photoFailed };
    },
    onSuccess: ({ saved, photoFailed }) => {
      qc.invalidateQueries({ queryKey: ['points'] });
      if (fuseChanged) qc.invalidateQueries({ queryKey: ['cabinets'] });
      // Słup jest zapisany także wtedy, gdy zdjęcie nie doszło (np. słaby zasięg).
      if (photoFailed) toast('Dodano słup, ale nie udało się wysłać zdjęcia. Otwórz słup i dodaj je ponownie.', 'red');
      else toast(point ? 'Zapisano zmiany' : 'Dodano słup');
      onSaved?.(saved);
    },
    onError: (err) => setError(err.message),
  });

  const remove = useMutation({
    mutationFn: () => api.deletePoint(point!.id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['points'] });
      qc.invalidateQueries({ queryKey: ['scans'] });
      toast('Usunięto słup', 'red');
      onClose();
    },
    onError: (err) => setError(err.message),
  });

  function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    save.mutate();
  }

  function setCoord(key: keyof Coords, value: string) {
    const n = Number(value);
    if (value !== '' && Number.isFinite(n)) onCoordsChange({ ...coords, [key]: n });
  }

  const chips = [
    suggestion.continuation && { label: 'Dalej w linii', value: suggestion.continuation },
    suggestion.branch && { label: 'Odgałęzienie', value: suggestion.branch },
  ].filter((c): c is { label: string; value: string } => !!c && c.value !== number);

  const mountAuto = autoMountHeight(numOrNull(height), numOrNull(armHeight));
  const manufacturers = useMemo(
    () =>
      [...new Set(allPoints.flatMap((p) => p.fixtures.map((f) => f.manufacturer?.trim())).filter((m): m is string => !!m))].sort(
        (a, b) => a.localeCompare(b, 'pl'),
      ),
    [allPoints],
  );
  const sections = useOpenSections('zs_point_sections', point ? ['fixtures'] : ['power', 'fixtures'], !point);
  const fx = fixtureSummary(fixtures);
  const phasesText = fixtures.some((f) => f.phase) ? fixtures.map((f) => f.phase ?? '—').join(' · ') : '—';
  const powerSummary = circuit
    ? [cabinetLabel(circuit.cabinet), circuitLabel(circuit), parentPoint ? `z ${parentPoint.number ?? '?'}` : 'z szafy', cableType.trim() || circuit.cableType]
        .filter(Boolean)
        .join(' · ')
    : 'Nieprzypisany do obwodu';
  const armSummary =
    [armLength && `dł. ${armLength.replace('.', ',')} m`, armHeight && `wys. ${armHeight.replace('.', ',')} m`, armType.trim()]
      .filter(Boolean)
      .join(' · ') || 'Długość, wysokość, typ';
  const poleSummary = [inventoryId.trim(), name.trim()].filter(Boolean).join(' · ') || 'Nr inwentarzowy, opis';
  const locationSummary = [
    point?.address && !moved ? streetLine(point.address) : null,
    nearest ? `najbliższy ${nearest.point.number ?? pointTitle(nearest.point, idx)} (${formatDistance(nearest.distance)})` : null,
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <aside className="panel" aria-label={point ? 'Edycja słupa' : 'Nowy słup'}>
      <header className="panel-head">
        <h2 className="panel-title">
          {circuit && <span className="panel-title-dot" style={{ background: circuitColor(circuit.number) }} />}
          <span className="tabular">{point ? fullLabel ?? title : 'Nowy słup'}</span>
          <span className={`badge ${status === 'planned' ? 'badge-orange' : 'badge-teal'}`}>
            {status === 'planned' ? 'Projektowany' : 'Istniejący'}
          </span>
        </h2>
        <button className="btn btn-ghost btn-icon btn-sm" onClick={onClose} aria-label="Zamknij">
          <X size={16} strokeWidth={1.75} />
        </button>
      </header>

      <form className="panel-form" onSubmit={submit}>
        <div className="panel-body">
          {point ? (
            <Photo owner="points" item={point} />
          ) : (
            <Photo owner="points" item={null} staged={stagedPhoto} onStage={setStagedPhoto} />
          )}
          {/* ---------- Karta słupa: najważniejsze w jednym rzucie oka ---------- */}
          <div className="pole-card">
            <div className={point?.address && !moved ? 'pole-card-address' : 'pole-card-address panel-info-muted'}>
              <MapPin size={14} strokeWidth={1.75} />
              {[point && !moved ? point.address : addressText, name.trim()].filter(Boolean).join(' · ')}
            </div>
            <div className="stat-tiles">
              <div className="stat-tile">
                <div className="stat-tile-label">Oprawy</div>
                <div className="stat-tile-value">{fx.main}</div>
                <div className="stat-tile-sub">{fx.sub}</div>
              </div>
              <div className="stat-tile">
                <div className="stat-tile-label">Fazy</div>
                <div className="stat-tile-value tabular">{phasesText}</div>
              </div>
              <div className={`stat-tile ${overload ? 'stat-tile-warn' : ''}`} title={overload ? 'Możliwe przeciążenie zabezpieczenia' : undefined}>
                <div className="stat-tile-label">Zabezpieczenie</div>
                <div className="stat-tile-value tabular">{fuse != null ? `${fuse} A` : '—'}</div>
                <div className="stat-tile-sub">{overload ? `przeciążenie ${overload.phase}` : circuit ? circuitLabel(circuit) : 'bez obwodu'}</div>
              </div>
            </div>
            {point && (
              <div className="pole-card-meta">
                <span className="tabular">{point.scanCount}</span> {point.scanCount === 1 ? 'skan' : 'skanów'}
                {point.lastScanAt && <span title={fullDate(point.lastScanAt)}> · ostatni {timeAgo(point.lastScanAt)}</span>}
                {fedCount > 0 && (
                  <>
                    {' '}· zasila dalej <span className="tabular">{fedCount}</span> {fedCount === 1 ? 'słup' : 'słupów'}
                  </>
                )}
              </div>
            )}
          </div>

          {/* ---------- Zasilanie ---------- */}
          <Section id="power" title="Zasilanie" summary={powerSummary} {...sections}>
            <div className="field-row">
              <label className="field">
                <span className="label">Szafa SOU</span>
                <select className="select" value={cabinetId ?? ''} onChange={(e) => changeCabinet(e.target.value)}>
                  <option value="">— brak —</option>
                  {cabinets.map((c) => (
                    <option key={c.id} value={c.id}>
                      {cabinetLabel(c)}
                      {c.name ? ` · ${c.name}` : ''}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                <span className="label">Obwód</span>
                <select
                  className="select"
                  value={circuitId ?? ''}
                  onChange={(e) => changeCircuit(e.target.value)}
                  disabled={!cabinet}
                >
                  <option value="">—</option>
                  {cabinet?.circuits.map((c) => (
                    <option key={c.id} value={c.id}>
                      {circuitLabel(c)}
                      {c.description ? ` · ${c.description}` : ''}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <div className="field-row">
              <label className="field">
                <span className="label">Wartość zabezpieczenia</span>
                <FuseSelect
                  key={circuit?.id ?? 'none'}
                  value={fuse}
                  onChange={(value) => circuit && setFuseEdit({ circuitId: circuit.id, value })}
                  disabled={!circuit}
                />
              </label>
              <span />
            </div>
            {circuit && fuseChanged && (
              <p className="panel-hint panel-hint-tight panel-hint-warn">
                Zmiana dotyczy całego obwodu {circuitLabel(circuit)} (<span className="tabular">{circuitPoles}</span>{' '}
                {circuitPoles === 1 ? 'słup' : 'słupów'}).
              </p>
            )}
            {overload && (
              <p className="panel-hint panel-hint-tight panel-hint-warn">
                Możliwe przeciążenie: faza {overload.phase} pobiera ok.{' '}
                <span className="tabular">{overload.amps.toFixed(1).replace('.', ',')} A</span> przy wkładce {fuse} A.
                Wartość orientacyjna (moc / 230 V, zapisane oprawy).
              </p>
            )}
            {cabinets.length === 0 && (
              <p className="panel-hint">Brak szaf. Przełącz dodawanie na „SOU” i kliknij na mapie, aby dodać szafę.</p>
            )}

            {circuit && (
              <>
                <div className="field">
                  <span className="label">Zasilany z</span>
                  <div className="input-group">
                    <select
                      className="select"
                      value={parentId ?? ''}
                      onChange={(e) => changeParent(e.target.value || null)}
                    >
                      <option value="">Bezpośrednio z szafy {cabinetLabel(circuit.cabinet)}</option>
                      {parentOptions.map((p) => (
                        <option key={p.id} value={p.id}>
                          {pointTitle(p, idx)}
                          {p.name ? ` · ${p.name}` : ''}
                        </option>
                      ))}
                    </select>
                    {onRequestPick &&
                      (picking ? (
                        <button type="button" className="btn btn-secondary btn-active" onClick={onCancelPick}>
                          Anuluj
                        </button>
                      ) : (
                        <button type="button" className="btn btn-secondary" onClick={pickOnMap} title="Wskaż słup na mapie">
                          <Crosshair size={14} strokeWidth={1.75} />
                          Wskaż
                        </button>
                      ))}
                  </div>
                  {picking && <p className="panel-hint panel-hint-tight">Kliknij na mapie słup, z którego zasilany jest ten słup.</p>}
                </div>

                <div className="field">
                  <span className="label">
                    Numer słupa w obwodzie
                    <span className="label-info" title="Numeracja rośnie od szafy. Odgałęzienie od słupa 8 to 8/1, 8/2…">
                      <Info size={13} strokeWidth={1.75} />
                    </span>
                  </span>
                  <div className="input-group">
                    <span className="input-prefix tabular">
                      {circuit.cabinet.number}/{toRoman(circuit.number)}/
                    </span>
                    <input
                      className="input tabular"
                      value={number}
                      onChange={(e) => {
                        setNumber(e.target.value);
                        setNumberTouched(true);
                      }}
                      placeholder="np. 8/2/1"
                      maxLength={40}
                    />
                  </div>
                  {chips.length > 0 && (
                    <div className="chips">
                      {chips.map((c) => (
                        <button
                          key={c.label}
                          type="button"
                          className="chip"
                          onClick={() => {
                            setNumber(c.value);
                            setNumberTouched(true);
                          }}
                        >
                          {c.label}: <span className="tabular">{c.value}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <div className="field-row">
                  <label className="field">
                    <span className="label">Kabel — długość (m)</span>
                    <input
                      className="input tabular"
                      inputMode="decimal"
                      value={cableLength}
                      onChange={(e) => setCableLength(e.target.value)}
                      placeholder={estimatedCable != null ? `≈ ${estimatedCable} z mapy` : ''}
                    />
                  </label>
                  <label className="field">
                    <span className="label">Typ kabla</span>
                    <input
                      className="input"
                      value={cableType}
                      onChange={(e) => setCableType(e.target.value)}
                      // puste pole = kabel z obwodu
                      placeholder={circuit.cableType ? `z obwodu: ${circuit.cableType}` : 'np. YAKXS 4x35'}
                      maxLength={100}
                    />
                  </label>
                </div>

                <div className="field">
                  <span className="label">Droga zasilania</span>
                  <div className="path">
                    <span className="path-node path-sou">{cabinetLabel(circuit.cabinet)}</span>
                    <span className="path-node path-circuit">{circuitLabel(circuit)}</span>
                    {(point ? path : parentPoint ? pathFromCabinet(parentPoint, idx) : []).map((p) => (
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
                    <span className="path-node path-current tabular">{number || '?'}</span>
                  </div>
                </div>
              </>
            )}
          </Section>

          {/* ---------- Oprawy ---------- */}
          <Section id="fixtures" title="Oprawy" summary={`${fx.main}${fx.sub ? ` · ${fx.sub}` : ''}`} {...sections}>
            {fixtures.length > 0 && (
              <div className="fixtures">
                {fixtures.map((f, i) => (
                  <div key={f.key} className="spec-item form-item">
                    <div className="spec-item-head">
                      <span className="tabular">Oprawa {f.suffix || (fixtures.length > 1 ? i + 1 : '')}</span>
                      <span className="spacer" />
                      <button
                        type="button"
                        className="btn btn-ghost btn-icon btn-sm"
                        onClick={() => setFixtures((list) => list.filter((x) => x.key !== f.key))}
                        aria-label="Usuń oprawę"
                      >
                        <X size={14} strokeWidth={1.75} />
                      </button>
                    </div>
                    <label className="row-field">
                      <span>Indeks</span>
                      <input
                        className="input input-sm tabular"
                        value={f.suffix ?? ''}
                        onChange={(e) => updateFixture(f.key, { suffix: e.target.value || null })}
                        placeholder="—"
                        maxLength={5}
                      />
                    </label>
                    <label className="row-field">
                      <span>Faza</span>
                      <select
                        className="select select-sm"
                        value={f.phase ?? ''}
                        onChange={(e) => updateFixture(f.key, { phase: (e.target.value || null) as Phase | null })}
                      >
                        <option value="">—</option>
                        {PHASES.map((ph) => (
                          <option key={ph} value={ph}>
                            {ph}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="row-field">
                      <span>Moc (W)</span>
                      <input
                        className="input input-sm tabular"
                        type="number"
                        min={0}
                        value={f.powerW ?? ''}
                        onChange={(e) => updateFixture(f.key, { powerW: e.target.value === '' ? null : Number(e.target.value) })}
                        placeholder="—"
                      />
                    </label>
                    <div className="row-field">
                      <span>Typ</span>
                      <div className="radios" role="radiogroup" aria-label="Typ oprawy">
                        {FIXTURE_TYPES.map((t) => (
                          <label key={t.value} className="radio">
                            <input
                              type="radio"
                              name={`fixture-type-${f.key}`}
                              checked={f.type === t.value}
                              onChange={() => updateFixture(f.key, { type: t.value })}
                            />
                            {t.label}
                          </label>
                        ))}
                      </div>
                    </div>
                    {f.type === 'other' && (
                      <label className="row-field">
                        <span>Opis typu</span>
                        <input
                          className="input input-sm"
                          value={f.model}
                          onChange={(e) => updateFixture(f.key, { model: e.target.value })}
                          placeholder="Jaki typ? (opcjonalnie)"
                          maxLength={200}
                        />
                      </label>
                    )}
                      <label className="row-field">
                        <span>Wys. zawieszenia (m)</span>
                        <input
                          className="input input-sm tabular"
                          type="number"
                          step="any"
                          min={0}
                          max={100}
                          value={f.mountHeight ?? ''}
                          onChange={(e) => updateFixture(f.key, { mountHeight: numOrNull(e.target.value) })}
                          // puste pole = słup + wysięgnik
                          placeholder={mountAuto != null ? `${String(mountAuto).replace('.', ',')} auto` : '—'}
                        />
                      </label>
                      <label className="row-field">
                        <span>Własność</span>
                        <select
                          className="select select-sm"
                          value={f.ownership ?? ''}
                          onChange={(e) => updateFixture(f.key, { ownership: (e.target.value || null) as FixtureOwnership | null })}
                        >
                          <option value="">—</option>
                          {FIXTURE_OWNERSHIPS.map((o) => (
                            <option key={o.value} value={o.value}>
                              {o.label}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="row-field">
                        <span>Barwa (K)</span>
                        <input
                          className="input input-sm tabular"
                          type="number"
                          min={0}
                          value={f.colorTempK ?? ''}
                          onChange={(e) => updateFixture(f.key, { colorTempK: numOrNull(e.target.value) })}
                          placeholder="—"
                        />
                      </label>
                      <label className="row-field">
                        <span>Strumień (lm)</span>
                        <input
                          className="input input-sm tabular"
                          type="number"
                          min={0}
                          value={f.lumens ?? ''}
                          onChange={(e) => updateFixture(f.key, { lumens: numOrNull(e.target.value) })}
                          placeholder="—"
                        />
                      </label>
                      <label className="row-field">
                        <span>Producent</span>
                        <input
                          className="input input-sm"
                          list="fixture-manufacturers"
                          value={f.manufacturer ?? ''}
                          onChange={(e) => updateFixture(f.key, { manufacturer: e.target.value || null })}
                          placeholder="—"
                          maxLength={200}
                        />
                      </label>
                      <label className="row-field">
                        <span>Typ soczewki</span>
                        <input
                          className="input input-sm"
                          value={f.lensType ?? ''}
                          onChange={(e) => updateFixture(f.key, { lensType: e.target.value || null })}
                          placeholder="—"
                          maxLength={200}
                        />
                      </label>
                  </div>
                ))}
              </div>
            )}
            <datalist id="fixture-manufacturers">
              {manufacturers.map((m) => (
                <option key={m} value={m} />
              ))}
            </datalist>
            <button type="button" className="btn btn-secondary btn-sm btn-start" onClick={addFixture}>
              <Plus size={14} strokeWidth={1.75} />
              Dodaj oprawę
            </button>
          </Section>

          {/* ---------- Wysięgnik ---------- */}
          <Section id="arm" title="Wysięgnik" summary={armSummary} {...sections}>
            <div className="field-row">
              <label className="field">
                <span className="label">Długość (m)</span>
                <input
                  className="input tabular"
                  type="number"
                  step="any"
                  min={0}
                  max={100}
                  value={armLength}
                  onChange={(e) => setArmLength(e.target.value)}
                  placeholder="np. 1,5"
                />
              </label>
              <label className="field">
                <span className="label">Wysokość (m)</span>
                <input
                  className="input tabular"
                  type="number"
                  step="any"
                  min={0}
                  max={100}
                  value={armHeight}
                  onChange={(e) => setArmHeight(e.target.value)}
                  placeholder="np. 1"
                />
              </label>
            </div>
            <label className="field">
              <span className="label">Typ</span>
              <input
                className="input"
                value={armType}
                onChange={(e) => setArmType(e.target.value)}
                placeholder="np. jednoramienny"
                maxLength={100}
              />
            </label>
          </Section>

          {/* ---------- Słup ---------- */}
          <Section id="pole" title="Słup" summary={poleSummary} {...sections}>
            <div className="field-row">
              <label className="field">
                <span className="label">Stan</span>
                <select className="select" value={status} onChange={(e) => setStatus(e.target.value as PointStatus)}>
                  <option value="existing">Istniejący</option>
                  <option value="planned">Projektowany</option>
                </select>
              </label>
              <label className="field">
                <span className="label">Nr inwentarzowy</span>
                <input
                  className="input tabular"
                  value={inventoryId}
                  onChange={(e) => setInventoryId(e.target.value)}
                  placeholder="np. OU-14582"
                  maxLength={60}
                />
              </label>
            </div>
            <div className="field-row">
              <label className="field">
                <span className="label">Typ słupa</span>
                <select
                  className="select"
                  value={poleType ?? ''}
                  onChange={(e) => setPoleType((e.target.value || null) as PoleType | null)}
                >
                  <option value="">—</option>
                  {POLE_TYPES.map((t) => (
                    <option key={t.value} value={t.value}>
                      {t.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                <span className="label">Wysokość (m)</span>
                <input
                  className="input tabular"
                  type="number"
                  step="any"
                  min={0}
                  max={100}
                  value={height}
                  onChange={(e) => setHeight(e.target.value)}
                  placeholder="np. 8"
                />
              </label>
            </div>
            {poleType === 'other' && (
              <label className="field">
                <span className="label">Jaki typ słupa?</span>
                <input
                  className="input"
                  value={poleTypeOther}
                  onChange={(e) => setPoleTypeOther(e.target.value)}
                  placeholder="opcjonalnie"
                  maxLength={200}
                />
              </label>
            )}
            <label className="field">
              <span className="label">Opis / lokalizacja</span>
              <input
                className="input"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="np. ul. Wodzisławska, przy przejściu"
                maxLength={200}
              />
            </label>
          </Section>

          {/* ---------- Lokalizacja ---------- */}
          <Section id="location" title="Lokalizacja" summary={locationSummary || 'Adres, współrzędne'} {...sections}>
            <div className="panel-info-row">
              <MapPin size={14} strokeWidth={1.75} />
              <div>
                <div className="panel-info-label">Adres</div>
                <div className={point?.address && !moved ? 'panel-info-value' : 'panel-info-muted'}>{addressText}</div>
              </div>
            </div>
            <div className="panel-info-row">
              <Navigation size={14} strokeWidth={1.75} />
              <div>
                <div className="panel-info-label">Najbliższy słup</div>
                {nearest ? (
                  <button
                    type="button"
                    className="panel-info-link"
                    onClick={() => onSelectPoint?.(nearest.point)}
                    disabled={!onSelectPoint}
                  >
                    {pointTitle(nearest.point, idx)}
                    <span className="panel-info-muted tabular"> · {formatDistance(nearest.distance)}</span>
                  </button>
                ) : (
                  <div className="panel-info-muted">Brak innych słupów</div>
                )}
              </div>
            </div>
            <div className="field-row">
              <label className="field">
                <span className="label">Szerokość</span>
                <input
                  className="input tabular"
                  type="number"
                  step="any"
                  min={-90}
                  max={90}
                  defaultValue={coords.lat}
                  key={`lat-${coords.lat}`}
                  onBlur={(e) => setCoord('lat', e.target.value)}
                  required
                />
              </label>
              <label className="field">
                <span className="label">Długość</span>
                <input
                  className="input tabular"
                  type="number"
                  step="any"
                  min={-180}
                  max={180}
                  defaultValue={coords.lng}
                  key={`lng-${coords.lng}`}
                  onBlur={(e) => setCoord('lng', e.target.value)}
                  required
                />
              </label>
            </div>
            {onRequestPick && (
              <p className="panel-hint panel-hint-tight">
                {point ? 'Przeciągnij pinezkę na mapie, aby zmienić położenie.' : 'Kliknij na mapie albo przeciągnij pinezkę.'}
              </p>
            )}
          </Section>

          {/* ---------- Szczegóły ---------- */}
          <Section
            id="details"
            title="Szczegóły"
            summary={content.trim() ? 'Treść po skanie, ID, daty' : 'Brak treści po skanie · ID, daty'}
            {...sections}
          >
            <label className="field">
              <span className="label">Treść wyświetlana po skanie</span>
              <textarea
                className="textarea textarea-sm"
                value={content}
                onChange={(e) => setContent(e.target.value)}
                placeholder="Dowolny tekst…"
                rows={4}
              />
            </label>
            {point && (
              <dl className="panel-meta">
                <div>
                  <dt>Utworzono</dt>
                  <dd>{fullDate(point.createdAt)}</dd>
                </div>
                <div>
                  <dt>Ostatni skan</dt>
                  <dd title={fullDate(point.lastScanAt)}>{timeAgo(point.lastScanAt)}</dd>
                </div>
                <div>
                  <dt>ID</dt>
                  <dd className="panel-id">{point.id}</dd>
                </div>
              </dl>
            )}
          </Section>
        </div>

        {/* ---------- Akcje: zawsze widoczne ---------- */}
        <div className="panel-foot">
          {error && <p className="form-error">{error}</p>}
          {confirmDelete && fedCount > 0 && (
            <p className="panel-hint panel-hint-tight">Słupy zasilane z tego słupa zostaną podpięte pod jego poprzednika.</p>
          )}
          <div className="panel-actions">
            <button className="btn btn-primary" disabled={save.isPending}>
              {save.isPending ? 'Zapisywanie…' : point ? 'Zapisz' : 'Dodaj słup'}
            </button>
            {onCancelEdit && (
              <button type="button" className="btn btn-secondary" onClick={onCancelEdit}>
                Anuluj
              </button>
            )}
            {point && (
              <Link className="btn btn-secondary" to={`/admin/qr?p=${point.id}`}>
                <QrCode size={14} strokeWidth={1.75} />
                QR
              </Link>
            )}
            <span className="spacer" />
            {dirty && (
              <span className="dirty-mark">
                <span className="dot dot-orange" /> niezapisane
              </span>
            )}
            {point &&
              (confirmDelete ? (
                <button type="button" className="btn btn-primary" onClick={() => remove.mutate()} disabled={remove.isPending}>
                  Potwierdź usunięcie
                </button>
              ) : (
                <button
                  type="button"
                  className="btn btn-danger btn-icon"
                  onClick={() => setConfirmDelete(true)}
                  aria-label="Usuń słup"
                >
                  <Trash2 size={14} strokeWidth={1.75} />
                </button>
              ))}
          </div>
        </div>
      </form>
    </aside>
  );
}
