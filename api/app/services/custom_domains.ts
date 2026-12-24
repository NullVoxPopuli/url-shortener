import { resolveCname } from 'node:dns/promises';
import type { HttpContext } from '@adonisjs/core/http';
import CustomDomain from '#models/custom_domain';

/**
 * Every custom domain the API renders comes from here, so each one says
 * whether it is active. `domainLimit` is the plan's `customDomains`.
 */
export function domainsQuery(context: HttpContext, domainLimit: number | null) {
  return context.jsonApi.query(CustomDomain).withScopes((scopes) => scopes.withStatus(domainLimit));
}

export async function pointsAtTarget(domain: CustomDomain) {
  // A missing record rejects, the same as a lookup that fails.
  const targets = await resolveCname(domain.hostname).catch(() => []);

  return targets.some((target) => target.toLowerCase() === domain.cnameTarget);
}
