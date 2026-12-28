import { existsSync } from 'node:fs';
import app from '@adonisjs/core/services/app';
import db from '@adonisjs/lucid/services/db';
import CustomLink from '#models/custom_link';
import Link from '#models/link';
import type LinkEdit from '#models/link_edit';
import type { TransactionClientContract } from '@adonisjs/lucid/types/database';
import { conflict, unprocessable } from '#exceptions/api_errors';
import { decodeUUID, isUUID } from '#utils/uuid';

const FIELD = 'path';

/** Browsers and crawlers ask every host for these. */
const RESERVED = ['.', '..', '.well-known', 'robots.txt', 'favicon.ico'];

/**
 * The custom path of a short link, or null for none.
 */
export function parsePath(raw: unknown): string | null {
  if (raw === undefined || raw === null || raw === '') return null;

  let path = String(raw);

  if (!/^[\w.~-]{1,128}$/.test(path)) {
    throw unprocessable(
      'A custom path is one segment of 1 to 128 letters, digits, and - _ . ~',
      FIELD
    );
  }

  // Files in public/ are served on every host, before the redirect.
  if (RESERVED.includes(path) || existsSync(app.publicPath(path))) {
    throw unprocessable(`"${path}" is reserved. Choose another path.`, FIELD);
  }

  // The redirect looks these up as link ids first.
  if (isUUID(path) || decodeUUID(path)) {
    throw unprocessable(
      `"${path}" has the format of a generated short code. Choose another path.`,
      FIELD
    );
  }

  return path;
}

export function pathNeedsDomain() {
  return unprocessable('A custom path needs a link on one of your custom domains', FIELD);
}

/**
 * Saves the link, and its edit when there is one. The unique index
 * decides who gets a path, so two requests at once cannot both win.
 */
export async function saveLink(link: Link, edit?: LinkEdit) {
  if (link.path && link.$dirty.path) await refuseLegacyName(link);

  try {
    await db.transaction(async (trx) => {
      await link.useTransaction(trx).save();
      await edit?.useTransaction(trx).save();
    });
  } catch (error) {
    if (link.path && isUniqueViolation(error)) {
      let holder = await Link.query()
        .withScopes((scopes) => scopes.withDeleted())
        .where({ domain: link.domain, path: link.path })
        .first();

      if (holder) throw pathTaken(link, holder);
    }

    throw error;
  }
}

/**
 * Names in `custom_links` are older than `links.path`. Nothing adds new
 * ones, so a check before the save is enough.
 */
async function refuseLegacyName(link: Link) {
  let names = await CustomLink.query()
    .where('name', link.path!)
    .whereHas('link', (query) => query.where('domain', link.domain!));

  if (names.some((name) => name.link_id !== link.id)) throw pathTaken(link);
}

/**
 * The links that hold these paths on the domain, by path.
 */
export async function pathHolders(
  domain: string,
  paths: string[],
  client: TransactionClientContract
) {
  let holders = new Map<string, Link>();

  if (paths.length === 0) return holders;

  let names = await CustomLink.query({ client })
    .whereIn('name', paths)
    .whereHas('link', (query) => query.where('domain', domain))
    .preload('link', (query) => query.withScopes((scopes) => scopes.withDeleted()));
  let links = await Link.query({ client })
    .withScopes((scopes) => scopes.withDeleted())
    .where('domain', domain)
    .whereIn('path', paths);

  for (let { name, link } of names) holders.set(name, link);
  for (let link of links) holders.set(link.path!, link);

  return holders;
}

export function pathTaken(link: Pick<Link, 'domain' | 'path' | 'owned_by'>, holder?: Link) {
  let url = `${link.domain}/${link.path}`;

  if (holder && holder.owned_by !== link.owned_by) {
    return conflict(`${url} is used by a link in another account`, FIELD);
  }

  if (holder?.deletedAt) {
    return conflict(
      `${url} belongs to a deleted link until 31 days after its deletion. Restore that link, or choose another path.`,
      FIELD
    );
  }

  return conflict(`${url} is already used by another link`, FIELD);
}

function isUniqueViolation(error: unknown) {
  let { code } = (error ?? {}) as { code?: string };

  // Postgres, then SQLite
  return code === '23505' || code === 'SQLITE_CONSTRAINT_UNIQUE';
}
