import assert from 'node:assert/strict';
import { test } from 'node:test';
import { poleLabel, toRoman } from './label';

test('toRoman: typowe numery obwodów i przypadki brzegowe', () => {
  const cases: [number, string][] = [
    [1, 'I'], [2, 'II'], [4, 'IV'], [9, 'IX'], [14, 'XIV'], [40, 'XL'], [49, 'XLIX'], [90, 'XC'], [99, 'XCIX'], [3999, 'MMMCMXCIX'],
  ];
  for (const [n, roman] of cases) assert.equal(toRoman(n), roman, `${n}`);
  // poza zakresem rzymskich: zwykła liczba zamiast pustego tekstu
  assert.equal(toRoman(0), '0');
  assert.equal(toRoman(-3), '-3');
  assert.equal(toRoman(1.5), '1.5');
  assert.equal(toRoman(Number.NaN), 'NaN');
});

test('poleLabel: szafa/obwód/numer, bez numeru tylko szafa/obwód', () => {
  assert.equal(poleLabel('84', 1, '8/2/1'), '84/I/8/2/1');
  assert.equal(poleLabel('84', 12, '3'), '84/XII/3');
  assert.equal(poleLabel('84', 1, null), '84/I');
  assert.equal(poleLabel('84', 1, ''), '84/I');
});
