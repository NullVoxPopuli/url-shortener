import { test } from '@japa/runner';
import { assert } from 'chai';
import { DateTime } from 'luxon';
import CustomDomain from '#models/custom_domain';
import LinkEdit from '#models/link_edit';
import { API_DOMAIN } from '#start/env';
import { createNewAccount } from '#tests/db';
import { setup } from '#tests/helpers';
import { overridePlan } from '#services/plan_override';

const IPHONE =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';

/**
 * The link features change the same redirect, so this uses them together.
 */
test.group('a link with every feature', (group) => {
  setup(group);

  test('visitors, crawlers, and edits each see the right thing', async ({ client }) => {
    let { user, account } = await createNewAccount();
    let host = 'every.example.com';

    await overridePlan(account, 'pro');
    await CustomDomain.create({
      account_id: account.id,
      hostname: host,
      verifiedAt: DateTime.utc(),
    });

    let headers = {
      Accept: 'application/vnd.api+json',
      'Content-Type': 'application/vnd.api+json',
    };
    let created = await client
      .post(`http://${API_DOMAIN}/api/v1/links`)
      .json({
        data: {
          type: 'link',
          attributes: {
            original: 'https://example.com/sale',
            domain: host,
            path: 'spring',
            iosUrl: 'https://apps.apple.com/app/id1',
            previewTitle: 'Spring sale',
          },
        },
      })
      .headers(headers)
      .withGuard('web')
      .loginAs(user);

    created.assertStatus(201);

    let { id } = created.body().data;
    let visit = (userAgent: string, path = 'spring') =>
      client
        .get(`/${path}`)
        .headers({ Accept: 'text/html', Host: host, 'User-Agent': userAgent })
        .redirects(0);

    let onPhone = await visit(IPHONE);
    onPhone.assertHeader('location', 'https://apps.apple.com/app/id1');
    let elsewhere = await visit('curl/8');
    elsewhere.assertHeader('location', 'https://example.com/sale');

    let preview = await visit('Twitterbot/1.0');

    preview.assertStatus(200);
    preview.assertTextIncludes('Spring sale');
    preview.assertTextIncludes(`content="https://${host}/spring"`);

    let edited = await client
      .patch(`http://${API_DOMAIN}/api/v1/links/${id}`)
      .json({
        data: {
          type: 'link',
          id,
          attributes: { path: 'summer', iosUrl: null, previewTitle: 'Summer sale' },
        },
      })
      .headers(headers)
      .withGuard('web')
      .loginAs(user);

    edited.assertStatus(200);
    let afterClearing = await visit(IPHONE, 'summer');
    afterClearing.assertHeader('location', 'https://example.com/sale');
    let oldPath = await visit(IPHONE);
    oldPath.assertStatus(404);

    let edits = await LinkEdit.query().where('link_id', id);

    assert.lengthOf(edits, 1);
    assert.strictEqual(edits[0].previousPath, 'spring');
    assert.strictEqual(edits[0].previousIosUrl, 'https://apps.apple.com/app/id1');
    assert.strictEqual(edits[0].previousPreviewTitle, 'Spring sale');
  });
});
