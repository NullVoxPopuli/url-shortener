import { problem } from '#openapi';
import type { Problems } from '#openapi';
import { NO_SUBSCRIPTION_PLAN, PLANS } from '#services/plans';
import type { PlanKey } from '#services/plans';

/**
 * The resources that the examples in `swag.ts` show.
 * `tests/api/docs/examples.spec.ts` compares them with the real responses.
 */
export const LINK_ID = '3f0c9a52-7d1e-4b86-9c2f-5a8e1d7b6c40';
const ACCOUNT_ID = '9a4d6b1e-2c58-4f07-b3a9-7e10c5d28f64';
const TEAM_ID = 'e81f3c70-64b9-4a2d-8d15-0b9c7f42a6e3';
const USER_ID = '5d2e8f94-b713-4c60-a4d8-31f6e9075bca';
const TEAMMATE_ID = 'c60b7a1d-9e35-4872-bf21-84d0a3e65f19';
export const UNKNOWN_ID = 'b27e4c18-05fa-4d93-8e61-c94f2a7d3b05';
export const INVITATION_TOKEN = '1c7f5e02-a86d-4b39-95d4-6e23f0b8d7a1';
const FINGERPRINT =
  '14:6D:E9:83:C5:73:06:50:D8:EE:B9:95:2F:34:FC:64:16:A0:83:42:E6:1D:BE:A8:8A:04:96:B2:3F:CF:44:E5';

const CREATED_AT = '2026-12-01T09:30:00.000+00:00';
const LATER = '2026-12-15T16:45:00.000+00:00';

type Attributes = Record<string, unknown>;

interface Relation {
  type: string;
  id: string;
  links?: Record<string, string>;
}

function relationship({ type, id, links }: Relation) {
  return { data: { type, id }, ...(links ? { links } : {}) };
}

/** A successful response. `self` is the path of the request. */
export function document(data: unknown, self: string, rest: Attributes = {}) {
  return { jsonapi: { version: '1.1' }, data, ...rest, links: { self: `/api/v1${self}` } };
}

/** Only the routes that `start/routes.ts` names in the standard way put URLs in the link. */
export function link(attributes: Attributes = {}, { hasUrls = true } = {}) {
  let self = `/api/v1/links/${LINK_ID}`;
  let urls = (name: string) =>
    hasUrls ? { self: `${self}/relationships/${name}`, related: `${self}/${name}` } : undefined;

  return {
    type: 'link',
    id: LINK_ID,
    attributes: {
      original: 'https://example.com/a/long/path',
      visits: 0,
      createdAt: CREATED_AT,
      updatedAt: CREATED_AT,
      expiresAt: null,
      domain: null,
      deletedAt: null,
      previewTitle: null,
      previewDescription: null,
      previewImageUrl: null,
      path: null,
      iosUrl: null,
      androidUrl: null,
      shortUrl: 'https://nvp.gg/PwyaUn0eS4acL1qOHXtsQA',
      isActive: true,
      isDomainReady: true,
      canChange: true,
      ...attributes,
    },
    relationships: {
      ownedBy: relationship({ type: 'account', id: ACCOUNT_ID, links: urls('owned-by') }),
      createdBy: relationship({ type: 'user', id: USER_ID, links: urls('created-by') }),
    },
    ...(hasUrls ? { links: { self } } : {}),
  };
}

export const onCustomDomain = {
  domain: 'go.example.com',
  path: 'spring',
  shortUrl: 'https://go.example.com/spring',
};

export const deviceDestinations = {
  iosUrl: 'https://apps.apple.com/app/id123456789',
  androidUrl: 'https://play.google.com/store/apps/details?id=com.example.app',
};

export const socialPreview = {
  previewTitle: 'Spring sale',
  previewDescription: 'Everything is 20% off until Sunday.',
  previewImageUrl: 'https://example.com/spring.png',
};

/** One page of links, with the URLs of the other pages. */
export function linkPage(data: unknown[], { query = '', size = 20, lastPage = 1, rest = {} } = {}) {
  let page = (number: number) => `/api/v1/links?${query}page%5Bnumber%5D=${number}`;

  return {
    jsonapi: { version: '1.1' },
    data,
    ...rest,
    links: {
      first: page(1),
      last: page(lastPage),
      prev: null,
      next: lastPage > 1 ? page(2) : null,
    },
    meta: {
      page: { number: 1, size, total: lastPage > 1 ? size * lastPage : data.length, lastPage },
    },
  };
}

export function visit() {
  return {
    type: 'visit',
    id: '1024',
    attributes: {
      visitedAt: LATER,
      referrer: 'https://news.example.com/',
      userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X)',
    },
    relationships: { link: relationship({ type: 'link', id: LINK_ID }) },
  };
}

export function account({ id = ACCOUNT_ID, name = 'Acme' } = {}) {
  return {
    type: 'account',
    id,
    attributes: { name, createdAt: CREATED_AT, updatedAt: CREATED_AT, isInternal: false },
    relationships: {
      admin: relationship({
        type: 'user',
        id: USER_ID,
        links: { related: `/api/v1/accounts/${id}/admin` },
      }),
    },
    links: { self: `/api/v1/accounts/${id}` },
  };
}

