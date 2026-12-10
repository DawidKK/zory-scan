import 'reflect-metadata';
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { eq } from 'drizzle-orm';
import * as schema from '../db/schema';
import { fakeR2, services, testDb } from '../test-utils';
import type { CreatePointDto } from './points.dto';

const A = 'admin' as const;

/** Szafa z dwoma obwodami i pustą siecią. */
async function network() {
  const db = await testDb();
  const s = services(db);
  const cab = await s.cabinets.create({ number: '84', lat: 50, lng: 18, circuits: [{ number: 1 }, { number: 2 }] }, A);
  const [c1, c2] = cab.circuits;
  const pole = (extra: Partial<CreatePointDto> = {}) => s.points.create({ name: '', lat: 50, lng: 18, ...extra }, A);
  return { db, ...s, cab, c1, c2, pole };
}

test('lista słupów: typy pól, kolejność, oprawy i skany', async () => {
  const db = await testDb();
  const list = () => services(db).points.list();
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
  // lista wybranych id: te same dane co pełna lista
  assert.deepEqual(await services(db).points.list(['stary']), [stary]);
  assert.deepEqual(await services(db).points.list([]), []);
});

describe('drzewo zasilania', () => {
  test('obwód musi istnieć', async () => {
    const { pole } = await network();
    await assert.rejects(pole({ circuitId: '00000000-0000-4000-8000-000000000000' }), /obwód nie istnieje/);
  });

  test('poprzednik z innego obwodu albo nieistniejący jest odrzucany', async () => {
    const { pole, c1, c2 } = await network();
    const p1 = await pole({ circuitId: c1.id, number: '1' });
    await assert.rejects(pole({ circuitId: c2.id, parentId: p1.id }), /tego samego obwodu/);
    await assert.rejects(pole({ circuitId: c1.id, parentId: '00000000-0000-4000-8000-000000000000' }), /tego samego obwodu/);
  });

  test('słup nie może zasilać sam siebie ani tworzyć cyklu', async () => {
    const { pole, points, c1 } = await network();
    const a = await pole({ circuitId: c1.id, number: '1' });
    const b = await pole({ circuitId: c1.id, number: '2', parentId: a.id });
    const c = await pole({ circuitId: c1.id, number: '3', parentId: b.id });
    await assert.rejects(points.update(a.id, { parentId: a.id }, A), /sam siebie/);
    await assert.rejects(points.update(a.id, { parentId: c.id }, A), /sam zasila/);
    await assert.rejects(points.update(b.id, { parentId: c.id }, A), /sam zasila/);
    // przepięcie w bok (bez cyklu) jest dozwolone
    assert.equal((await points.update(c.id, { parentId: a.id }, A)).parentId, a.id);
  });

  test('numer unikalny w obwodzie, ale wolny w innym obwodzie i bez obwodu', async () => {
    const { pole, points, c1, c2 } = await network();
    const p = await pole({ circuitId: c1.id, number: '8/2/1' });
    await assert.rejects(pole({ circuitId: c1.id, number: '8/2/1' }), /zajęty/);
    await pole({ circuitId: c2.id, number: '8/2/1' });
    await pole({ number: '8/2/1' });
    await pole({ number: '8/2/1' });
    // zapis bez zmiany numeru nie koliduje sam ze sobą
    await points.update(p.id, { number: '8/2/1', name: 'x' }, A);
    // pusty numer = brak numeru; kilka słupów bez numeru w jednym obwodzie jest OK
    await pole({ circuitId: c1.id, number: '  ' });
    await pole({ circuitId: c1.id });
  });

  test('odpięcie od obwodu czyści poprzednika, numer zostaje', async () => {
    const { pole, points, c1 } = await network();
    const a = await pole({ circuitId: c1.id, number: '1' });
    const b = await pole({ circuitId: c1.id, number: '2', parentId: a.id });
    const after = await points.update(b.id, { circuitId: null }, A);
    assert.deepEqual([after.circuitId, after.parentId, after.number], [null, null, '2']);
  });

  test('przejście słupa do innego obwodu: zasilane przez niego słupy dostają jego poprzednika', async () => {
    const { pole, points, c1, c2 } = await network();
    const a = await pole({ circuitId: c1.id, number: '1' });
    const b = await pole({ circuitId: c1.id, number: '2', parentId: a.id });
    const c = await pole({ circuitId: c1.id, number: '3', parentId: b.id });
    await points.update(b.id, { circuitId: c2.id, parentId: null }, A);
    assert.equal((await points.get(c.id)).parentId, a.id);
  });

  test('usunięcie słupa: linia się nie zrywa, oprawy i skany znikają, wpis w historii', async () => {
    const { db, pole, points, changes, c1 } = await network();
    const a = await pole({ circuitId: c1.id, number: '1' });
    const b = await pole({ circuitId: c1.id, number: '2', parentId: a.id, fixtures: [{ powerW: 50 }] });
    const c = await pole({ circuitId: c1.id, number: '3', parentId: b.id });
    await db.insert(schema.scans).values({ pointId: b.id });
    await points.remove(b.id, A);
    assert.equal((await points.get(c.id)).parentId, a.id);
    assert.deepEqual(await db.select().from(schema.fixtures).where(eq(schema.fixtures.pointId, b.id)), []);
    assert.deepEqual(await db.select().from(schema.scans), []);
    assert.equal((await changes.history('point', b.id))[0].action, 'delete');
    await assert.rejects(points.remove(b.id, A), /Nie znaleziono/);
  });
});

