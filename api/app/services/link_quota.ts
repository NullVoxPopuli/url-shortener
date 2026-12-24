import { DateTime } from 'luxon';

import type Account from '#models/account';
import db from '@adonisjs/lucid/services/db';
import DeletedLink from '#models/deleted_link';
import Link from '#models/link';
import LinkEdit from '#models/link_edit';
import { planForAccount } from './plans.js';

export async function quotaForAccount(account: Account) {
  const plan = await planForAccount(account);
  const periodStart = DateTime.utc().startOf('month');
  const [row] = await Link.query()
    .where('owned_by', account.id)
    .where('created_at', '>=', periodStart.toSQL()!)
    .count('* as total');
  const [deleted] = await DeletedLink.query()
    .where('account_id', account.id)
    .where('link_created_at', '>=', periodStart.toSQL()!)
    .count('* as total');
  const used = Number(row?.$extras.total ?? 0) + Number(deleted?.$extras.total ?? 0);

  return {
    plan,
    used,
    remaining: plan.monthlyLinkLimit === null ? null : Math.max(plan.monthlyLinkLimit - used, 0),
    periodStart: periodStart.toISO(),
    periodEnd: periodStart.endOf('month').toISO(),
  };
}

/**
 * Link edits (destination or expiration changes) this UTC month.
 * `limit` null means unlimited, 0 means the plan has no editing.
 */
export async function editQuotaForAccount(account: Account) {
  const plan = await planForAccount(account);
  const limit = plan.linkEditsPerMonth;
  const periodStart = DateTime.utc().startOf('month');
  const [row] = await LinkEdit.query()
    .where('account_id', account.id)
    .where('created_at', '>=', periodStart.toSQL()!)
    .count('* as total');
  const [deleted] = await DeletedLink.query()
    .where('account_id', account.id)
    .where('deleted_at', '>=', periodStart.toSQL()!)
    .sum('edits_this_month as total');
  const used = Number(row?.$extras.total ?? 0) + Number(deleted?.$extras.total ?? 0);

  return {
    plan,
    limit,
    used,
    remaining: limit === null ? null : Math.max(limit - used, 0),
  };
}

/**
 * Deletes the link and its edit history, and keeps the counts.
 * Otherwise, deleting a link gives back its monthly quota.
 */
export async function deleteLinkAndKeepUsage(link: Link) {
  const periodStart = DateTime.utc().startOf('month');

  await db.transaction(async (trx) => {
    const [edits] = await LinkEdit.query({ client: trx })
      .where('link_id', link.id)
      .where('created_at', '>=', periodStart.toSQL()!)
      .count('* as total');

    await DeletedLink.create(
      {
        account_id: link.owned_by,
        linkCreatedAt: link.createdAt,
        editsThisMonth: Number(edits?.$extras.total ?? 0),
      },
      { client: trx }
    );

    await link.useTransaction(trx).delete();
  });
}
