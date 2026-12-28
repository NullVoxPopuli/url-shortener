import { DateTime } from 'luxon';
import { resolveCname } from 'node:dns/promises';
import type { HttpContext } from '@adonisjs/core/http';
import CustomDomain from '#models/custom_domain';
import { paymentRequired, unprocessable } from '#exceptions/api_errors';

/**
 * Every custom domain the API renders comes from here, so each one says
 * whether it is active. `domainLimit` is the plan's `customDomains`.
 */
export function domainsQuery(context: HttpContext, domainLimit: number | null) {
  return context.jsonApi.query(CustomDomain).withScopes((scopes) => scopes.withStatus(domainLimit));
}

/**
 * Throws unless the account can put links on the hostname now.
 * `domainLimit` is the plan's `customDomains`.
 */
export async function assertUsableDomain(
  accountId: string,
  hostname: string,
  domainLimit: number | null
) {
  let owned = await CustomDomain.query()
    .withScopes((scopes) => scopes.withStatus(domainLimit))
    .where('custom_domains.account_id', accountId)
    .where('custom_domains.hostname', hostname)
    .first();

  if (!owned) {
    throw unprocessable(`${hostname} is not one of your account's custom domains`);
  }

  if (!owned.$extras.is_active) {
    throw paymentRequired(
      'Payment required',
      `${hostname} is over your plan's custom domain limit`
    );
  }

  if (!owned.verifiedAt) {
    throw unprocessable(`${hostname} is not set up yet. Check its setup under Domains.`);
  }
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
