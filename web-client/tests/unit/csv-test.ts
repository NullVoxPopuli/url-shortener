import { module, test } from 'qunit';

import { parseCsv, toCsv } from '#app/data/csv';

module('Unit | data | csv', function () {
  test('parses quotes, escaped quotes, and line breaks in quotes', function (assert) {
    assert.deepEqual(parseCsv('a,"b, c","say ""hi""","two\r\nlines"\n1,,"",""""'), [
      ['a', 'b, c', 'say "hi"', 'two\r\nlines'],
      ['1', '', '', '"'],
    ]);
  });

  test('accepts every line ending, a BOM, and blank lines', function (assert) {
    const expected = [['a', 'b'], [''], ['c', 'd']];

    for (const end of ['\n', '\r\n', '\r']) {
      assert.deepEqual(parseCsv(`\uFEFFa,b${end}${end}c,d${end}`), expected);
      assert.deepEqual(parseCsv(`a,b${end}${end}c,d`), expected, 'no line ending at the end');
    }

    assert.deepEqual(parseCsv(''), []);
    assert.deepEqual(parseCsv('a,'), [['a', '']]);
    assert.deepEqual(parseCsv('\uFEFF"a",b'), [['a', 'b']]);
  });

  test('a quote in the middle of a cell is text', function (assert) {
    assert.deepEqual(parseCsv('5" screen,b'), [['5" screen', 'b']]);
  });

  test('a quote that does not close is an error with its row', function (assert) {
    assert.throws(() => parseCsv('a\n"b\nc'), /Row 2 has a quote/);
  });

  test('toCsv quotes cells, and parseCsv reads them back', function (assert) {
    const records = [
      ['plain', 'a,b', 'say "hi"', 'two\nlines'],
      ['', 'é', '1', ' '],
    ];

    assert.deepEqual(parseCsv(toCsv(records)), records);
  });

  test('toCsv makes formulas text', function (assert) {
    const formulas = ['=1+1', '+1', '-1', '@A1', '\t=1', '\r=1', '=HYPERLINK("x","y")'];

    assert.deepEqual(parseCsv(toCsv([formulas])), [formulas.map((cell) => `'${cell}`)]);
    assert.strictEqual(toCsv([['a=b', 'https://example.com/?a=-1']]), 'a=b,https://example.com/?a=-1\r\n');
  });
});
