import type { HttpContext } from '@adonisjs/core/http';
import CustomDomain from '#models/custom_domain';
import Link from '#models/link';

/**
 * Every link the API renders comes from here, so each one says whether
 * its custom domain is active. `domainLimit` is the plan's `customDomains`.
 */
export function linksQuery(context: HttpContext, domainLimit: number | null) {
  return context.jsonApi.query(Link).withScopes((scopes) => scopes.withDomainStatus(domainLimit));
}

/**
 * Every custom domain the API renders comes from here, so each one says
 * whether it is active. `domainLimit` is the plan's `customDomains`.
 */
export function domainsQuery(context: HttpContext, domainLimit: number | null) {
  return context.jsonApi.query(CustomDomain).withScopes((scopes) => scopes.withStatus(domainLimit));
}

/**
 * Renders a link after a write, read again so `?include=` and the domain
 * status are in the response.
 */
export async function renderLink(context: HttpContext, link: Link, domainLimit: number | null) {
  const fresh = await linksQuery(context, domainLimit).where('links.id', link.id).first();

  return context.jsonApi.render(fresh ?? link);
}
