import 'reflect-metadata';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createClient } from '@libsql/client';
import { drizzle } from 'drizzle-orm/libsql';
import { migrate } from 'drizzle-orm/libsql/migrator';
import * as schema from './db/schema';
import type { Database } from './db/db.module';
import { ChangesService } from './history/changes.service';
import { CabinetsService } from './network/cabinets.service';
import type { GeocodeService } from './points/geocode.service';
import { PointsService } from './points/points.service';
import { PhotosService } from './storage/photos.service';

/** Świeża baza SQLite w katalogu tymczasowym, z wszystkimi migracjami (nie dotyka local.db). */
export async function testDb(): Promise<Database> {
  const url = `file:${join(mkdtempSync(join(tmpdir(), 'zory-test-')), 'test.db')}`;
  const db = drizzle(createClient({ url }), { schema });
  await migrate(db, { migrationsFolder: 'drizzle' });
  return db;
}

/** Atrapa R2: pliki w pamięci, lista usuniętych kluczy do sprawdzenia w teście. */
export function fakeR2(files = new Map<string, { size: number; contentType: string }>()) {
  const deleted: string[] = [];
  return {
    files,
    deleted,
    head: async (k: string) => files.get(k) ?? null,
    delete: async (k: string) => void deleted.push(k),
    viewUrl: async (k: string) => `https://r2/${k}`,
  };
}

/** Serwisy na wspólnej bazie; geokodowanie wyłączone (adres zawsze null). */
export function services(db: Database, r2 = fakeR2()) {
  const geocode = { reverse: async () => null } as unknown as GeocodeService;
  const photos = new PhotosService(r2 as never);
  const changes = new ChangesService(db);
  return {
    r2,
    changes,
    points: new PointsService(db, geocode, photos, changes),
    cabinets: new CabinetsService(db, geocode, photos, changes),
  };
}
