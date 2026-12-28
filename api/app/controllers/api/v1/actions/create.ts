import type { HttpContext } from '@adonisjs/core/http';
import { renderLink } from '#services/links';
import { isFreeDestination, parseDestination } from '#services/destination';
import { parseDeviceDestination } from '#services/device_destinations';
import { planForAccount } from '#services/plans';
import Link from '#models/link';
import { glimdownOwner } from '#consts';
import type User from '#models/user';
import { notAuthenticated, paymentRequired, unprocessable } from '#exceptions/api_errors';
import { quotaForAccount } from '#services/link_quota';
import { maybeAuthenticateWithScope } from '#services/api_keys';
import { hasPreview, parsePreview, setsPreview } from '#services/social_preview';
import type { PreviewValues } from '#services/social_preview';
import CustomDomain from '#models/custom_domain';

/**
 * The { json:api } entry point: unpacks the resource document, then
 * defers to the shared creation flow (the SSR home form calls
 * createLinkFromValues directly with its flat form body).
 */
export async function createLink(context: HttpContext) {
  let input = await context.jsonApi.deserialize(Link);

  return createLinkFromValues(context, {
    original: input.attributes.original ? String(input.attributes.original) : '',
    domain: input.attributes.domain ? String(input.attributes.domain) : null,
    iosUrl: input.attributes.iosUrl,
    androidUrl: input.attributes.androidUrl,
    preview: parsePreview(input.attributes),
  });
}

export async function createLinkFromValues(
  context: HttpContext,
  values: {
    original: string;
    domain?: string | null;
    iosUrl?: unknown;
    androidUrl?: unknown;
    preview?: PreviewValues;
  }
) {
  let { response } = context;
  let originalUrl = values.original;

  if (!originalUrl) {
    throw unprocessable('Missing URL');
  }

  let parsed = parseDestination(originalUrl);
  let iosUrl = parseDeviceDestination(values.iosUrl);
  let androidUrl = parseDeviceDestination(values.androidUrl);
  let hasDeviceDestinations = Boolean(iosUrl || androidUrl);
  let preview = values.preview ?? {};

  let authed = await maybeAuthenticateWithScope(context, 'links:write');

  if (!authed) {
    /**
     * While glimdown has special treatment,
     * we don't want to hijack paid accounts
     * from creating glimdown short-urls.
     */
    if (isFreeDestination(parsed) && !hasPreview(preview)) {
      if (hasDeviceDestinations) {
        throw notAuthenticated(
          'Device destinations need an account with a plan that includes them.'
        );
      }

      let link = await createUnmeteredLink(parsed);

      response.status(201);
      return renderLink(context, link, { userId: null, domainLimit: null });
    }

    throw notAuthenticated('You are not logged in and / or did not provide an API key.');
  }

  let { user, account } = authed;
  let quota = await quotaForAccount(account);
  let canCreate = quota.remaining === null || quota.remaining > 0;
  if (canCreate) {
    let requestedDomain = values.domain ? String(values.domain).trim().toLowerCase() : null;

    let { customDomains, deviceDestinations, socialPreviews } = await planForAccount(account);

    if (hasDeviceDestinations && !deviceDestinations) {
      throw paymentRequired(
        'Payment required',
        'Device destinations are not included in your plan'
      );
    }

    if (setsPreview(preview) && !socialPreviews) {
      throw paymentRequired('Payment required', 'Social previews are not included in your plan');
    }

    if (requestedDomain) {
      let owned = await CustomDomain.query()
        .withScopes((scopes) => scopes.withStatus(customDomains))
        .where('custom_domains.account_id', account.id)
        .where('custom_domains.hostname', requestedDomain)
        .first();

      if (!owned) {
        throw unprocessable(`${requestedDomain} is not one of your account's custom domains`);
      }

      if (!owned.$extras.is_active) {
        throw paymentRequired(
          'Payment required',
          `${requestedDomain} is over your plan's custom domain limit`
        );
      }

      if (!owned.verifiedAt) {
        throw unprocessable(`${requestedDomain} is not set up yet. Check its setup under Domains.`);
      }
    }

    let link = await createMeteredLink(user, account.id, parsed, {
      domain: requestedDomain,
      iosUrl,
      androidUrl,
      preview,
    });

    response.status(201);
    return renderLink(context, link, { userId: user.id, domainLimit: customDomains });
  }

  throw paymentRequired('Payment required', 'Monthly link limit reached');
}

async function createUnmeteredLink(url: URL): Promise<Link> {
  let link = new Link();
  link.original = url.toString();
  link.owned_by = glimdownOwner.id;
  link.created_by = glimdownOwner.id;
  await link.save();

  return link;
}

async function createMeteredLink(
  user: User,
  accountId: string,
  url: URL,
  options: Pick<Link, 'domain' | 'iosUrl' | 'androidUrl'> & { preview: PreviewValues }
): Promise<Link> {
  let link = new Link();
  link.original = url.toString();
  link.domain = options.domain;
  link.iosUrl = options.iosUrl;
  link.androidUrl = options.androidUrl;
  link.merge(options.preview);
  link.owned_by = accountId;
  link.created_by = user.id;
  await link.save();

  return link;
}