export const team = () => account({ id: TEAM_ID, name: 'Side project' });

export function user() {
  return {
    type: 'user',
    id: USER_ID,
    attributes: { name: 'Ada', createdAt: CREATED_AT, updatedAt: CREATED_AT },
    relationships: {
      account: relationship({
        type: 'account',
        id: ACCOUNT_ID,
        links: { related: `/api/v1/users/${USER_ID}/account` },
      }),
    },
    links: { self: `/api/v1/users/${USER_ID}` },
  };
}

export function membership(role: 'admin' | 'member') {
  let id = role === 'admin' ? '11' : '12';

  return {
    type: 'membership',
    id,
    attributes: { role, createdAt: role === 'admin' ? CREATED_AT : LATER },
    relationships: {
      account: relationship({
        type: 'account',
        id: ACCOUNT_ID,
        links: { related: `/api/v1/memberships/${id}/account` },
      }),
      user: relationship({
        type: 'user',
        id: role === 'admin' ? USER_ID : TEAMMATE_ID,
        links: { related: `/api/v1/memberships/${id}/user` },
      }),
    },
  };
}

export function invitation() {
  return {
    type: 'invitation',
    id: '5',
    attributes: {
      token: INVITATION_TOKEN,
      role: 'member',
      createdAt: LATER,
      expiresAt: '2026-12-22T16:45:00.000+00:00',
      acceptedAt: null,
      acceptUrl: `https://links.nvp.gg/join/${INVITATION_TOKEN}`,
    },
    relationships: {
      account: relationship({
        type: 'account',
        id: ACCOUNT_ID,
        links: { related: '/api/v1/invitations/5/account' },
      }),
    },
  };
}

export function apiKey(attributes: Attributes = {}) {
  return {
    type: 'api-key',
    id: '3',
    attributes: {
      name: 'Deploy script',
      scopes: ['links:read', 'links:write'],
      createdAt: '2026-12-01T09:30:00.000Z',
      lastUsedAt: null,
      expiresAt: '2027-03-01T09:30:00.000Z',
      ...attributes,
    },
  };
}

export function domain(attributes: Attributes = {}, { id = '7', hasUrls = true } = {}) {
  return {
    type: 'custom-domain',
    id,
    attributes: {
      hostname: 'go.example.com',
      createdAt: CREATED_AT,
      iosAppIds: [],
      androidApps: [],
      cnameTarget: 'acme1-3f9a1c7e.domains.nvp.gg',
      isDnsVerified: true,
      isVerified: true,
      isActive: true,
      ...attributes,
    },
    relationships: {
      account: relationship({
        type: 'account',
        id: ACCOUNT_ID,
        links: hasUrls ? { related: `/api/v1/domains/${id}/account` } : undefined,
      }),
    },
  };
}

export const unverified = { isDnsVerified: false, isVerified: false };

export const apps = {
  iosAppIds: ['ABCDE12345.com.example.app'],
  androidApps: [{ packageName: 'com.example.app', fingerprints: [FINGERPRINT] }],
};

/** Without the real Stripe ids, which differ between test and live mode. */
export const plans = PLANS.map((plan) => ({
  ...plan,
  stripeProductId: 'prod_...',
  prices: {
    month: { ...plan.prices.month, id: 'price_...' },
    year: { ...plan.prices.year, id: 'price_...' },
  },
}));

const planNamed = (key: PlanKey) => plans.find((plan) => plan.key === key)!;

const noStripe = {
  customerId: null,
  subscriptionId: null,
  subscriptionStatus: null,
  priceId: null,
  interval: null,
  currentPeriodStart: null,
  currentPeriodEnd: null,
  cancelAtPeriodEnd: null,
  downgradedFromPriceId: null,
  downgradedUntil: null,
};

export function billingStatus(attributes: Attributes = {}) {
  return {
    data: {
      type: 'billing-status',
      id: ACCOUNT_ID,
      attributes: {
        isInternal: false,
        hasActiveSubscription: false,
        canManageBilling: true,
        owner: { name: 'Ada' },
        stripe: noStripe,
        pendingDowngrade: null,
        plan: NO_SUBSCRIPTION_PLAN,
        usage: {
          used: 2,
          remaining: 3,
          periodStart: '2026-12-01T00:00:00.000Z',
          periodEnd: '2026-12-31T23:59:59.999Z',
          editsUsed: 0,
          editsRemaining: 0,
        },
        paymentMethod: { brand: null, last4: null },
        lastSyncedAt: null,
        ...attributes,
      },
    },
  };
}

const activeStripe = {
  customerId: 'cus_...',
  subscriptionId: 'sub_...',
  subscriptionStatus: 'active',
  priceId: 'price_...',
  interval: 'month',
  currentPeriodStart: 1796083200,
  currentPeriodEnd: 1798761600,
  cancelAtPeriodEnd: false,
  downgradedFromPriceId: null,
  downgradedUntil: null,
};

