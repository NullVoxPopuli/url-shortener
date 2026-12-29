import { isDeepStrictEqual } from 'node:util';
import { unprocessable } from '#exceptions/api_errors';
import CustomDomain from '#models/custom_domain';
import { planForAccount } from '#services/plans';
import type { AndroidApp } from '#models/custom_domain';

const MAX_APPS = 10;
const MAX_FINGERPRINTS = 10;

/** Team ID, then bundle ID. */
const IOS_APP_ID = /^[A-Z0-9]{10}(\.[A-Za-z0-9-]+)+$/;
const ANDROID_PACKAGE = /^[A-Za-z][A-Za-z0-9_]*(\.[A-Za-z][A-Za-z0-9_]*)+$/;
const SHA256_FINGERPRINT = /^[0-9A-F]{2}(:[0-9A-F]{2}){31}$/;
const MAX_ID_LENGTH = 255;

function parseList(raw: unknown, name: string, max: number): unknown[] {
  if (raw === null) return [];

  if (!Array.isArray(raw)) {
    throw unprocessable(`${name} must be a list`);
  }

  if (raw.length > max) {
    throw unprocessable(`${name} can have at most ${max} entries`);
  }

  return raw;
}

function parseText(raw: unknown) {
  return typeof raw === 'string' ? raw.trim() : '';
}

export function parseIosAppIds(raw: unknown): string[] {
  let ids = parseList(raw, 'iosAppIds', MAX_APPS).map((entry) => {
    let id = parseText(entry);

    if (id.length > MAX_ID_LENGTH || !IOS_APP_ID.test(id)) {
      throw unprocessable(
        `"${id}" is not a valid iOS app ID (expected something like ABCDE12345.com.example.app)`
      );
    }

    return id;
  });

  return [...new Set(ids)];
}

export function parseAndroidApps(raw: unknown): AndroidApp[] {
  let apps = parseList(raw, 'androidApps', MAX_APPS).map(parseAndroidApp);
  let names = new Set(apps.map((app) => app.packageName));

  if (names.size !== apps.length) {
    throw unprocessable('Each Android package name can be listed only once');
  }

  return apps;
}

function parseAndroidApp(raw: unknown): AndroidApp {
  let entry = (raw ?? {}) as Record<string, unknown>;
  let packageName = parseText(entry.packageName);

  if (packageName.length > MAX_ID_LENGTH || !ANDROID_PACKAGE.test(packageName)) {
    throw unprocessable(
      `"${packageName}" is not a valid Android package name (expected something like com.example.app)`
    );
  }

  let fingerprints = parseList(entry.fingerprints ?? null, 'fingerprints', MAX_FINGERPRINTS).map(
    (value) => {
      let fingerprint = parseText(value).toUpperCase();

      if (!SHA256_FINGERPRINT.test(fingerprint)) {
        throw unprocessable(
          `"${fingerprint}" is not a valid SHA-256 fingerprint (expected 32 hex pairs with colons between them)`
        );
      }

      return fingerprint;
    }
  );

  if (fingerprints.length === 0) {
    throw unprocessable(`${packageName} needs at least one SHA-256 certificate fingerprint`);
  }

  return { packageName, fingerprints: [...new Set(fingerprints)] };
}

/**
 * Whether the new list has an entry that the old one does not. Removing
 * apps needs no plan, so that a downgraded account can still do it.
 */
export function addsTo<T>(current: T[], next: T[]) {
  return next.some((entry) => !current.some((existing) => isDeepStrictEqual(existing, entry)));
}

/**
 * The domain whose links can open apps right now: verified, within the
 * plan's domain limit, and on a plan that includes app links. The apps
 * stay saved after a downgrade, so an upgrade turns them back on.
 */
export async function activeDomain(hostname: string | null) {
  if (!hostname) return null;

  let domain = await CustomDomain.query()
    .where('hostname', hostname)
    .whereNotNull('verified_at')
    .preload('account')
    .first();

  if (!domain) return null;

  let { appLinks, customDomains } = await planForAccount(domain.account);

  if (!appLinks) return null;

  let withStatus = await CustomDomain.query()
    .withScopes((scopes) => scopes.withStatus(customDomains))
    .where('custom_domains.id', domain.id)
    .first();

  return withStatus?.$extras.is_active ? withStatus : null;
}

/**
 * Apple says not to mix this format with the older `appID` and `paths`.
 * https://developer.apple.com/documentation/technotes/tn3155-debugging-universal-links
 */
export function appleAssociation(appIDs: string[]) {
  return {
    applinks: {
      details: [{ appIDs, components: [{ '/': '/.well-known/*', exclude: true }, { '/': '/*' }] }],
    },
  };
}

/**
 * https://developer.android.com/training/app-links/configure-assetlinks
 */
export function androidStatements(apps: AndroidApp[]) {
  return apps.map((app) => ({
    relation: ['delegate_permission/common.handle_all_urls'],
    target: {
      namespace: 'android_app',
      package_name: app.packageName,
      sha256_cert_fingerprints: app.fingerprints,
    },
  }));
}
