import type { HttpContext } from '@adonisjs/core/http';
import Account from '#models/account';
import AccountMembership from '#models/account_membership';
import User from '#models/user';
import { notAuthenticated, notAuthorized, notFound } from '#exceptions/api_errors';
import { accountContext } from './account_context.js';
import { actAs } from './link_permissions.js';
import { planForAccount } from './plans.js';
import { membershipFor } from './team.js';

export const API_KEY_SCOPES = ['links:read', 'links:write'] as const;

export type ApiKeyScope = (typeof API_KEY_SCOPES)[number];

/**
 * How many more API keys the account's plan allows. Keys belong to
 * memberships, but the quota is account-wide — the account's plan
 * (paid for by its owner) sets how many keys may exist across all
 * members. Expired keys do not count against the quota.
 */
export async function apiKeyCapacity(account: Account) {
  const plan = await planForAccount(account);
  const limit = plan.apiKeys;

  const memberships = await AccountMembership.query().where('account_id', account.id);

  let used = 0;

  for (const membership of memberships) {
    const keys = await AccountMembership.apiKeys.all(membership);

    used += keys.filter((key) => !key.isExpired()).length;
  }

  return {
    limit,
    used,
    remaining: limit === null ? null : Math.max(limit - used, 0),
  };
}

type Authenticated = {
  user: User;
  account: Account;
  membership: AccountMembership;
  viaApiKey: boolean;
};

/**
 * Session-or-API-key authentication for the links endpoints.
 *
 * - Browser sessions have every scope and pick their account the
 *   usual way (the `accountId` input, membership-checked).
 * - API keys must carry the required scope, and are pinned to their
 *   membership's account — an `accountId` input naming any other
 *   account 404s.
 *
 * Bad credentials throw; null means no credentials were presented.
 */
export async function maybeAuthenticateWithScope(
  context: HttpContext,
  scope: ApiKeyScope
): Promise<Authenticated | null> {
  if (await context.auth.use('web').check()) {
    let user = context.auth.use('web').user!;
    let account = await accountContext(context, user);

    let membership = account ? await membershipFor(user.id, account.id) : null;

    if (!account || !membership) {
      throw notFound('Account', String(context.request.input('accountId')));
    }

    actAs(context, membership);

    return { user, account, membership, viaApiKey: false };
  }

  if (!context.request.header('authorization')) {
    return null;
  }

  let membership = await context.auth
    .use('api')
    .authenticate()
    .catch(() => null);

  if (!membership) {
    throw notAuthenticated('This API key is not valid (it may have been revoked or expired).');
  }

  let token = membership.currentAccessToken;

  if (!token.allows(scope)) {
    throw notAuthorized(`This API key does not have the "${scope}" scope.`);
  }

  let requested = context.request.input('accountId');

  if (requested && String(requested) !== membership.account_id) {
    throw notFound('Account', String(requested));
  }

  let account = await Account.find(membership.account_id);
  let user = await User.find(membership.user_id);

  if (!account || !user) {
    throw notFound('Account', membership.account_id);
  }

  actAs(context, membership);

  return { user, account, membership, viaApiKey: true };
}

/**
 * Like maybeAuthenticateWithScope, but anonymous requests fail with
 * a 401 instead of returning null.
 */
export async function authenticateWithScope(
  context: HttpContext,
  scope: ApiKeyScope
): Promise<Authenticated> {
  let result = await maybeAuthenticateWithScope(context, scope);

  if (result) return result;

  throw notAuthenticated('Log in, or provide an API key via `Authorization: Bearer nvp_...`');
}
