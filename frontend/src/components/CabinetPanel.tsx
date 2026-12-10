import { useEffect, useState, type FormEvent } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { MapPin, PenLine, Plus, Trash2, X } from 'lucide-react';
import { api } from '../lib/api';
import { fullDate } from '../lib/format';
import { cabinetLabel, circuitColor, circuitStats, formatPower, fuseOverload, OPERATIONS, OWNERSHIPS, PHASES, toRoman } from '../lib/network';
import { useNetwork } from '../lib/queries';
import type { Cabinet, CabinetInput, Operation, Ownership } from '../lib/types';
import type { Coords } from './PointPanel';
import { Photo } from './Photo';
import { CabinetCard } from './CabinetCard';
import type { PreparedPhoto } from '../lib/image';
import { useToast } from './Toast';
import { FuseSelect } from './FuseSelect';
import { Section, useOpenSections } from './Fold';

interface Props {
  /** null = nowa szafa */
  cabinet: Cabinet | null;
  coords: Coords;
  onCoordsChange: (c: Coords) => void;
  onClose: () => void;
  onSaved?: (c: Cabinet) => void;
  /** Start trybu rysowania obwodu na mapie. */
  onDrawCircuit?: (circuitId: string) => void;
  /** Zaznacza wszystkie słupy obwodu do wspólnej edycji. */
  onSelectCircuit?: (circuitId: string) => void;
}

type CircuitRow = { key: number; id?: string; number: string; description: string; fuseA: number | null; cableType: string };
let rowKey = 0;

/** Panel szafy: domyślnie karta do przeczytania, „Edytuj” przełącza na formularz. Nowa szafa od razu w formularzu. */
export function CabinetPanel(props: Props) {
  const { cabinet, coords, onCoordsChange, onSaved } = props;
  const [editing, setEditing] = useState(!cabinet);
  // Przeciągnięcie pinezki na mapie zmienia położenie, więc pokazujemy formularz z przyciskiem „Zapisz”.
  const moved = !!cabinet && (cabinet.lat !== coords.lat || cabinet.lng !== coords.lng);

  if (cabinet && !editing && !moved)
    return (
      <CabinetCard
        cabinet={cabinet}
        onEdit={() => setEditing(true)}
        onClose={props.onClose}
        onDrawCircuit={props.onDrawCircuit}
        onSelectCircuit={props.onSelectCircuit}
      />
    );
  return (
    <CabinetForm
      {...props}
      onCancelEdit={
        cabinet
          ? () => {
              setEditing(false);
              onCoordsChange({ lat: cabinet.lat, lng: cabinet.lng });
            }
          : undefined
      }
      onSaved={(c) => {
        setEditing(false);
        onSaved?.(c);
      }}
    />
  );
}

