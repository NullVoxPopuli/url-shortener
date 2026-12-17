import type { HttpContext } from '@adonisjs/core/http';
import type Account from '#models/account';
import CustomDomain from '#models/custom_domain';
import { planForAccount } from './plans.js';

/**
 * The hostnames past the plan's domain limit, after a downgrade. The
 * oldest domains stay active, so an upgrade or a removed domain turns the
 * next one back on without a stored flag.
 */
export async function inactiveDomains(account: Account): Promise<Set<string>> {
  const plan = await planForAccount(account);

  if (plan.customDomains === null) return new Set();

  const domains = await CustomDomain.query()
    .where('account_id', account.id)
    .orderBy('created_at', 'asc')
    .orderBy('id', 'asc');

  return new Set(domains.slice(plan.customDomains).map((domain) => domain.hostname));
}

/**
 * Serializers cannot query, so the actions load the set first.
 */
const inactiveByRequest = new WeakMap<HttpContext, Set<string>>();

export async function loadInactiveDomains(context: HttpContext, account: Account) {
  const inactive = await inactiveDomains(account);

  inactiveByRequest.set(context, inactive);

  return inactive;
}

export function isDomainActive(context: HttpContext | undefined, hostname: string | null) {
  if (!hostname || !context) return true;

  return !inactiveByRequest.get(context)?.has(hostname);
}
