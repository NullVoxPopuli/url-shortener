import { test } from '@japa/runner';
import { DOMAIN } from '#start/env';

test.group('GET docs Firebase migration guide', () => {
  test('/firebase-dynamic-links renders the guide', async ({ client }) => {
    const response = await client
      .get('/firebase-dynamic-links')
      .headers({ Accept: 'text/html', Host: `docs.${DOMAIN}` });

    response.assertStatus(200);
    response.assertTextIncludes('Migrate from Firebase Dynamic Links');
    response.assertTextIncludes(`https://api.${DOMAIN}/v1/links`);
  });
});
