import { randomUUID } from 'node:crypto';
import type { HttpContext } from '@adonisjs/core/http';
import db from '@adonisjs/lucid/services/db';
import type { TransactionClientContract } from '@adonisjs/lucid/types/database';
import { JsonApiException, toErrorDocument } from '@evoactivity/jsonapi-adonis';
import { DateTime } from 'luxon';
import Account from '#models/account';
import Link from '#models/link';
import { unprocessable } from '#exceptions/api_errors';
import { authenticateWithScope } from '#services/api_keys';
import { assertUsableDomain } from '#services/custom_domains';
import { pathHolders, pathNeedsDomain, pathTaken } from '#services/custom_paths';
import { linksThisMonth } from '#services/link_quota';
import { planForAccount } from '#services/plans';
import { linkLimitReached, parseNewLink } from './create.js';

const MAX_ROWS = 500;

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
) {
  let { original, path: rawPath } = (row ?? {}) as { original?: unknown; path?: unknown };
  let { url, path } = parseNewLink({ original: original ? String(original) : '', path: rawPath });

  if (path && !domain) throw pathNeedsDomain();

  let link = new Link();
  link.id = randomUUID();
  link.original = url.toString();
  link.domain = domain;
  link.path = path;
  link.owned_by = account.id;
  link.created_by = userId;

  return link;
}

async function saveAll(
  links: (Link | JsonApiException)[],
  { accountId, domain, room }: { accountId: string; domain: string | null; room: number },
  trx: TransactionClientContract
): Promise<Result[]> {
  let paths = links.flatMap((link) => (link instanceof Link && link.path ? [link.path] : []));
  let holders = domain ? await pathHolders(accountId, domain, paths, trx) : new Map<string, Link>();
  let accepted: Link[] = [];

  let planned = links.map((link) => {
    if (!(link instanceof Link) || (link.path && holders.has(link.path))) return link;
    if (accepted.length >= room) return linkLimitReached();

    accepted.push(link);
    // A later row with the same path is compared with this one.
    if (link.path) holders.set(link.path, link);

    return link;
  });

  let created = await insert(accepted, trx);

  // Another request took a path after the lookup above.
  if (domain && created.size < accepted.length) {
    let lost = accepted.flatMap((link) => (created.has(link.id) || !link.path ? [] : [link.path]));
    let winners = await pathHolders(accountId, domain, lost, trx);

    for (let path of lost) {
      let winner = winners.get(path);

      if (winner) holders.set(path, winner);
    }
  }

  return planned.map((link) => {
    if (!(link instanceof Link)) return errorResult(link);
    if (created.has(link.id)) return linkResult('created', link);

    let holder = holders.get(link.path!)!;
    let isSame = holder.id !== link.id && holder.original === link.original && !holder.deletedAt;

    return isSame ? linkResult('exists', holder) : errorResult(pathTaken(link, holder));
  });
}

/**
 * One query for all links, which skips the model hooks. Returns the ids
 * of the created links, without those whose path was just taken.
 */
async function insert(links: Link[], trx: TransactionClientContract) {
  if (links.length === 0) return new Set<string>();

  let now = DateTime.local().toFormat(trx.dialect.dateTimeFormat);

  await trx
    .insertQuery()
    .table(Link.table)
    .multiInsert(
      links.map((link) => ({
        id: link.id,
        original: link.original,
        domain: link.domain,
        path: link.path,
        owned_by: link.owned_by,
        created_by: link.created_by,
        created_at: now,
        updated_at: now,
      }))
    )
    .onConflict(['domain', 'path', 'owned_by'])
    .ignore();

  // Lucid does not support `returning` on SQLite.
  let created = await Link.query({ client: trx })
    .select('id')
    .whereIn(
      'id',
      links.map((link) => link.id)
    );

  return new Set(created.map((link) => link.id));
}

function orError<T>(callback: () => T): T | JsonApiException {
  try {
    return callback();
  } catch (error) {
    if (error instanceof JsonApiException) return error;

    throw error;
  }
}

function linkResult(status: 'created' | 'exists', link: Link): Result {
  return { status, id: link.id, shortUrl: link.shortUrl };
}

function errorResult(exception: JsonApiException): Result {
  let { status, title, detail } = toErrorDocument(exception, false).body.errors![0]!;

  return { status: 'error', error: { status, title, detail } };
}
