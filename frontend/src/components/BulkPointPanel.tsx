import { useState, type FormEvent, type ReactNode } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { X } from 'lucide-react';
import { api } from '../lib/api';
import { compareNumbers, FIXTURE_OWNERSHIPS, FIXTURE_TYPES, pointTitle } from '../lib/network';
import { useNetwork } from '../lib/queries';
import type { BulkPointsInput, FixtureOwnership, FixtureType, Point, PointStatus } from '../lib/types';
import { useToast } from './Toast';

interface Props {
  points: Point[];
  onRemove: (id: string) => void;
  onClose: () => void;
}

/** Zmienione pola. Brak klucza = bez zmian. */
interface Changes {
  status?: PointStatus;
  cableType?: string;
  powerW?: string;
  type?: FixtureType | null;
  model?: string;
  ownership?: FixtureOwnership | null;
  colorTempK?: string;
  lumens?: string;
  manufacturer?: string;
}

const MIXED: unique symbol = Symbol('mixed');
/** Wspólna wartość albo MIXED, gdy się różnią. */
function common<T>(values: T[]): T | typeof MIXED | undefined {
  if (!values.length) return undefined;
  return values.every((v) => v === values[0]) ? values[0] : MIXED;
}

/** Wartość do pola formularza: przy różnych wartościach puste (placeholder mówi „— różne —”). */
const plain = (v: string | number | null | undefined | typeof MIXED) => (v === MIXED || v == null ? '' : v);

const TYPE_NONE = 'none';
const KEEP = '';

