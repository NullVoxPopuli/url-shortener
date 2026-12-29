import { DateTime } from 'luxon';
import type { HttpContext } from '@adonisjs/core/http';
import Link from '#models/link';
import LinkEdit from '#models/link_edit';
import { notAuthorized, notFound, paymentRequired, unprocessable } from '#exceptions/api_errors';
import { assertUsableDomain } from '#services/custom_domains';
import { parsePath, pathNeedsDomain, saveLink } from '#services/custom_paths';
import { editQuotaForAccount } from '#services/link_quota';
import { authenticateWithScope } from '#services/api_keys';
import { parseDestination } from '#services/destination';
import { parseDeviceDestination } from '#services/device_destinations';
import { linkAttributes, renderLink } from '#services/links';
import { parsePreview, setsPreview } from '#services/social_preview';
import { planForAccount } from '#services/plans';
import { isUUID } from '#utils/uuid';

/**
 * PATCH /v1/links/:id
 *
 * Changes the destinations, the expiration, the social preview, and / or
 * the custom path of a link. Every change counts against the plan's
 * monthly edit quota, and setting an expiration, a device destination, or
 * a preview needs a plan that includes it.
 */
export async function updateLink(context: HttpContext) {
  let { request } = context;
  let id = request.param('id');

  let { user, account } = await authenticateWithScope(context, 'links:write');

  if (!isUUID(id)) {
    throw unprocessable('ID received is not a valid UUID');
  }

  // Scoped to the caller's account, so someone else's link 404s like a missing id.
  let link = await Link.query()
    .select('links.*')
    .preload('customLinks')
    .preload('targets')
    .withScopes((scopes) => scopes.withPermissions(user.id))
    .where('links.owned_by', account.id)
    .where('links.id', id)
    .first();

  if (!link) {
    throw notFound('Link', id);
  }

  if (!link.$extras.can_change) {
    throw notAuthorized('Only the person who made this link, or an account admin, can change it');
  }

  let { customDomains } = await planForAccount(account);
  let render = () => renderLink(context, link, { userId: user.id, domainLimit: customDomains });

  let attributes = await linkAttributes(context, { expectedId: id });
  let changes = parseChanges(attributes);

  let preview = parsePreview(attributes);

  if (Object.values(changes).every((change) => !change) && Object.keys(preview).length === 0) {
    // Nothing to change: no edit is spent.
    return render();
  }

  let quota = await editQuotaForAccount(account);

  if (quota.remaining === 0) {
    throw paymentRequired(
      'Payment required',
      quota.limit === 0
        ? 'Editing links is not included in your plan'
        : 'Monthly link edit limit reached'
    );
  }

  if (changes.expiresAt && !quota.plan.linkExpiration) {
    throw paymentRequired('Payment required', 'Link expiration is not included in your plan');
  }

  // After a downgrade, the URLs a link already has can stay or be cleared.
  let setsDeviceDestination =
    newValue(changes.iosUrl, link.iosUrl) || newValue(changes.androidUrl, link.androidUrl);

  if (setsDeviceDestination && !quota.plan.deviceDestinations) {
    throw paymentRequired('Payment required', 'Device destinations are not included in your plan');
  }

  if (setsPreview(preview, link) && !quota.plan.socialPreviews) {
    throw paymentRequired('Payment required', 'Social previews are not included in your plan');
  }

  if (changes.path?.value && changes.path.value !== link.path) {
    if (!link.domain) throw pathNeedsDomain();

    // The domain can belong to another account since the link was made.
    await assertUsableDomain(account.id, link.domain, customDomains);
  }

  let edit = new LinkEdit();
  edit.link_id = link.id;
  edit.account_id = account.id;
  edit.edited_by = user.id;
  edit.previousOriginal = link.original;
  edit.previousIosUrl = link.iosUrl;
  edit.previousAndroidUrl = link.androidUrl;
  edit.previousExpiresAt = link.expiresAt ?? null;
  edit.previousPreviewTitle = link.previewTitle;
  edit.previousPreviewDescription = link.previewDescription;
  edit.previousPreviewImageUrl = link.previewImageUrl;
  edit.previousPath = link.path;

  if (changes.original) {
    link.original = changes.original.value;
  }

  if (changes.expiresAt) {
    link.expiresAt = changes.expiresAt.value as DateTime;
  }

  link.merge(preview);

  let extras = {
    path: newValue(changes.path, link.path),
    iosUrl: newValue(changes.iosUrl, link.iosUrl),
    androidUrl: newValue(changes.androidUrl, link.androidUrl),
  };

  if (!link.$isDirty && Object.values(extras).every((value) => value === undefined)) {
    // Same values as before: no edit is spent.
    return render();
  }

  await saveLink(link, { ...extras, edit });

  return render();
}

/** Undefined when the request does not change the saved value. */
function newValue(change: { value: string | null } | null, saved: string | null) {
  return change && change.value !== saved ? change.value : undefined;
}

/**
 * Wrapped in `{ value }` so a requested null (clear the expiration or
 * the path) is distinct from "not sent".
 */
function parseChanges(attributes: Record<string, unknown>) {
  let original: { value: string } | null = null;
  let iosUrl: { value: string | null } | null = null;
  let androidUrl: { value: string | null } | null = null;
  let expiresAt: { value: DateTime | null } | null = null;

  if ('original' in attributes) {
    let raw = String(attributes.original ?? '');

    original = { value: parseDestination(raw).toString() };
  }

  if ('iosUrl' in attributes) {
    iosUrl = { value: parseDeviceDestination(attributes.iosUrl) };
  }

  if ('androidUrl' in attributes) {
    androidUrl = { value: parseDeviceDestination(attributes.androidUrl) };
  }

  if ('expiresAt' in attributes) {
    let raw = attributes.expiresAt;

    if (raw === null || raw === '') {
      expiresAt = { value: null };
    } else {
      let parsed = DateTime.fromISO(String(raw), { zone: 'utc' });

      if (!parsed.isValid) {
        throw unprocessable('expiresAt must be an ISO 8601 date');
      }

      if (parsed <= DateTime.utc()) {
        throw unprocessable('expiresAt must be in the future');
      }

      expiresAt = { value: parsed };
    }
  }

  let path = 'path' in attributes ? { value: parsePath(attributes.path) } : null;

  return { original, iosUrl, androidUrl, expiresAt, path };
}
