import { DateTime } from 'luxon';
import { assert } from 'chai';
import type { ApiClient } from '@japa/api-client';
import { test } from '@japa/runner';
import type Link from '#models/link';
import LinkVisit from '#models/link_visit';
import { overridePlan } from '#services/plan_override';
import { DOMAIN } from '#start/env';
import { createLink, createNewAccount } from '#tests/db';
import type { LinkOptions } from '#tests/db';

const CRAWLER = 'facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)';
const BROWSER = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/140.0.0.0 Safari/537.36';
const FACEBOOK_APP = 'Mozilla/5.0 (iPhone) Mobile/15E148 [FBAN/FBIOS;FBAV/480.0.0.32.108]';
const GOOGLEBOT = 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)';

const PREVIEW = {
  original: 'https://example.com/sale?a=1&b=2',
  previewTitle: 'Spring sale',
  previewDescription: 'Half off',
  previewImageUrl: 'https://example.com/sale.png',
};

const get = (client: ApiClient, link: Link, userAgent: string) =>
  client
    .get(`/${link.encodedId}`)
    .headers({ Accept: 'text/html', Host: DOMAIN, 'User-Agent': userAgent })
    .redirects(0);

async function linkWith(options: LinkOptions) {
  let { user, account } = await createNewAccount();

  return createLink(user, account, options);
}

test.group('GET /:link with a social preview', () => {
  test('a preview crawler gets the tags, and the visit counts', async ({ client }) => {
    let link = await linkWith(PREVIEW);
    let response = await get(client, link, CRAWLER);

    response.assertStatus(200);
    response.assertHeader('cache-control', 'no-store');
    assert.include(response.header('content-type'), 'text/html');

    for (let text of [
      '<meta property="og:title" content="Spring sale" />',
      '<meta property="og:description" content="Half off" />',
      '<meta property="og:image" content="https://example.com/sale.png" />',
      `<meta property="og:url" content="https://${DOMAIN}/${link.encodedId}" />`,
      '<meta name="twitter:card" content="summary_large_image" />',
      '<a href="https://example.com/sale?a=1&amp;b=2">',
    ]) {
      response.assertTextIncludes(text);
    }

    assert.match(response.text(), /<title>\s*Spring sale\s*<\/title>/);
    assert.notInclude(response.text(), '<script');
    assert.lengthOf(await LinkVisit.query().where('link_id', link.id), 1);
  });

  for (let [name, userAgent] of Object.entries({ BROWSER, FACEBOOK_APP, GOOGLEBOT })) {
    test(`everyone else is redirected: ${name}`, async ({ client }) => {
      let response = await get(client, await linkWith(PREVIEW), userAgent);

      response.assertStatus(302);
      response.assertHeader('location', PREVIEW.original);
      response.assertHeader('cache-control', 'no-store');
    });
  }

  test('a crawler is redirected when the link has no preview', async ({ client }) => {
    let response = await get(client, await linkWith({ original: PREVIEW.original }), CRAWLER);

    response.assertStatus(302);
    response.assertHeader('location', PREVIEW.original);
  });

  test('tags for missing fields are left out', async ({ client }) => {
    let response = await get(client, await linkWith({ previewDescription: 'Half off' }), CRAWLER);

    response.assertStatus(200);
    response.assertTextIncludes('og:description');
    response.assertTextIncludes('<meta name="twitter:card" content="summary" />');
    assert.notInclude(response.text(), 'og:title');
    assert.notInclude(response.text(), 'og:image');
  });

  test('text is escaped', async ({ client }) => {
    let link = await linkWith({
      previewTitle: `"><script>alert('1')</script>`,
      previewDescription: `</title><img src=x onerror="alert(1)">`,
      previewImageUrl: `https://example.com/?a='"><script>`,
    });
    let response = await get(client, link, CRAWLER);

    response.assertStatus(200);
    response.assertTextIncludes('content="&quot;&gt;&lt;script&gt;');
    assert.notInclude(response.text(), '<script');
    assert.notInclude(response.text(), '<img');
    assert.lengthOf(response.text().match(/<\/title>/g)!, 1);
  });

  test('an expired link is not found', async ({ client }) => {
    let link = await linkWith({ ...PREVIEW, expiresAt: DateTime.utc().minus({ days: 1 }) });

    let response = await get(client, link, CRAWLER);

    response.assertStatus(404);
  });

  test('the preview stays after a downgrade', async ({ client }) => {
    let { user, account } = await createNewAccount();
    let link = await createLink(user, account, PREVIEW);

    await overridePlan(account, 'base');

    let response = await get(client, link, CRAWLER);

    response.assertStatus(200);
  });
});
