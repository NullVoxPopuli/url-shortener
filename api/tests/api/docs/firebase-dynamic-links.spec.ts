import { test } from '@japa/runner';
import { DOMAIN } from '#start/env';

test.group('GET docs Firebase migration guide', () => {
  test('/firebase-dynamic-links renders the guide', async ({ assert, client }) => {
    const response = await client
      .get('/docs/firebase-dynamic-links')
      .headers({ Accept: 'text/html', Host: `links.${DOMAIN}` });

    response.assertStatus(200);
    response.assertTextIncludes('Migrate from Firebase Dynamic Links');
    response.assertTextIncludes('href="/docs/app-links"');
    response.assertTextIncludes('Different destinations for iOS, Android, and desktop');
    response.assertTextIncludes('Apps cache previews');
    response.assertTextIncludes('<code>previewTitle</code>');
    response.assertTextIncludes(`https://links.${DOMAIN}/api/v1/links/import`);
    response.assertTextIncludes('Import a CSV file');
    response.assertTextIncludes('Keep your domain and paths');
    assert.notInclude(response.text(), 'a path that you choose');
    assert.notInclude(response.text(), 'write a script');
  });

  test('/app-links renders the setup guide', async ({ client }) => {
    const response = await client
      .get('/docs/app-links')
      .headers({ Accept: 'text/html', Host: `links.${DOMAIN}` });

    response.assertStatus(200);
    response.assertTextIncludes('applinks:go.example.com');
    response.assertTextIncludes('android:autoVerify="true"');
  });
});
