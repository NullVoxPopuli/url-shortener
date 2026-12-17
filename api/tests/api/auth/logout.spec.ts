import { test } from '@japa/runner';
import { APP_ORIGIN, DOMAIN } from '#start/env';
import { createNewAccount } from '#tests/db';
import { setup } from '#tests/helpers';

test.group('Auth | logout', (group) => {
  setup(group);

  test('POST logs out and redirects to the app', async ({ client }) => {
    const { user } = await createNewAccount();

    const response = await client
      .post('/_/auth/logout')
      .header('Host', DOMAIN)
      .withGuard('web')
      .loginAs(user)
      .redirects(0);

    response.assertStatus(302);
    response.assertHeader('location', APP_ORIGIN);
  });

  test('GET does not log out', async ({ client }) => {
    const { user } = await createNewAccount();

    const response = await client
      .get('/_/auth/logout')
      .header('Host', DOMAIN)
      .withGuard('web')
      .loginAs(user)
      .redirects(0);

    response.assertStatus(404);
  });
});
