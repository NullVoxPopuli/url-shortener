import { test } from '@japa/runner';
import { assert } from 'chai';
import dns from 'node:dns/promises';
import { syncBuiltinESMExports } from 'node:module';
import type { ApiClient } from '@japa/api-client';
import { DateTime } from 'luxon';
import v1 from '#controllers/api/v1/swag';
import { INVITATION_TOKEN, UNKNOWN_ID } from '#controllers/api/v1/swag_examples';
import type Account from '#models/account';
import AccountInvitation from '#models/account_invitation';
import AccountMembership from '#models/account_membership';
import CustomDomain from '#models/custom_domain';
import type Link from '#models/link';
import LinkEdit from '#models/link_edit';
import LinkVisit from '#models/link_visit';
import type User from '#models/user';
import { overridePlan } from '#services/plan_override';
import { PLANS } from '#services/plans';
import type { PlanKey } from '#services/plans';
import { stripe } from '#services/stripe';
import env, { API_DOMAIN, DOMAIN } from '#start/env';
import { createLink, createNewAccount } from '#tests/db';
import type { LinkOptions } from '#tests/db';
import { setup } from '#tests/helpers';

/**
 * Runs every example of the API docs against the API. An example without
 * a scenario here fails, so new examples are checked too.
 */
const MEDIA_TYPE = 'application/vnd.api+json';
const HOSTNAME = 'go.example.com';

interface Request {
  path: string;
  query?: Record<string, string>;
  body?: any;
  headers?: Record<string, string>;
  /** Null sends the request without a login. */
  as?: User | null;
}

/** Changes the normal request, and the data that it needs. */
type Scenario = (world: World, request: Request) => unknown;

interface Endpoint {
  /** Makes a request that works. */
  request: (world: World) => Request | Promise<Request>;
  examples: Record<string, Scenario>;
}

/** A Pro account with a teammate. */
class World {
  cleanups: (() => void)[] = [];

  constructor(
    readonly operation: any,
    readonly user: User,
    readonly account: Account,
    readonly teammate: User
  ) {}

  static async create(operation: unknown) {
    let { user, account } = await createNewAccount();
    let teammate = await createNewAccount();

    await overridePlan(account, 'pro');
    await AccountMembership.create({
      account_id: account.id,
      user_id: teammate.user.id,
      role: 'member',
      // After the owner, who joined first.
      createdAt: DateTime.utc().plus({ minutes: 1 }),
    });

    return new World(operation, user, account, teammate.user);
  }

  /** The request body that the docs show. */
  body(name: string, id?: string) {
    let { value } = this.operation.requestBody.content[MEDIA_TYPE].examples[name];
    let body = structuredClone(value);

    if (id) body.data.id = id;

    return body;
  }

  plan(key: PlanKey | null) {
    return key
      ? overridePlan(this.account, key)
      : this.account.merge({ stripePriceId: null, stripeSubscriptionStatus: null }).save();
  }

  link(options: LinkOptions = {}) {
    return createLink(this.user, this.account, { original: 'https://example.com/a', ...options });
  }

  domain(values: Partial<InstanceType<typeof CustomDomain>> = {}) {
    return CustomDomain.create({
      account_id: this.account.id,
      hostname: HOSTNAME,
      dnsVerifiedAt: DateTime.utc(),
      verifiedAt: DateTime.utc(),
      ...values,
    });
  }

  /** Puts the domain third on a plan that allows two. */
  async domainOverLimit() {
    await this.plan('essentials');

    for (let hostname of ['a.example.com', 'b.example.com', HOSTNAME])
      await this.domain({ hostname });
  }

  async linksThisMonth(count: number) {
    for (let i = 0; i < count; i++) await this.link();
  }

  invitation(values: Partial<InstanceType<typeof AccountInvitation>> = {}) {
    return AccountInvitation.create({
      account_id: this.account.id,
      invited_by: this.user.id,
      role: 'member',
      ...values,
    });
  }

  membership(user: User) {
    return AccountMembership.query()
      .where('user_id', user.id)
      .where('account_id', this.account.id)
      .firstOrFail();
  }

