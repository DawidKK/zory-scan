import 'reflect-metadata';
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { services, testDb } from '../test-utils';

const A = 'admin' as const;

async function setup() {
  const s = services(await testDb());
  return { ...s, cab: (number = '84', extra = {}) => s.cabinets.create({ number, lat: 50, lng: 18, ...extra }, A) };
}

describe('szafy', () => {
  test('numer szafy unikalny (też po przycięciu spacji); zapis z własnym numerem przechodzi', async () => {
    const { cab, cabinets } = await setup();
    const a = await cab('84');
    await assert.rejects(cab(' 84 '), /SOU-84 już istnieje/);
    const b = await cab('85');
    await assert.rejects(cabinets.update(b.id, { number: '84' }, A), /SOU-84 już istnieje/);
    assert.equal((await cabinets.update(a.id, { number: '84', name: 'x' }, A)).name, 'x');
  });

  test('bez listy obwodów powstaje obwód 1; pusta lista = szafa bez obwodów', async () => {
    const { cab } = await setup();
    assert.deepEqual((await cab('1')).circuits.map((c) => c.number), [1]);
    assert.deepEqual((await cab('2', { circuits: [] })).circuits, []);
  });

  test('numery obwodów w szafie unikalne (tworzenie i edycja)', async () => {
    const { cab, cabinets } = await setup();
    await assert.rejects(cab('1', { circuits: [{ number: 1 }, { number: 1 }] }), /muszą być unikalne/);
    const c = await cab('2', { circuits: [{ number: 1 }, { number: 2 }] });
    await assert.rejects(
      cabinets.update(c.id, { circuits: [{ id: c.circuits[0].id, number: 2 }, { id: c.circuits[1].id, number: 2 }] }, A),
      /muszą być unikalne/,
    );
  });

  test('zamiana numerów obwodów 1↔2 zachowuje id (słupy zostają przy swoich obwodach)', async () => {
    const { cab, cabinets } = await setup();
    const c = await cab('1', { circuits: [{ number: 1 }, { number: 2 }] });
    const [one, two] = c.circuits;
    const after = await cabinets.update(c.id, { circuits: [{ id: one.id, number: 2 }, { id: two.id, number: 1 }] }, A);
    assert.deepEqual(after.circuits.map((x) => [x.number, x.id]), [[1, two.id], [2, one.id]]);
  });

  test('obwód z innej szafy jest odrzucany', async () => {
    const { cab, cabinets } = await setup();
    const a = await cab('1');
    const b = await cab('2');
    await assert.rejects(cabinets.update(a.id, { circuits: [{ id: b.circuits[0].id, number: 1 }] }, A), /nie należy do tej szafy/);
  });

  test('usunięcie obwodu albo szafy odpina słupy (bez obwodu i poprzednika)', async () => {
    const { cab, cabinets, points } = await setup();
    const c = await cab('1', { circuits: [{ number: 1 }, { number: 2 }] });
    const [one, two] = c.circuits;
    const p1 = await points.create({ name: '', lat: 50, lng: 18, circuitId: two.id, number: '1' }, A);
    const p2 = await points.create({ name: '', lat: 50, lng: 18, circuitId: two.id, number: '2', parentId: p1.id }, A);
    await cabinets.update(c.id, { circuits: [{ id: one.id, number: 1 }] }, A);
    const after = await points.get(p2.id);
    assert.deepEqual([after.circuitId, after.parentId, after.number], [null, null, '2']);

    const p3 = await points.create({ name: '', lat: 50, lng: 18, circuitId: one.id }, A);
    await cabinets.remove(c.id, A);
    assert.equal((await points.get(p3.id)).circuitId, null);
    await assert.rejects(cabinets.get(c.id), /Nie znaleziono szafy/);
  });

  test('szafa bez obwodów da się usunąć', async () => {
    const { cab, cabinets } = await setup();
    const c = await cab('1', { circuits: [] });
    await cabinets.remove(c.id, A);
  });
});

describe('zabezpieczenie obwodu (z formularza słupa)', () => {
  test('bez wartości: błąd; nieistniejący obwód: błąd', async () => {
    const { cabinets } = await setup();
    await assert.rejects(cabinets.updateCircuit('00000000-0000-4000-8000-000000000000', {}, A), /Brak zmian/);
    await assert.rejects(cabinets.updateCircuit('00000000-0000-4000-8000-000000000000', { fuseA: 10 }, A), /Nie znaleziono obwodu/);
  });

  test('zmiana trafia do historii szafy; ta sama wartość nie tworzy wpisu; null czyści', async () => {
    const { cab, cabinets, changes } = await setup();
    const c = await cab('1', { circuits: [{ number: 2, fuseA: 10 }] });
    const id = c.circuits[0].id;
    await cabinets.updateCircuit(id, { fuseA: 16 }, A);
    await cabinets.updateCircuit(id, { fuseA: 16 }, A);
    await cabinets.updateCircuit(id, { fuseA: null }, A);
    assert.deepEqual(
      (await changes.history('cabinet', c.id)).map((h) => h.diff),
      [
        [{ field: 'fuseA', group: 'Obwód II', from: 16, to: null }],
        [{ field: 'fuseA', group: 'Obwód II', from: 10, to: 16 }],
        [],
      ],
    );
  });
});

describe('historia zmian szafy', () => {
  test('pola szafy, dodany / usunięty / przenumerowany obwód; zapis bez zmian bez wpisu', async () => {
    const { cab, cabinets, changes } = await setup();
    const c = await cab('1', { circuits: [{ number: 1, description: 'Chopina' }, { number: 2 }] });
    const [one, two] = c.circuits;
    await cabinets.update(c.id, { name: '' }, A);
    assert.equal((await changes.history('cabinet', c.id)).length, 1);

    await cabinets.update(c.id, { clockType: 'astro', circuits: [{ id: one.id, number: 3, description: 'Chopina' }, { number: 4 }] }, A);
    const [h] = await changes.history('cabinet', c.id);
    assert.deepEqual(h.diff, [
      { field: 'clockType', from: null, to: 'astro' },
      { field: 'number', group: 'Obwód III', from: 1, to: 3 },
      { field: 'circuit', group: 'Obwód II', from: 'jest', to: null },
      { field: 'number', group: 'Obwód II', from: 2, to: null },
      { field: 'circuit', group: 'Obwód IV', from: null, to: 'jest' },
      { field: 'number', group: 'Obwód IV', from: null, to: 4 },
    ]);
    assert.ok(!h.diff.some((d) => d.field === 'description' && d.group === 'Obwód III'));
    assert.ok(two.id);
  });

  test('zdjęcie szafy: usunięcie z historią, bez zdjęcia nic', async () => {
    const { cab, cabinets, changes, r2 } = await setup();
    const c = await cab('1');
    await cabinets.deletePhoto(c.id, A);
    assert.deepEqual(r2.deleted, []);
    assert.equal((await changes.history('cabinet', c.id)).length, 1);
  });
});