export const subscribed = {
  hasActiveSubscription: true,
  stripe: activeStripe,
  plan: planNamed('pro'),
  usage: {
    used: 120,
    remaining: 880,
    periodStart: '2026-12-01T00:00:00.000Z',
    periodEnd: '2026-12-31T23:59:59.999Z',
    editsUsed: 4,
    editsRemaining: 46,
  },
  paymentMethod: { brand: 'visa', last4: '4242' },
  lastSyncedAt: '2026-12-15T16:45:00.000+00:00',
};

export const downgrading = {
  ...subscribed,
  stripe: { ...activeStripe, downgradedFromPriceId: 'price_...', downgradedUntil: 1798761600 },
  pendingDowngrade: {
    plan: planNamed('essentials'),
    at: 1798761600,
    overages: [{ resource: 'links', used: 120, limit: 100 }],
  },
};

export const asTeammate = {
  ...subscribed,
  canManageBilling: false,
  stripe: { ...activeStripe, customerId: null, subscriptionId: null },
  paymentMethod: { brand: null, last4: null },
};

/*
 * Errors that more than one endpoint has.
 */

export const notFound = (kind: string, id: string) =>
  problem(
    404,
    `${kind} was not found`,
    `Tried to find a ${kind} via ${id}, but could not find anything.`
  );

export const invalid = (detail: string, attribute?: string) =>
  problem(
    422,
    'Unprocessable Content',
    detail,
    attribute ? { source: { pointer: `/data/attributes/${attribute}` } } : {}
  );

export const paymentRequired = (detail: string, title = 'Payment required') =>
  problem(402, title, detail);

export const conflict = (detail: string, pointer: string) =>
  problem(409, 'Conflict', detail, { source: { pointer } });

export const badQuery = (detail: string, parameter: string) =>
  problem(400, 'Invalid Query Parameter', detail, { source: { parameter } });

const everywhere: Problems = {
  'Wrong `Accept` header': problem(
    415,
    'Unsupported media type',
    'Expected the Accept header to be set to application/vnd.api+json, but instead it was application/json'
  ),
  'Too many requests': {
    status: 429,
    body: {
      errors: [
        { code: 'E_TOO_MANY_REQUESTS', title: 'Too many requests', meta: { retryAfter: 60 } },
      ],
    },
  },
};

/** For the endpoints that need no login. */
export const publicProblems = everywhere;

/** For the endpoints that need a login in the browser. */
export const loginProblems: Problems = {
  'Not logged in': problem(401, 'Unauthorized', undefined, {
    code: 'E_UNAUTHORIZED_ACCESS',
    detail: 'Invalid or expired user session',
  }),
  ...everywhere,
};

/** For the endpoints that also accept an API key with the scope. */
export const keyProblems = (scope: 'links:read' | 'links:write'): Problems => ({
  'No login and no API key': problem(
    401,
    'Unauthorized',
    'Log in, or provide an API key via `Authorization: Bearer nvp_...`'
  ),
  'Bad API key': problem(
    401,
    'Unauthorized',
    'This API key is not valid (it may have been revoked or expired).'
  ),
  'API key without the scope': problem(
    403,
    'Not Authorized',
    `This API key does not have the "${scope}" scope.`
  ),
  ...everywhere,
});

export const accountProblem: Problems = {
  'Not your account': notFound('Account', UNKNOWN_ID),
};

export const includeProblem = (model: string): Problems => ({
  'Unknown `include`': badQuery(`"nope" is not a supported include path for ${model}`, 'include'),
});

export const documentProblems = (type: string): Problems => ({
  'Body without `data`': problem(
    400,
    'Invalid JSON:API Document',
    'The request body must be an object with a "data" member',
    { source: { pointer: '' } }
  ),
  'Wrong `type`': conflict(
    `Resource type "nope" is not supported by this endpoint (expected "${type}")`,
    '/data/type'
  ),
});

export const wrongId = (id: string): Problems => ({
  'The two IDs differ': conflict(
    `Resource id "${UNKNOWN_ID}" does not match the endpoint id "${id}"`,
    '/data/id'
  ),
});

export const notYourLink: Problems = {
  'Not your link': problem(
    403,
    'Not Authorized',
    'Only the person who made this link, or an account admin, can change it'
  ),
};

export const linkNotFound: Problems = { 'No such link': notFound('Link', UNKNOWN_ID) };

export const linkIdProblem: Problems = {
  'Not a link ID': invalid('ID received is not a valid UUID'),
};

export const domainAdminProblem: Problems = {
  'Not an admin': problem(403, 'Not Authorized', 'Only account admins can manage domains'),
};

export const domainNotFound: Problems = { 'No such domain': notFound('CustomDomain', '404') };

export const billingOwnerProblem: Problems = {
  'Not the owner': problem(403, 'Not Authorized', 'Only the account owner can manage billing'),
};