  async removeTeammate() {
    let membership = await this.membership(this.teammate);

    await membership.delete();
  }

  async apiKey(scopes: string[]) {
    let key = await AccountMembership.apiKeys.create(await this.membership(this.user), scopes, {
      name: 'key',
      expiresIn: '90 days',
    });

    return key.value!.release();
  }

  replace<T extends object, K extends keyof T>(object: T, key: K, value: unknown) {
    let original = object[key];

    object[key] = value as T[K];
    this.cleanups.push(() => (object[key] = original));
  }

  /** What the DNS and Heroku say about the domain. */
  domainSetup({ target, certificate }: { target: string; certificate: string }) {
    this.replace(dns, 'resolveCname', async () => [target]);
    syncBuiltinESMExports();
    this.cleanups.push(syncBuiltinESMExports);
    env.set('CUSTOM_DOMAINS_HEROKU_TOKEN', 'token');
    this.cleanups.push(() => env.set('CUSTOM_DOMAINS_HEROKU_TOKEN', ''));
    this.replace(globalThis, 'fetch', async () => Response.json({ acm_status: certificate }));
  }
}

const works: Scenario = () => {};

const asMember: Scenario = ({ teammate, account }, request) => {
  request.as = teammate;
  request.query = { accountId: account.id };
};

const query =
  (values: Record<string, string>): Scenario =>
  (_, request) => {
    request.query = values;
  };

const attributes =
  (values: object): Scenario =>
  (_, request) =>
    Object.assign(request.body.data.attributes, values);

const input =
  (values: object): Scenario =>
  (_, request) =>
    Object.assign(request.body, values);

const body =
  (name: string): Scenario =>
  (world, request) => {
    request.body = world.body(name, request.body.data?.id);
  };

/** Runs one after the other. */
const all =
  (...scenarios: Scenario[]): Scenario =>
  async (world, request) => {
    for (let scenario of scenarios) await scenario(world, request);
  };

const plan =
  (key: PlanKey | null): Scenario =>
  (world) =>
    world.plan(key);

const anonymous: Scenario = (_, request) => {
  request.as = null;
};

/** Replaces the ID in the path. */
const id =
  (value: string): Scenario =>
  (_, request) => {
    request.path = request.path.replace(/^(\/v1\/[a-z-]+\/)[^/]+/, `$1${value}`);
  };

/** Examples that have the same scenario on every endpoint. */
const shared: Record<string, Scenario> = {
  'Not logged in': anonymous,
  'No login and no API key': anonymous,
  'Bad API key': all(anonymous, (_, request) => {
    request.headers = { Authorization: 'Bearer nvp_nope' };
  }),
  'Wrong `Accept` header': (_, request) => {
    request.headers = { Accept: 'application/json' };
  },
  'Not your account': query({ accountId: UNKNOWN_ID }),
  'Unknown `include`': query({ include: 'nope' }),
  'Body without `data`': (_, request) => {
    request.body = { nope: true };
  },
  'Wrong `type`': (_, request) => {
    request.body.data.type = 'nope';
  },
  'The two IDs differ': (_, request) => {
    request.body.data.id = UNKNOWN_ID;
  },
  'Not your link': asMember,
  'No such link': id(UNKNOWN_ID),
  'Not a link ID': id('nope'),
  'Not an admin': asMember,
  'No such domain': id('404'),
  'Not the owner': asMember,
};

const withoutScope =
  (scope: string): Scenario =>
  async (world, request) => {
    let key = await world.apiKey([scope]);

    request.as = null;
    request.headers = { Authorization: `Bearer ${key}` };
  };

const readsLinks = { 'API key without the scope': withoutScope('links:write') };
const writesLinks = { 'API key without the scope': withoutScope('links:read') };

const pathScenarios = {
  'Path without a custom domain': attributes({ path: 'spring' }),
  'Bad path': attributes({ path: 'a/b' }),
  'Reserved path': attributes({ path: 'robots.txt' }),
  'Path that looks like a generated code': attributes({ path: 'PwyaUn0eS4acL1qOHXtsQA' }),
};

