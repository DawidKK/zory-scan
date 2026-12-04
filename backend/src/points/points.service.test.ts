import 'reflect-metadata';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { createClient } from '@libsql/client';
import { drizzle } from 'drizzle-orm/libsql';
import { migrate } from 'drizzle-orm/libsql/migrator';
import * as schema from '../db/schema';
import { PointsService } from './points.service';

test('lista słupów: typy pól, kolejność, oprawy i skany', async () => {
  const url = `file:${join(mkdtempSync(join(tmpdir(), 'points-')), 'test.db')}`;
  const db = drizzle(createClient({ url }), { schema });
  await migrate(db, { migrationsFolder: 'drizzle' });
  const list = () => new PointsService(db, null!).list();
  assert.deepEqual(await list(), []);

  await db.insert(schema.points).values([
    { id: 'stary', name: 'Żory "1"', lat: 50.04, lng: 18.7, createdAt: new Date(1000) },
    { id: 'nowy', name: '', lat: 50, lng: 18, createdAt: new Date(2000) },
  ]);
  await db.insert(schema.fixtures).values([
    { pointId: 'stary', suffix: 'b', position: 1 },
    { pointId: 'stary', suffix: 'a', position: 0 },
  ]);
  await db.insert(schema.scans).values([1, 5].map((ms) => ({ pointId: 'stary', scannedAt: new Date(ms) })));

  const [nowy, stary] = await list();
  assert.deepEqual([nowy.id, nowy.scanCount, nowy.lastScanAt, nowy.fixtures], ['nowy', 0, null, []]);
  assert.deepEqual([stary.name, stary.lat, stary.circuitId, stary.createdAt], ['Żory "1"', 50.04, null, new Date(1000)]);
  assert.deepEqual([stary.scanCount, stary.lastScanAt, stary.fixtures.map((f) => f.suffix)], [2, new Date(5), ['a', 'b']]);
});
