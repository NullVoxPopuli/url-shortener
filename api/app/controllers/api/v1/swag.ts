import { JSON_API_MEDIA_TYPE } from '@evoactivity/jsonapi-adonis';
import {
  errorResponses,
  pathParam,
  problem,
  queryParam,
  requestBody,
  resourceSchema,
  success,
} from '#openapi';
import type { OpenAPIObject, SchemaObject } from 'openapi3-ts/oas31';
import * as examples from './swag_examples.js';
import {
  accountProblem,
  badQuery,
  billingOwnerProblem,
  conflict,
  document,
  documentProblems,
  domainAdminProblem,
  domainNotFound,
  includeProblem,
  invalid,
  INVITATION_TOKEN,
  keyProblems,
  LINK_ID,
  linkIdProblem,
  linkNotFound,
  loginProblems,
  notFound,
  notYourLink,
  paymentRequired,
  publicProblems,
  UNKNOWN_ID,
  wrongId,
} from './swag_examples.js';

/**
 * Write the descriptions for a reader who finds reading hard: short
 * sentences, common words, one idea at a time. Rules about one field go
 * on that field.
 */

const NEEDS_LOGIN = 'You must be logged in on the website. API keys do not work here.';
const NEEDS_KEY = (scope: string) => `Works with an API key that has the \`${scope}\` scope.`;
const NOTHING_LEFT = 'The response has no data.';

const accountParam = queryParam(
  'accountId',
  'The ID of the account to use. You must be a member of it. If you leave this out, your personal account is used.',
  { type: 'string', format: 'uuid' }
);

/**
 * Compound-document sideloading, per the spec: nothing is included
 * unless asked for. Unknown paths are a 400.
 */
const includeParam = (paths: string) =>
  queryParam(
    'include',
    `Related data to add to the response, under \`included\`. Separate the names with commas. You can use: ${paths
      .split(',')
      .map((path) => `\`${path}\``)
      .join(', ')}.`
  );

/**
 * Without it, the code samples send the `Accept` header of their tool, for
 * example the `*` / `*` of curl, which is a 415.
 */
const acceptHeader = {
  in: 'header' as const,
  name: 'Accept',
  required: true,
  description: `Always \`${JSON_API_MEDIA_TYPE}\`.`,
  schema: { type: 'string' as const, default: JSON_API_MEDIA_TYPE },
  example: JSON_API_MEDIA_TYPE,
};

const linkIdParam = pathParam('id', 'The ID of the link.');
const accountIdParam = pathParam('id', 'The ID of the account.');
const domainIdParam = pathParam('id', 'The ID of the custom domain.');

const text = (description: string): SchemaObject => ({ type: 'string', description });
const textOrNull = (description: string): SchemaObject => ({
  type: ['string', 'null'],
  description,
});

const linkFields = {
  original: text('The long URL that the link opens. It must start with `http://` or `https://`.'),
  path: textOrNull(
    'The part after the `/` in the short URL, for example `spring`. Only links on a custom domain can have one. Use 1 to 128 letters, digits, or `-` `_` `.` `~`. Big and small letters are different.'
  ),
  iosUrl: textOrNull(
    'The URL that iPhones open instead of `original`. Most iPads open `original`, because they say that they are a Mac. Needs the Pro or Vast plan.'
  ),
  androidUrl: textOrNull(
    'The URL that Android phones open instead of `original`. Needs the Pro or Vast plan.'
  ),
  previewTitle: textOrNull(
    'The title that apps show when someone shares the link. At most 200 characters. Needs the Pro or Vast plan.'
  ),
  previewDescription: textOrNull(
    'The text that apps show under the title. At most 500 characters. Needs the Pro or Vast plan.'
  ),
  previewImageUrl: textOrNull(
    'The picture that apps show. It must start with `https://`. At most 2048 characters. Needs the Pro or Vast plan.'
  ),
};

const domainField = text(
  'One of your custom domains, for example `go.example.com`. If you leave this out, the link is on `nvp.gg`.'
);

const linkDoc = (attributes: object, id?: string) => ({
  data: { type: 'link', ...(id ? { id } : {}), attributes },
});
const linkEdit = (attributes: object) => linkDoc(attributes, LINK_ID);
const domainEdit = (attributes: object) => ({
  data: { type: 'custom-domain', id: '7', attributes },
});

const original = 'https://example.com/a/long/path';

const linkUrlProblems = {
  'Not a URL': invalid('Cannot parse URL, check the URL'),
  'Not an http URL': invalid('Only http and https URLs can be shortened'),
};

const pathProblems = {
  'Path without a custom domain': invalid(
    'A custom path needs a link on one of your custom domains',
    'path'
  ),
  'Bad path': invalid(
    'A custom path is one segment of 1 to 128 letters, digits, and - _ . ~',
    'path'
  ),
  'Reserved path': invalid('"robots.txt" is reserved. Choose another path.', 'path'),
  'Path that looks like a generated code': invalid(
    '"PwyaUn0eS4acL1qOHXtsQA" has the format of a generated short code. Choose another path.',
    'path'
  ),
};

const pathTaken = {
  'Path is taken': conflict(
    'go.example.com/spring is already used by another link',
    '/data/attributes/path'
  ),
  'Path belongs to a deleted link': conflict(
    'go.example.com/spring belongs to a deleted link until 31 days after its deletion. Restore that link, or choose another path.',
    '/data/attributes/path'
  ),
};

const previewProblems = {
  'Preview image is not https': invalid('previewImageUrl must be an https URL'),
  'Preview title is too long': invalid('previewTitle can have at most 200 characters'),
};

const domainOverLimit = {
  'Domain is over your plan’s limit': paymentRequired(
    "go.example.com is over your plan's custom domain limit"
  ),
};

