import assert from 'node:assert/strict';
import { test } from 'node:test';
import { pairLamps } from './import-lamps';

test('łączy słup z najbliższą latarnią, każdą najwyżej raz i tylko do 20 m', () => {
  const at = (id: string, m: number) => ({ id, lat: 50.04 + m / 111_132, lng: 18.7 });
  const lamps = [at('L0', 0), at('L32', 32), at('L200', 200)];
  const poles = [at('zajęta', 12), at('bliżej', 3), at('między', 18), at('daleko', 175)];
  const pairs = [...pairLamps(poles, lamps)].map(([l, p]) => `${l.id}-${p.id}`).sort();
  assert.deepEqual(pairs, ['L0-bliżej', 'L32-między']);
});