const urlScenarios = {
  'Not a URL': attributes({ original: 'nope' }),
  'Not an http URL': attributes({ original: 'ftp://example.com' }),
};

const previewScenarios = {
  'Preview image is not https': attributes({ previewImageUrl: 'http://example.com/a.png' }),
  'Preview title is too long': attributes({ previewTitle: 'a'.repeat(201) }),
};

/** The path of another link. */
const takenPath: Scenario = async (world) => {
  await world.domain();
  await world.link({ domain: HOSTNAME, path: 'spring' });
};

const deletedPath: Scenario = async (world) => {
  await world.domain();
  await world.link({ domain: HOSTNAME, path: 'spring', deletedAt: DateTime.utc() });
};

const newLink = 'https://example.com/a/long/path';

/** A link that is on the custom domain, for changes of the path. */
const editDomainLink: Scenario = async (world, request) => {
  let link = await world.link({ domain: HOSTNAME });

  await id(link.id)(world, request);
  request.body = world.body('Change the path', link.id);
};

const linkRequest = async (world: World) => {
  let link = await world.link();

  return { path: `/v1/links/${link.id}` };
};

const domainRequest = async (world: World) => {
  let domain = await world.domain();

  return { path: `/v1/domains/${domain.id}` };
};

const endpoints: Record<string, Endpoint> = {
  'get /v1/links': {
    request: () => ({ path: '/v1/links' }),
    examples: {
      ...readsLinks,
      Links: (world) => world.link(),
      'With `page[size]=1`': all((world) => world.linksThisMonth(3), query({ 'page[size]': '1' })),
      'With `include=ownedBy,createdBy`': all(
        (world) => world.link(),
        query({ include: 'ownedBy,createdBy' })
      ),
      'With `filter[deleted]=true`': all(
        (world) => world.link({ deletedAt: DateTime.utc() }),
        query({ 'filter[deleted]': 'true' })
      ),
      'With `fields[link]=shortUrl,visits`': all(
        (world) => world.link(),
        query({ 'fields[link]': 'shortUrl,visits' })
      ),
      'No links': works,
      'Unknown `sort` field': query({ sort: 'nope' }),
      'Unknown `filter`': query({ 'filter[nope]': '1' }),
      'Bad page number': query({ 'page[number]': 'x' }),
    },
  },
  'post /v1/links': {
    request: (world) => ({ path: '/v1/links', body: world.body('Short link') }),
    examples: {
      ...writesLinks,
      ...pathScenarios,
      ...urlScenarios,
      ...previewScenarios,
      'Short link': works,
      'On a custom domain': all((world) => world.domain(), body('On a custom domain')),
      'On a custom domain that is not ready': all(
        (world) => world.domain({ dnsVerifiedAt: null, verifiedAt: null }),
        body('On a custom domain')
      ),
      'Different URLs for phones': body('Different URLs for phones'),
      'With a preview': body('With a preview'),
      'Without an account': all(anonymous, body('Without an account')),
      'URLs for phones without an account': all(
        anonymous,
        body('Without an account'),
        attributes({ iosUrl: newLink })
      ),
      'Monthly limit reached': all(plan(null), (world) => world.linksThisMonth(5)),
      'URLs for phones are not in your plan': all(plan('base'), body('Different URLs for phones')),
      'Previews are not in your plan': all(plan('base'), body('With a preview')),
      'Domain is over your plan’s limit': all(
        (world) => world.domainOverLimit(),
        body('On a custom domain')
      ),
      'Path is taken': all(takenPath, body('On a custom domain')),
      'Path belongs to a deleted link': all(deletedPath, body('On a custom domain')),
      'No URL': attributes({ original: undefined }),
      'Not your domain': body('On a custom domain'),
    },
  },
  'post /v1/links/import': {
    request: (world) => ({ path: '/v1/links/import', body: world.body('Links on nvp.gg') }),
    examples: {
      ...writesLinks,
      'Links on a custom domain': async (world, request) => {
        await world.domain();
        await world.link({
          original: 'https://example.com/summer-sale',
          domain: HOSTNAME,
          path: 'summer',
        });
        request.body = world.body('Links on a custom domain');
      },
      'Links on nvp.gg, with one over the limit': all(plan(null), (world) =>
        world.linksThisMonth(4)
      ),
      'Domain is over your plan’s limit': all(
        (world) => world.domainOverLimit(),
        input({ domain: HOSTNAME })
      ),
      'No links, or more than 500': input({ links: [] }),
      'Not your domain': input({ domain: HOSTNAME }),
    },
  },
  'get /v1/links/{id}': {
    request: linkRequest,
    examples: {
      ...readsLinks,
      Link: works,
      'With `include=ownedBy,createdBy`': query({ include: 'ownedBy,createdBy' }),
    },
  },
  'delete /v1/links/{id}': {
    request: linkRequest,
    examples: { ...writesLinks, Deleted: works },
  },
  'patch /v1/links/{id}': {
    request: async (world) => {
      let link = await world.link();

      return { path: `/v1/links/${link.id}`, body: world.body('Change the URL', link.id) };
    },
    examples: {
      ...writesLinks,
      ...pathScenarios,
      ...urlScenarios,
      ...previewScenarios,
      'Change the URL': works,
      'Set an end date': body('Set an end date'),
      'Remove the end date': async (world, request) => {
        let link = await world.link({ expiresAt: DateTime.utc().plus({ days: 1 }) });

        await id(link.id)(world, request);
        request.body = world.body('Remove the end date', link.id);
      },
      'Change the path': all((world) => world.domain(), editDomainLink),
      'Different URLs for phones': body('Different URLs for phones'),
      'Set a preview': body('Set a preview'),
      'Your plan has no edits': plan('essentials'),
      'Monthly edits used up': async (world) => {
        let link: Link = await world.link();

        await LinkEdit.createMany(
          Array.from({ length: PLANS[2].linkEditsPerMonth }, () => ({
            link_id: link.id,
            account_id: world.account.id,
            edited_by: world.user.id,
            previousOriginal: newLink,
            previousExpiresAt: null,
          }))
        );
      },
      // Pro allows three domains.
      'Domain is over your plan’s limit': async (world, request) => {
        for (let name of ['a', 'b', 'c']) await world.domain({ hostname: `${name}.example.com` });
        await world.domain();
        await editDomainLink(world, request);
      },
      'Path is taken': all(takenPath, editDomainLink),
      'Path belongs to a deleted link': all(deletedPath, editDomainLink),
      'End date is not a date': attributes({ expiresAt: 'tomorrow' }),
      'End date is in the past': attributes({ expiresAt: '2020-01-01' }),
    },
  },
  'post /v1/links/{id}/restore': {
    request: async (world) => {
      let link = await world.link({ deletedAt: DateTime.utc() });

      return { path: `/v1/links/${link.id}/restore` };
    },
    examples: { ...writesLinks, Restored: works },
  },
  'get /v1/links/{id}/visits': {
    request: async (world) => {
      let link = await world.link();

      return { path: `/v1/links/${link.id}/visits` };
    },
    examples: {
      ...readsLinks,
      Visits: async (world, request) => {
        let link = await world.link();

        await LinkVisit.create({
          link_id: link.id,
          visitedAt: DateTime.utc(),
          referrer: 'https://news.example.com/',
          userAgent: 'Mozilla/5.0',
        });
        await id(link.id)(world, request);
      },
      'No visits': works,
    },
  },
  'post /v1/accounts': {
    request: (world) => ({ path: '/v1/accounts', body: world.body('New account') }),
    examples: {
      'New account': works,
      'Your plan has no more accounts': plan(null),
      'Limit reached': async (world, request) => {
        await world.plan('base');
        await send(world, 'post', request);
      },
      'Bad name': attributes({ name: 'a' }),
    },
  },
  'get /v1/accounts/{id}': {
    request: ({ account }) => ({ path: `/v1/accounts/${account.id}` }),
    examples: {
      Account: works,
      'With `include=admin`': query({ include: 'admin' }),
      'Not your account': id(UNKNOWN_ID),
    },
  },
  'get /v1/accounts/{id}/memberships': {
    request: ({ account }) => ({ path: `/v1/accounts/${account.id}/memberships` }),
    examples: {
      Members: works,
      'With `include=user`': async (world, request) => {
        await world.removeTeammate();
        request.query = { include: 'user' };
      },
      'Not your account': id(UNKNOWN_ID),
    },
  },
  'get /v1/accounts/{id}/invitations': {
    request: ({ account }) => ({ path: `/v1/accounts/${account.id}/invitations` }),
    examples: {
      Invitations: (world) => world.invitation(),
      'No invitations': works,
      'Not your account, or not an admin': asMember,
    },
  },
  'post /v1/accounts/{id}/invitations': {
    request: ({ account }) => ({ path: `/v1/accounts/${account.id}/invitations` }),
    examples: {
      'New invitation': works,
      'Your plan has no teammates': plan('base'),
      'Team is full': (world) => world.invitation(),
      'Not your account, or not an admin': asMember,
    },
  },
  'post /v1/invitations/accept': {
    request: async (world) => {
      let { user } = await createNewAccount();

      await world.invitation({ token: INVITATION_TOKEN });

      return { path: '/v1/invitations/accept', as: user, body: world.body('Accept') };
    },
    examples: {
      'New member': works,
      'Already a member': (world, request) => {
        request.as = world.teammate;
      },
      'Team is full': plan('base'),
      'Unknown or expired invitation': input({ token: UNKNOWN_ID }),
    },
  },
  'delete /v1/invitations/{id}': {
    request: async (world) => {
      let invitation = await world.invitation();

      return { path: `/v1/invitations/${invitation.id}` };
    },
    examples: { Canceled: works, 'No such invitation, or not an admin': id('404') },
  },
  'delete /v1/memberships/{id}': {
    request: async (world) => {
      let membership = await world.membership(world.teammate);

      return { path: `/v1/memberships/${membership.id}` };
    },
    examples: { Removed: works, 'No such membership, or not allowed': id('404') },
  },
  'get /v1/api-keys': {
    request: () => ({ path: '/v1/api-keys' }),
    examples: {
      'API keys': (world) => world.apiKey(['links:read', 'links:write']),
      'No API keys': works,
    },
  },
  'post /v1/api-keys': {
    request: (world) => ({ path: '/v1/api-keys', body: world.body('Key that expires') }),
    examples: {
      'Key that expires': works,
      'Key that works forever': body('Key that works forever'),
      'Your plan has no API keys': plan('base'),
      'Limit reached': all(plan('essentials'), (world) => world.apiKey(['links:read'])),
      'No name': input({ name: '' }),
      'No scopes': input({ scopes: [] }),
      'Unknown scope': input({ scopes: ['nope'] }),
      'Bad number of days': input({ expiresInDays: 0 }),
    },
  },
  'delete /v1/api-keys/{id}': {
    request: async (world) => {
      await world.apiKey(['links:read']);

      let [key] = await AccountMembership.apiKeys.all(await world.membership(world.user));

      return { path: `/v1/api-keys/${key!.identifier}` };
    },
    examples: { Deleted: works, 'No such API key': id('404') },
  },
  'get /v1/domains': {
    request: () => ({ path: '/v1/domains' }),
    examples: {
      'One domain is ready, one is not': async (world) => {
        await world.domain();
        await world.domain({ hostname: 'b.example.com', dnsVerifiedAt: null, verifiedAt: null });
      },
      'More domains than your plan allows': (world) => world.domainOverLimit(),
      'No domains': works,
    },
  },
  'post /v1/domains': {
    request: (world) => ({ path: '/v1/domains', body: world.body('New domain') }),
    examples: {
      'New domain': works,
      'Your plan has no custom domains': plan('base'),
      'Limit reached': (world) => world.domainOverLimit(),
      'Not a domain': attributes({ hostname: 'https://example.com' }),
      'Domain is in use': (world) => world.domain(),
      'Domain of nvp.gg': attributes({ hostname: DOMAIN }),
    },
  },
  'patch /v1/domains/{id}': {
    request: async (world) => {
      let domain = await world.domain();

      return {
        path: `/v1/domains/${domain.id}`,
        body: world.body('Set the apps', String(domain.id)),
      };
    },
    examples: {
      'Set the apps': works,
      'Remove all apps': body('Remove all apps'),
      'Apps are not in your plan': plan('essentials'),
      'Not a list': attributes({ iosAppIds: 'nope' }),
      'Too many apps': attributes({ iosAppIds: Array.from({ length: 11 }, () => 'a') }),
      'Bad iOS app ID': attributes({ iosAppIds: ['com.example.app'] }),
      'Bad Android package name': attributes({ androidApps: [{ packageName: 'example' }] }),
      'Bad fingerprint': attributes({
        androidApps: [{ packageName: 'com.example.app', fingerprints: ['14:6D:E9'] }],
      }),
      'No fingerprint': attributes({ androidApps: [{ packageName: 'com.example.app' }] }),
      'Same Android app twice': (_, request) => {
        request.body.data.attributes.androidApps.push(...request.body.data.attributes.androidApps);
      },
    },
  },
  'delete /v1/domains/{id}': { request: domainRequest, examples: { Removed: works } },
  'post /v1/domains/{id}/verify': {
    request: async (world) => {
      let domain = await world.domain({ dnsVerifiedAt: null, verifiedAt: null });

      return { path: `/v1/domains/${domain.id}/verify` };
    },
    examples: {
      Ready: async (world) => {
        let { cnameTarget } = await CustomDomain.findByOrFail({ hostname: HOSTNAME });

        world.domainSetup({ target: cnameTarget, certificate: 'cert issued' });
      },
      'Waiting for the certificate': async (world) => {
        let { cnameTarget } = await CustomDomain.findByOrFail({ hostname: HOSTNAME });

        world.domainSetup({ target: cnameTarget, certificate: 'pending' });
      },
      'CNAME record is missing or wrong': (world) =>
        world.domainSetup({ target: 'example.com', certificate: 'pending' }),
    },
  },
  'get /v1/billing/status': {
    request: () => ({ path: '/v1/billing/status' }),
    examples: {
      'No plan': async (_, request) => {
        let { user } = await createNewAccount();

        request.as = user;
      },
      'Pro plan': (world) => paid(world),
      'Changing to a smaller plan': async (world) => {
        await paid(world, {
          stripePriceId: PLANS[1].prices.month.id,
          stripeDowngradedFromPriceId: PLANS[2].prices.month.id,
          stripeDowngradedUntil: Math.floor(Date.now() / 1000) + 1000,
        });
        await world.removeTeammate();
        await world.linksThisMonth(101);
      },
      'You are not the owner': all((world) => paid(world), asMember),
    },
  },
  'get /v1/plans': {
    request: () => ({ path: '/v1/plans', as: null }),
    examples: {
      Plans: works,
      'Too many requests': async (world, request) => {
        for (let i = 0; i < 30; i++) await send(world, 'get', request);
      },
    },
  },
  'post /v1/billing/checkout': {
    request: async (world) => {
      await world.plan(null);
      await world.account.merge({ stripeCustomerId: `cus_${world.account.id}` }).save();
      world.replace(stripe.checkout.sessions, 'create', async () => ({
        id: 'cs_docs',
        url: 'https://checkout.stripe.com/c/pay/cs_docs',
      }));

      return { path: '/v1/billing/checkout', body: world.body('Pay each year') };
    },
    examples: {
      'Payment page': works,
      'You have a plan already': plan('pro'),
      'Bad interval': input({ interval: 'week' }),
    },
  },
  'post /v1/billing/portal': {
    request: async (world) => {
      await world.account.merge({ stripeCustomerId: `cus_${world.account.id}` }).save();
      world.replace(stripe.billingPortal.sessions, 'create', async () => ({
        url: 'https://billing.stripe.com/p/session/docs',
      }));

      return { path: '/v1/billing/portal' };
    },
    examples: { 'Billing page': works },
  },
  'get /v1/users/{id}': {
    request: ({ user }) => ({ path: `/v1/users/${user.id}` }),
    examples: {
      User: works,
      'With `include=account`': query({ include: 'account' }),
      'No such user': id(UNKNOWN_ID),
    },
  },
};

