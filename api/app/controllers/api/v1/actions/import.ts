import { randomUUID } from 'node:crypto';
import type { HttpContext } from '@adonisjs/core/http';
import db from '@adonisjs/lucid/services/db';
import type { TransactionClientContract } from '@adonisjs/lucid/types/database';
import { JsonApiException, toErrorDocument } from '@evoactivity/jsonapi-adonis';
import { DateTime } from 'luxon';
import Account from '#models/account';
import CustomLink from '#models/custom_link';
import Link from '#models/link';
import { unprocessable } from '#exceptions/api_errors';
import { authenticateWithScope } from '#services/api_keys';
import { assertUsableDomain } from '#services/custom_domains';
import { pathHolders, pathNeedsDomain, pathTaken } from '#services/custom_paths';
import { linksThisMonth } from '#services/link_quota';
import { planForAccount } from '#services/plans';
import { linkLimitReached, parseNewLink } from './create.js';

const MAX_ROWS = 500;

interface NewLink {
  link: Link;
  path: string | null;
}

type Result =
  | { status: 'created' | 'exists'; id: string; shortUrl: string }
  | { status: 'error'; error: { status?: string; title?: string; detail?: string } };

/**
 * Creates many links on one domain. A bad row does not stop the others:
 * each row gets its own result, in the order of the request.
 */
export async function importLinks(context: HttpContext) {
  let { request } = context;
  let { user, account } = await authenticateWithScope(context, 'links:write');
  let rows: unknown = request.input('links');

  if (!Array.isArray(rows) || rows.length === 0 || rows.length > MAX_ROWS) {
    throw unprocessable(`"links" must be an array of 1 to ${MAX_ROWS} links`);
  }

  let plan = await planForAccount(account);
  let domain = request.input('domain')
    ? String(request.input('domain')).trim().toLowerCase()
    : null;

  if (domain) await assertUsableDomain(account.id, domain, plan.customDomains);

  let links = rows.map((row) => orError(() => newLink(row, { domain, account, userId: user.id })));

  let results = await db.transaction(async (trx) => {
    // Imports of one account take turns, so that together they stay within the limit.
    await Account.query({ client: trx }).where('id', account.id).forUpdate().first();

    let room =
      plan.monthlyLinkLimit === null
        ? Infinity
        : plan.monthlyLinkLimit - (await linksThisMonth(account.id, trx));

    return saveAll(links, { accountId: account.id, domain, room }, trx);
  });

  return { meta: { results } };
}

function newLink(
  row: unknown,
  { domain, account, userId }: { domain: string | null; account: Account; userId: string }
): NewLink {
  let { original, path: rawPath } = (row ?? {}) as { original?: unknown; path?: unknown };
  let { url, path } = parseNewLink({ original: original ? String(original) : '', path: rawPath });

  if (path && !domain) throw pathNeedsDomain();

  let link = new Link();
  link.id = randomUUID();
  link.original = url.toString();
  link.domain = domain;
  link.owned_by = account.id;
  link.created_by = userId;

  return { link, path };
}

async function saveAll(
  rows: (NewLink | JsonApiException)[],
  { accountId, domain, room }: { accountId: string; domain: string | null; room: number },
  trx: TransactionClientContract
): Promise<Result[]> {
  let paths = rows.flatMap((row) => ('path' in row && row.path ? [row.path] : []));
  let holders = domain ? await pathHolders(accountId, domain, paths, trx) : new Map<string, Link>();
  let accepted: NewLink[] = [];

  let planned = rows.map((row) => {
    if (row instanceof JsonApiException || (row.path && holders.has(row.path))) return row;
    if (accepted.length >= room) return linkLimitReached();

    accepted.push(row);
    // A later row with the same path is compared with this one.
    if (row.path) holders.set(row.path, row.link);

    return row;
  });

  let lost = await insert(accepted, trx);

  // Another request took a path after the lookup above.
  if (domain && lost.size > 0) {
    let winners = await pathHolders(accountId, domain, [...lost], trx);

    for (let [path, winner] of winners) holders.set(path, winner);
  }

  return planned.map((row) => {
    if (row instanceof JsonApiException) return errorResult(row);

    let { link, path } = row;
    let holder = path ? holders.get(path)! : link;

    if (holder === link) return linkResult('created', link, path);

    let isSame = holder.original === link.original && !holder.deletedAt;

    return isSame ? linkResult('exists', holder, path) : errorResult(pathTaken(path!, holder));
  });
}

/**
 * One query for all links and one for their paths, which skips the model
 * hooks. Returns the paths that were just taken: their links are removed.
 */
async function insert(rows: NewLink[], trx: TransactionClientContract) {
  if (rows.length === 0) return new Set<string>();

  let now = DateTime.local().toFormat(trx.dialect.dateTimeFormat);

  await trx
    .insertQuery()
    .table(Link.table)
    .multiInsert(
      rows.map(({ link }) => ({
        id: link.id,
        original: link.original,
        domain: link.domain,
        owned_by: link.owned_by,
        created_by: link.created_by,
        created_at: now,
        updated_at: now,
      }))
    );

  let named = rows.filter(({ path }) => path);

  if (named.length === 0) return new Set<string>();

  await trx
    .insertQuery()
    .table(CustomLink.table)
    .multiInsert(
      named.map(({ link, path }) => ({
        link_id: link.id,
        domain: link.domain,
        account_id: link.owned_by,
        name: path,
        created_at: now,
        updated_at: now,
      }))
    )
    .onConflict(['domain', 'name', 'account_id'])
    .ignore();

  // Lucid does not support `returning` on SQLite.
  let saved = await CustomLink.query({ client: trx })
    .select('link_id')
    .whereIn(
      'link_id',
      named.map(({ link }) => link.id)
    );
  let savedIds = new Set(saved.map((name) => name.link_id));
  let lost = named.filter(({ link }) => !savedIds.has(link.id));

  if (lost.length > 0) {
    await Link.query({ client: trx })
      .whereIn(
        'id',
        lost.map(({ link }) => link.id)
      )
      .delete();
  }

  return new Set(lost.map(({ path }) => path!));
}

function orError<T>(callback: () => T): T | JsonApiException {
  try {
    return callback();
  } catch (error) {
    if (error instanceof JsonApiException) return error;

    throw error;
  }
}

function linkResult(status: 'created' | 'exists', link: Link, path: string | null): Result {
  return { status, id: link.id, shortUrl: link.shortUrlFor(path) };
}

function errorResult(exception: JsonApiException): Result {
  let { status, title, detail } = toErrorDocument(exception, false).body.errors![0]!;

  return { status: 'error', error: { status, title, detail } };
}
