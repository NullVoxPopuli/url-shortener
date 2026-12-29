import type { HttpContext } from '@adonisjs/core/http';
import { linkAttributes, renderLink } from '#services/links';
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
import { assertUsableDomain } from '#services/custom_domains';
import { parsePath, pathNeedsDomain, saveLink } from '#services/custom_paths';

/**
 * The { json:api } entry point: unpacks the resource document, then
 * defers to the shared creation flow (the SSR home form calls
 * createLinkFromValues directly with its flat form body).
 */
export async function createLink(context: HttpContext) {
  let attributes: Record<string, unknown> = await linkAttributes(context);

  return createLinkFromValues(context, {
    original: attributes.original ? String(attributes.original) : '',
    domain: attributes.domain ? String(attributes.domain) : null,
    iosUrl: attributes.iosUrl,
    androidUrl: attributes.androidUrl,
    preview: parsePreview(attributes),
    path: attributes.path,
  });
}

/**
 * The checks on a new link that need no database.
 */
export function parseNewLink(values: { original: string; path?: unknown }) {
  if (!values.original) {
    throw unprocessable('Missing URL');
  }

  return { url: parseDestination(values.original), path: parsePath(values.path) };
}

export async function createLinkFromValues(
  context: HttpContext,
  values: {
    original: string;
    domain?: string | null;
    path?: unknown;
    iosUrl?: unknown;
    androidUrl?: unknown;
    preview?: PreviewValues;
  }
) {
  let { response } = context;
  let { url: parsed, path } = parseNewLink(values);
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
      if (path) throw pathNeedsDomain();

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
      await assertUsableDomain(account.id, requestedDomain, customDomains);
    } else if (path) {
      throw pathNeedsDomain();
    }

    let link = await createMeteredLink(user, account.id, parsed, {
      domain: requestedDomain,
      path,
      iosUrl,
      androidUrl,
      preview,
    });

    response.status(201);
    return renderLink(context, link, { userId: user.id, domainLimit: customDomains });
  }

  throw linkLimitReached();
}

export function linkLimitReached() {
  return paymentRequired('Payment required', 'Monthly link limit reached');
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
  options: Pick<Link, 'domain' | 'iosUrl' | 'androidUrl'> & {
    path: string | null;
    preview: PreviewValues;
  }
): Promise<Link> {
  let link = new Link();
  link.original = url.toString();
  link.domain = options.domain;
  link.iosUrl = options.iosUrl;
  link.androidUrl = options.androidUrl;
  link.merge(options.preview);
  link.owned_by = accountId;
  link.created_by = user.id;
  await saveLink(link, { path: options.path });

  return link;
}