function paid(world: World, values: Partial<InstanceType<typeof Account>> = {}) {
  return world.account
    .merge({
      stripeCustomerId: `cus_${world.account.id}`,
      stripeSubscriptionId: `sub_${world.account.id}`,
      stripeCurrentPeriodStart: 1796083200,
      stripeCurrentPeriodEnd: 1798761600,
      stripeCancelAtPeriodEnd: false,
      stripePaymentMethodBrand: 'visa',
      stripePaymentMethodLast4: '4242',
      stripeLastSyncedAt: DateTime.utc(),
      ...values,
    })
    .save();
}

let api: ApiClient;

function send(world: World, method: string, { path, query, body, headers, as }: Request) {
  let request = (api as any)[method](`http://${API_DOMAIN}/api${path}`);

  if (query) request.qs(query);
  if (body) request.json(body);
  if (as !== null) request.withGuard('web').loginAs(as ?? world.user);

  return request.headers({ Accept: MEDIA_TYPE, 'Content-Type': MEDIA_TYPE, ...headers });
}

const UUID = /[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/g;
const DATE = /^\d{4}-\d\d-\d\dT[\d:.]+(Z|\+00:00)$/;

/** Leaves out what differs between two runs: IDs, times, names, and counts. */
function shapeOf(value: unknown, key = ''): unknown {
  // SQLite has no booleans, and the test accounts have null.
  if (key === 'isInternal') return Boolean(value);
  if (key === 'cancelAtPeriodEnd' && value !== null) return Boolean(value);
  if (typeof value === 'number') return 'a number';

  if (typeof value === 'string') {
    if (DATE.test(value)) return 'a date';
    if (value.startsWith('/api/v1/')) return value.replace(UUID, 'ID').replace(/\/\d+/g, '/ID');

    return ['type', 'status', 'role'].includes(key) ? value : 'a text';
  }

  if (Array.isArray(value)) return value.map((entry) => shapeOf(entry));

  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value).map(([name, entry]) => [name, shapeOf(entry, name)])
    );
  }

  return value;
}

