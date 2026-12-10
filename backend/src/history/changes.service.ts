import { Inject, Injectable } from '@nestjs/common';
import { and, desc, eq, gt } from 'drizzle-orm';
import { DB, Database } from '../db/db.module';
import {
  changes,
  type Cabinet,
  type ChangeAction,
  type ChangeDiff,
  type ChangeEntity,
  type Circuit,
  type Fixture,
  type Point,
} from '../db/schema';
import { toRoman } from '../network/label';

/** Ile ostatnich wpisów pokazuje karta. */
const HISTORY_LIMIT = 100;

export interface ChangeEntry {
  entityType: ChangeEntity;
  entityId: string;
  action: ChangeAction;
  role: string;
  diff?: ChangeDiff[];
}

/** Historia zmian słupów i szaf. Zmiany pośrednie (np. przepięcie słupów po usunięciu poprzednika) nie są zapisywane. */
@Injectable()
export class ChangesService {
  constructor(@Inject(DB) private readonly db: Database) {}

  /** Zapisuje wpisy; „update” bez żadnej różnicy jest pomijany (zapis formularza bez zmian). */
  async log(...entries: ChangeEntry[]) {
    const rows = entries.filter((e) => e.action !== 'update' || e.diff?.length).map((e) => ({ ...e, diff: e.diff ?? [] }));
    if (rows.length) await this.db.insert(changes).values(rows);
  }

  history(entityType: ChangeEntity, entityId: string) {
    return this.db
      .select({ id: changes.id, action: changes.action, role: changes.role, changedAt: changes.changedAt, diff: changes.diff })
      .from(changes)
      .where(and(eq(changes.entityType, entityType), eq(changes.entityId, entityId)))
      .orderBy(desc(changes.changedAt))
      .limit(HISTORY_LIMIT);
  }

  async deletedSince(entityType: ChangeEntity, since: Date) {
    const rows = await this.db
      .select({ id: changes.entityId })
      .from(changes)
      .where(and(eq(changes.entityType, entityType), eq(changes.action, 'delete'), gt(changes.changedAt, since)));
    return rows.map((r) => r.id);
  }
}

const POINT_FIELDS = [
  'name', 'content', 'circuitId', 'parentId', 'number', 'inventoryId', 'status', 'poleType', 'poleTypeOther',
  'height', 'armLength', 'armHeight', 'armType', 'cableLength', 'cableType', 'photoKey',
] as const satisfies readonly (keyof Point)[];
const FIXTURE_FIELDS = [
  'suffix', 'phase', 'powerW', 'type', 'model', 'mountHeight', 'ownership', 'colorTempK', 'lumens', 'manufacturer', 'lensType',
] as const satisfies readonly (keyof Fixture)[];
const CABINET_FIELDS = [
  'number', 'name', 'notes', 'ownership', 'operation', 'connectionPower', 'clockType', 'photoKey',
] as const satisfies readonly (keyof Cabinet)[];
const CIRCUIT_FIELDS = ['number', 'description', 'fuseA', 'cableType'] as const satisfies readonly (keyof Circuit)[];

/** Położenie jako jedno pole: przesunięcie pinezki zmienia obie współrzędne naraz. */
const position = (o: { lat: number; lng: number }) => `${o.lat.toFixed(6)}, ${o.lng.toFixed(6)}`;

/** Pusty tekst i brak wartości to w UI to samo „—”, więc nie są zmianą. */
const norm = (v: unknown) => (v === '' || v === undefined ? null : v);

function diffFields<T>(before: T | undefined, after: T | undefined, fields: readonly (keyof T & string)[], group?: string) {
  const out: ChangeDiff[] = [];
  for (const field of fields) {
    const from = norm(before?.[field]);
    const to = norm(after?.[field]);
    if (from !== to) out.push({ field, ...(group ? { group } : {}), from, to });
  }
  return out;
}

type PointWithFixtures = Point & { fixtures: Fixture[] };

/** Różnice słupa: pola słupa, położenie i oprawy (po kolejności, bo zapis formularza tworzy oprawy od nowa). */
export function diffPoint(before: PointWithFixtures, after: PointWithFixtures): ChangeDiff[] {
  const out = diffFields(before, after, POINT_FIELDS);
  if (position(before) !== position(after)) out.push({ field: 'position', from: position(before), to: position(after) });
  const n = Math.max(before.fixtures.length, after.fixtures.length);
  for (let i = 0; i < n; i++) {
    const b = before.fixtures[i];
    const a = after.fixtures[i];
    const group = `Oprawa ${a?.suffix ?? b?.suffix ?? i + 1}`;
    if (!a || !b) out.push({ field: 'fixture', group, from: b ? 'jest' : null, to: a ? 'jest' : null });
    out.push(...diffFields(b, a, FIXTURE_FIELDS, group));
  }
  return out;
}

type CabinetWithCircuits = Cabinet & { circuits: Circuit[] };

/** Różnice szafy: pola szafy, położenie i obwody (po id, bo zmiana numeru obwodu zachowuje jego id). */
export function diffCabinet(before: CabinetWithCircuits, after: CabinetWithCircuits): ChangeDiff[] {
  const out = diffFields(before, after, CABINET_FIELDS);
  if (position(before) !== position(after)) out.push({ field: 'position', from: position(before), to: position(after) });
  const ids = [...new Set([...before.circuits, ...after.circuits].map((c) => c.id))];
  for (const id of ids) {
    const b = before.circuits.find((c) => c.id === id);
    const a = after.circuits.find((c) => c.id === id);
    const group = `Obwód ${toRoman((a ?? b)!.number)}`;
    if (!a || !b) out.push({ field: 'circuit', group, from: b ? 'jest' : null, to: a ? 'jest' : null });
    out.push(...diffFields(b, a, CIRCUIT_FIELDS, group));
  }
  return out;
}
