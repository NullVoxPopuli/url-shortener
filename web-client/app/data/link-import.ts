import { DefaultCachePolicy } from '@warp-drive/core/store';

import config from '#config';

import { toCsv } from './csv';

import type { Store } from '@warp-drive/core';

/** The api's limits: 500 rows, and a body of 1 MB with some room left. */
const MAX_ROWS = 500;
const MAX_BYTES = 900_000;

/**
 * Names are compared in lower case, without punctuation, and without
 * the parameter in names such as "Deep link (link)". Firebase's guide
 * lists the fields of its export, but not the exact header text.
 * https://firebase.google.com/support/guides/export-dynamic-links
 */
const ORIGINAL_NAMES = ['original', 'destination', 'url', 'deeplink', 'longurl'];
const PATH_NAMES = ['path', 'shortlink', 'oldlink', 'oldpath', 'shorturl'];
const UTM_PARAMS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content'];

export interface Columns {
  original: number | null;
  path: number | null;
  /** The query parameter and the column with its value. */
  utm: Array<[param: string, column: number]>;
}

export interface ImportRow {
  /** The row in a spreadsheet, starting at 1. */
  number: number;
  /** The old link as it is in the file: a path or a full URL. */
  oldLink: string;
  original: string;
  /** null = the link gets a generated code */
  path: string | null;
  problem: string | null;
  /** The old path had more than one part, and only the last one is kept. */
  isShortened: boolean;
  /** The host of the old link, when the file has it. */
  oldHost: string | null;
}

export type ImportResult =
  | { status: 'created' | 'exists'; shortUrl: string }
  | { status: 'error'; error: { title?: string; detail?: string } };