describe('edycja wielu słupów', () => {
  test('nieistniejący słup: błąd i żadnej zmiany', async () => {
    const { pole, points } = await network();
    const p = await pole({ height: 8 });
    await assert.rejects(points.bulkUpdate({ ids: [p.id, '00000000-0000-4000-8000-000000000000'], height: 10 }, A), /już nie istnieje/);
    assert.equal((await points.get(p.id)).height, 8);
  });

  test('bez zmian: błąd', async () => {
    const { pole, points } = await network();
    const p = await pole();
    await assert.rejects(points.bulkUpdate({ ids: [p.id] }, A), /Brak zmian/);
  });

  test('powtórzone id liczone raz; słup bez oprawy dostaje nową, oprawy zmieniają się na wszystkich', async () => {
    const { pole, points } = await network();
    const bare = await pole();
    const two = await pole({ fixtures: [{ suffix: 'a', powerW: 70 }, { suffix: 'b', powerW: 70 }] });
    assert.deepEqual(await points.bulkUpdate({ ids: [bare.id, two.id, bare.id], fixture: { powerW: 39, type: 'led' } }, A), { updated: 2 });
    assert.deepEqual((await points.get(bare.id)).fixtures.map((f) => [f.powerW, f.type]), [[39, 'led']]);
    assert.deepEqual((await points.get(two.id)).fixtures.map((f) => [f.suffix, f.powerW]), [['a', 39], ['b', 39]]);
  });

  test('sam opis typu („inny” / „inne”) zmienia tylko słupy i oprawy tego typu', async () => {
    const { pole, points } = await network();
    const other = await pole({ poleType: 'other', fixtures: [{ type: 'other', model: 'stary' }] });
    const steel = await pole({ poleType: 'steel', fixtures: [{ type: 'led' }] });
    await points.bulkUpdate({ ids: [other.id, steel.id], poleTypeOther: 'drewniany', fixture: { model: 'metalohalogen' } }, A);
    const [o, s] = [await points.get(other.id), await points.get(steel.id)];
    assert.deepEqual([o.poleTypeOther, o.fixtures[0].model], ['drewniany', 'metalohalogen']);
    assert.deepEqual([s.poleTypeOther, s.fixtures[0].model], ['', '']);
  });

  test('zmiana typu na inny niż „inny” czyści opis', async () => {
    const { pole, points } = await network();
    const p = await pole({ poleType: 'other', poleTypeOther: 'drewniany' });
    await points.bulkUpdate({ ids: [p.id], poleType: 'steel', poleTypeOther: 'zostanie pominięty' }, A);
    assert.deepEqual([(await points.get(p.id)).poleType, (await points.get(p.id)).poleTypeOther], ['steel', '']);
  });

  test('historia: wpis na każdym słupie, tylko ze zmienionymi polami', async () => {
    const { pole, points, changes } = await network();
    const a = await pole({ height: 8 });
    const b = await pole({ height: 10 });
    await points.bulkUpdate({ ids: [a.id, b.id], height: 10 }, A);
    const [ha] = await changes.history('point', a.id);
    assert.deepEqual([ha.action, ha.role, ha.diff], ['update', 'admin', [{ field: 'height', from: 8, to: 10 }]]);
    // b miał już 10 → brak różnicy → tylko wpis „create”
    assert.deepEqual((await changes.history('point', b.id)).map((h) => h.action), ['create']);
  });
});

