import { unprocessable } from '#exceptions/api_errors';

const MAX_LENGTHS = {
  previewTitle: 200,
  previewDescription: 500,
  previewImageUrl: 2048,
} as const;

type PreviewField = keyof typeof MAX_LENGTHS;

const PREVIEW_FIELDS = Object.keys(MAX_LENGTHS) as PreviewField[];

/** Holds only the fields that were sent, where null clears one. */
export type PreviewValues = Partial<Record<PreviewField, string | null>>;

/**
 * Apps' in-app browsers name the app too, so each pattern matches the
 * crawler's own token. iMessage sends the Facebook and Twitter tokens.
 * Search engines are left out: they follow the redirect.
 */
const PREVIEW_CRAWLERS = [
  /facebookexternalhit/i,
  /\bFacebot\b/i,
  /\bTwitterbot\b/i,
  /\bSlackbot-LinkExpanding\b/i,
  /\bDiscordbot\b/i,
  /\bLinkedInBot\b/i,
  // Only at the start: a browser's user agent starts with "Mozilla"
  /^WhatsApp\//i,
  /\bTelegramBot\b/i,
  /\bSkypeUriPreview\b/i,
  /\bredditbot\b/i,
  /\bPinterestbot\b/i,
  /\bMastodon\/\d/i,
  /\bBluesky Cardyb\b/i,
  /\bIframely\b/i,
  /\bEmbedly\b/i,
];

export function isPreviewCrawler(userAgent: string | null | undefined) {
  return Boolean(userAgent) && PREVIEW_CRAWLERS.some((pattern) => pattern.test(userAgent!));
}

export function hasPreview(values: PreviewValues) {
  return PREVIEW_FIELDS.some((field) => Boolean(values[field]));
}

/**
 * Whether the values add or change a preview, which needs the plan.
 * Clearing a field does not.
 */
export function setsPreview(values: PreviewValues, current: PreviewValues = {}) {
  return PREVIEW_FIELDS.some((field) => values[field] && values[field] !== current[field]);
}

export function parsePreview(attributes: Record<string, unknown>): PreviewValues {
  let values: PreviewValues = {};

  for (let field of PREVIEW_FIELDS) {
    if (field in attributes) values[field] = parseField(field, attributes[field]);
  }

  return values;
}

function parseField(field: PreviewField, raw: unknown) {
  if (raw === null || raw === undefined) return null;

  // Postgres cannot store a NUL character
  if (typeof raw !== 'string' || raw.includes('\0')) {
    throw unprocessable(`${field} must be text or null`);
  }

  let value = raw.trim();

  if (!value) return null;

  if (field === 'previewImageUrl') {
    if (!URL.canParse(value) || new URL(value).protocol !== 'https:') {
      throw unprocessable('previewImageUrl must be an https URL');
    }

    value = new URL(value).toString();
  }

  if (value.length > MAX_LENGTHS[field]) {
    throw unprocessable(`${field} can have at most ${MAX_LENGTHS[field]} characters`);
  }

  return value;
}