/** The text of an error matters, so only IDs and our domain can differ. */
function errorText(value: unknown) {
  return JSON.parse(
    JSON.stringify(value)
      .replace(UUID, 'ID')
      .replace(/\\"\d+\\"/g, 'ID')
      .replaceAll(DOMAIN, 'nvp.gg')
  );
}

test.group('The examples in the API docs', (group) => {
  setup(group);
  // The examples use the same hostname and invitation token.
  group.each.setup(async () => {
    await CustomDomain.query().delete();
    await AccountInvitation.query().where('token', INVITATION_TOKEN).delete();
  });

  for (let [path, item] of Object.entries(v1.paths!)) {
    for (let [method, operation] of Object.entries(item) as [string, any][]) {
      let name = `${method} ${path}`;

      for (let [status, response] of Object.entries(operation.responses) as [string, any][]) {
        let [[mediaType, { examples }]] = Object.entries<any>(response.content) as [[string, any]];

        for (let [title, { value }] of Object.entries<any>(examples)) {
          let endpoint = endpoints[name]!;
          let scenario = endpoint.examples[title] ?? shared[title];

          // The tests turn this limit off for the other endpoints.
          if (title === 'Too many requests' && !scenario) continue;

          test(`${name} → ${status} ${title}`, async ({ client, cleanup }) => {
            assert.ok(scenario, 'Add a scenario for this example');

            api = client;

            let world = await World.create(operation);

            cleanup(() => world.cleanups.forEach((undo) => undo()));

            let request = await endpoint.request(world);

            await scenario(world, request);

            let actual = await send(world, method, request);
            let compare = Number(status) < 400 ? shapeOf : errorText;

            assert.deepEqual(compare(actual.body()), compare(value));
            assert.strictEqual(actual.status(), Number(status));
            assert.include(actual.header('content-type'), mediaType);
          });
        }
      }
    }
  }
});
