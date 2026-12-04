import assert from 'node:assert/strict';
import { copyFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { createClient } from '@libsql/client';
import { drizzle } from 'drizzle-orm/libsql';
import { migrate } from 'drizzle-orm/libsql/migrator';
import { restorePoints } from './restore-points';

test('przywraca usunięte słupy, linię, oprawy i skany, nie ruszając reszty', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'restore-'));
  const open = (name: string) => createClient({ url: `file:${join(dir, name)}` });
  const backup = open('backup.db');
  await migrate(drizzle(backup), { migrationsFolder: 'drizzle' });
  const point = (id: string, parent: string | null, number: string) => ({
    sql: `INSERT INTO points (id, name, lat, lng, created_at, updated_at, circuit_id, parent_id, number) VALUES (?, '', 50, 18, 1, 1, 'o', ?, ?)`,
    args: [id, parent, number],
  });
  await backup.batch([
    `INSERT INTO cabinets (id, number, lat, lng, created_at, updated_at) VALUES ('s', '84', 50, 18, 1, 1)`,
    `INSERT INTO circuits (id, cabinet_id, number, created_at) VALUES ('o', 's', 1, 1)`,
    point('a', null, '1'),
    point('b', 'a', '2'),
    point('c', 'b', '3'),
    point('d', 'c', '4'),
    `INSERT INTO fixtures (id, point_id, created_at) VALUES ('f', 'b', 1)`,
    `INSERT INTO scans (id, point_id, scanned_at) VALUES ('k', 'b', 1)`,
  ], 'write');
  backup.close();
  copyFileSync(join(dir, 'backup.db'), join(dir, 'target.db'));

  const target = open('target.db');
  // Usunięte b i c (jak w PointsService.remove: d podpięte pod a), potem nowy słup zajął numer 3.
  await target.batch([
    `UPDATE points SET parent_id = 'a', name = 'nowa nazwa' WHERE id = 'd'`,
    `DELETE FROM scans`,
    `DELETE FROM fixtures`,
    `DELETE FROM points WHERE id = 'c'`,
    `DELETE FROM points WHERE id = 'b'`,
    point('e', 'a', '3'),
  ], 'write');
  const rows = async () =>
    (await target.execute('SELECT id, parent_id, number, name FROM points ORDER BY id')).rows.map((r) => Array.from(r as ArrayLike<unknown>));

  const before = await rows();
  assert.deepEqual(await restorePoints(open('backup.db'), target, false), { restored: 2, skipped: 0 });
  assert.deepEqual(await rows(), before);

  await restorePoints(open('backup.db'), target, true);
  assert.deepEqual(await rows(), [
    ['a', null, '1', ''],
    ['b', 'a', '2', ''],
    ['c', 'b', null, ''],
    ['d', 'c', '4', 'nowa nazwa'],
    ['e', 'a', '3', ''],
  ]);
  for (const t of ['fixtures', 'scans']) assert.equal((await target.execute(`SELECT * FROM ${t}`)).rows.length, 1);
  assert.deepEqual(await restorePoints(open('backup.db'), target, true), { restored: 0, skipped: 0 });
});
