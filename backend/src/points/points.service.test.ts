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
import { PhotosService } from '../storage/photos.service';
import { PointsService } from './points.service';

test('lista słupów: typy pól, kolejność, oprawy i skany', async () => {
  const url = `file:${join(mkdtempSync(join(tmpdir(), 'points-')), 'test.db')}`;
  const db = drizzle(createClient({ url }), { schema });
  await migrate(db, { migrationsFolder: 'drizzle' });
  const list = () => new PointsService(db, null!, null!).list();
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

test('zdjęcie słupa: klucz tylko z folderu słupa, oba pliki sprawdzone w R2, stare usuwane', async () => {
  const url = `file:${join(mkdtempSync(join(tmpdir(), 'points-')), 'test.db')}`;
  const db = drizzle(createClient({ url }), { schema });
  await migrate(db, { migrationsFolder: 'drizzle' });
  const id = '11111111-1111-4111-8111-111111111111';
  const old = `points/${id}/00000000-0000-4000-8000-000000000000.jpg`;
  await db.insert(schema.points).values({ id, name: '', lat: 50, lng: 18, photoKey: old });

  const good = `points/${id}/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa.jpg`;
  const onlyFull = `points/${id}/bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb.jpg`;
  const jpeg = { size: 300_000, contentType: 'image/jpeg' };
  const files = new Map([
    [good, jpeg],
    [good.replace('.jpg', '_thumb.jpg'), jpeg],
    [onlyFull, jpeg],
  ]);
  const deleted: string[] = [];
  const r2 = {
    head: async (k: string) => files.get(k) ?? null,
    delete: async (k: string) => void deleted.push(k),
    viewUrl: async (k: string) => `https://r2/${k}`,
  };
  const svc = new PointsService(db, null!, new PhotosService(r2 as never));

  await assert.rejects(svc.setPhoto(id, `points/inny-slup/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa.jpg`), /Nieprawidłowy klucz/);
  // bez miniatury: odrzucone, a wysłany plik sprzątnięty
  await assert.rejects(svc.setPhoto(id, onlyFull), /nie dotarło/);
  assert.deepEqual(deleted.splice(0), [onlyFull, onlyFull.replace('.jpg', '_thumb.jpg')]);

  assert.deepEqual(await svc.setPhoto(id, good), {
    photoKey: good,
    url: `https://r2/${good}`,
    thumbUrl: `https://r2/${good.replace('.jpg', '_thumb.jpg')}`,
  });
  assert.deepEqual(deleted, [old, old.replace('.jpg', '_thumb.jpg')]);
  assert.equal((await svc.get(id)).photoKey, good);
});
