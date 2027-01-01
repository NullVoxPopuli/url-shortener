import { test } from '@japa/runner';
import { AUTH_ORIGIN, DOMAIN } from '#start/env';

test.group('The address of the docs', () => {
  test('/docs renders the API reference', async ({ client }) => {
    const response = await client.get('/docs').header('Host', `links.${DOMAIN}`);

    response.assertStatus(200);
    response.assertTextIncludes('url: "/docs/swagger"');
  });

  test('/docs/swagger is the OpenAPI document', async ({ assert, client }) => {
    const response = await client.get('/docs/swagger').header('Host', `links.${DOMAIN}`);

    response.assertStatus(200);
    assert.strictEqual(response.body().openapi, '3.1.0');
  });

  test('the pages load their styles from the host that has them', async ({ client }) => {
    const response = await client.get('/docs/terms').header('Host', `links.${DOMAIN}`);

    response.assertTextIncludes(`href="${AUTH_ORIGIN}/css/app.css"`);
  });
});
