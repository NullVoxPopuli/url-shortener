import { JSON_API_MEDIA_TYPE as mimeType } from '@evoactivity/jsonapi-adonis';
import { componentSchemaRef, dynamicSegment, jsonapiRef } from '#openapi';
import type { OpenAPIObject } from 'openapi3-ts/oas31';

/**
 * Account-scoped endpoints operate on this account (one you belong
 * to); without it, your personal account is used.
 */
const accountParam = {
  name: 'accountId',
  in: 'query' as const,
  required: false,
  schema: { type: 'string' as const, format: 'uuid' },
  description:
    'The account to operate on — any account you belong to. Defaults to your personal account.',
};

/**
 * Compound-document sideloading, per the spec: nothing is included
 * unless asked for. Unknown paths are a 400.
 */
const includeParam = (paths: string) => ({
  name: 'include',
  in: 'query' as const,
  required: false,
  schema: { type: 'string' as const },
  description: `Comma-separated relationship paths to sideload into \`included\` (e.g. \`${paths}\`). Unknown paths are a 400.`,
});

const V1: Omit<OpenAPIObject, 'info' | 'openapi'> = {
  paths: {
    '/v1/links': {
      get: {
        summary: 'List links',
        description:
          "Lists the account's links, newest first, one page at a time. Accepts an API key with the `links:read` scope. `page[number]` and `page[size]` (default 20) pick the page; the document's `links` carry `first`, `prev`, `next`, and `last`, and `meta.page` carries `number`, `size`, `total`, and `lastPage`. `filter[deleted]=true` lists the deleted links that can still be restored instead. Supports `sort` (e.g. `-createdAt`) and `fields[link]` sparse fieldsets.",
        security: [{ apiKey: [] }],
        parameters: [accountParam, includeParam('ownedBy,createdBy')],
        responses: {
          200: {
            description: 'Success',
            content: {
              [mimeType]: {
                schema: {
                  type: 'object',
                  properties: {
                    links: { type: 'object' },
                    data: { type: 'array', items: componentSchemaRef('Link') },
                  },
                },
              },
            },
          },
          401: componentSchemaRef('Unauthenticated'),
          415: componentSchemaRef('UnsupportedMediaType'),
        },
      },
      post: {
        summary: 'Create links',
        description:
          'Creates a short link on the account. Body is a { json:api } resource document: { "data": { "type": "link", "attributes": { "original": "https://...", "domain": "optional-custom-domain", "path": "optional-custom-path" } } }. The custom `domain` does not need to be set up yet: until it is, the link has `isDomainReady: false` and its short URL does not work. `path` needs a custom `domain`, and replaces the generated code in `shortUrl`; the generated code works too. It is one case-sensitive segment of 1 to 128 letters, digits, and `- _ . ~` (422 otherwise). 409 when a link on that domain has the path already, which includes expired links and deleted links that can still be restored. Optional `iosUrl` and `androidUrl` attributes send iPhone and Android visitors to a different http or https URL, for example an App Store or Google Play page. Everyone else goes to `original`, and so do most iPads, because they identify as a Mac. These two need a plan that includes device destinations (402 otherwise). Optional `previewTitle`, `previewDescription`, and `previewImageUrl` (https) set the preview that apps show when the link is shared, and need a plan that includes social previews (402 otherwise). Accepts an API key with the `links:write` scope.',
        security: [{ apiKey: [] }],
        parameters: [accountParam, includeParam('ownedBy,createdBy')],
      },
    },
    '/v1/links/import': {
      post: {
        summary: 'Create many links',
        description:
          'Creates up to 500 links in one request, for example from a CSV file. Body: { "domain": "optional-custom-domain", "links": [{ "original": "https://...", "path": "optional-custom-path" }] }, at most 1 MB. `original` and `path` have the same rules as in `POST /v1/links`. One bad row does not stop the others: `meta.results` has one result for each row, in the same order. A row that has the path and the destination of one of your links on that domain is `exists`, so you can safely send rows with a path again. Rows without a path always create new links. Each created link counts against the monthly limit, and rows over the limit get a 402 error. Accepts an API key with the `links:write` scope.',
        security: [{ apiKey: [] }],
        parameters: [accountParam],
        responses: {
          200: {
            description: 'OK',
            content: {
              [mimeType]: {
                schema: {
                  type: 'object',
                  properties: {
                    meta: { type: 'object' },
                  },
                  example: {
                    meta: {
                      results: [
                        {
                          status: 'created',
                          id: 'link-uuid',
                          shortUrl: 'https://go.example.com/spring',
                        },
                        {
                          status: 'exists',
                          id: 'link-uuid',
                          shortUrl: 'https://go.example.com/summer',
                        },
                        {
                          status: 'error',
                          error: {
                            status: '422',
                            title: 'Unprocessable Content',
                            detail: 'Cannot parse URL, check the URL',
                          },
                        },
                      ],
                    },
                  },
                },
              },
            },
          },
          401: componentSchemaRef('Unauthenticated'),
          415: componentSchemaRef('UnsupportedMediaType'),
        },
      },
    },
    '/v1/links/{id}': {
      get: {
        summary: 'Show link',
        description:
          "Shows one of the account's links. Accepts an API key with the `links:read` scope.",
        security: [{ apiKey: [] }],
        parameters: [dynamicSegment('id'), accountParam, includeParam('ownedBy,createdBy')],
        responses: {
          200: {
            description: 'OK',
            content: {
              [mimeType]: {
                schema: {
                  type: 'object',
                  properties: {
                    data: {
                      $ref: jsonapiRef('definitions/resource'),
                    },
                    included: {
                      $ref: jsonapiRef('definitions/included'),
                    },
                  },

                  example: {
                    data: {
                      attributes: {
                        original: 'https://example.com/a/long/path',
                        shortUrl: 'https://nvp.gg/abc123',
                      },
                    },
                    included: [],
                  },
                },
              },
            },
          },
        },
      },
      delete: {
        parameters: [dynamicSegment('id'), accountParam],
        summary: 'Delete link',
        description:
          "Deletes one of the account's links. It stops redirecting at once, and `POST /v1/links/{id}/restore` brings it back for 31 days. After that, the link and its visits are erased. A deleted link still counts against the monthly quota. 404 when there is nothing to delete. Members can delete only the links they made, and admins can delete any link (403 otherwise). Accepts an API key with the `links:write` scope.",
        security: [{ apiKey: [] }],
      },
      patch: {
        summary: 'Edit link',
        description:
          "Changes the link's destination (`original`), its destinations for iOS and Android (`iosUrl` and `androidUrl`, null to clear), its expiration (`expiresAt`, ISO 8601 or null to clear), its social preview (`previewTitle` up to 200 characters, `previewDescription` up to 500, `previewImageUrl` https and up to 2048, each null to clear), and / or its custom path (`path`, or null to clear). The old path stops working. `path` has the same rules as in `POST /v1/links`. Members can edit only the links they made, and admins can edit any link (403 otherwise). Each link's `canChange` attribute says whether the caller can edit and delete it. Accepts an API key with the `links:write` scope. Every request that changes something spends one of the plan's monthly link edits (402 when none remain), and `expiresAt` needs a plan that includes link expiration (402 otherwise). Setting `iosUrl` or `androidUrl` needs a plan that includes device destinations, and setting a preview field needs one that includes social previews (402 otherwise).",
        security: [{ apiKey: [] }],
        parameters: [dynamicSegment('id'), accountParam, includeParam('ownedBy,createdBy')],
        responses: {
          200: {
            description: 'OK',
            content: {
              [mimeType]: {
                schema: {
                  type: 'object',
                  properties: {
                    data: { $ref: jsonapiRef('definitions/resource') },
                  },
                  example: {
                    data: {
                      type: 'link',
                      id: 'link-uuid',
                      attributes: {
                        original: 'https://example.com/new-destination',
                        iosUrl: 'https://apps.apple.com/app/id123456789',
                        androidUrl: null,
                        expiresAt: '2027-01-01T00:00:00.000Z',
                      },
                    },
                  },
                },
              },
            },
          },
          401: componentSchemaRef('Unauthenticated'),
          404: componentSchemaRef('NotFound'),
        },
      },
    },
    '/v1/links/{id}/restore': {
      post: {
        summary: 'Restore link',
        description:
          'Restores a link that was deleted in the last 31 days, with its visits. Restoring uses no quota. 404 when there is nothing to restore. Members can restore only the links they made, and admins can restore any link (403 otherwise). Accepts an API key with the `links:write` scope.',
        security: [{ apiKey: [] }],
        parameters: [dynamicSegment('id'), accountParam, includeParam('ownedBy,createdBy')],
      },
    },
    '/v1/links/{id}/visits': {
      get: {
        summary: 'List visits for a link',
        description:
          'Lists recorded visits ("clicks") for one of the account\'s links, most recent first. Each visit records when it happened, the referrer, and the user agent. Accepts an API key with the `links:read` scope.',
        security: [{ apiKey: [] }],
        parameters: [dynamicSegment('id'), accountParam],
        responses: {
          200: {
            description: 'Success',
            content: {
              [mimeType]: {
                schema: {
                  type: 'object',
                  properties: {
                    data: { type: 'array', items: { $ref: jsonapiRef('definitions/resource') } },
                  },
                  example: {
                    data: [
                      {
                        type: 'visit',
                        id: '1',
                        attributes: {
                          visitedAt: '2026-08-09T14:00:00.000Z',
                          referrer: 'https://example.com/',
                          userAgent: 'Mozilla/5.0 (...)',
                        },
                      },
                    ],
                  },
                },
              },
            },
          },
          401: componentSchemaRef('Unauthenticated'),
          404: componentSchemaRef('NotFound'),
          415: componentSchemaRef('UnsupportedMediaType'),
        },
      },
    },
    '/v1/accounts': {
      post: {
        summary: 'Create an additional account',
        description:
          'Creates an additional (non-personal) account with you as admin. Body is a { json:api } resource document: { "data": { "type": "account", "attributes": { "name": "..." } } }. Gated by your personal account\'s plan: base 1, essentials 2, pro 3, vast 10, unpaid 0 (402 when full).',
      },
    },
    '/v1/accounts/{id}': {
      get: {
        summary: 'Show account',
        description:
          "Shows your authenticated user's account. Other accounts are not visible. Billing details are not included here — see the billing endpoints.",
        parameters: [dynamicSegment('id')],
        responses: {
          200: {
            description: 'OK',
            content: {
              [mimeType]: {
                schema: {
                  type: 'object',
                  properties: {
                    data: { $ref: jsonapiRef('definitions/resource') },
                    included: { $ref: jsonapiRef('definitions/included') },
                  },
                  example: {
                    data: {
                      type: 'account',
                      id: 'uuid',
                      attributes: { name: 'Acme', isInternal: false },
                    },
                    included: [],
                  },
                },
              },
            },
          },
          401: componentSchemaRef('Unauthenticated'),
          404: componentSchemaRef('NotFound'),
          415: componentSchemaRef('UnsupportedMediaType'),
        },
      },
    },
    '/v1/accounts/{id}/memberships': {
      get: {
        summary: 'List account members',
        description: 'Lists the members of an account you belong to.',
        parameters: [dynamicSegment('id'), includeParam('user,account.admin')],
        responses: {
          401: componentSchemaRef('Unauthenticated'),
          404: componentSchemaRef('NotFound'),
          415: componentSchemaRef('UnsupportedMediaType'),
        },
      },
    },
    '/v1/accounts/{id}/invitations': {
      get: {
        summary: 'List pending invitations',
        description: 'Lists pending invitations (account admins only).',
        parameters: [dynamicSegment('id'), includeParam('account.admin')],
        responses: {
          401: componentSchemaRef('Unauthenticated'),
          404: componentSchemaRef('NotFound'),
          415: componentSchemaRef('UnsupportedMediaType'),
        },
      },
      post: {
        summary: 'Create an invitation',
        description:
          "Creates a shareable invitation link (account admins only). Gated by the plan's teammate limit (402 when full). The response's acceptUrl is the link to share.",
        parameters: [dynamicSegment('id')],
      },
    },
    '/v1/invitations/accept': {
      post: {
        summary: 'Accept an invitation',
        description:
          'Accepts an invitation token, joining its account as a member. Body: { "token": "..." }. Idempotent for existing members.',
      },
    },
    '/v1/invitations/{id}': {
      delete: {
        summary: 'Revoke an invitation',
        description: 'Revokes a pending invitation (account admins only).',
        parameters: [dynamicSegment('id')],
      },
    },
    '/v1/memberships/{id}': {
      delete: {
        summary: 'Remove a member',
        description:
          'Admins may remove anyone; members may remove themselves (leave). The account owner cannot be removed.',
        parameters: [dynamicSegment('id')],
      },
    },
    '/v1/api-keys': {
      get: {
        summary: 'List API keys',
        description:
          'Lists your API keys for the account, with the account-wide quota in `meta` ({ limit, used, remaining }). Key secrets are never included. Managing keys requires the browser session — a key cannot mint or revoke keys.',
        parameters: [accountParam],
        responses: {
          401: componentSchemaRef('Unauthenticated'),
          404: componentSchemaRef('NotFound'),
          415: componentSchemaRef('UnsupportedMediaType'),
        },
      },
      post: {
        summary: 'Create an API key',
        description:
          'Creates an API key on your membership in the account. Body: { "name": "...", "scopes": ["links:read", "links:write"], "expiresInDays": 90 } (expiresInDays optional — omit for a non-expiring key). Gated by the account plan\'s API key limit: essentials 1, pro 3, vast 10, others 0 (402 when full). The secret (the `token` attribute, `nvp_...`) is ONLY in this response — store it immediately. Use it as `Authorization: Bearer nvp_...` on the links endpoints.',
        parameters: [accountParam],
      },
    },
    '/v1/api-keys/{id}': {
      delete: {
        summary: 'Revoke an API key',
        description: 'Revokes one of your API keys. 404 when there is nothing to revoke.',
        parameters: [dynamicSegment('id'), accountParam],
      },
    },
    '/v1/domains': {
      get: {
        summary: 'List custom domains',
        description:
          "Lists the account's custom domains, oldest first. After a downgrade, the domains past the plan's limit have `isActive: false`: their links do not redirect, and new links cannot use them (402). An upgrade, or a removed domain, turns the next one back on.",
        parameters: [accountParam, includeParam('account.admin')],
        responses: {
          401: componentSchemaRef('Unauthenticated'),
          415: componentSchemaRef('UnsupportedMediaType'),
        },
      },
      post: {
        summary: 'Add a custom domain',
        description:
          'Adds a custom domain for link creation (account admins only). Body is a { json:api } resource document: { "data": { "type": "custom-domain", "attributes": { "hostname": "links.example.com" } } }. Gated by the plan\'s domain limit (402 when full). Links can be created with a "domain" property immediately, and work when the domain is verified. Another account can claim the hostname if it is still unverified after 7 days.',
        parameters: [accountParam],
      },
    },
    '/v1/domains/{id}': {
      patch: {
        summary: "Set a custom domain's apps",
        description:
          'Sets the apps that open the links on a custom domain when they are installed (account admins only). `iosAppIds` is a list of iOS app IDs (`TEAMID.bundle.id`). `androidApps` is a list of `{ packageName, fingerprints }`, where `fingerprints` are the SHA-256 fingerprints of the signing certificates. Each list replaces the old one, an empty list clears it, and a list that is left out stays as it is. Up to 10 apps per list, and 10 fingerprints per app. Adding or changing an app needs a plan that includes app links (402 otherwise), and removing one does not. Setup guide: https://docs.nvp.gg/app-links',
        parameters: [dynamicSegment('id'), accountParam, includeParam('account.admin')],
        responses: {
          200: {
            description: 'OK',
            content: {
              [mimeType]: {
                schema: {
                  type: 'object',
                  properties: {
                    data: { $ref: jsonapiRef('definitions/resource') },
                  },
                  example: {
                    data: {
                      type: 'custom-domain',
                      id: '7',
                      attributes: {
                        hostname: 'go.example.com',
                        iosAppIds: ['ABCDE12345.com.example.app'],
                        androidApps: [
                          { packageName: 'com.example.app', fingerprints: ['14:6D:E9:...'] },
                        ],
                      },
                    },
                  },
                },
              },
            },
          },
          401: componentSchemaRef('Unauthenticated'),
          404: componentSchemaRef('NotFound'),
          415: componentSchemaRef('UnsupportedMediaType'),
        },
      },
      delete: {
        summary: 'Remove a custom domain',
        description: 'Removes a custom domain (account admins only). Links on it stop resolving.',
        parameters: [dynamicSegment('id')],
      },
    },
    '/v1/domains/{id}/verify': {
      post: {
        summary: "Check a custom domain's setup",
        description:
          "Checks that the hostname has a CNAME record for the domain's `cnameTarget`, and that its certificate is ready (account admins only). Updates `isDnsVerified` and `isVerified`, which is true after both are ready.",
        parameters: [dynamicSegment('id'), accountParam],
      },
    },
    '/v1/billing/status': {
      get: {
        summary: 'Billing status',
        description:
          "The account's plan, usage (links and link edits used/remaining this period), and Stripe subscription state. The plan catalog is at /v1/plans.",
        parameters: [accountParam],
        responses: {
          200: {
            description: 'OK',
            content: {
              [mimeType]: {
                schema: {
                  type: 'object',
                  properties: {
                    data: { $ref: jsonapiRef('definitions/resource') },
                  },
                  example: {
                    data: {
                      type: 'billing-status',
                      id: 'account-uuid',
                      attributes: {
                        hasActiveSubscription: false,
                        canManageBilling: true,
                        owner: { name: 'A. Person' },
                        plan: { key: 'none', name: 'No subscription', monthlyLinkLimit: 5 },
                        usage: { used: 2, remaining: 3 },
                      },
                    },
                  },
                },
              },
            },
          },
          401: componentSchemaRef('Unauthenticated'),
          404: componentSchemaRef('NotFound'),
          415: componentSchemaRef('UnsupportedMediaType'),
        },
      },
    },
    '/v1/plans': {
      get: {
        summary: 'List plans',
        description:
          'The paid plans with their Stripe product and price ids (monthly and yearly amounts in cents) and their limits. Public: no authentication, and up to 30 requests per minute.',
        responses: {
          200: {
            description: 'OK',
            content: {
              [mimeType]: {
                schema: {
                  type: 'object',
                  properties: {
                    data: {
                      type: 'array',
                      items: { $ref: jsonapiRef('definitions/resource') },
                    },
                  },
                  example: {
                    data: [
                      {
                        type: 'plan',
                        id: 'vast',
                        attributes: {
                          name: 'Vast',
                          prices: {
                            month: { id: 'price_...', amountInCents: 5000 },
                            year: { id: 'price_...', amountInCents: 55000 },
                          },
                          monthlyLinkLimit: 10000,
                          linkEditsPerMonth: 500,
                          linkExpiration: true,
                          deviceDestinations: true,
                          socialPreviews: true,
                          appLinks: true,
                        },
                      },
                    ],
                  },
                },
              },
            },
          },
          415: componentSchemaRef('UnsupportedMediaType'),
        },
      },
    },
    '/v1/billing/checkout': {
      post: {
        summary: 'Start a Stripe Checkout session',
        description:
          'Starts a subscription checkout (account owner only). The subscription goes on the owner\'s personal account and covers every account the owner owns. Body: { "plan": "base" | "essentials" | "pro" | "vast", "interval": "month" | "year" } (interval defaults to month). Returns the Stripe-hosted checkout URL to redirect the browser to. 409 when a subscription is already active.',
        parameters: [accountParam],
      },
    },
    '/v1/billing/portal': {
      post: {
        summary: 'Open the Stripe billing portal',
        description:
          "Creates a Stripe billing-portal session for the owner's subscription (account owner only) — plan changes and cancellation happen there. Returns the portal URL to redirect the browser to.",
        parameters: [accountParam],
      },
    },
    '/v1/users/{id}': {
      get: {
        summary: 'Show user',
        description:
          "Shows a user within your authenticated user's account. Other users are not visible.",
        parameters: [dynamicSegment('id')],
        responses: {
          200: {
            description: 'OK',
            content: {
              [mimeType]: {
                schema: {
                  type: 'object',
                  properties: {
                    data: { $ref: jsonapiRef('definitions/resource') },
                    included: { $ref: jsonapiRef('definitions/included') },
                  },
                  example: {
                    data: {
                      type: 'user',
                      id: 'uuid',
                      attributes: { name: 'A. Person' },
                    },
                    included: [],
                  },
                },
              },
            },
          },
          401: componentSchemaRef('Unauthenticated'),
          404: componentSchemaRef('NotFound'),
          415: componentSchemaRef('UnsupportedMediaType'),
        },
      },
    },
  },
};

export default V1;