describe('historia zmian słupa', () => {
  test('zapis bez zmian nie tworzy wpisu; zmiany pól, położenia i opraw są opisane', async () => {
    const { pole, points, changes } = await network();
    const p = await pole({ name: 'a', fixtures: [{ suffix: 'a', powerW: 70 }] });
    await points.update(p.id, { name: 'a' }, A);
    assert.equal((await changes.history('point', p.id)).length, 1);

    await points.update(p.id, { name: 'b', lat: 50.1, fixtures: [{ suffix: 'a', powerW: 39 }, { suffix: 'b', phase: 'L2' }] }, A);
    const [h] = await changes.history('point', p.id);
    assert.deepEqual(h.diff, [
      { field: 'name', from: 'a', to: 'b' },
      { field: 'position', from: '50.000000, 18.000000', to: '50.100000, 18.000000' },
      { field: 'powerW', group: 'Oprawa a', from: 70, to: 39 },
      { field: 'fixture', group: 'Oprawa b', from: null, to: 'jest' },
      { field: 'suffix', group: 'Oprawa b', from: null, to: 'b' },
      { field: 'phase', group: 'Oprawa b', from: null, to: 'L2' },
    ]);
  });

  test('najnowsze wpisy pierwsze; historia innego słupa osobno', async () => {
    const { pole, points, changes } = await network();
    const p = await pole();
    const other = await pole();
    await points.update(p.id, { height: 5 }, A);
    assert.deepEqual((await changes.history('point', p.id)).map((h) => h.action), ['update', 'create']);
    assert.deepEqual((await changes.history('point', other.id)).map((h) => h.action), ['create']);
  });
});

describe('pobieranie samych zmian listy słupów', () => {
  test('since = 0: cała lista; potem tylko zmienione, zeskanowane i usunięte', async () => {
    const { db, pole, points } = await network();
    const [a, b, c] = [await pole(), await pole(), await pole()];
    const old = new Date(Date.now() - 60_000);
    await db.update(schema.points).set({ updatedAt: old }); // „dawno” zmienione

    const full = await points.changesSince(0);
    assert.deepEqual([full.points.length, full.deleted], [3, []]);

    const since = full.serverTime;
    assert.deepEqual((await points.changesSince(since)).points, []);

    await points.update(a.id, { height: 7 }, A);
    await db.insert(schema.scans).values({ pointId: b.id });
    await points.remove(c.id, A);
    const delta = await points.changesSince(since);
    assert.deepEqual(delta.points.map((p) => p.id).sort(), [a.id, b.id].sort());
    assert.equal(delta.points.find((p) => p.id === b.id)!.scanCount, 1);
    assert.deepEqual(delta.deleted, [c.id]);
    assert.ok(delta.serverTime >= since);
  });

  test('zmiany pośrednie też trafiają do zmian: przepięcie po usunięciu poprzednika, usunięcie obwodu i szafy', async () => {
    const { db, pole, points, cabinets, cab, c1, c2 } = await network();
    const a = await pole({ circuitId: c1.id, number: '1' });
    const b = await pole({ circuitId: c1.id, number: '2', parentId: a.id });
    const x = await pole({ circuitId: c2.id, number: '1' });
    const reset = () => db.update(schema.points).set({ updatedAt: new Date(Date.now() - 60_000) });
    const changedIds = async (since: number) => (await points.changesSince(since)).points.map((p) => p.id).sort();

    await reset();
    let since = Date.now();
    await points.remove(a.id, A);
    assert.deepEqual(await changedIds(since), [b.id]);

    await reset();
    since = Date.now();
    await cabinets.update(cab.id, { circuits: [{ id: c1.id, number: 1 }] }, A); // usuwa obwód 2
    assert.deepEqual(await changedIds(since), [x.id]);
    assert.equal((await points.get(x.id)).circuitId, null);

    await reset();
    since = Date.now();
    await cabinets.remove(cab.id, A);
    assert.deepEqual(await changedIds(since), [b.id]);
  });
});

