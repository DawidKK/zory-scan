import 'reflect-metadata';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { CreateCabinetDto, UpdateCircuitDto } from './network/cabinets.dto';
import { BulkUpdatePointsDto, CreatePointDto } from './points/points.dto';

/** Te same opcje co globalny ValidationPipe w main.ts. */
async function errors<T extends object>(cls: new () => T, body: object) {
  const res = await validate(plainToInstance(cls, body), { whitelist: true });
  return res.flatMap((e) => [e.property, ...(e.children ?? []).flatMap((c) => c.children?.map((cc) => `${c.property}.${cc.property}`) ?? [])]);
}

const point = { name: '', lat: 50, lng: 18 };

test('numer słupa: liczby/litery rozdzielone ukośnikiem', async () => {
  for (const ok of ['1', '8/2/1', '15a', '8/2a/1']) assert.deepEqual(await errors(CreatePointDto, { ...point, number: ok }), [], ok);
  for (const bad of ['8//2', '/8', '8/', '8 2', '8-2', 'ż', ''])
    assert.deepEqual(await errors(CreatePointDto, { ...point, number: bad }), ['number'], JSON.stringify(bad));
  assert.deepEqual(await errors(CreatePointDto, { ...point, number: null }), []);
});

test('słup: zakresy liczb, słowniki i id', async () => {
  assert.deepEqual(await errors(CreatePointDto, { ...point, height: 100 }), []);
  assert.deepEqual(await errors(CreatePointDto, { ...point, height: 100.1 }), ['height']);
  assert.deepEqual(await errors(CreatePointDto, { ...point, height: -1 }), ['height']);
  assert.deepEqual(await errors(CreatePointDto, { ...point, status: 'zepsuty' }), ['status']);
  assert.deepEqual(await errors(CreatePointDto, { ...point, poleType: 'wood' }), ['poleType']);
  assert.deepEqual(await errors(CreatePointDto, { ...point, circuitId: 'nie-uuid' }), ['circuitId']);
});

test('oprawy: faza tylko L1–L3, moc całkowita i nieujemna, indeks do 5 znaków', async () => {
  const fx = (f: object) => errors(CreatePointDto, { ...point, fixtures: [f] });
  assert.deepEqual(await fx({ phase: 'L1', powerW: 0, suffix: 'abcde' }), []);
  assert.ok((await fx({ phase: 'L4' })).includes('fixtures'));
  assert.ok((await fx({ powerW: 39.5 })).includes('fixtures'));
  assert.ok((await fx({ powerW: -1 })).includes('fixtures'));
  assert.ok((await fx({ suffix: 'abcdef' })).includes('fixtures'));
});

test('edycja wielu: wymaga listy id (UUID)', async () => {
  assert.ok((await errors(BulkUpdatePointsDto, { ids: [] })).includes('ids'));
  assert.ok((await errors(BulkUpdatePointsDto, { ids: ['x'] })).includes('ids'));
  assert.deepEqual(await errors(BulkUpdatePointsDto, { ids: ['11111111-1111-4111-8111-111111111111'], height: 5 }), []);
});

test('szafa i obwody: numer szafy niepusty, obwód 1–99, zabezpieczenie 1–630 A', async () => {
  const cab = { number: '84', lat: 50, lng: 18 };
  assert.deepEqual(await errors(CreateCabinetDto, cab), []);
  assert.deepEqual(await errors(CreateCabinetDto, { ...cab, number: '' }), ['number']);
  assert.deepEqual(await errors(CreateCabinetDto, { ...cab, lat: 91 }), ['lat']);
  assert.deepEqual(await errors(CreateCabinetDto, { ...cab, circuits: [{ number: 99, fuseA: 630 }] }), []);
  for (const c of [{ number: 0 }, { number: 100 }, { number: 1, fuseA: 0 }, { number: 1, fuseA: 631 }, { number: 1.5 }])
    assert.ok((await errors(CreateCabinetDto, { ...cab, circuits: [c] })).includes('circuits'), JSON.stringify(c));
  assert.deepEqual(await errors(UpdateCircuitDto, { fuseA: null }), []);
  assert.deepEqual(await errors(UpdateCircuitDto, { fuseA: 10.5 }), ['fuseA']);
});
