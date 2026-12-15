import { test } from 'node:test';
import assert from 'node:assert/strict';
import { csvCell, encodeCsv } from './csv';

test('CSV quotes every cell, escapes quotes, and keeps line breaks inside cells', () => {
  assert.equal(encodeCsv([['Имя', 'Текст'], ['Аня, Иванова', 'Фото "для тебя"\nпожалуйста']]),
    '"Имя","Текст"\r\n"Аня, Иванова","Фото ""для тебя""\nпожалуйста"');
});

test('common spreadsheet formula prefixes are neutralized', () => {
  for (const value of ['=1+1', '   =1+1', '+42', '-42', '@username', '\t1', '\rtext']) {
    assert.equal(csvCell(value), `"'${value}"`);
  }
  assert.equal(csvCell('обычное имя'), '"обычное имя"');
  assert.equal(csvCell('100'), '"100"');
});
