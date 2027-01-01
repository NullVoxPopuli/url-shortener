import { test } from '@japa/runner';
import { APP_ORIGIN, DOMAIN } from '#start/env';

test.group('GET home', () => {
  test('lists the apps', async ({ client }) => {
    const response = await client.get('/').header('Host', DOMAIN);

    response.assertStatus(200);
    response.assertTextIncludes(`<a href="${APP_ORIGIN}">Link / URL shortener</a>`);
    response.assertTextIncludes('Mind Palace, an organization tool');
  });
});