function CabinetForm({
  cabinet,
  coords,
  onCoordsChange,
  onClose,
  onSaved,
  onDrawCircuit,
  onSelectCircuit,
  onCancelEdit,
}: Props & { onCancelEdit?: () => void }) {
  const qc = useQueryClient();
  const toast = useToast();
  const { idx } = useNetwork();

  const [number, setNumber] = useState(cabinet?.number ?? '');
  const [name, setName] = useState(cabinet?.name ?? '');
  const [notes, setNotes] = useState(cabinet?.notes ?? '');
  const [ownership, setOwnership] = useState<Ownership | null>(cabinet?.ownership ?? null);
  const [operation, setOperation] = useState<Operation | null>(cabinet?.operation ?? null);
  const [connectionPower, setConnectionPower] = useState(cabinet?.connectionPower ?? '');
  const [clockType, setClockType] = useState(cabinet?.clockType ?? '');
  const [circuits, setCircuits] = useState<CircuitRow[]>(() =>
    cabinet
      ? cabinet.circuits.map((c) => ({
          key: ++rowKey,
          id: c.id,
          number: String(c.number),
          description: c.description,
          fuseA: c.fuseA,
          cableType: c.cableType ?? '',
        }))
      : [{ key: ++rowKey, number: '1', description: '', fuseA: null, cableType: '' }],
  );
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const moved = !!cabinet && (cabinet.lat !== coords.lat || cabinet.lng !== coords.lng);
  const addressText = !cabinet
    ? 'Zostanie pobrany po zapisie'
    : moved
      ? 'Zaktualizuje się po zapisie'
      : cabinet.address ?? 'Nie udało się ustalić adresu';

  const removedWithPoles = cabinet
    ? cabinet.circuits.filter((c) => !circuits.some((r) => r.id === c.id) && (idx.byCircuit.get(c.id)?.length ?? 0) > 0)
    : [];
  const totalPoles = cabinet ? cabinet.circuits.reduce((n, c) => n + (idx.byCircuit.get(c.id)?.length ?? 0), 0) : 0;

  function addCircuit() {
    setCircuits((list) => {
      const max = Math.max(0, ...list.map((c) => Number(c.number) || 0));
      return [...list, { key: ++rowKey, number: String(max + 1), description: '', fuseA: null, cableType: '' }];
    });
  }

  function buildInput(): CabinetInput {
    return {
      number: number.trim(),
      name: name.trim(),
      notes,
      ownership,
      operation,
      connectionPower: connectionPower.trim(),
      clockType: clockType.trim(),
      lat: coords.lat,
      lng: coords.lng,
      circuits: circuits.map((c) => ({
        ...(c.id ? { id: c.id } : {}),
        number: Number(c.number),
        description: c.description.trim(),
        fuseA: c.fuseA,
        cableType: c.cableType.trim() || null,
      })),
    };
  }
  // Stan z ostatniego zapisu: porównanie pokazuje „niezapisane”, także w zwiniętych sekcjach.
  const [savedJson, setSavedJson] = useState(() => JSON.stringify(buildInput()));
  const dirty = !!cabinet && JSON.stringify(buildInput()) !== savedJson;

  /** Zdjęcie wybrane przy tworzeniu szafy; wysyłamy je po zapisie, gdy szafa ma już id. */
  const [stagedPhoto, setStagedPhoto] = useState<PreparedPhoto | null>(null);

  const save = useMutation({
    mutationFn: async () => {
      const input = buildInput();
      const saved = await (cabinet ? api.updateCabinet(cabinet.id, input) : api.createCabinet(input));
      setSavedJson(JSON.stringify(input));
      const photoFailed =
        !cabinet &&
        !!stagedPhoto &&
        !(await api.uploadPhoto('cabinets', saved.id, stagedPhoto.full, stagedPhoto.thumb).catch(() => null));
      return { saved, photoFailed };
    },
    onSuccess: ({ saved, photoFailed }) => {
      qc.invalidateQueries({ queryKey: ['cabinets'] });
      qc.invalidateQueries({ queryKey: ['points'] });
      // Szafa jest zapisana także wtedy, gdy zdjęcie nie doszło (np. słaby zasięg).
      if (photoFailed)
        toast(`Dodano ${cabinetLabel(saved)}, ale nie udało się wysłać zdjęcia. Dodaj je ponownie ołówkiem.`, 'red');
      else toast(cabinet ? 'Zapisano szafę' : `Dodano ${cabinetLabel(saved)}`);
      onSaved?.(saved);
    },
    onError: (err) => setError(err.message),
  });

  const remove = useMutation({
    mutationFn: () => api.deleteCabinet(cabinet!.id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['cabinets'] });
      qc.invalidateQueries({ queryKey: ['points'] });
      toast('Usunięto szafę', 'red');
      onClose();
    },
    onError: (err) => setError(err.message),
  });

  function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    const nums = circuits.map((c) => Number(c.number));
    if (nums.some((n) => !Number.isInteger(n) || n < 1)) return setError('Numer obwodu musi być liczbą od 1');
    if (new Set(nums).size !== nums.length) return setError('Numery obwodów muszą być unikalne');
    save.mutate();
  }

  function setCoord(key: keyof Coords, value: string) {
    const n = Number(value);
    if (value !== '' && Number.isFinite(n)) onCoordsChange({ ...coords, [key]: n });
  }

  const sections = useOpenSections('zs_cabinet_sections', cabinet ? ['circuits'] : ['cabinet', 'circuits'], !cabinet);
  // Statystyki zapisanych obwodów; zabezpieczenie z formularza, więc ostrzeżenie reaguje od razu.
  const rows = circuits.map((c) => {
    const stats = c.id ? circuitStats(c.id, idx) : null;
    return { c, stats, overload: stats && fuseOverload(stats, c.fuseA) };
  });
  const totalFixtures = rows.reduce((n, r) => n + (r.stats?.fixtures ?? 0), 0);
  const totalPower = rows.reduce((n, r) => n + (r.stats?.powerW ?? 0), 0);
  const overloaded = rows.filter((r) => r.overload);
  const romans = circuits.map((c) => toRoman(Number(c.number) || 1)).join(' · ');
  const ownershipLabel = OWNERSHIPS.find((o) => o.value === ownership)?.label;
  const operationLabel = OPERATIONS.find((o) => o.value === operation)?.label;
  const cardMeta = [
    ownershipLabel && `Własność: ${ownershipLabel}`,
    operationLabel && `eksploatacja: ${operationLabel.toLowerCase()}`,
    clockType.trim() && `zegar: ${clockType.trim()}`,
  ]
    .filter(Boolean)
    .join(' · ');
  const cabinetSummary =
    [name.trim(), ownershipLabel, connectionPower.trim(), clockType.trim()].filter(Boolean).join(' · ') ||
    'Numer, opis, własność, moc, zegar';
  const street = cabinet?.address && !moved ? cabinet.address.split(',')[0].trim() : null;

  return (
    <aside className="panel" aria-label={cabinet ? 'Edycja szafy SOU' : 'Nowa szafa SOU'}>
      <header className="panel-head">
        <h2 className="panel-title">
          <span className="panel-title-sou" aria-hidden="true" />
          <span className="tabular">{cabinet ? cabinetLabel({ number: number.trim() || cabinet.number }) : 'Nowa szafa SOU'}</span>
        </h2>
        <button className="btn btn-ghost btn-icon btn-sm" onClick={onClose} aria-label="Zamknij">
          <X size={16} strokeWidth={1.75} />
        </button>
      </header>

      <form className="panel-form" onSubmit={submit}>
        <div className="panel-body">
          {cabinet ? (
            <Photo owner="cabinets" item={cabinet} />
          ) : (
            <Photo owner="cabinets" item={null} staged={stagedPhoto} onStage={setStagedPhoto} />
          )}
          {/* ---------- Karta szafy: najważniejsze w jednym rzucie oka ---------- */}
          <div className="pole-card">
            <div className={cabinet?.address && !moved ? 'pole-card-address' : 'pole-card-address panel-info-muted'}>
              <MapPin size={14} strokeWidth={1.75} />
              {[cabinet && !moved ? cabinet.address : addressText, name.trim()].filter(Boolean).join(' · ')}
            </div>
            <div className="stat-tiles">
              <div
                className={`stat-tile ${overloaded.length ? 'stat-tile-warn' : ''}`}
                title={overloaded.length ? 'Możliwe przeciążenie zabezpieczenia' : undefined}
              >
                <div className="stat-tile-label">Obwody</div>
                <div className="stat-tile-value tabular">{circuits.length}</div>
                <div className="stat-tile-sub tabular">
                  {overloaded.length
                    ? `przeciążenie: ${overloaded.map((r) => toRoman(Number(r.c.number) || 1)).join(', ')}`
                    : romans || 'brak'}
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
                <div className="stat-tile-sub">{connectionPower.trim() ? `przył. ${connectionPower.trim()}` : 'zainstalowana'}</div>
              </div>
            </div>
            {cardMeta && <div className="pole-card-meta">{cardMeta}</div>}
          </div>

          {/* ---------- Szafa ---------- */}
          <Section id="cabinet" title="Szafa" summary={cabinetSummary} {...sections}>
            <div className="field-row field-row-narrow">
              <label className="field">
                <span className="label">Numer szafy</span>
                <div className="input-group">
                  <span className="input-prefix">SOU-</span>
                  <input
                    className="input tabular"
                    value={number}
                    onChange={(e) => setNumber(e.target.value)}
                    placeholder="84"
                    maxLength={20}
                    autoFocus={!cabinet}
                    required
                  />
                </div>
              </label>
              <label className="field">
                <span className="label">Opis / lokalizacja</span>
                <input
                  className="input"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="np. ul. Wodzisławska"
                  maxLength={200}
                />
              </label>
            </div>
            <div className="field-row">
              <div className="field" role="radiogroup" aria-labelledby="cabinet-ownership">
                <span className="label" id="cabinet-ownership">Własność</span>
                {OWNERSHIPS.map((o) => (
                  <label key={o.value} className="radio">
                    <input type="radio" name="ownership" checked={ownership === o.value} onChange={() => setOwnership(o.value)} />
                    {o.label}
                  </label>
                ))}
              </div>
              <div className="field" role="radiogroup" aria-labelledby="cabinet-operation">
                <span className="label" id="cabinet-operation">Eksploatacja</span>
                {OPERATIONS.map((o) => (
                  <label key={o.value} className="radio">
                    <input type="radio" name="operation" checked={operation === o.value} onChange={() => setOperation(o.value)} />
                    {o.label}
                  </label>
                ))}
              </div>
            </div>
            <div className="field-row">
              <label className="field">
                <span className="label">Moc przyłączeniowa</span>
                <input
                  className="input"
                  value={connectionPower}
                  onChange={(e) => setConnectionPower(e.target.value)}
                  placeholder="np. 15 kW"
                  maxLength={100}
                />
              </label>
              <label className="field">
                <span className="label">Typ zegara</span>
                <input
                  className="input"
                  value={clockType}
                  onChange={(e) => setClockType(e.target.value)}
                  placeholder="np. astronomiczny"
                  maxLength={100}
                />
              </label>
            </div>
          </Section>

          {/* ---------- Obwody ---------- */}
          <Section
            id="circuits"
            title="Obwody"
            summary={[`${circuits.length}`, romans, overloaded.length ? 'przeciążenie' : ''].filter(Boolean).join(' · ')}
            {...sections}
          >
            <div className="circuits">
              {rows.map(({ c, stats, overload }) => {
                const n = Number(c.number) || 1;
                return (
                  <div key={c.key} className="spec-item form-item">
                    <div className="spec-item-head">
                      <span className="circuit-swatch" style={{ background: circuitColor(n) }} />
                      <span className="tabular">Obwód {toRoman(n)}</span>
                      <span className="spacer" />
                      {c.id && onDrawCircuit && (
                        <button
                          type="button"
                          className="btn btn-ghost btn-icon btn-sm"
                          onClick={() => onDrawCircuit(c.id!)}
                          title="Rysuj obwód na mapie: każde kliknięcie dodaje kolejny słup"
                          aria-label={`Rysuj obwód ${toRoman(n)} na mapie`}
                        >
                          <PenLine size={14} strokeWidth={1.75} />
                        </button>
                      )}
                      <button
                        type="button"
                        className="btn btn-ghost btn-icon btn-sm"
                        onClick={() => setCircuits((list) => list.filter((x) => x.key !== c.key))}
                        aria-label="Usuń obwód"
                      >
                        <X size={14} strokeWidth={1.75} />
                      </button>
                    </div>
                    <label className="row-field">
                      <span>Numer</span>
                      <input
                        className="input input-sm tabular"
                        type="number"
                        min={1}
                        max={99}
                        value={c.number}
                        onChange={(e) =>
                          setCircuits((list) => list.map((x) => (x.key === c.key ? { ...x, number: e.target.value } : x)))
                        }
                        required
                      />
                    </label>
                    <label className="row-field">
                      <span>Opis</span>
                      <input
                        className="input input-sm"
                        value={c.description}
                        onChange={(e) =>
                          setCircuits((list) => list.map((x) => (x.key === c.key ? { ...x, description: e.target.value } : x)))
                        }
                        placeholder="np. kier. Chopina"
                        maxLength={200}
                      />
                    </label>
                    <div className="row-field">
                      <span>Zabezpieczenie</span>
                      <FuseSelect
                        small
                        value={c.fuseA}
                        onChange={(fuseA) => setCircuits((list) => list.map((x) => (x.key === c.key ? { ...x, fuseA } : x)))}
                      />
                    </div>
                    <label className="row-field">
                      <span>Kabel obwodu</span>
                      <input
                        className="input input-sm"
                        value={c.cableType}
                        onChange={(e) =>
                          setCircuits((list) => list.map((x) => (x.key === c.key ? { ...x, cableType: e.target.value } : x)))
                        }
                        placeholder="np. YAKXS 4x35"
                        title="Słupy bez własnego typu kabla dziedziczą ten"
                        maxLength={100}
                      />
                    </label>
                    {stats && stats.poles > 0 && (
                      <div className="circuit-stats tabular">
                        {stats.poles} sł. · {stats.fixtures} opr. · {formatPower(stats.powerW)} ·{' '}
                        {stats.cableEstimated ? '≈' : ''}
                        {Math.round(stats.cableM)} m kabla
                        {overload && (
                          <span className="circuit-overload" title="Moc / 230 V; orientacyjnie">
                            przeciążenie {overload.phase}: {overload.amps.toFixed(1).replace('.', ',')} A &gt; {c.fuseA} A
                          </span>
                        )}
                        {c.id && onSelectCircuit && (
                          <button type="button" className="field-reset" onClick={() => onSelectCircuit(c.id!)}>
                            zaznacz słupy
                          </button>
                        )}
                        {stats.powerW > 0 && (
                          <span className="phase-bar" title="Obciążenie faz">
                            {PHASES.map((ph) => (
                              <span key={ph} className="phase-cell">
                                {ph} {formatPower(stats.phaseW[ph])}
                              </span>
                            ))}
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
            <button type="button" className="btn btn-secondary btn-sm btn-start" onClick={addCircuit}>
              <Plus size={14} strokeWidth={1.75} />
              Dodaj obwód
            </button>
            {removedWithPoles.length > 0 && (
              <p className="panel-hint panel-hint-tight panel-hint-warn">
                Usuwane obwody mają przypisane słupy — po zapisie staną się nieprzypisane.
              </p>
            )}
          </Section>

          {/* ---------- Lokalizacja ---------- */}
          <Section id="location" title="Lokalizacja" summary={street ?? 'Adres, współrzędne'} {...sections}>
            <div className="panel-info-row">
              <MapPin size={14} strokeWidth={1.75} />
              <div>
                <div className="panel-info-label">Adres</div>
                <div className={cabinet?.address && !moved ? 'panel-info-value' : 'panel-info-muted'}>{addressText}</div>
              </div>
            </div>
            <div className="field-row">
              <label className="field">
                <span className="label">Szerokość</span>
                <input
                  className="input tabular"
                  type="number"
                  step="any"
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
                  defaultValue={coords.lng}
                  key={`lng-${coords.lng}`}
                  onBlur={(e) => setCoord('lng', e.target.value)}
                  required
                />
              </label>
            </div>
            <p className="panel-hint panel-hint-tight">
              {cabinet ? 'Przeciągnij znacznik na mapie, aby zmienić położenie.' : 'Kliknij na mapie albo przeciągnij znacznik.'}
            </p>
          </Section>

          {/* ---------- Szczegóły ---------- */}
          <Section
            id="details"
            title="Szczegóły"
            summary={notes.trim() ? notes.trim().split('\n')[0] : 'Notatki, data utworzenia'}
            {...sections}
          >
            <label className="field">
              <span className="label">Notatki</span>
              <textarea
                className="textarea textarea-sm"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="np. typ szafy, sterownik…"
                rows={3}
              />
            </label>
            {cabinet && (
              <dl className="panel-meta">
                <div>
                  <dt>Utworzono</dt>
                  <dd>{fullDate(cabinet.createdAt)}</dd>
                </div>
              </dl>
            )}
          </Section>
        </div>

        {/* ---------- Akcje: zawsze widoczne ---------- */}
        <div className="panel-foot">
          {error && <p className="form-error">{error}</p>}
          {confirmDelete && totalPoles > 0 && (
            <p className="panel-hint panel-hint-tight panel-hint-warn">
              <span className="tabular">{totalPoles}</span> słupów z tej szafy stanie się nieprzypisanych.
            </p>
          )}
          <div className="panel-actions">
            <button className="btn btn-primary" disabled={save.isPending || !number.trim()}>
              {save.isPending ? 'Zapisywanie…' : cabinet ? 'Zapisz' : 'Dodaj szafę'}
            </button>
            {onCancelEdit && (
              <button type="button" className="btn btn-secondary" onClick={onCancelEdit}>
                Anuluj
              </button>
            )}
            <span className="spacer" />
            {dirty && (
              <span className="dirty-mark">
                <span className="dot dot-orange" /> niezapisane
              </span>
            )}
            {cabinet &&
              (confirmDelete ? (
                <button type="button" className="btn btn-primary" onClick={() => remove.mutate()} disabled={remove.isPending}>
                  Potwierdź usunięcie
                </button>
              ) : (
                <button
                  type="button"
                  className="btn btn-danger btn-icon"
                  onClick={() => setConfirmDelete(true)}
                  aria-label="Usuń szafę"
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
