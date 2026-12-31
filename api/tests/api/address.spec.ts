import { assert } from 'chai';
import { test } from '@japa/runner';
import type { ApiClient } from '@japa/api-client';
import env, { API_DOMAIN } from '#start/env';
import { setup } from '#tests/helpers';
import { linkDoc } from '#tests/jsonapi';

const JSON_API = 'application/vnd.api+json';

test.group('The address of the API', (group) => {
  setup(group);

  for (const prefix of ['/api', '']) {
    test(`${prefix}/v1 creates a link, and its links have the same address`, async ({ client }) => {
      const response = await client
        .post(`http://${API_DOMAIN}${prefix}/v1/links`)
        .json(linkDoc({ originalUrl: 'https://limber.glimdown.com' }))
        .header('Accept', JSON_API)
        .header('Content-Type', JSON_API);

      response.assertStatus(201);

      const { data } = response.body();

      assert.strictEqual(data.links.self, `${prefix}/v1/links/${data.id}`);
    });
  }
});

test.group('The visitor behind links.<domain>', (group) => {
  setup(group);

  async function visit(client: ApiClient, visitor: string, secret: string) {
    const response = await client
      .get(`http://${API_DOMAIN}/api/v1/plans`)
      .header('Accept', JSON_API)
      .header('X-Forwarded-For', '2a06:98c0:3600::103, 172.64.0.1')
      .header('X-Visitor-IP', visitor)
      .header('X-Proxy-Secret', secret);

    return response.status();
  }

  test('each visitor has their own rate limit', async ({ client }) => {
    const secret = env.get('PROXY_SECRET')!;

    for (let i = 0; i < 30; i++) {
      assert.strictEqual(await visit(client, '203.0.113.1', secret), 200);
    }

    assert.strictEqual(await visit(client, '203.0.113.1', secret), 429);
    assert.strictEqual(await visit(client, '203.0.113.2', secret), 200);
  });

  test('a visitor cannot choose their address without the secret', async ({ client }) => {
    for (let i = 0; i < 30; i++) {
      assert.strictEqual(await visit(client, `203.0.113.${i}`, 'wrong'), 200);
    }

    assert.strictEqual(await visit(client, '203.0.113.99', 'wrong'), 429);
    assert.strictEqual(await visit(client, '203.0.113.99', ''), 429);
  });
});
