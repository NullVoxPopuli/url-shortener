/*
|--------------------------------------------------------------------------
| Routes file
|--------------------------------------------------------------------------
|
| The routes file is used for defining the HTTP routes.
|
*/
import { AUTH_ORIGIN, DOCS_URL, DOMAIN } from '#start/env';
import app from '@adonisjs/core/services/app';
import router from '@adonisjs/core/services/router';

function version(name: string, callback: () => unknown) {
  return router.group(() => callback()).prefix(`/${name}`);
}

import { apiThrottle, publicThrottle } from '#start/limiter';
import { forceMimeType } from '#middleware/require_jsonapi_mimetype';

function apiRoutes() {
  /**
   * API Routes
   */
  router
    .group(() => {
      version('v1', () => {
        let links = () => import('#controllers/api/v1/links');
        let billing = () => import('#controllers/api/v1/billing');
        let accounts = () => import('#controllers/api/v1/accounts');
        let users = () => import('#controllers/api/v1/users');

        // Every route is named per jsonapi-adonis' `<type>.<action>`
        // convention: the LinkBuilder derives its namespace from the
        // SERVING route's name (unnamed route → no links in the whole
        // document) and only emits links whose named routes exist.
        router.get('links', [links, 'index']).as('link.index');
        router.post('links', [links, 'create']).as('link.store');
        router.post('links/import', [links, 'import']);
        router.get('links/:id', [links, 'show']).as('link.show');
        router.patch('links/:id', [links, 'update']).as('link.update');
        router.delete('links/:id', [links, 'delete']).as('link.destroy');
        router.post('links/:id/restore', [links, 'restore']).as('link.restore');
        router.get('links/:id/visits', [links, 'visits']).as('visit.index');

        let linkRelationships = () => import('#controllers/api/v1/link_relationships');

        router
          .get('links/:id/relationships/:relation', [linkRelationships, 'show'])
          .as('link.relationships.show');
        // NOTE: must stay below `links/:id/visits` — `:relation` would
        //       otherwise shadow it.
        router.get('links/:id/:relation', [linkRelationships, 'related']).as('link.related');

        router.post('accounts', [accounts, 'create']).as('account.store');
        router.get('accounts/:id', [accounts, 'show']).as('account.show');
        router.get('accounts/:id/memberships', [accounts, 'memberships']).as('membership.index');
        router.get('accounts/:id/invitations', [accounts, 'invitations']).as('invitation.index');
        router.post('accounts/:id/invitations', [accounts, 'invite']).as('invitation.store');
        router.get('users/:id', [users, 'show']).as('user.show');

        let memberships = () => import('#controllers/api/v1/memberships');
        let invitations = () => import('#controllers/api/v1/invitations');

        let domains = () => import('#controllers/api/v1/domains');
        let apiKeys = () => import('#controllers/api/v1/api_keys');

        router.get('api-keys', [apiKeys, 'index']);
        router.post('api-keys', [apiKeys, 'create']);
        router.delete('api-keys/:id', [apiKeys, 'delete']);

        router.get('domains', [domains, 'index']).as('custom-domain.index');
        router.post('domains', [domains, 'create']).as('custom-domain.store');
        router.post('domains/:id/verify', [domains, 'verify']).as('custom-domain.verify');
        router.patch('domains/:id', [domains, 'update']).as('custom-domain.update');
        router.delete('domains/:id', [domains, 'delete']).as('custom-domain.destroy');

        router.delete('memberships/:id', [memberships, 'delete']).as('membership.destroy');
        // accepting renders the resulting membership, hence the name
        router.post('invitations/accept', [invitations, 'accept']).as('membership.store');
        router.delete('invitations/:id', [invitations, 'delete']).as('invitation.destroy');

        /**
         * The `related` link targets every document advertises
         * (WarpDrive's linksMode requires them). Registered after the
         * literal segments above so `:relation` never shadows them.
         */
        let related = () => import('#controllers/api/v1/related');

        router.get('accounts/:id/:relation', [related, 'account']).as('account.related');
        router.get('users/:id/:relation', [related, 'user']).as('user.related');
        router.get('memberships/:id/:relation', [related, 'membership']).as('membership.related');
        router.get('invitations/:id/:relation', [related, 'invitation']).as('invitation.related');
        router.get('domains/:id/:relation', [related, 'domain']).as('custom-domain.related');

        router.post('billing/checkout', [billing, 'checkout']);
        router.post('billing/portal', [billing, 'portal']);
        router.get('billing/status', [billing, 'status']);
      });
    })
    .use([apiThrottle, forceMimeType]);

  router
    .group(() => {
      version('v1', () => {
        let plans = () => import('#controllers/api/v1/plans');

        router.get('plans', [plans, 'index']);
      });
    })
    .use([publicThrottle, forceMimeType]);

  /**
   * Browser-friendly billing routes (no JSON:API header enforcement).
   *
   * Kept separate so the /billing/success redirect handler can be visited from
   * a normal browser navigation.
   */
  router
    .group(() => {
      version('v1', () => {
        let billing = () => import('#controllers/api/v1/billing');

        router.get('billing/success', [billing, 'success']);
      });
    })
    .use([apiThrottle]);
}

