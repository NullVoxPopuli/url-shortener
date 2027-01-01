import { test } from '@japa/runner';
import { DOMAIN } from '#start/env';

/**
 * These need the built web client: `pnpm build:app`
 */
test.group('The web client at links.<domain>', () => {
  for (const path of ['/', '/pricing', '/some-account-id/links']) {
    test(`${path} is the app, and its script loads`, async ({ assert, client }) => {
      const page = await client.get(path).header('Host', `links.${DOMAIN}`);

      page.assertStatus(200);
      page.assertHeader('content-type', 'text/html; charset=utf-8');

      const script = page.text().match(/src="(\/assets\/main-[^"]+\.js)"/)?.[1];

      assert.exists(script);

      const response = await client.get(script!).header('Host', `links.${DOMAIN}`);

      response.assertStatus(200);
      assert.match(response.header('content-type')!, /javascript/);
    });
  }

  for (const path of [
    '/api/v1/nope',
    '/api/nope',
    '/docs/nope',
    '/assets/old-build.js',
    '/robots.txt',
  ]) {
    test(`${path} is not found`, async ({ client }) => {
      const response = await client.get(path).header('Host', `links.${DOMAIN}`);

      response.assertStatus(404);
    });
  }

  test('the app is not on the host of the short links', async ({ client }) => {
    const response = await client.get('/some-account-id/links').header('Host', DOMAIN);

    response.assertStatus(404);
  });
});
