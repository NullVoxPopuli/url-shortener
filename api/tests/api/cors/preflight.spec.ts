import { test } from '@japa/runner';
import { assert } from 'chai';
import { API_DOMAIN, APP_ORIGIN } from '#start/env';
import { setup } from '#tests/helpers';
import { linkDoc } from '#tests/jsonapi';

/**
 * The web client runs on another origin, so the browser preflights
 * every PATCH and DELETE. The api must answer for each method it routes.
 */
test.group('CORS preflight', (group) => {
  setup(group);

  for (const method of ['PATCH', 'DELETE', 'POST']) {
    test(`${method} is allowed from the app origin`, async ({ client }) => {
      const response = await client
        .options(`http://${API_DOMAIN}/api/v1/links/00000000-0000-0000-0000-000000000000`)
        .header('Origin', APP_ORIGIN)
        .header('Access-Control-Request-Method', method)
        .header('Access-Control-Request-Headers', 'content-type');

      assert.include([200, 204], response.status());
      assert.strictEqual(response.header('access-control-allow-origin'), APP_ORIGIN);
      assert.include(response.header('access-control-allow-methods') ?? '', method);
      assert.strictEqual(response.header('access-control-allow-credentials'), 'true');
    });
  }

  for (const origin of [
    'https://glimdown.com',
    'https://limber.glimdown.com',
    'https://repl.nvp.gg',
  ]) {
    test(`${origin} can create a link, without credentials`, async ({ client }) => {
      const url = `http://${API_DOMAIN}/api/v1/links`;
      const preflight = await client
        .options(url)
        .header('Origin', origin)
        .header('Access-Control-Request-Method', 'POST')
        .header('Access-Control-Request-Headers', 'content-type');

      assert.strictEqual(preflight.status(), 204);
      assert.strictEqual(preflight.header('access-control-allow-origin'), origin);
      assert.include(preflight.header('access-control-allow-headers') ?? '', 'content-type');
      assert.isUndefined(preflight.header('access-control-allow-credentials'));

      const response = await client
        .post(url)
        .json(linkDoc({ originalUrl: origin }))
        .header('Origin', origin)
        .header('Accept', 'application/vnd.api+json')
        .header('Content-Type', 'application/vnd.api+json');

      assert.strictEqual(response.status(), 201);
      assert.strictEqual(response.header('access-control-allow-origin'), origin);
      assert.isUndefined(response.header('access-control-allow-credentials'));
    });
  }

  for (const origin of [
    'https://example.com',
    'https://notglimdown.com',
    'https://glimdown.com.example.com',
    'https://evilrepl.nvp.gg',
    'null',
  ]) {
    test(`${origin} is not allowed`, async ({ client }) => {
      const url = `http://${API_DOMAIN}/api/v1/links`;
      const preflight = await client
        .options(url)
        .header('Origin', origin)
        .header('Access-Control-Request-Method', 'POST')
        .header('Access-Control-Request-Headers', 'content-type');
      const response = await client.get(url).header('Origin', origin);

      assert.isUndefined(preflight.header('access-control-allow-origin'));
      assert.isUndefined(response.header('access-control-allow-origin'));
    });
  }
});
