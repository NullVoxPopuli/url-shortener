import { existsSync } from 'node:fs';
import { DateTime } from 'luxon';
import app from '@adonisjs/core/services/app';
import db from '@adonisjs/lucid/services/db';
import CustomLink from '#models/custom_link';
import type Link from '#models/link';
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
 * Saves the link, with its custom path and its edit when they are given.
 * The unique index decides who gets a path, so two requests at once
 * cannot both win.
 */
export async function saveLink(
  link: Link,
  { path, edit }: { path?: string | null; edit?: LinkEdit } = {}
) {
  try {
    await db.transaction(async (trx) => {
      // Also locks the link, so that two changes of its path take turns.
      if (path !== undefined && link.$isPersisted) link.updatedAt = DateTime.now();

      await link.useTransaction(trx).save();
      await edit?.useTransaction(trx).save();

      if (path !== undefined) await replacePath(link, path, trx);
    });
  } catch (error) {
    if (path && isUniqueViolation(error)) {
      let holder = await CustomLink.query()
        .where({ domain: link.domain, name: path, account_id: link.owned_by })
        .preload('link', (query) => query.withScopes((scopes) => scopes.withDeleted()))
        .first();

      if (holder) throw pathTaken(holder);
    }

    throw error;
  }
}

async function replacePath(link: Link, path: string | null, trx: TransactionClientContract) {
  await CustomLink.query({ client: trx }).where('link_id', link.id).delete();

  if (path) {
    await CustomLink.create(
      { link_id: link.id, domain: link.domain!, account_id: link.owned_by, name: path },
      { client: trx }
    );
  }
}

function pathTaken({ domain, name, link }: CustomLink) {
  let url = `${domain}/${name}`;

  if (link.deletedAt) {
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
