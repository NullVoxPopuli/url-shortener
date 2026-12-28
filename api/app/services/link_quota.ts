import { DateTime } from 'luxon';
import type { QueryClientContract } from '@adonisjs/lucid/types/database';

import type Account from '#models/account';
import Link from '#models/link';
import LinkEdit from '#models/link_edit';
import { planForAccount } from './plans.js';

/** The links that count against this UTC month's limit. */
export async function linksThisMonth(accountId: string, client?: QueryClientContract) {
  // Otherwise, deleting a link gives back its monthly quota.
  const [row] = await Link.query({ client })
    .withScopes((scopes) => scopes.withDeleted())
    .where('owned_by', accountId)
    .where('created_at', '>=', DateTime.utc().startOf('month').toSQL()!)
    .count('* as total');

  return Number(row?.$extras.total ?? 0);
}

export async function quotaForAccount(account: Account) {
  const plan = await planForAccount(account);
  const periodStart = DateTime.utc().startOf('month');
  const used = await linksThisMonth(account.id);

  return {
    plan,
    used,
    remaining: plan.monthlyLinkLimit === null ? null : Math.max(plan.monthlyLinkLimit - used, 0),
    periodStart: periodStart.toISO(),
    periodEnd: periodStart.endOf('month').toISO(),
  };
}

/**
 * Link edits (destination, expiration, or path changes) this UTC month.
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
  const used = Number(row?.$extras.total ?? 0);

  return {
    plan,
    limit,
    used,
    remaining: limit === null ? null : Math.max(limit - used, 0),
  };
}