describe('zdjęcie słupa', () => {
  const id = '11111111-1111-4111-8111-111111111111';
  const key = (u: string) => `points/${id}/${u}.jpg`;
  const jpeg = { size: 300_000, contentType: 'image/jpeg' };

  test('klucz tylko z folderu słupa, oba pliki sprawdzone w R2, stare usuwane', async () => {
    const db = await testDb();
    const old = key('00000000-0000-4000-8000-000000000000');
    await db.insert(schema.points).values({ id, name: '', lat: 50, lng: 18, photoKey: old });
    const good = key('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa');
    const onlyFull = key('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb');
    const r2 = fakeR2(new Map([[good, jpeg], [good.replace('.jpg', '_thumb.jpg'), jpeg], [onlyFull, jpeg]]));
    const { points } = services(db, r2);

    await assert.rejects(points.setPhoto(id, `points/inny-slup/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa.jpg`, A), /Nieprawidłowy klucz/);
    await assert.rejects(points.setPhoto(id, `points/${id}/../x.jpg`, A), /Nieprawidłowy klucz/);
    // bez miniatury: odrzucone, a wysłany plik sprzątnięty
    await assert.rejects(points.setPhoto(id, onlyFull, A), /nie dotarło/);
    assert.deepEqual(r2.deleted.splice(0), [onlyFull, onlyFull.replace('.jpg', '_thumb.jpg')]);

    assert.deepEqual(await points.setPhoto(id, good, A), {
      photoKey: good,
      url: `https://r2/${good}`,
      thumbUrl: `https://r2/${good.replace('.jpg', '_thumb.jpg')}`,
    });
    assert.deepEqual(r2.deleted, [old, old.replace('.jpg', '_thumb.jpg')]);
    assert.equal((await points.get(id)).photoKey, good);
  });

  test('za duży plik albo nie-JPEG jest odrzucany i sprzątany', async () => {
    const db = await testDb();
    await db.insert(schema.points).values({ id, name: '', lat: 50, lng: 18 });
    const big = key('cccccccc-cccc-4ccc-8ccc-cccccccccccc');
    const png = key('dddddddd-dddd-4ddd-8ddd-dddddddddddd');
    const r2 = fakeR2(
      new Map([
        [big, { size: 5 * 1024 * 1024, contentType: 'image/jpeg' }],
        [big.replace('.jpg', '_thumb.jpg'), jpeg],
        [png, { size: 1000, contentType: 'image/png' }],
        [png.replace('.jpg', '_thumb.jpg'), jpeg],
      ]),
    );
    const { points } = services(db, r2);
    await assert.rejects(points.setPhoto(id, big, A), /JPEG do 4 MB/);
    await assert.rejects(points.setPhoto(id, png, A), /JPEG do 4 MB/);
    assert.equal((await points.get(id)).photoKey, null);
    assert.equal(r2.deleted.length, 4);
  });

  test('usunięcie zdjęcia: pliki z R2, klucz z bazy, wpis w historii; bez zdjęcia nic się nie dzieje', async () => {
    const db = await testDb();
    const photo = key('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee');
    await db.insert(schema.points).values({ id, name: '', lat: 50, lng: 18, photoKey: photo });
    const r2 = fakeR2();
    const { points, changes } = services(db, r2);

    await points.deletePhoto(id, A);
    assert.equal((await points.get(id)).photoKey, null);
    assert.deepEqual(r2.deleted, [photo, photo.replace('.jpg', '_thumb.jpg')]);
    assert.deepEqual((await changes.history('point', id))[0].diff, [{ field: 'photoKey', from: photo, to: null }]);

    await points.deletePhoto(id, A);
    assert.equal(r2.deleted.length, 2);
    assert.equal((await changes.history('point', id)).length, 1);
    await assert.rejects(points.deletePhoto('00000000-0000-4000-8000-000000000000', A), /Nie znaleziono/);
  });
});
