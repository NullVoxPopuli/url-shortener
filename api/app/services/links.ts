import type { HttpContext } from '@adonisjs/core/http';
import Link from '#models/link';

/**
 * Who reads the links, and what their plan allows. The link queries
 * compute each link's status for this viewer in SQL.
 */
export interface LinkViewer {
  /** null for an anonymous request, which can change nothing. */
  userId: string | null;
  /** The plan's `customDomains`, where null means no limit. */
  domainLimit: number | null;
}

/**
 * The attributes of the link in the request. The JSON:API library keeps
 * only the model's columns, and `path` is saved in `custom_links`.
 */
export async function linkAttributes(context: HttpContext, options?: { expectedId: string }) {
  let { attributes } = await context.jsonApi.deserialize(Link, options);
  let sent = context.request.input('data.attributes') as { path?: unknown } | undefined;

  return sent && 'path' in sent ? { ...attributes, path: sent.path } : attributes;
}

/**
 * Every link the API renders comes from here, so each one has its custom
 * path, and says whether its custom domain is active and whether the
 * viewer can change it.
 */
export function linksQuery(context: HttpContext, viewer: LinkViewer) {
  return context.jsonApi
    .query(Link)
    .select('links.*')
    .preload('customLinks')
    .withScopes((scopes) => {
      scopes.withDomainStatus(viewer.domainLimit);
      scopes.withPermissions(viewer.userId);
    });
}

/**
 * Renders a link after a write, read again so `?include=` and the
 * computed status are in the response.
 */
export async function renderLink(context: HttpContext, link: Link, viewer: LinkViewer) {
  const fresh = await linksQuery(context, viewer).where('links.id', link.id).first();

  return context.jsonApi.render(fresh ?? link);
}
