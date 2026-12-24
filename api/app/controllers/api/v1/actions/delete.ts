import type { HttpContext } from '@adonisjs/core/http';
import Link from '#models/link';
import { notAuthorized, notFound } from '#exceptions/api_errors';
import { authenticateWithScope } from '#services/api_keys';
import { deleteLinkAndKeepUsage } from '#services/link_quota';

export async function deleteLink(context: HttpContext) {
  let { request, response } = context;

  let id = request.param('id');

  let { user, account } = await authenticateWithScope(context, 'links:write');

  /**
   * Scoped to the caller's account: someone else's link 404s exactly
   * like a non-existent id — no leak about which ids exist.
   */
  let link = await Link.query()
    .select('links.*')
    .withScopes((scopes) => scopes.withPermissions(user.id))
    .where('links.owned_by', account.id)
    .where('links.id', id)
    .first();

  if (!link) {
    throw notFound('Link', id);
  }

  if (!link.$extras.can_change) {
    throw notAuthorized('Only the person who made this link, or an account admin, can change it');
  }

  await deleteLinkAndKeepUsage(link);

  response.status(200);

  // 200 + `data: null`: the client store hydrates every response, so
  // deletes return the spec's empty document rather than a 204.
  return context.jsonApi.render(null);
}
