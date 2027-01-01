import { test } from '@japa/runner';
import { assert } from 'chai';
import type { ApiClient } from '@japa/api-client';
import { API_DOMAIN } from '#start/env';
import { PLANS } from '#services/plans';
import { setup } from '#tests/helpers';

const visit = (client: ApiClient, forwardedFor: string) =>
  client
    .get(`http://${API_DOMAIN}/api/v1/plans`)
    .header('Accept', 'application/vnd.api+json')
    .header('X-Forwarded-For', forwardedFor);

test.group('GET /v1/plans', (group) => {
  setup(group);

  test('lists the paid plans without authentication', async ({ client }) => {
    const response = await client
      .get(`http://${API_DOMAIN}/api/v1/plans`)
      .header('Accept', 'application/vnd.api+json');

    response.assertStatus(200);

    const { data } = response.body();

    assert.deepEqual(
      data.map((plan: { id: string; type: string }) => [plan.type, plan.id]),
      [
        ['plan', 'base'],
        ['plan', 'essentials'],
        ['plan', 'pro'],
        ['plan', 'vast'],
      ]
    );

    const vast = data[3].attributes;
    assert.strictEqual(vast.name, 'Vast');
    assert.strictEqual(vast.prices.month.amountInCents, PLANS[3].prices.month.amountInCents);
    assert.strictEqual(vast.prices.year.amountInCents, PLANS[3].prices.year.amountInCents);
    assert.strictEqual(vast.monthlyLinkLimit, PLANS[3].monthlyLinkLimit);
    assert.isTrue(vast.linkExpiration);
    assert.isTrue(vast.deviceDestinations);

    assert.deepEqual(
      data.map(
        (plan: { attributes: { socialPreviews: boolean } }) => plan.attributes.socialPreviews
      ),
      [false, false, true, true]
    );
    assert.isTrue(vast.appLinks);
    assert.isFalse(data[1].attributes.appLinks);
  });

  test('each visitor behind the proxy has their own rate limit', async ({ client }) => {
    for (let i = 0; i < 30; i++) {
      const response = await visit(client, '203.0.113.1');

      response.assertStatus(200);
    }

    const limited = await visit(client, '203.0.113.1');
    limited.assertStatus(429);

    const spoofed = await visit(client, '198.51.100.7, 203.0.113.1');
    spoofed.assertStatus(429);

    const other = await visit(client, '203.0.113.2');
    other.assertStatus(200);
  });

  for (const [version, edge, otherEdge] of [
    ['IPv4', '172.64.0.1', '104.16.0.1'],
    ['IPv6', '2606:4700::1', '2400:cb00::1'],
  ]) {
    test(`each visitor behind Cloudflare has their own rate limit [${version}]`, async ({
      client,
    }) => {
      const visitor = version === 'IPv4' ? '203.0.113.10' : '2001:db8::10';

      for (let i = 0; i < 30; i++) {
        const response = await visit(client, `${visitor}, ${edge}`);

        response.assertStatus(200);
      }

      const sameVisitor = await visit(client, `${visitor}, ${otherEdge}`);
      sameVisitor.assertStatus(429);

      const spoofed = await visit(client, `198.51.100.8, ${visitor}, ${edge}`);
      spoofed.assertStatus(429);

      const spoofedCloudflare = await visit(client, `172.64.0.9, ${visitor}, ${edge}`);
      spoofedCloudflare.assertStatus(429);

      const other = await visit(client, `203.0.113.11, ${edge}`);
      other.assertStatus(200);
    });
  }
});
