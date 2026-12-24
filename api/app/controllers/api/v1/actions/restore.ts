import type { HttpContext } from '@adonisjs/core/http';
import Link from '#models/link';
import { notAuthorized, notFound, unprocessable } from '#exceptions/api_errors';
import { authenticateWithScope } from '#services/api_keys';
import { renderLink } from '#services/links';
import { planForAccount } from '#services/plans';
import { isUUID } from '#utils/uuid';

/**
 * POST /v1/links/:id/restore
 *
 * Needs no quota check: a deleted link still counts against the month
 * it was made in.
 */
export async function restoreLink(context: HttpContext) {
  let id = context.request.param('id');

  let { user, account } = await authenticateWithScope(context, 'links:write');

  if (!isUUID(id)) {
    throw unprocessable('ID received is not a valid UUID');
  }

  let link = await Link.query()
    .select('links.*')
    .withScopes((scopes) => {
      scopes.restorable();
      scopes.withPermissions(user.id);
    })
    .where('links.owned_by', account.id)
    .where('links.id', id)
    .first();

  if (!link) {
    throw notFound('Link', id);
  }

  if (!link.$extras.can_change) {
    throw notAuthorized('Only the person who made this link, or an account admin, can change it');
  }

  link.deletedAt = null;
  await link.save();

  let { customDomains } = await planForAccount(account);

  return renderLink(context, link, { userId: user.id, domainLimit: customDomains });
}
