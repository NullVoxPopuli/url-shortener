import { DateTime } from 'luxon';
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

/**
 * Anyone can add a hostname, so an unverified claim must not block the
 * hostname's owner forever.
 */
export function isAbandoned(domain: CustomDomain) {
  return !domain.verifiedAt && domain.createdAt < DateTime.utc().minus({ days: 7 });
}

export async function pointsAtTarget(domain: CustomDomain) {
  // A missing record rejects, the same as a lookup that fails.
  const targets = await resolveCname(domain.hostname).catch(() => []);

  return targets.some((target) => target.toLowerCase() === domain.cnameTarget);
}
