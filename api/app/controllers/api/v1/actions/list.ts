import { authenticateWithScope } from '#services/api_keys';
import { linksQuery } from '#services/links';
import { planForAccount } from '#services/plans';
import type { HttpContext } from '@adonisjs/core/http';

export async function listLinks(context: HttpContext) {
  let { user, account } = await authenticateWithScope(context, 'links:read');

  // Newest first, one page at a time: ?page[number]= and ?page[size]=
  // (default size from config/jsonapi.ts). The document carries
  // first / prev / next / last links and meta.page.
  let { customDomains } = await planForAccount(account);

  let links = await linksQuery(context, { userId: user.id, domainLimit: customDomains })
    .where('links.owned_by', account.id)
    .withScopes((scopes) => {
      scopes.notExpired();
    })
    .orderBy('links.created_at', 'desc')
    // An import creates many links at the same moment.
    .orderBy('links.id')
    .paginate(...context.jsonApi.page);

  return context.jsonApi.render(links);
}
