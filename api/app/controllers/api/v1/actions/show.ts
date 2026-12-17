import type { HttpContext } from '@adonisjs/core/http';
import { notFound, unprocessable } from '#exceptions/api_errors';
import { isUUID } from '#utils/uuid';
import { authenticateWithScope } from '#services/api_keys';
import { linksQuery } from '#services/links';
import { planForAccount } from '#services/plans';

export async function showLink(context: HttpContext) {
  let { request } = context;
  let id = request.param('id');

  let { user, account } = await authenticateWithScope(context, 'links:read');

  if (!isUUID(id)) {
    throw unprocessable('ID received is not a valid UUID');
  }

  let { customDomains } = await planForAccount(account);

  let link = await linksQuery(context, { userId: user.id, domainLimit: customDomains })
    .where('links.owned_by', account.id)
    .withScopes((scopes) => {
      scopes.notExpired();
    })
    .where('links.id', id)
    .first();

  if (!link) {
    throw notFound('Link', id);
  }

  return context.jsonApi.render(link);
}