function normalize(name: string) {
  return name
    .replace(/\(.*\)/, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

function isWebUrl(value: string) {
  return URL.canParse(value) && ['http:', 'https:'].includes(new URL(value).protocol);
}

export function findColumns(header: string[]): Columns {
  const names = header.map(normalize);
  const find = (candidates: string[]) => {
    const name = candidates.find((candidate) => names.includes(candidate));

    return name === undefined ? null : names.indexOf(name);
  };

  return {
    original: find(ORIGINAL_NAMES),
    path: find(PATH_NAMES),
    utm: UTM_PARAMS.flatMap((param) => {
      const column = find([normalize(param)]);

      return column === null ? [] : [[param, column] as [string, number]];
    }),
  };
}

/** A first row with a web address is a link, not column names. */
export function hasHeader(first: string[]) {
  return !first.some((cell) => isWebUrl(cell.trim()));
}

/**
 * Keeps the destination's own text, and its own UTM values.
 */
export function addUtm(original: string, values: Array<[param: string, value: string]>) {
  if (!isWebUrl(original)) return original;

  const present = new URL(original).searchParams;
  const added = values
    .filter(([param, value]) => value && !present.has(param))
    .map(([param, value]) => `${param}=${encodeURIComponent(value)}`)
    .join('&');

  if (!added) return original;

  const hashAt = original.indexOf('#');
  const base = hashAt === -1 ? original : original.slice(0, hashAt);
  const hash = original.slice(base.length);
  const separator = !base.includes('?') ? '?' : /[?&]$/.test(base) ? '' : '&';

  return `${base}${separator}${added}${hash}`;
}

/**
 * The host and the path parts of an old link: `spring`, `/spring`,
 * `go.example.com/spring`, or a full URL.
 */
function partsOf(oldLink: string) {
  const isHostFirst = /^[^/]+\.[^/]+\//.test(oldLink);
  const url = isWebUrl(oldLink) ? oldLink : isHostFirst ? `https://${oldLink}` : null;

  if (url && URL.canParse(url)) {
    const { host, pathname } = new URL(url);

    return { host, parts: pathname.split('/').filter(Boolean) };
  }

  return { host: null, parts: oldLink.split('/').filter(Boolean) };
}

export function toImportRows(
  records: string[][],
  options: { hasHeader: boolean; columns: Columns; keepsPaths: boolean; addsUtm: boolean }
): ImportRow[] {
  const { columns } = options;
  const cell = (record: string[], column: number | null) =>
    column === null ? '' : (record[column] ?? '').trim();
  const destinations = new Map<string, string>();
  const rows: ImportRow[] = [];

  for (const [index, record] of records.entries()) {
    if (index === 0 && options.hasHeader) continue;
    if (record.every((value) => value.trim() === '')) continue;

    const oldLink = cell(record, columns.path);
    const { host, parts } = partsOf(oldLink);
    const path = (options.keepsPaths && parts.at(-1)) || null;
    let original = cell(record, columns.original);

    if (options.addsUtm) {
      original = addUtm(
        original,
        columns.utm.map(([param, column]) => [param, cell(record, column)])
      );
    }

    const problem = problemOf(original, path, destinations);

    rows.push({
      number: index + 1,
      oldLink,
      original,
      path,
      problem,
      isShortened: Boolean(path) && parts.length > 1,
      oldHost: host,
    });

    if (path && !problem) destinations.set(path, new URL(original).href);
  }

  return rows;
}

/**
 * Finds the common problems before the import. The api checks every row again.
 */
function problemOf(original: string, path: string | null, destinations: Map<string, string>) {
  if (!original) return 'No destination';
  if (!isWebUrl(original)) return 'The destination is not a web address (http or https)';
  if (path === null) return null;

  if (!/^[\w.~-]{1,128}$/.test(path)) {
    return `The path "${path}" can have only 1 to 128 letters, digits, and - _ . ~`;
  }

  if (destinations.has(path) && destinations.get(path) !== new URL(original).href) {
    return `An earlier row uses the path "${path}" for another destination`;
  }

  return null;
}

function toBody({ original, path }: ImportRow) {
  return { original, ...(path ? { path } : {}) };
}

/**
 * Splits the rows into requests that the api accepts.
 */
export function toBatches(rows: ImportRow[]) {
  const encoder = new TextEncoder();
  const batches: ImportRow[][] = [];
  let bytes = 0;

  for (const row of rows) {
    const size = encoder.encode(JSON.stringify(toBody(row))).length + 1;
    const last = batches.at(-1);

    if (last && last.length < MAX_ROWS && bytes + size <= MAX_BYTES) {
      last.push(row);
      bytes += size;
    } else {
      batches.push([row]);
      bytes = size;
    }
  }

  return batches;
}

/**
 * Creates the links of one batch. The answer has a result for each row
 * and no records, so this is a plain fetch and not a store request.
 */
export async function importBatch(rows: ImportRow[], domain: string | null, accountId: string) {
  const url = new URL('/v1/links/import', config.apiOrigin);

  url.searchParams.set('accountId', accountId);

  const response = await fetch(url, {
    method: 'POST',
    credentials: 'include',
    headers: {
      Accept: 'application/vnd.api+json',
      'Content-Type': 'application/vnd.api+json',
    },
    body: JSON.stringify({ domain, links: rows.map(toBody) }),
  });
  const body = (await response.json()) as { meta: { results: ImportResult[] } };

  // `messageFrom` reads the `errors` of the document.
  if (!response.ok) throw Object.assign(new Error('The import request failed'), body);

  return body.meta.results;
}

/** The lists and the usage numbers reload when they are next shown. */
export function invalidateLinks(store: Store) {
  const { lifetimes } = store;

  if (lifetimes instanceof DefaultCachePolicy) lifetimes.invalidateRequestsForType('link', store);
}

export function toResultCsv(rows: ImportRow[], results: Map<ImportRow, ImportResult>) {
  return toCsv([
    ['Old link', 'Destination', 'New short URL', 'Result', 'Error'],
    ...rows.map((row) => {
      const result = results.get(row);
      const start = [row.oldLink, row.original];

      if (!result) return [...start, '', 'not imported', ''];
      if (result.status === 'error') return [...start, '', 'error', errorOf(result) ?? ''];

      return [...start, result.shortUrl, result.status === 'exists' ? 'already exists' : 'created', ''];
    }),
  ]);
}

export function errorOf(result: ImportResult | undefined) {
  if (result?.status !== 'error') return null;

  return result.error.detail ?? result.error.title ?? 'Unknown error';
}
