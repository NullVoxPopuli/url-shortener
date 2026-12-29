import { DateTime } from 'luxon';
import db from '@adonisjs/lucid/services/db';
import type { HttpContext } from '@adonisjs/core/http';
import CustomDomain from '#models/custom_domain';
import { accountContext } from '#services/account_context';
import { notAuthorized, notFound, paymentRequired, unprocessable } from '#exceptions/api_errors';
import { addsTo, parseAndroidApps, parseIosAppIds } from '#services/app_links';
import { planForAccount } from '#services/plans';
import { domainsQuery, isAbandoned, pointsAtTarget } from '#services/custom_domains';
import { addToHeroku, ensureCertificate, removeFromHeroku } from '#services/heroku_domains';
import { DOMAIN } from '#start/env';
import { membershipFor } from '#services/team';

/**
 * A bare hostname: labels with letters/digits/hyphens, at least one
 * dot, no scheme, no path, no port.
 */
const HOSTNAME_PATTERN = /^(?!-)[a-z0-9-]{1,63}(?<!-)(\.(?!-)[a-z0-9-]{1,63}(?<!-))+$/;

export async function listDomains(context: HttpContext) {
  let { auth, request } = context;

  let user = await auth.use('web').authenticate();
  let contextAccount = await accountContext(context, user);

  if (!contextAccount) {
    throw notFound('Account', String(request.input('accountId')));
  }

  let { customDomains } = await planForAccount(contextAccount);

  let domains = await domainsQuery(context, customDomains)
    .where('custom_domains.account_id', contextAccount.id)
    .orderBy('custom_domains.created_at', 'asc')
    .orderBy('custom_domains.id', 'asc');

  return context.jsonApi.render(domains);
}

export async function createDomain(context: HttpContext) {
  let { auth, request, response } = context;

  let user = await auth.use('web').authenticate();
  let account = await accountContext(context, user);

  if (!account) {
    throw notFound('Account', String(request.input('accountId')));
  }

  let membership = await membershipFor(user.id, account.id);

  if (membership?.role !== 'admin') {
    throw notAuthorized('Only account admins can manage domains');
  }

  let plan = await planForAccount(account);

  let input = await context.jsonApi.deserialize(CustomDomain);
  let hostname = String(input.attributes.hostname ?? '')
    .trim()
    .toLowerCase();

  if (!HOSTNAME_PATTERN.test(hostname)) {
    throw unprocessable(
      `"${hostname}" is not a valid hostname (expected something like links.example.com)`
    );
  }

  if (hostname === DOMAIN || hostname.endsWith(`.${DOMAIN}`)) {
    throw unprocessable(`${DOMAIN} is the built-in domain — no need to add it`);
  }

  let existing = await CustomDomain.query().where('account_id', account.id);

  if (plan.customDomains !== null && existing.length >= plan.customDomains) {
    throw paymentRequired(
      'Custom domain limit reached',
      plan.customDomains === 0
        ? 'Your plan does not include custom domains. Upgrade to add one.'
        : `Your plan includes ${plan.customDomains} custom domain(s).`
    );
  }

  let taken = await CustomDomain.findBy({ hostname });

  if (taken && !isAbandoned(taken)) {
    throw unprocessable(`${hostname} is already in use`);
  }

  // A hostname that Heroku refuses must not stay claimed here.
  let domain = await db.transaction(async (trx) => {
    await taken?.useTransaction(trx).delete();

    let created = await CustomDomain.create({ account_id: account.id, hostname }, { client: trx });

    // An abandoned claim already added the hostname to Heroku.
    if (!taken) await addToHeroku(hostname);

    return created;
  });

  let fresh = await domainsQuery(context, plan.customDomains)
    .where('custom_domains.id', domain.id)
    .firstOrFail();

  response.status(201);

  return context.jsonApi.render(fresh);
}

export async function verifyDomain(context: HttpContext) {
  let { auth, request } = context;

  let user = await auth.use('web').authenticate();
  let id = request.param('id');

  let account = await accountContext(context, user);

  if (!account) {
    throw notFound('Account', String(request.input('accountId')));
  }

  let membership = await membershipFor(user.id, account.id);

  if (membership?.role !== 'admin') {
    throw notAuthorized('Only account admins can manage domains');
  }

  let { customDomains } = await planForAccount(account);
  let domain = await domainsQuery(context, customDomains)
    .where('custom_domains.id', id)
    .where('custom_domains.account_id', account.id)
    .first();

  if (!domain) {
    throw notFound('CustomDomain', id);
  }

  if (!domain.verifiedAt) {
    let now = DateTime.utc();

    domain.dnsVerifiedAt = (await pointsAtTarget(domain)) ? now : null;

    if (domain.dnsVerifiedAt && (await ensureCertificate(domain.hostname))) {
      domain.verifiedAt = now;
    }

    await domain.save();
  }

  return context.jsonApi.render(domain);
}

/**
 * PATCH /v1/domains/:id
 *
 * Changes which apps open the domain's links.
 */
export async function updateDomain(context: HttpContext) {
  let { auth, request } = context;

  let user = await auth.use('web').authenticate();
  let id = request.param('id');

  let account = await accountContext(context, user);

  if (!account) {
    throw notFound('Account', String(request.input('accountId')));
  }

  let membership = await membershipFor(user.id, account.id);

  if (membership?.role !== 'admin') {
    throw notAuthorized('Only account admins can manage domains');
  }

  let plan = await planForAccount(account);
  let domain = await domainsQuery(context, plan.customDomains)
    .where('custom_domains.id', id)
    .where('custom_domains.account_id', account.id)
    .first();

  if (!domain) {
    throw notFound('CustomDomain', id);
  }

  let { attributes } = await context.jsonApi.deserialize(CustomDomain, { expectedId: id });

  let iosAppIds =
    'iosAppIds' in attributes ? parseIosAppIds(attributes.iosAppIds) : domain.iosAppIds;
  let androidApps =
    'androidApps' in attributes ? parseAndroidApps(attributes.androidApps) : domain.androidApps;

  let isAdding = addsTo(domain.iosAppIds, iosAppIds) || addsTo(domain.androidApps, androidApps);

  if (isAdding && !plan.appLinks) {
    throw paymentRequired('Payment required', 'Opening links in apps is not included in your plan');
  }

  await domain.merge({ iosAppIds, androidApps }).save();

  return context.jsonApi.render(domain);
}

export async function deleteDomain(context: HttpContext) {
  let { auth, request, response } = context;

  let user = await auth.use('web').authenticate();
  let id = request.param('id');

  let account = await accountContext(context, user);

  if (!account) {
    throw notFound('Account', String(request.input('accountId')));
  }

  let membership = await membershipFor(user.id, account.id);

  if (membership?.role !== 'admin') {
    throw notAuthorized('Only account admins can manage domains');
  }

  let domain = await CustomDomain.query().where('id', id).where('account_id', account.id).first();

  if (!domain) {
    throw notFound('CustomDomain', id);
  }

  await removeFromHeroku(domain.hostname);
  await domain.delete();

  response.status(200);

  return context.jsonApi.render(null);
}
