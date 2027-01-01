import { assert } from 'chai';
import { test } from '@japa/runner';
import { API_DOMAIN } from '#start/env';
import { setup } from '#tests/helpers';
import { linkDoc } from '#tests/jsonapi';

const JSON_API = 'application/vnd.api+json';

test.group('The address of the API', (group) => {
  setup(group);

  test('the links in a response have the address of the API', async ({ client }) => {
    const response = await client
      .post(`http://${API_DOMAIN}/api/v1/links`)
      .json(linkDoc({ originalUrl: 'https://limber.glimdown.com' }))
      .header('Accept', JSON_API)
      .header('Content-Type', JSON_API);

    response.assertStatus(201);

    const { data } = response.body();

    assert.strictEqual(data.links.self, `/api/v1/links/${data.id}`);
  });
});