/**
 * The public address of the API is links.<domain>/api. The web client's
 * host forwards that path here: web-client/functions/api/[[path]].js
 *
 * Links in a response come from the names of the routes, so each
 * address needs its own names.
 */
router.group(apiRoutes).prefix('/api').as('public').domain(`api.${DOMAIN}`);

/**
 * The former address of the API. A redirect is not enough: browsers
 * reject one for a preflight, and clients drop the API key.
 */
router.group(apiRoutes).domain(`api.${DOMAIN}`);

/**
 * Stripe calls this; signature-verified, so no auth / throttle / MIME
 * enforcement. As a routed request, the bodyparser enforces its size
 * limit and retains the raw body for signature verification.
 */
router
  .group(() => {
    let stripeWebhook = () => import('#controllers/stripe_webhook');

    router.post('stripe/webhook', [stripeWebhook, 'handle']);
  })
  .domain(`api.${DOMAIN}`);

/**
 * OAuth routes (browser redirects, no JSON:API middleware).
 */
router
  .group(() => {
    const github = () => import('#controllers/auth/github');
    const google = () => import('#controllers/auth/google');
    const auth = () => import('#controllers/auth');

    router.get('/_/auth/github', [github, 'redirect']);
    router.get('/_/auth/callback/github', [github, 'callback']);
    router.get('/_/auth/google', [google, 'redirect']);
    router.get('/_/auth/callback/google', [google, 'callback']);
    router.get('/_/auth/me', [auth, 'me']);
    /**
     * POST, so that another site cannot log people out with a plain link
     * or image. The session cookie is SameSite=Lax, which leaves it out
     * of cross-site POSTs. The same goes for adding a login to a user.
     */
    router.post('/_/auth/connect/github', [github, 'connect']);
    router.post('/_/auth/connect/google', [google, 'connect']);
    router.post('/_/auth/logout', [auth, 'logout']);
  })
  .domain(new URL(AUTH_ORIGIN).hostname);

/**
 * The docs are public at links.<domain>/docs. The web client's host
 * forwards that path here: web-client/functions/docs/[[path]].js
 */
router
  .group(() => {
    router.get('/swagger', ({ response }) => response.download(app.publicPath('swagger.json')));
    router.get('/privacy', ({ view }) => view.render('docs/privacy'));
    router.get('/terms', ({ view }) => view.render('docs/terms'));
    router.get('/firebase-dynamic-links', ({ view }) => view.render('docs/firebase-dynamic-links'));
    router.get('/app-links', ({ view }) => view.render('docs/app-links'));
    router.get('/', ({ view }) => view.render('docs/scalar-ui', { DOMAIN }));
  })
  .prefix('/docs')
  .domain(`api.${DOMAIN}`);

/**
 * The former address of the docs. Published links still use it.
 */
router
  .get('/:page?', ({ params, response }) =>
    response
      .redirect()
      .status(301)
      .toPath(params.page ? `${DOCS_URL}/${params.page}` : DOCS_URL)
  )
  .domain(`docs.${DOMAIN}`);

/**
 * "SSR" / Traditional
 * Only two pages:
 * - the redirect
 * - home
 */
router
  .group(() => {
    router.get('/:id', [() => import('#controllers/redirect'), 'findLink']);
    router.get('/', [() => import('#controllers/home'), 'index']);
    router.post('/', [() => import('#controllers/home'), 'createLink']);
  })
  .domain(DOMAIN);

/**
 * Custom-domain hosts match none of the registered domains above, so
 * they fall through to this domainless group: short links, and the
 * files that let apps open them.
 */
router.group(() => {
  let appLinks = () => import('#controllers/app_links');

  router.get('/.well-known/apple-app-site-association', [appLinks, 'apple']);
  router.get('/.well-known/assetlinks.json', [appLinks, 'android']);
  router.get('/:id', [() => import('#controllers/redirect'), 'findLink']);
});