const domainNotYours = {
  'Not your domain': invalid("go.example.com is not one of your account's custom domains"),
};

const V1: Omit<OpenAPIObject, 'info' | 'openapi'> = {
  paths: {
    '/v1/links': {
      get: {
        summary: 'List links',
        description: `Shows the links of an account. The newest link is first. You get one page at a time.

- \`links.next\` is the URL of the next page. It is \`null\` on the last page.
- \`meta.page.total\` is the number of links on all pages.
- Expired links are not in the list.

${NEEDS_KEY('links:read')}`,
        security: [{ apiKey: [] }],
        parameters: [
          acceptHeader,
          accountParam,
          queryParam('page[number]', 'The page to show. The first page is 1.', {
            type: 'integer',
            default: 1,
          }),
          queryParam('page[size]', 'How many links are on one page.', {
            type: 'integer',
            default: 20,
          }),
          queryParam(
            'sort',
            'The field to sort by, for example `visits`. Put a `-` in front to turn the order around: `-visits` shows the most visited link first.'
          ),
          queryParam(
            'filter[deleted]',
            'Use `true` to see deleted links instead. You see only the links that you can still restore.'
          ),
          queryParam(
            'fields[link]',
            'The fields that you want, for example `shortUrl,visits`. Separate them with commas. The other fields are left out.'
          ),
          includeParam('ownedBy,createdBy'),
        ],
        responses: {
          200: success('One page of links', {
            Links: examples.linkPage([examples.link({ visits: 12 })]),
            'With `page[size]=1`': examples.linkPage([examples.link({ visits: 12 })], {
              query: 'page%5Bsize%5D=1&',
              size: 1,
              lastPage: 3,
            }),
            'With `include=ownedBy,createdBy`': examples.linkPage([examples.link()], {
              query: 'include=ownedBy%2CcreatedBy&',
              rest: { included: [examples.account(), examples.user()] },
            }),
            'With `filter[deleted]=true`': examples.linkPage(
              [examples.link({ deletedAt: '2026-12-15T16:45:00.000+00:00' })],
              { query: 'filter%5Bdeleted%5D=true&' }
            ),
            'With `fields[link]=shortUrl,visits`': examples.linkPage(
              [
                {
                  type: 'link',
                  id: LINK_ID,
                  attributes: { visits: 12, shortUrl: 'https://nvp.gg/PwyaUn0eS4acL1qOHXtsQA' },
                  links: { self: `/api/v1/links/${LINK_ID}` },
                },
              ],
              { query: 'fields%5Blink%5D=shortUrl%2Cvisits&' }
            ),
            'No links': examples.linkPage([]),
          }),
          ...errorResponses({
            ...includeProblem('Link'),
            'Unknown `sort` field': badQuery('"nope" is not a sortable field for Link', 'sort'),
            'Unknown `filter`': badQuery(
              '"nope" is not a supported filter for Link',
              'filter[nope]'
            ),
            'Bad page number': badQuery('""x"" is not a positive integer', 'page[number]'),
            ...keyProblems('links:read'),
            ...accountProblem,
          }),
        },
      },
      post: {
        summary: 'Create a link',
        description: `Makes a short link. \`shortUrl\` in the response is the link to share.

- Each new link counts toward your monthly limit.
- The custom domain does not have to be ready yet. Until it is ready, \`isDomainReady\` is \`false\` and the short URL does not work.
- To make a link expire, create it first. Then edit it and set \`expiresAt\`.
- Links to \`glimdown.com\` and \`repl.nvp.gg\` need no account. All other links do.

${NEEDS_KEY('links:write')}`,
        security: [{ apiKey: [] }],
        parameters: [acceptHeader, accountParam, includeParam('ownedBy,createdBy')],
        requestBody: requestBody(
          resourceSchema(
            'link',
            { ...linkFields, domain: domainField },
            { required: ['original'] }
          ),
          {
            'Short link': linkDoc({ original }),
            'On a custom domain': linkDoc({ original, domain: 'go.example.com', path: 'spring' }),
            'Different URLs for phones': linkDoc({ original, ...examples.deviceDestinations }),
            'With a preview': linkDoc({ original, ...examples.socialPreview }),
            'Without an account': linkDoc({ original: 'https://repl.nvp.gg/?example' }),
          }
        ),
        responses: {
          201: success('The new link', {
            'Short link': document(examples.link(), '/links'),
            'On a custom domain': document(examples.link(examples.onCustomDomain), '/links'),
            'On a custom domain that is not ready': document(
              examples.link({ ...examples.onCustomDomain, isDomainReady: false }),
              '/links'
            ),
            'Different URLs for phones': document(
              examples.link(examples.deviceDestinations),
              '/links'
            ),
            'With a preview': document(examples.link(examples.socialPreview), '/links'),
            'Without an account': document(
              examples.link({ original: 'https://repl.nvp.gg/?example', canChange: false }),
              '/links'
            ),
          }),
          ...errorResponses({
            ...includeProblem('Link'),
            ...documentProblems('link'),
            ...keyProblems('links:write'),
            'No login and no API key': problem(
              401,
              'Unauthorized',
              'You are not logged in and / or did not provide an API key.'
            ),
            'URLs for phones without an account': problem(
              401,
              'Unauthorized',
              'Device destinations need an account with a plan that includes them.'
            ),
            'Monthly limit reached': paymentRequired('Monthly link limit reached'),
            'URLs for phones are not in your plan': paymentRequired(
              'Device destinations are not included in your plan'
            ),
            'Previews are not in your plan': paymentRequired(
              'Social previews are not included in your plan'
            ),
            ...domainOverLimit,
            ...accountProblem,
            ...pathTaken,
            'No URL': invalid('Missing URL'),
            ...linkUrlProblems,
            ...domainNotYours,
            ...pathProblems,
            ...previewProblems,
          }),
        },
      },
    },
    '/v1/links/import': {
      post: {
        summary: 'Create many links',
        description: `Makes up to 500 links with one request. All of them go on the same domain. The body can be at most 1 MB.

\`meta.results\` has one result for each link, in the order that you sent them. The \`status\` of a result is one of these:

- \`created\`: the link is new.
- \`exists\`: you already have a link with this path and this URL. Nothing changed.
- \`error\`: this link was not made. \`error\` says why. The other links are still made.

If you send the same list again, links with a path are not made twice. Links without a path are.

Each new link counts toward your monthly limit. Links over the limit get an \`error\` result.

${NEEDS_KEY('links:write')}`,
        security: [{ apiKey: [] }],
        parameters: [acceptHeader, accountParam],
        requestBody: requestBody(
          {
            type: 'object',
            required: ['links'],
            properties: {
              domain: domainField,
              links: {
                type: 'array',
                minItems: 1,
                maxItems: 500,
                items: {
                  type: 'object',
                  required: ['original'],
                  properties: { original: linkFields.original, path: linkFields.path },
                },
              },
            },
          },
          {
            'Links on a custom domain': {
              domain: 'go.example.com',
              links: [
                { original: 'https://example.com/spring-sale', path: 'spring' },
                { original: 'https://example.com/summer-sale', path: 'summer' },
                { original: 'not a url', path: 'autumn' },
              ],
            },
            'Links on nvp.gg': {
              links: [
                { original: 'https://example.com/spring-sale' },
                { original: 'https://example.com/summer-sale' },
              ],
            },
          }
        ),
        responses: {
          200: success('One result for each link', {
            'Links on a custom domain': {
              meta: {
                results: [
                  { status: 'created', id: LINK_ID, shortUrl: 'https://go.example.com/spring' },
                  { status: 'exists', id: UNKNOWN_ID, shortUrl: 'https://go.example.com/summer' },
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
            'Links on nvp.gg, with one over the limit': {
              meta: {
                results: [
                  {
                    status: 'created',
                    id: LINK_ID,
                    shortUrl: 'https://nvp.gg/PwyaUn0eS4acL1qOHXtsQA',
                  },
                  {
                    status: 'error',
                    error: {
                      status: '402',
                      title: 'Payment required',
                      detail: 'Monthly link limit reached',
                    },
                  },
                ],
              },
            },
          }),
          ...errorResponses({
            ...keyProblems('links:write'),
            ...domainOverLimit,
            ...accountProblem,
            'No links, or more than 500': invalid('"links" must be an array of 1 to 500 links'),
            ...domainNotYours,
          }),
        },
      },
    },
    '/v1/links/{id}': {
      get: {
        summary: 'Show a link',
        description: `Shows one link of an account. Expired links and deleted links are not found.

${NEEDS_KEY('links:read')}`,
        security: [{ apiKey: [] }],
        parameters: [acceptHeader, linkIdParam, accountParam, includeParam('ownedBy,createdBy')],
        responses: {
          200: success('The link', {
            Link: document(examples.link({ visits: 12 }), `/links/${LINK_ID}`),
            'With `include=ownedBy,createdBy`': document(
              examples.link({ visits: 12 }),
              `/links/${LINK_ID}?include=ownedBy%2CcreatedBy`,
              { included: [examples.account(), examples.user()] }
            ),
          }),
          ...errorResponses({
            ...includeProblem('Link'),
            ...keyProblems('links:read'),
            ...linkNotFound,
            ...accountProblem,
            ...linkIdProblem,
          }),
        },
      },
      delete: {
        summary: 'Delete a link',
        description: `Deletes one link. The short URL stops working right away. ${NOTHING_LEFT}

- You can restore the link for 31 days. After that, the link and its visits are gone forever.
- A deleted link still counts toward your monthly limit.
- Members can delete only their own links. Admins can delete every link of the account.

${NEEDS_KEY('links:write')}`,
        security: [{ apiKey: [] }],
        parameters: [acceptHeader, linkIdParam, accountParam],
        responses: {
          200: success('The link is deleted', { Deleted: document(null, `/links/${LINK_ID}`) }),
          ...errorResponses({
            ...keyProblems('links:write'),
            ...notYourLink,
            ...linkNotFound,
            ...accountProblem,
          }),
        },
      },
      patch: {
        summary: 'Edit a link',
        description: `Changes one link. Send only the fields that you want to change. Send \`null\` to remove a value.

- You need the Pro or Vast plan to edit links.
- Each request that changes something uses one of your monthly edits.
- If you change \`path\`, the old short URL with the old path stops working.
- Members can edit only their own links. Admins can edit every link of the account. \`canChange\` says if you can edit the link.

${NEEDS_KEY('links:write')}`,
        security: [{ apiKey: [] }],
        parameters: [acceptHeader, linkIdParam, accountParam, includeParam('ownedBy,createdBy')],
        requestBody: requestBody(
          resourceSchema(
            'link',
            {
              ...linkFields,
              expiresAt: textOrNull(
                'When the link stops working, for example `2027-06-01T00:00:00.000Z`. It must be in the future.'
              ),
            },
            { hasId: true }
          ),
          {
            'Change the URL': linkEdit({ original: 'https://example.com/new' }),
            'Set an end date': linkEdit({ expiresAt: '2099-06-01T00:00:00.000Z' }),
            'Remove the end date': linkEdit({ expiresAt: null }),
            'Change the path': linkEdit({ path: 'spring' }),
            'Different URLs for phones': linkEdit(examples.deviceDestinations),
            'Set a preview': linkEdit(examples.socialPreview),
          }
        ),
        responses: {
          200: success('The changed link', {
            'Change the URL': document(
              examples.link({ original: 'https://example.com/new' }),
              `/links/${LINK_ID}`
            ),
            'Set an end date': document(
              examples.link({ expiresAt: '2099-06-01T00:00:00.000+00:00' }),
              `/links/${LINK_ID}`
            ),
            'Remove the end date': document(examples.link(), `/links/${LINK_ID}`),
            'Change the path': document(
              examples.link(examples.onCustomDomain),
              `/links/${LINK_ID}`
            ),
            'Different URLs for phones': document(
              examples.link(examples.deviceDestinations),
              `/links/${LINK_ID}`
            ),
            'Set a preview': document(examples.link(examples.socialPreview), `/links/${LINK_ID}`),
          }),
          ...errorResponses({
            ...includeProblem('Link'),
            ...documentProblems('link'),
            ...keyProblems('links:write'),
            'Your plan has no edits': paymentRequired('Editing links is not included in your plan'),
            'Monthly edits used up': paymentRequired('Monthly link edit limit reached'),
            ...domainOverLimit,
            ...notYourLink,
            ...linkNotFound,
            ...accountProblem,
            ...wrongId(LINK_ID),
            ...pathTaken,
            ...linkIdProblem,
            ...linkUrlProblems,
            'End date is not a date': invalid('expiresAt must be an ISO 8601 date'),
            'End date is in the past': invalid('expiresAt must be in the future'),
            ...pathProblems,
            ...previewProblems,
          }),
        },
      },
    },
    '/v1/links/{id}/restore': {
      post: {
        summary: 'Restore a link',
        description: `Brings back a deleted link and its visits. The short URL works again. You can do this for 31 days after you delete the link.

- This does not count toward your monthly limit.
- Members can restore only their own links. Admins can restore every link of the account.

${NEEDS_KEY('links:write')}`,
        security: [{ apiKey: [] }],
        parameters: [acceptHeader, linkIdParam, accountParam, includeParam('ownedBy,createdBy')],
        responses: {
          200: success('The restored link', {
            Restored: document(
              examples.link({ visits: 12 }, { hasUrls: false }),
              `/links/${LINK_ID}/restore`
            ),
          }),
          ...errorResponses({
            ...includeProblem('Link'),
            ...keyProblems('links:write'),
            ...notYourLink,
            ...linkNotFound,
            ...accountProblem,
            ...linkIdProblem,
          }),
        },
      },
    },
    '/v1/links/{id}/visits': {
      get: {
        summary: 'List visits of a link',
        description: `Shows who opened a link. The newest visit is first. You get at most 1000 visits.

- \`visitedAt\` is the time of the visit.
- \`referrer\` is the page that the visitor came from. It can be \`null\`.
- \`userAgent\` is the browser of the visitor. It can be \`null\`.

${NEEDS_KEY('links:read')}`,
        security: [{ apiKey: [] }],
        parameters: [acceptHeader, linkIdParam, accountParam],
        responses: {
          200: success('The visits', {
            Visits: document([examples.visit()], `/links/${LINK_ID}/visits`),
            'No visits': document([], `/links/${LINK_ID}/visits`),
          }),
          ...errorResponses({
            ...keyProblems('links:read'),
            ...linkNotFound,
            ...accountProblem,
          }),
        },
      },
    },
    '/v1/accounts': {
      post: {
        summary: 'Create another account',
        description: `Makes one more account. You become its admin. You always have a personal account too.

The plan of your personal account sets how many more accounts you can make:

- No plan: 0
- Base: 1
- Essentials: 2
- Pro: 3
- Vast: 10

${NEEDS_LOGIN}`,
        parameters: [acceptHeader, includeParam('admin')],
        requestBody: requestBody(
          resourceSchema(
            'account',
            { name: text('The name of the account. Use 2 to 64 characters.') },
            { required: ['name'] }
          ),
          {
            'New account': { data: { type: 'account', attributes: { name: 'Side project' } } },
          }
        ),
        responses: {
          201: success('The new account', {
            'New account': document(examples.team(), '/accounts'),
          }),
          ...errorResponses({
            ...includeProblem('Account'),
            ...documentProblems('account'),
            ...loginProblems,
            'Your plan has no more accounts': paymentRequired(
              'Your plan does not include additional accounts. Upgrade to create one.',
              'Additional account limit reached'
            ),
            'Limit reached': paymentRequired(
              'Your plan includes 1 additional account(s).',
              'Additional account limit reached'
            ),
            'Bad name': invalid('An account name of 2-64 characters is required'),
          }),
        },
      },
    },
    '/v1/accounts/{id}': {
      get: {
        summary: 'Show an account',
        description: `Shows one account. You must be a member of it. To see its plan, use \`GET /v1/billing/status\`.

${NEEDS_LOGIN}`,
        parameters: [acceptHeader, accountIdParam, includeParam('admin')],
        responses: {
          200: success('The account', {
            Account: document(examples.account(), `/accounts/${examples.account().id}`),
            'With `include=admin`': document(
              examples.account(),
              `/accounts/${examples.account().id}?include=admin`,
              { included: [examples.user()] }
            ),
          }),
          ...errorResponses({ ...includeProblem('Account'), ...loginProblems, ...accountProblem }),
        },
      },
    },
    '/v1/accounts/{id}/memberships': {
      get: {
        summary: 'List members',
        description: `Shows the members of an account. The oldest member is first. You must be a member too.

A member has the \`role\` \`admin\` or \`member\`.

${NEEDS_LOGIN}`,
        parameters: [acceptHeader, accountIdParam, includeParam('user,account.admin')],
        responses: {
          200: success('The members', {
            Members: document(
              [examples.membership('admin'), examples.membership('member')],
              `/accounts/${examples.account().id}/memberships`
            ),
            'With `include=user`': document(
              [examples.membership('admin')],
              `/accounts/${examples.account().id}/memberships?include=user`,
              { included: [examples.user()] }
            ),
          }),
          ...errorResponses({
            ...includeProblem('AccountMembership'),
            ...loginProblems,
            ...accountProblem,
          }),
        },
      },
    },
    '/v1/accounts/{id}/invitations': {
      get: {
        summary: 'List open invitations',
        description: `Shows the invitations that nobody has accepted yet. The newest is first. Expired invitations are not in the list.

Only admins can do this. Other people get the 404 error.

${NEEDS_LOGIN}`,
        parameters: [acceptHeader, accountIdParam, includeParam('account.admin')],
        responses: {
          200: success('The open invitations', {
            Invitations: document(
              [examples.invitation()],
              `/accounts/${examples.account().id}/invitations`
            ),
            'No invitations': document([], `/accounts/${examples.account().id}/invitations`),
          }),
          ...errorResponses({
            ...includeProblem('AccountInvitation'),
            ...loginProblems,
            'Not your account, or not an admin': notFound('Account', UNKNOWN_ID),
          }),
        },
      },
      post: {
        summary: 'Invite someone',
        description: `Makes an invitation to an account. Send \`acceptUrl\` from the response to the person. nvp.gg does not send it for you. This request has no body.

- The invitation works for 7 days, for one person.
- Your plan sets how many teammates you can have. Pro has 2 and Vast has 10. The other plans have none. Open invitations count too.

Only admins can do this. Other people get the 404 error.

${NEEDS_LOGIN}`,
        parameters: [acceptHeader, accountIdParam, includeParam('account.admin')],
        responses: {
          201: success('The new invitation', {
            'New invitation': document(
              examples.invitation(),
              `/accounts/${examples.account().id}/invitations`
            ),
          }),
          ...errorResponses({
            ...includeProblem('AccountInvitation'),
            ...loginProblems,
            'Your plan has no teammates': paymentRequired(
              'Your plan does not include teammates. Upgrade to invite people.',
              'Teammate limit reached'
            ),
            'Team is full': paymentRequired(
              'Your plan includes 2 teammate(s); counting pending invitations, the team is full.',
              'Teammate limit reached'
            ),
            'Not your account, or not an admin': notFound('Account', UNKNOWN_ID),
          }),
        },
      },
    },
    '/v1/invitations/accept': {
      post: {
        summary: 'Accept an invitation',
        description: `Makes you a member of the account that invited you. If you are a member already, nothing changes, and you get your membership with status 200.

${NEEDS_LOGIN}`,
        parameters: [acceptHeader, includeParam('user,account.admin')],
        requestBody: requestBody(
          {
            type: 'object',
            required: ['token'],
            properties: {
              token: text(
                'The `token` of the invitation. It is also the last part of `acceptUrl`.'
              ),
            },
          },
          { Accept: { token: INVITATION_TOKEN } }
        ),
        responses: {
          200: success('You were a member already', {
            'Already a member': document(examples.membership('member'), '/invitations/accept'),
          }),
          201: success('You are a member now', {
            'New member': document(examples.membership('member'), '/invitations/accept'),
          }),
          ...errorResponses({
            ...loginProblems,
            'Team is full': paymentRequired(
              "This account's plan has no room for more teammates.",
              'Team is full'
            ),
            'Unknown or expired invitation': problem(
              404,
              'Invitation was not found or has expired'
            ),
          }),
        },
      },
    },
    '/v1/invitations/{id}': {
      delete: {
        summary: 'Cancel an invitation',
        description: `Cancels an invitation. Its \`acceptUrl\` stops working. ${NOTHING_LEFT}

Only admins can do this. Other people get the 404 error.

${NEEDS_LOGIN}`,
        parameters: [acceptHeader, pathParam('id', 'The ID of the invitation.')],
        responses: {
          200: success('The invitation is canceled', {
            Canceled: document(null, '/invitations/5'),
          }),
          ...errorResponses({
            ...loginProblems,
            'No such invitation, or not an admin': notFound('Invitation', '404'),
          }),
        },
      },
    },
    '/v1/memberships/{id}': {
      delete: {
        summary: 'Remove a member',
        description: `Removes a person from an account. ${NOTHING_LEFT}

- Admins can remove other people.
- Everyone can remove themselves, to leave the account.
- Nobody can remove the owner of the account.

If you are not allowed to remove the person, you get the 404 error.

${NEEDS_LOGIN}`,
        parameters: [
          acceptHeader,
          pathParam('id', 'The ID of the membership. This is not the ID of the person.'),
        ],
        responses: {
          200: success('The person is removed', { Removed: document(null, '/memberships/12') }),
          ...errorResponses({
            ...loginProblems,
            'No such membership, or not allowed': notFound('Membership', '404'),
          }),
        },
      },
    },
    '/v1/api-keys': {
      get: {
        summary: 'List API keys',
        description: `Shows your own API keys for an account. It never shows the secret part of a key.

\`meta\` counts the keys of all members of the account together:

- \`limit\`: how many keys your plan allows.
- \`used\`: how many keys there are now. Expired keys do not count.
- \`remaining\`: how many more keys you can make.

${NEEDS_LOGIN}`,
        parameters: [acceptHeader, accountParam],
        responses: {
          200: success('Your API keys', {
            'API keys': {
              meta: { limit: 3, used: 1, remaining: 2 },
              data: [examples.apiKey()],
            },
            'No API keys': { meta: { limit: 3, used: 0, remaining: 3 }, data: [] },
          }),
          ...errorResponses({ ...loginProblems, ...accountProblem }),
        },
      },
      post: {
        summary: 'Create an API key',
        description: `Makes an API key for an account.

**Save \`token\` from the response right away.** It is the secret key, and you cannot see it again.

To use the key, send this header to the links endpoints: \`Authorization: Bearer nvp_...\`

Your plan sets how many keys an account can have:

- No plan and Base: 0
- Essentials: 1
- Pro: 3
- Vast: 10

${NEEDS_LOGIN}`,
        parameters: [acceptHeader, accountParam],
        requestBody: requestBody(
          {
            type: 'object',
            required: ['name', 'scopes'],
            properties: {
              name: text('A name that helps you find the key later. At most 100 characters.'),
              scopes: {
                type: 'array',
                minItems: 1,
                items: { type: 'string', enum: ['links:read', 'links:write'] },
                description:
                  'What the key can do. `links:read` can see links and visits. `links:write` can create, edit, delete, and restore links.',
              },
              expiresInDays: {
                type: ['integer', 'null'],
                minimum: 1,
                maximum: 3650,
                description:
                  'The key stops working after this many days. If you leave this out, the key works forever.',
              },
            },
          },
          {
            'Key that expires': {
              name: 'Deploy script',
              scopes: ['links:read', 'links:write'],
              expiresInDays: 90,
            },
            'Key that works forever': { name: 'Deploy script', scopes: ['links:read'] },
          }
        ),
        responses: {
          201: success('The new API key, with its secret', {
            'Key that expires': { data: examples.apiKey({ token: 'nvp_MTI.c2VjcmV0...' }) },
            'Key that works forever': {
              data: examples.apiKey({
                scopes: ['links:read'],
                expiresAt: null,
                token: 'nvp_MTI.c2VjcmV0...',
              }),
            },
          }),
          ...errorResponses({
            ...loginProblems,
            'Your plan has no API keys': paymentRequired(
              'Your plan does not include API keys. Upgrade to create one.',
              'API key limit reached'
            ),
            'Limit reached': paymentRequired(
              'Your plan includes 1 API key(s).',
              'API key limit reached'
            ),
            ...accountProblem,
            'No name': invalid('A name is required (at most 100 characters).'),
            'No scopes': invalid(
              '"scopes" must be a non-empty array. Valid scopes: links:read, links:write'
            ),
            'Unknown scope': invalid(
              '"nope" is not a valid scope. Valid scopes: links:read, links:write'
            ),
            'Bad number of days': invalid(
              '"expiresInDays" must be a whole number between 1 and 3650.'
            ),
          }),
        },
      },
    },
    '/v1/api-keys/{id}': {
      delete: {
        summary: 'Delete an API key',
        description: `Deletes one of your own API keys. The key stops working right away. ${NOTHING_LEFT}

${NEEDS_LOGIN}`,
        parameters: [acceptHeader, pathParam('id', 'The ID of the API key.'), accountParam],
        responses: {
          200: success('The API key is deleted', { Deleted: document(null, '/api-keys/3') }),
          ...errorResponses({
            ...loginProblems,
            'No such API key': notFound('ApiKey', '404'),
            ...accountProblem,
          }),
        },
      },
    },
    '/v1/domains': {
      get: {
        summary: 'List custom domains',
        description: `Shows the custom domains of an account. The oldest domain is first.

- \`cnameTarget\`: your domain must point to this name. Set it as a CNAME record where you manage your domain.
- \`isDnsVerified\`: \`true\` when the CNAME record is correct.
- \`isVerified\`: \`true\` when the domain is ready and its links work.
- \`isActive\`: \`false\` when you have more domains than your plan allows. This can happen after you change to a smaller plan. The links on that domain do not work, and you cannot make new links on it. To fix this, get a bigger plan or remove another domain.

${NEEDS_LOGIN}`,
        parameters: [acceptHeader, accountParam, includeParam('account.admin')],
        responses: {
          200: success('The custom domains', {
            'One domain is ready, one is not': document(
              [
                examples.domain(),
                examples.domain(
                  {
                    ...examples.unverified,
                    hostname: 'links.example.com',
                    cnameTarget: 'acme2-b04d6e21.domains.nvp.gg',
                  },
                  { id: '8' }
                ),
              ],
              '/domains'
            ),
            'More domains than your plan allows': document(
              [
                examples.domain(),
                examples.domain(
                  { hostname: 'l.example.com', cnameTarget: 'acme2-b04d6e21.domains.nvp.gg' },
                  { id: '8' }
                ),
                examples.domain(
                  {
                    hostname: 'links.example.com',
                    cnameTarget: 'acme3-7c25f9d0.domains.nvp.gg',
                    isActive: false,
                  },
                  { id: '9' }
                ),
              ],
              '/domains'
            ),
            'No domains': document([], '/domains'),
          }),
          ...errorResponses({
            ...includeProblem('CustomDomain'),
            ...loginProblems,
            ...accountProblem,
          }),
        },
      },
      post: {
        summary: 'Add a custom domain',
        description: `Adds your own domain, so that your short links can use it.

1. Add the domain here.
2. Go to where you manage your domain. Add a CNAME record that points to \`cnameTarget\` from the response.
3. Use \`POST /v1/domains/{id}/verify\` to check it.

You can make links on the domain right away. They start to work when \`isVerified\` is \`true\`.

- Your plan sets how many domains you can have. Essentials has 2, Pro has 3, and Vast has 10. The other plans have none.
- Finish the setup within 7 days. After that, another account can take the domain.
- Only admins can do this.

${NEEDS_LOGIN}`,
        parameters: [acceptHeader, accountParam, includeParam('account.admin')],
        requestBody: requestBody(
          resourceSchema(
            'custom-domain',
            {
              hostname: text(
                'Your domain, for example `go.example.com`. Leave out `https://` and everything after the name.'
              ),
            },
            { required: ['hostname'] }
          ),
          {
            'New domain': {
              data: { type: 'custom-domain', attributes: { hostname: 'go.example.com' } },
            },
          }
        ),
        responses: {
          201: success('The new domain', {
            'New domain': document(examples.domain(examples.unverified), '/domains'),
          }),
          ...errorResponses({
            ...includeProblem('CustomDomain'),
            ...documentProblems('custom-domain'),
            ...loginProblems,
            'Your plan has no custom domains': paymentRequired(
              'Your plan does not include custom domains. Upgrade to add one.',
              'Custom domain limit reached'
            ),
            'Limit reached': paymentRequired(
              'Your plan includes 2 custom domain(s).',
              'Custom domain limit reached'
            ),
            ...domainAdminProblem,
            ...accountProblem,
            'Not a domain': invalid(
              '"https://example.com" is not a valid hostname (expected something like links.example.com)'
            ),
            'Domain is in use': invalid('go.example.com is already in use'),
            'Domain of nvp.gg': invalid('nvp.gg is the built-in domain — no need to add it'),
          }),
        },
      },
    },
    '/v1/domains/{id}': {
      patch: {
        summary: 'Set the apps of a custom domain',
        description: `Sets which phone apps open the links on a custom domain. If a phone has the app, the link opens in the app. If not, the link opens in the browser.

- A list that you send replaces the old list.
- A list that you leave out does not change.
- An empty list removes all apps.
- You need the Pro or Vast plan to add or change apps. You can remove apps with every plan.
- Only admins can do this.

Read the [setup guide](https://links.nvp.gg/docs/app-links) to see what your app needs.

${NEEDS_LOGIN}`,
        parameters: [acceptHeader, domainIdParam, accountParam, includeParam('account.admin')],
        requestBody: requestBody(
          resourceSchema(
            'custom-domain',
            {
              iosAppIds: {
                type: 'array',
                maxItems: 10,
                items: { type: 'string' },
                description:
                  'Your iOS apps. Write the team ID, a dot, and the bundle ID, for example `ABCDE12345.com.example.app`. At most 10.',
              },
              androidApps: {
                type: 'array',
                maxItems: 10,
                description: 'Your Android apps. At most 10.',
                items: {
                  type: 'object',
                  required: ['packageName', 'fingerprints'],
                  properties: {
                    packageName: text('The package name, for example `com.example.app`.'),
                    fingerprints: {
                      type: 'array',
                      minItems: 1,
                      maxItems: 10,
                      items: { type: 'string' },
                      description:
                        'The SHA-256 fingerprints of the certificates that sign the app. At least 1, at most 10.',
                    },
                  },
                },
              },
            },
            { hasId: true }
          ),
          {
            'Set the apps': domainEdit(examples.apps),
            'Remove all apps': domainEdit({ iosAppIds: [], androidApps: [] }),
          }
        ),
        responses: {
          200: success('The changed domain', {
            'Set the apps': document(examples.domain(examples.apps), '/domains/7'),
            'Remove all apps': document(examples.domain(), '/domains/7'),
          }),
          ...errorResponses({
            ...includeProblem('CustomDomain'),
            ...documentProblems('custom-domain'),
            ...loginProblems,
            'Apps are not in your plan': paymentRequired(
              'Opening links in apps is not included in your plan'
            ),
            ...domainAdminProblem,
            ...domainNotFound,
            ...accountProblem,
            ...wrongId('7'),
            'Not a list': invalid('iosAppIds must be a list'),
            'Too many apps': invalid('iosAppIds can have at most 10 entries'),
            'Bad iOS app ID': invalid(
              '"com.example.app" is not a valid iOS app ID (expected something like ABCDE12345.com.example.app)'
            ),
            'Bad Android package name': invalid(
              '"example" is not a valid Android package name (expected something like com.example.app)'
            ),
            'Bad fingerprint': invalid(
              '"14:6D:E9" is not a valid SHA-256 fingerprint (expected 32 hex pairs with colons between them)'
            ),
            'No fingerprint': invalid(
              'com.example.app needs at least one SHA-256 certificate fingerprint'
            ),
            'Same Android app twice': invalid('Each Android package name can be listed only once'),
          }),
        },
      },
      delete: {
        summary: 'Remove a custom domain',
        description: `Removes a custom domain. The links on it stop working. ${NOTHING_LEFT}

Only admins can do this.

${NEEDS_LOGIN}`,
        parameters: [acceptHeader, domainIdParam, accountParam],
        responses: {
          200: success('The domain is removed', { Removed: document(null, '/domains/7') }),
          ...errorResponses({
            ...loginProblems,
            ...domainAdminProblem,
            ...domainNotFound,
            ...accountProblem,
          }),
        },
      },
    },
    '/v1/domains/{id}/verify': {
      post: {
        summary: 'Check a custom domain',
        description: `Checks if a custom domain is ready. This request has no body. It checks two things:

1. The CNAME record of your domain points to \`cnameTarget\`. Then \`isDnsVerified\` is \`true\`.
2. The domain has a certificate, so that \`https://\` works. nvp.gg gets the certificate for you. Then \`isVerified\` is \`true\`.

The status is 200 even when the domain is not ready. Look at \`isVerified\`. If it is \`false\`, wait and try again.

Only admins can do this.

${NEEDS_LOGIN}`,
        parameters: [acceptHeader, domainIdParam, accountParam, includeParam('account.admin')],
        responses: {
          200: success('The result of the check', {
            Ready: document(examples.domain({}, { hasUrls: false }), '/domains/7/verify'),
            'Waiting for the certificate': document(
              examples.domain({ isVerified: false }, { hasUrls: false }),
              '/domains/7/verify'
            ),
            'CNAME record is missing or wrong': document(
              examples.domain(examples.unverified, { hasUrls: false }),
              '/domains/7/verify'
            ),
          }),
          ...errorResponses({
            ...includeProblem('CustomDomain'),
            ...loginProblems,
            ...domainAdminProblem,
            ...domainNotFound,
            ...accountProblem,
          }),
        },
      },
    },
    '/v1/billing/status': {
      get: {
        summary: 'Show plan and usage',
        description: `Shows the plan of an account and how much of it is used.

- \`plan\`: the plan and its limits. \`GET /v1/plans\` shows all plans.
- \`usage\`: the links and link edits of this month. The month starts and ends in UTC time.
- \`owner\`: the person who pays. Their plan covers all accounts that they own.
- \`canManageBilling\`: \`true\` if you are the owner. If you are not, the Stripe customer, the Stripe subscription ID, and the card are \`null\`.
- \`pendingDowngrade\`: is \`null\`, unless you changed to a smaller plan and the bigger plan is still paid for. \`at\` is when the smaller plan starts. \`overages\` shows what you use now that the smaller plan does not allow.
- \`currentPeriodStart\`, \`currentPeriodEnd\`, \`downgradedUntil\`, and \`at\` are times in Unix seconds.

${NEEDS_LOGIN}`,
        parameters: [acceptHeader, accountParam],
        responses: {
          200: success('The plan and the usage', {
            'No plan': examples.billingStatus(),
            'Pro plan': examples.billingStatus(examples.subscribed),
            'Changing to a smaller plan': examples.billingStatus(examples.downgrading),
            'You are not the owner': examples.billingStatus(examples.asTeammate),
          }),
          ...errorResponses({ ...loginProblems, ...accountProblem }),
        },
      },
    },
    '/v1/plans': {
      get: {
        summary: 'List plans',
        description: `Shows the plans that you can buy, with their prices and limits.

- \`amountInCents\` is the price in US cents. 500 means $5.00.
- \`prices.month\` is the price for one month. \`prices.year\` is the price for one year.

You do not need to log in. You can send 30 requests each minute.`,
        parameters: [acceptHeader],
        responses: {
          200: success('The plans', {
            Plans: {
              data: examples.plans.map((plan) => ({
                type: 'plan',
                id: plan.key,
                attributes: plan,
              })),
            },
          }),
          ...errorResponses(publicProblems),
        },
      },
    },
    '/v1/billing/checkout': {
      post: {
        summary: 'Buy a plan',
        description: `Starts the payment for a plan. Open \`url\` from the response in the browser. The person pays there, on a page of Stripe.

- The plan covers all accounts that you own.
- If you have a plan already, you get the 409 error. Use \`POST /v1/billing/portal\` to change it.
- Only the owner of the account can do this.

${NEEDS_LOGIN}`,
        parameters: [acceptHeader, accountParam],
        requestBody: requestBody(
          {
            type: 'object',
            properties: {
              plan: {
                type: 'string',
                enum: examples.plans.map((plan) => plan.key),
                default: 'base',
                description: 'The plan to buy. If the name is missing or wrong, it is `base`.',
              },
              interval: {
                type: 'string',
                enum: ['month', 'year'],
                default: 'month',
                description: 'Pay each month or each year.',
              },
            },
          },
          {
            'Pay each month': { plan: 'pro', interval: 'month' },
            'Pay each year': { plan: 'pro', interval: 'year' },
          }
        ),
        responses: {
          200: success('The payment page', {
            'Payment page': {
              data: {
                type: 'stripe-checkout-session',
                attributes: {
                  id: 'cs_live_...',
                  url: 'https://checkout.stripe.com/c/pay/cs_live_...',
                },
              },
            },
          }),
          ...errorResponses({
            ...loginProblems,
            ...billingOwnerProblem,
            ...accountProblem,
            'You have a plan already': problem(
              409,
              'Subscription already active',
              'This account already has an active subscription. Use the billing portal to manage it.'
            ),
            'Bad interval': problem(
              422,
              'Unknown billing interval',
              'interval must be "month" or "year"'
            ),
          }),
        },
      },
    },
    '/v1/billing/portal': {
      post: {
        summary: 'Change or cancel a plan',
        description: `Makes a link to the billing page of Stripe. Open \`url\` from the response in the browser. The person can change or cancel the plan there. This request has no body.

Only the owner of the account can do this.

${NEEDS_LOGIN}`,
        parameters: [acceptHeader, accountParam],
        responses: {
          200: success('The billing page', {
            'Billing page': {
              data: {
                type: 'stripe-portal-session',
                attributes: { url: 'https://billing.stripe.com/p/session/live_...' },
              },
            },
          }),
          ...errorResponses({ ...loginProblems, ...billingOwnerProblem, ...accountProblem }),
        },
      },
    },
    '/v1/users/{id}': {
      get: {
        summary: 'Show a user',
        description: `Shows one person. You can see yourself, and people who are in an account with you.

${NEEDS_LOGIN}`,
        parameters: [acceptHeader, pathParam('id', 'The ID of the user.'), includeParam('account')],
        responses: {
          200: success('The user', {
            User: document(examples.user(), `/users/${examples.user().id}`),
            'With `include=account`': document(
              examples.user(),
              `/users/${examples.user().id}?include=account`,
              { included: [examples.account()] }
            ),
          }),
          ...errorResponses({
            ...includeProblem('User'),
            ...loginProblems,
            'No such user': notFound('User', UNKNOWN_ID),
          }),
        },
      },
    },
  },
};

export default V1;
