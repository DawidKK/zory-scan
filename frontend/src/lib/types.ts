export type Role = 'scanner' | 'admin';

export type Phase = 'L1' | 'L2' | 'L3';
export type PointStatus = 'existing' | 'planned';
export type PoleType = 'aluminum' | 'steel' | 'concrete' | 'other';
export type FixtureType = 'led' | 'sodium' | 'other';
export type FixtureOwnership = 'gmina' | 'tnt' | 'foreign';
export type Ownership = 'city' | 'foreign';
export type Operation = 'own' | 'foreign';

export interface Fixture {
  id: string;
  suffix: string | null;
  phase: Phase | null;
  powerW: number | null;
  type: FixtureType | null;
  /** Opis typu, tylko dla type = 'other'. */
  model: string;
  /** Wysokość zawieszenia w metrach. null = suma słupa i wysięgnika (autoMountHeight). */
  mountHeight: number | null;
  ownership: FixtureOwnership | null;
  /** Barwa światła w kelwinach. */
  colorTempK: number | null;
  lumens: number | null;
  manufacturer: string | null;
  lensType: string | null;
}

export interface FixtureInput {
  suffix: string | null;
  phase: Phase | null;
  powerW: number | null;
  type: FixtureType | null;
  model: string;
  mountHeight?: number | null;
  ownership?: FixtureOwnership | null;
  colorTempK?: number | null;
  lumens?: number | null;
  manufacturer?: string | null;
  lensType?: string | null;
}

/** Słup oświetleniowy. */
export interface Point {
  id: string;
  name: string;
  lat: number;
  lng: number;
  content: string;
  address: string | null;
  circuitId: string | null;
  parentId: string | null;
  number: string | null;
  inventoryId: string | null;
  status: PointStatus;
  poleType: PoleType | null;
  /** Opis typu, tylko dla poleType = 'other'. */
  poleTypeOther: string;
  /** Wysokość słupa w metrach. */
  height: number | null;
  /** Wysięgnik: długość i wysokość w metrach. */
  armLength: number | null;
  armHeight: number | null;
  armType: string | null;
  cableLength: number | null;
  cableType: string | null;
  fixtures: Fixture[];
  /** Klucz zdjęcia w R2; linki daje api.photo. null = brak zdjęcia. */
  photoKey: string | null;
  /** Źródło importu (np. "gesut_wms"). null = słup dodany ręcznie. */
  source: string | null;
  createdAt: string;
  updatedAt: string;
  scanCount: number;
  lastScanAt: string | null;
}

/** Wpis historii zmian słupa / szafy (GET …/:id/history). */
export interface ChangeRow {
  id: string;
  action: 'create' | 'update' | 'delete';
  /** Rola z tokena (do czasu imiennych kont). */
  role: string;
  changedAt: string;
  /** `group`: część obiektu, np. „Oprawa a”, „Obwód II”. */
  diff: { field: string; group?: string; from: unknown; to: unknown }[];
}

/** Odpowiedź GET /points/changes: zmienione słupy, id usuniętych i czas serwera do następnego pytania. */
export interface PointsDelta {
  serverTime: number;
  points: Point[];
  deleted: string[];
}

export interface PointInput {
  name: string;
  lat: number;
  lng: number;
  content: string;
  circuitId: string | null;
  parentId: string | null;
  number: string | null;
  inventoryId: string | null;
  status: PointStatus;
  poleType: PoleType | null;
  /** Opis typu, tylko dla poleType = 'other'. */
  poleTypeOther: string;
  /** Wysokość słupa w metrach. */
  height: number | null;
  /** Wysięgnik: długość i wysokość w metrach. */
  armLength: number | null;
  armHeight: number | null;
  armType: string | null;
  cableLength: number | null;
  cableType: string | null;
  fixtures: FixtureInput[];
}

/** Wspólna edycja wielu słupów: pominięte pole = bez zmian. */
export interface BulkPointsInput {
  ids: string[];
  status?: PointStatus;
  cableType?: string | null;
  poleType?: PoleType | null;
  poleTypeOther?: string;
  height?: number | null;
  armLength?: number | null;
  armHeight?: number | null;
  armType?: string | null;
  fixture?: {
    powerW?: number | null;
    type?: FixtureType | null;
    model?: string;
    ownership?: FixtureOwnership | null;
    colorTempK?: number | null;
    lumens?: number | null;
    manufacturer?: string | null;
    lensType?: string | null;
  };
}

export interface Circuit {
  id: string;
  cabinetId: string;
  number: number;
  description: string;
  /** Wartość zabezpieczenia (wkładka bezpiecznikowa) w A. */
  fuseA: number | null;
  /** Typ kabla obwodu; słup bez własnego typu go dziedziczy. */
  cableType: string | null;
}

/** Szafa oświetlenia ulicznego (SOU). */
export interface Cabinet {
  id: string;
  number: string;
  name: string;
  lat: number;
  lng: number;
  address: string | null;
  notes: string;
  ownership: Ownership | null;
  operation: Operation | null;
  connectionPower: string;
  clockType: string;
  /** Klucz zdjęcia w R2; linki daje api.photo. null = brak zdjęcia. */
  photoKey: string | null;
  circuits: Circuit[];
  createdAt: string;
  updatedAt: string;
}

export interface CabinetInput {
  number: string;
  name: string;
  lat: number;
  lng: number;
  notes: string;
  ownership: Ownership | null;
  operation: Operation | null;
  connectionPower: string;
  clockType: string;
  circuits: { id?: string; number: number; description: string; fuseA: number | null; cableType: string | null }[];
}

export interface ScanResult {
  id: string;
  name: string;
  content: string;
  address: string | null;
  label: string | null;
  cabinetNumber: string | null;
  circuitNumber: number | null;
  circuitFuseA: number | null;
  number: string | null;
  inventoryId: string | null;
  status: PointStatus;
  fixtures: Omit<Fixture, 'id'>[];
  /** Podpisane linki do zdjęcia słupa (ważne co najmniej dobę); null = brak zdjęcia. */
  photo: { url: string | null; thumbUrl: string | null };
}

export interface ScanRow {
  id: string;
  scannedAt: string;
  userAgent: string | null;
  lat: number | null;
  lng: number | null;
  pointId: string;
  pointName: string;
  pointLabel: string | null;
}

/** Obiekty ze zdjęciem; to zarazem ścieżka w API i klucz listy w React Query. */
export type PhotoOwner = 'points' | 'cabinets';