export function BulkPointPanel({ points, onRemove, onClose }: Props) {
  const qc = useQueryClient();
  const toast = useToast();
  const { idx } = useNetwork();
  const [changes, setChanges] = useState<Changes>({});
  const [error, setError] = useState<string | null>(null);

  const allFixtures = points.flatMap((p) => p.fixtures);
  const cur = {
    status: common(points.map((p) => p.status)),
    cableType: common(points.map((p) => p.cableType ?? '')),
    powerW: common(allFixtures.map((f) => f.powerW)),
    type: common(allFixtures.map((f) => f.type)),
    model: common(allFixtures.filter((f) => f.type === 'other').map((f) => f.model)),
    ownership: common(allFixtures.map((f) => f.ownership)),
    colorTempK: common(allFixtures.map((f) => f.colorTempK)),
    lumens: common(allFixtures.map((f) => f.lumens)),
    manufacturer: common(allFixtures.map((f) => f.manufacturer ?? '')),
  } as const; // as const: inaczej unique symbol MIXED poszerza się do symbol
  const multiFixture = points.filter((p) => p.fixtures.length > 1).length;
  const bare = points.filter((p) => p.fixtures.length === 0).length;
  const effectiveType = 'type' in changes ? changes.type : cur.type;
  const changed = Object.keys(changes) as (keyof Changes)[];

  const set = <K extends keyof Changes>(key: K, value: Changes[K]) => setChanges((c) => ({ ...c, [key]: value }));
  const reset = (key: keyof Changes) => setChanges(({ [key]: _drop, ...rest }) => rest);

  const save = useMutation({
    mutationFn: () => {
      const fixture: NonNullable<BulkPointsInput['fixture']> = {};
      if ('powerW' in changes) fixture.powerW = changes.powerW ? Number(changes.powerW) : null;
      if ('type' in changes) fixture.type = changes.type ?? null;
      if ('ownership' in changes) fixture.ownership = changes.ownership ?? null;
      if ('colorTempK' in changes) fixture.colorTempK = changes.colorTempK ? Number(changes.colorTempK) : null;
      if ('lumens' in changes) fixture.lumens = changes.lumens ? Number(changes.lumens) : null;
      if ('manufacturer' in changes) fixture.manufacturer = changes.manufacturer?.trim() || null;
      if ('model' in changes || ('type' in changes && changes.type === 'other')) fixture.model = changes.model ?? String(plain(cur.model)); // to, co widać w polu
      return api.bulkUpdatePoints({
        ids: points.map((p) => p.id),
        ...('status' in changes ? { status: changes.status } : {}),
        ...('cableType' in changes ? { cableType: changes.cableType?.trim() || null } : {}),
        ...(Object.keys(fixture).length ? { fixture } : {}),
      });
    },
    onSuccess: ({ updated }) => {
      qc.invalidateQueries({ queryKey: ['points'] });
      toast(`Zapisano zmiany na ${updated} ${onPoles(updated)}`);
      setChanges({});
    },
    onError: (err) => setError(err.message),
  });

  function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    save.mutate();
  }

  const sorted = [...points].sort(
    (a, b) => (a.circuitId ?? '').localeCompare(b.circuitId ?? '') || compareNumbers(a.number, b.number),
  );

  return (
    <aside className="panel" aria-label="Edycja wielu słupów">
      <header className="panel-head">
        <h2 className="panel-title">
          Zaznaczono <span className="tabular">{points.length}</span> {poles(points.length)}
        </h2>
        <button className="btn btn-ghost btn-icon btn-sm" onClick={onClose} aria-label="Zakończ zaznaczanie">
          <X size={16} strokeWidth={1.75} />
        </button>
      </header>

      <form className="panel-body" onSubmit={submit}>
        <section className="panel-section">
          <h3 className="panel-section-title">
            Zaznaczone słupy
            <span className="panel-section-meta tabular">{allFixtures.length} opr.</span>
          </h3>
          <div className="chips">
            {sorted.map((p) => (
              <span key={p.id} className="chip chip-static">
                <span className="tabular">{pointTitle(p, idx)}</span>
                <button
                  type="button"
                  className="chip-remove"
                  onClick={() => onRemove(p.id)}
                  aria-label={`Odznacz ${pointTitle(p, idx)}`}
                >
                  <X size={12} strokeWidth={1.75} />
                </button>
              </span>
            ))}
          </div>
          <p className="panel-hint panel-hint-tight">
            Pola z „— różne —” mają różne wartości na zaznaczonych słupach. Zapisujemy tylko pola, które zmienisz.
          </p>
        </section>

        <section className="panel-section">
          <h3 className="panel-section-title">Oprawy</h3>
          {multiFixture > 0 && (
            <p className="panel-hint panel-hint-tight">
              Słupy z kilkoma oprawami: <span className="tabular">{multiFixture}</span>. Zmiana obejmie wszystkie oprawy.
            </p>
          )}
          {bare > 0 && (
            <p className="panel-hint panel-hint-tight">
              Słupy bez oprawy: <span className="tabular">{bare}</span>. Dostaną nową oprawę z tymi parametrami.
            </p>
          )}
          <div className="field-row">
            <Field label="Typ" dirty={'type' in changes} onReset={() => reset('type')}>
              <select
                className="select"
                value={'type' in changes ? changes.type ?? TYPE_NONE : KEEP}
                onChange={(e) =>
                  e.target.value === KEEP
                    ? reset('type')
                    : set('type', e.target.value === TYPE_NONE ? null : (e.target.value as FixtureType))
                }
              >
                <option value={KEEP}>{show(cur.type, (t) => FIXTURE_TYPES.find((x) => x.value === t)?.label ?? '—')}</option>
                <option value={TYPE_NONE}>— nie określono —</option>
                {FIXTURE_TYPES.map((t) => (
                  <option key={t.value} value={t.value}>
                    {t.label}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Moc W" dirty={'powerW' in changes} onReset={() => reset('powerW')}>
              <input
                className="input tabular"
                type="number"
                min={0}
                value={'powerW' in changes ? changes.powerW : plain(cur.powerW)}
                onChange={(e) => set('powerW', e.target.value)}
                placeholder={cur.powerW === MIXED ? '— różne —' : '—'}
              />
            </Field>
          </div>
          {effectiveType === 'other' && (
            <Field label="Jaki typ?" dirty={'model' in changes} onReset={() => reset('model')}>
              <input
                className="input"
                value={'model' in changes ? changes.model : plain(cur.model)}
                onChange={(e) => set('model', e.target.value)}
                placeholder={cur.model === MIXED ? '— różne —' : 'opcjonalnie'}
                maxLength={200}
              />
            </Field>
          )}
          <div className="field-row">
            <Field label="Własność" dirty={'ownership' in changes} onReset={() => reset('ownership')}>
              <select
                className="select"
                value={'ownership' in changes ? changes.ownership ?? TYPE_NONE : KEEP}
                onChange={(e) =>
                  e.target.value === KEEP
                    ? reset('ownership')
                    : set('ownership', e.target.value === TYPE_NONE ? null : (e.target.value as FixtureOwnership))
                }
              >
                <option value={KEEP}>{show(cur.ownership, (o) => FIXTURE_OWNERSHIPS.find((x) => x.value === o)?.label ?? '—')}</option>
                <option value={TYPE_NONE}>— nie określono —</option>
                {FIXTURE_OWNERSHIPS.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Producent" dirty={'manufacturer' in changes} onReset={() => reset('manufacturer')}>
              <input
                className="input"
                value={'manufacturer' in changes ? changes.manufacturer : plain(cur.manufacturer)}
                onChange={(e) => set('manufacturer', e.target.value)}
                placeholder={cur.manufacturer === MIXED ? '— różne —' : '—'}
                maxLength={200}
              />
            </Field>
          </div>
          <div className="field-row">
            <Field label="Barwa K" dirty={'colorTempK' in changes} onReset={() => reset('colorTempK')}>
              <input
                className="input tabular"
                type="number"
                min={0}
                value={'colorTempK' in changes ? changes.colorTempK : plain(cur.colorTempK)}
                onChange={(e) => set('colorTempK', e.target.value)}
                placeholder={cur.colorTempK === MIXED ? '— różne —' : '—'}
              />
            </Field>
            <Field label="Strumień lm" dirty={'lumens' in changes} onReset={() => reset('lumens')}>
              <input
                className="input tabular"
                type="number"
                min={0}
                value={'lumens' in changes ? changes.lumens : plain(cur.lumens)}
                onChange={(e) => set('lumens', e.target.value)}
                placeholder={cur.lumens === MIXED ? '— różne —' : '—'}
              />
            </Field>
          </div>
          <p className="panel-hint panel-hint-tight">
            Fazę i wysokość zawieszenia ustawiasz na każdym słupie osobno.
          </p>
        </section>

        <section className="panel-section">
          <h3 className="panel-section-title">Słup</h3>
          <div className="field-row">
            <Field label="Stan" dirty={'status' in changes} onReset={() => reset('status')}>
              <select
                className="select"
                value={changes.status ?? KEEP}
                onChange={(e) => (e.target.value === KEEP ? reset('status') : set('status', e.target.value as PointStatus))}
              >
                <option value={KEEP}>{show(cur.status, (s) => (s === 'planned' ? 'Projektowany' : 'Istniejący'))}</option>
                <option value="existing">Istniejący</option>
                <option value="planned">Projektowany</option>
              </select>
            </Field>
            <Field label="Typ kabla" dirty={'cableType' in changes} onReset={() => reset('cableType')}>
              <input
                className="input"
                value={'cableType' in changes ? changes.cableType : plain(cur.cableType)}
                onChange={(e) => set('cableType', e.target.value)}
                placeholder={cur.cableType === MIXED ? '— różne —' : 'np. YAKXS 4x35'}
                maxLength={100}
              />
            </Field>
          </div>
        </section>

        {error && <p className="form-error">{error}</p>}

        <div className="panel-actions">
          <button className="btn btn-primary" disabled={save.isPending || changed.length === 0}>
            {save.isPending
              ? 'Zapisywanie…'
              : changed.length
                ? `Zapisz ${changed.length} ${changed.length === 1 ? 'zmianę' : changed.length < 5 ? 'zmiany' : 'zmian'} na ${points.length} ${onPoles(points.length)}`
                : 'Brak zmian'}
          </button>
          {changed.length > 0 && (
            <button type="button" className="btn btn-secondary" onClick={() => setChanges({})}>
              Cofnij
            </button>
          )}
        </div>
      </form>
    </aside>
  );
}

function Field({ label, dirty, onReset, children }: { label: string; dirty: boolean; onReset: () => void; children: ReactNode }) {
  return (
    <label className={`field ${dirty ? 'field-dirty' : ''}`}>
      <span className="label">
        {label}
        {dirty && (
          <button type="button" className="field-reset" onClick={onReset}>
            cofnij
          </button>
        )}
      </span>
      {children}
    </label>
  );
}

/** Etykieta opcji „bez zmian”: wspólna wartość albo „— różne —”. */
function show<T>(v: T | typeof MIXED | undefined, label: (v: T) => string) {
  return v === MIXED ? '— różne —' : v === undefined ? '—' : label(v);
}

function poles(n: number) {
  const few = n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14);
  return n === 1 ? 'słup' : few ? 'słupy' : 'słupów';
}

const onPoles = (n: number) => (n === 1 ? 'słupie' : 'słupach');
