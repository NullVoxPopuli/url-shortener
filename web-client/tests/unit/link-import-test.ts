import { module, test } from 'qunit';

import {
  addUtm,
  findColumns,
  hasHeader,
  toBatches,
  toImportRows,
  toResultCsv,
} from '#app/data/link-import';

import type { ImportResult, ImportRow } from '#app/data/link-import';

function rowsOf(records: string[][], options: { keepsPaths?: boolean; addsUtm?: boolean } = {}) {
  return toImportRows(records, {
    hasHeader: true,
    columns: findColumns(records[0] ?? []),
    keepsPaths: options.keepsPaths ?? true,
    addsUtm: options.addsUtm ?? true,
  });
}

module('Unit | data | link import', function () {
  test('finds the columns of a Firebase export and of a simple file', function (assert) {
    const firebase = ['Short link', 'Deep link', 'iOS fallback link', 'UTM source', 'Link name'];

    assert.deepEqual(findColumns(firebase), { original: 1, path: 0, utm: [['utm_source', 3]] });
    assert.deepEqual(findColumns(['Deep link (link)', 'SHORT_LINK', 'utm_campaign']), {
      original: 0,
      path: 1,
      utm: [['utm_campaign', 2]],
    });
    assert.deepEqual(findColumns(['path', 'url', 'destination']), { original: 2, path: 0, utm: [] });
    assert.deepEqual(findColumns(['a', 'b']), { original: null, path: null, utm: [] });
  });

  test('a first row with a web address is not a header', function (assert) {
    assert.true(hasHeader(['Short link', 'Deep link']));
    assert.false(hasHeader(['spring', 'https://example.com/']));
  });

  test('takes the last part of the old link as the path', function (assert) {
    const paths: Array<[string, string | null, boolean]> = [
      ['spring', 'spring', false],
      ['/spring/', 'spring', false],
      ['https://go.example.com/spring?d=1#x', 'spring', false],
      ['go.example.com/spring', 'spring', false],
      ['https://example.com/links/spring', 'spring', true],
      ['links/spring', 'spring', true],
      ['https://go.example.com/', null, false],
      ['', null, false],
    ];
    const rows = rowsOf([
      ['path', 'url'],
      ...paths.map(([oldLink], index) => [oldLink, `https://example.com/${index > 5 ? index : ''}`]),
    ]);

    assert.deepEqual(
      rows.map((row) => [row.oldLink, row.path, row.isShortened]),
      paths
    );
    assert.strictEqual(rows[2]?.oldHost, 'go.example.com');
    assert.strictEqual(rows[0]?.oldHost, null);
  });

  test('without a custom domain, no row has a path', function (assert) {
    const [row] = rowsOf(
      [
        ['path', 'url'],
        ['a b', 'https://example.com/'],
      ],
      { keepsPaths: false }
    );

    assert.strictEqual(row?.path, null);
    assert.strictEqual(row?.problem, null);
    assert.strictEqual(row?.oldLink, 'a b');
  });

  test('finds problems, and keeps the row numbers of the file', function (assert) {
    const rows = rowsOf([
      ['path', 'url'],
      ['a', 'https://example.com'],
      [''],
      ['b', ''],
      ['c', 'javascript:alert(1)'],
      ['d e', 'https://example.com/'],
      ['a', 'https://example.com/'],
      ['a', 'https://example.com/other'],
      ['c', 'https://example.com/'],
    ]);

    assert.deepEqual(
      rows.map((row) => [row.number, row.problem?.split(' ').slice(0, 3).join(' ') ?? null]),
      [
        [2, null],
        [4, 'No destination'],
        [5, 'The destination is'],
        [6, 'The path "d'],
        [7, null],
        [8, 'An earlier row'],
        [9, null],
      ]
    );
  });

  test('adds UTM values without changing the destination', function (assert) {
    assert.strictEqual(
      addUtm('https://example.com/a?q=x%20y&utm_medium=own#top', [
        ['utm_source', 'a & b'],
        ['utm_medium', 'other'],
        ['utm_term', ''],
      ]),
      'https://example.com/a?q=x%20y&utm_medium=own&utm_source=a%20%26%20b#top'
    );
    assert.strictEqual(
      addUtm('https://example.com', [['utm_source', 'x']]),
      'https://example.com?utm_source=x'
    );
    assert.strictEqual(addUtm('https://example.com/%20', []), 'https://example.com/%20');
    assert.strictEqual(addUtm('nope', [['utm_source', 'x']]), 'nope');

    const records = [
      ['url', 'utm_source'],
      ['https://example.com/', 'mail'],
    ];

    assert.strictEqual(rowsOf(records)[0]?.original, 'https://example.com/?utm_source=mail');
    assert.strictEqual(rowsOf(records, { addsUtm: false })[0]?.original, 'https://example.com/');
  });

  test('a batch has at most 500 rows and less than 1 MB', function (assert) {
    const many = (count: number, original: string) =>
      rowsOf([['url'], ...Array.from({ length: count }, () => [original])]);

    assert.deepEqual(
      toBatches(many(1001, 'https://example.com/')).map((batch) => batch.length),
      [500, 500, 1]
    );

    const long = toBatches(many(500, `https://example.com/${'é'.repeat(2000)}`));

    assert.true(long.length > 1);
    assert.strictEqual(long.flat().length, 500);

    for (const batch of long) {
      const body = JSON.stringify(batch.map(({ original }) => ({ original })));

      assert.true(new TextEncoder().encode(body).length < 1024 * 1024);
    }

    assert.deepEqual(toBatches([]), []);
  });

  test('the results have the old link, the new link, and the error', function (assert) {
    const rows = rowsOf([
      ['path', 'url'],
      ['a', 'https://example.com/'],
      ['=1+1', 'https://example.com/'],
      ['c', 'https://example.com/'],
    ]);
    const [a, b] = rows as [ImportRow, ImportRow];
    const results = new Map<ImportRow, ImportResult>([
      [a, { status: 'exists', shortUrl: 'https://go.example.com/a' }],
      [b, { status: 'error', error: { detail: 'Bad, "path"' } }],
    ]);

    assert.strictEqual(
      toResultCsv(rows, results),
      [
        'Old link,Destination,New short URL,Result,Error',
        'a,https://example.com/,https://go.example.com/a,already exists,',
        `'=1+1,https://example.com/,,error,"Bad, ""path"""`,
        'c,https://example.com/,,not imported,',
        '',
      ].join('\r\n')
    );
  });
});
