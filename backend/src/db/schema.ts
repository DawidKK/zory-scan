import { randomUUID } from 'node:crypto';
import { index, integer, real, sqliteTable, text, uniqueIndex, type AnySQLiteColumn } from 'drizzle-orm/sqlite-core';

const id = () =>
  text('id')
    .primaryKey()
    .$defaultFn(() => randomUUID());
const createdAt = () =>
  integer('created_at', { mode: 'timestamp_ms' })
    .notNull()
    .$defaultFn(() => new Date());
const updatedAt = () =>
  integer('updated_at', { mode: 'timestamp_ms' })
    .notNull()
    .$defaultFn(() => new Date());

export const OWNERSHIPS = ['city', 'foreign'] as const;
export type Ownership = (typeof OWNERSHIPS)[number];
export const OPERATIONS = ['own', 'foreign'] as const;
export type Operation = (typeof OPERATIONS)[number];

/** Szafa oświetlenia ulicznego (SOU) — punkt zasilania i sterowania obwodami. */
export const cabinets = sqliteTable('cabinets', {
  id: id(),
  /** Numer eksploatacyjny szafy, np. "84" (wyświetlany jako SOU-84). */
  number: text('number').notNull().unique(),
  /** Opis / lokalizacja, np. "ul. Wodzisławska". */
  name: text('name').notNull().default(''),
  lat: real('lat').notNull(),
  lng: real('lng').notNull(),
  address: text('address'),
  notes: text('notes').notNull().default(''),
  /** Własność: Gmina Miejska Żory albo obca. null = nie określono. */
  ownership: text('ownership', { enum: OWNERSHIPS }),
  /** Eksploatacja: własna albo obca. null = nie określono. */
  operation: text('operation', { enum: OPERATIONS }),
  /** Moc przyłączeniowa, tekst wpisany ręcznie (np. "15 kW"). */
  connectionPower: text('connection_power').notNull().default(''),
  /** Typ zegara sterującego (np. "astronomiczny"). */
  clockType: text('clock_type').notNull().default(''),
  /** Klucz zdjęcia szafy w R2 (np. "cabinets/<id>/<uuid>.jpg"). null = brak zdjęcia. */
  photoKey: text('photo_key'),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

/** Obwód oświetleniowy wychodzący z szafy (zwykle do ~6 na szafę). */
export const circuits = sqliteTable(
  'circuits',
  {
    id: id(),
    cabinetId: text('cabinet_id')
      .notNull()
      .references(() => cabinets.id, { onDelete: 'cascade' }),
    number: integer('number').notNull(),
    description: text('description').notNull().default(''),
    /** Wartość zabezpieczenia obwodu w SOU (wkładka bezpiecznikowa), w amperach. null = nie określono. */
    fuseA: integer('fuse_a'),
    /** Typ kabla obwodu (np. "YAKXS 4x35"). Słup bez własnego typu kabla dziedziczy ten. null = nie określono. */
    cableType: text('cable_type'),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex('circuits_cabinet_number_uq').on(t.cabinetId, t.number)],
);

export const POINT_STATUSES = ['existing', 'planned'] as const;
export type PointStatus = (typeof POINT_STATUSES)[number];
export const POLE_TYPES = ['aluminum', 'steel', 'concrete', 'other'] as const;
export type PoleType = (typeof POLE_TYPES)[number];

/** Słup oświetleniowy. Kod QR i skany są przypięte do słupa. */
export const points = sqliteTable(
  'points',
  {
    id: id(),
    /** Opis / lokalizacja (opcjonalny dla słupów z numerem). */
    name: text('name').notNull(),
    lat: real('lat').notNull(),
    lng: real('lng').notNull(),
    content: text('content').notNull().default(''),
    /** Adres z reverse geocodingu (Nominatim/OSM). null = jeszcze nie pobrany albo brak wyniku. */
    address: text('address'),
    /** Obwód, z którego zasilany jest słup (szafa wynika z obwodu). null = nieprzypisany. */
    circuitId: text('circuit_id').references(() => circuits.id, { onDelete: 'set null' }),
    /** Słup poprzedzający w linii kablowej. null = zasilany bezpośrednio z szafy. */
    parentId: text('parent_id').references((): AnySQLiteColumn => points.id, { onDelete: 'set null' }),
    /** Numer kolejny w obwodzie z odgałęzieniami, np. "8/2/1". */
    number: text('number'),
    /** Unikalny identyfikator ewidencyjny, np. "OU-14582". */
    inventoryId: text('inventory_id'),
    status: text('status', { enum: POINT_STATUSES }).notNull().default('existing'),
    /** Typ słupa (materiał). null = nie określono. */
    poleType: text('pole_type', { enum: POLE_TYPES }),
    /** Opis typu, tylko dla poleType = 'other' (np. "drewniany"). */
    poleTypeOther: text('pole_type_other').notNull().default(''),
    /** Wysokość słupa w metrach. null = nie określono. */
    height: real('height'),
    /** Wysięgnik: długość i wysokość w metrach, typ wpisany ręcznie. null = nie określono. */
    armLength: real('arm_length'),
    armHeight: real('arm_height'),
    armType: text('arm_type'),
    /** Długość odcinka kabla od słupa poprzedzającego (lub szafy), w metrach. */
    cableLength: real('cable_length'),
    /** Typ kabla zasilającego, np. "YAKXS 4x35". */
    cableType: text('cable_type'),
    /** Źródło importu (np. "gesut_wms"). null = słup dodany ręcznie. */
    source: text('source'),
    /** Identyfikator latarni w źródle; po nim import rozpoznaje słupy już dodane. */
    sourceId: text('source_id'),
    /** Klucz zdjęcia słupa w R2 (np. "points/<id>/<uuid>.jpg"). null = brak zdjęcia. */
    photoKey: text('photo_key'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index('points_circuit_idx').on(t.circuitId),
    index('points_parent_idx').on(t.parentId),
    uniqueIndex('points_source_id_uq').on(t.sourceId),
    // pobieranie samych zmian listy słupów (GET /points/changes)
    index('points_updated_at_idx').on(t.updatedAt),
  ],
);

export const PHASES = ['L1', 'L2', 'L3'] as const;
export type Phase = (typeof PHASES)[number];
export const FIXTURE_TYPES = ['led', 'sodium', 'other'] as const;
export type FixtureType = (typeof FIXTURE_TYPES)[number];
export const FIXTURE_OWNERSHIPS = ['gmina', 'tnt', 'foreign'] as const;
export type FixtureOwnership = (typeof FIXTURE_OWNERSHIPS)[number];

/** Oprawa oświetleniowa zamontowana na słupie (może ich być kilka: 15a, 15b). */
export const fixtures = sqliteTable(
  'fixtures',
  {
    id: id(),
    pointId: text('point_id')
      .notNull()
      .references(() => points.id, { onDelete: 'cascade' }),
    /** Indeks oprawy na słupie, np. "a", "b". null = jedyna oprawa. */
    suffix: text('suffix'),
    phase: text('phase', { enum: PHASES }),
    powerW: integer('power_w'),
    /** Typ oprawy. null = nie określono. */
    type: text('type', { enum: FIXTURE_TYPES }),
    /** Opis typu, tylko dla type = 'other' (np. "metalohalogenkowa"). */
    model: text('model').notNull().default(''),
    /** Wysokość zawieszenia w metrach. null = suma wysokości słupa i wysięgnika (liczona w UI). */
    mountHeight: real('mount_height'),
    /** Własność oprawy: Gmina, TNT albo obca. null = nie określono. */
    ownership: text('ownership', { enum: FIXTURE_OWNERSHIPS }),
    /** Barwa światła w kelwinach (np. 3000). */
    colorTempK: integer('color_temp_k'),
    /** Strumień świetlny w lumenach. */
    lumens: integer('lumens'),
    manufacturer: text('manufacturer'),
    /** Typ soczewki, wolny tekst (brak słownika). */
    lensType: text('lens_type'),
    position: integer('position').notNull().default(0),
    createdAt: createdAt(),
  },
  (t) => [index('fixtures_point_idx').on(t.pointId)],
);

export const scans = sqliteTable(
  'scans',
  {
    id: id(),
    pointId: text('point_id')
      .notNull()
      .references(() => points.id, { onDelete: 'cascade' }),
    scannedAt: integer('scanned_at', { mode: 'timestamp_ms' })
      .notNull()
      .$defaultFn(() => new Date()),
    userAgent: text('user_agent'),
    lat: real('lat'),
    lng: real('lng'),
  },
  (t) => [index('scans_scanned_at_idx').on(t.scannedAt), index('scans_point_id_idx').on(t.pointId)],
);

export const CHANGE_ENTITIES = ['point', 'cabinet'] as const;
export type ChangeEntity = (typeof CHANGE_ENTITIES)[number];
export const CHANGE_ACTIONS = ['create', 'update', 'delete'] as const;
export type ChangeAction = (typeof CHANGE_ACTIONS)[number];
/** Jedna zmieniona wartość. `group` = część obiektu, np. „Oprawa a”, „Obwód II”; brak = pole samego obiektu. */
export interface ChangeDiff {
  field: string;
  group?: string;
  from: unknown;
  to: unknown;
}

/**
 * Historia zmian słupów i szaf (kto, kiedy, co). Bez klucza obcego: wpisy zostają po usunięciu obiektu,
 * a wpisy „delete” służą też do pobierania samych zmian listy słupów (`GET /points/changes`).
 */
export const changes = sqliteTable(
  'changes',
  {
    id: id(),
    entityType: text('entity_type', { enum: CHANGE_ENTITIES }).notNull(),
    entityId: text('entity_id').notNull(),
    action: text('action', { enum: CHANGE_ACTIONS }).notNull(),
    /** Rola z tokena (do czasu imiennych kont). */
    role: text('role').notNull(),
    changedAt: integer('changed_at', { mode: 'timestamp_ms' })
      .notNull()
      .$defaultFn(() => new Date()),
    diff: text('diff', { mode: 'json' }).$type<ChangeDiff[]>().notNull().default([]),
  },
  (t) => [index('changes_entity_idx').on(t.entityType, t.entityId), index('changes_changed_at_idx').on(t.changedAt)],
);

export type Cabinet = typeof cabinets.$inferSelect;
export type Circuit = typeof circuits.$inferSelect;
export type Point = typeof points.$inferSelect;
export type Fixture = typeof fixtures.$inferSelect;
export type Scan = typeof scans.$inferSelect;
export type Change = typeof changes.$inferSelect;
