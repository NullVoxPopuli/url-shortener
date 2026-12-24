import { module, test } from 'qunit';

import { messageFrom } from '#app/data/errors';

module('Unit | data | errors', function () {
  test('an api error shows its detail, then its title', function (assert) {
    assert.strictEqual(
      messageFrom({ errors: [{ title: 'Unprocessable Content', detail: 'Already in use' }] }),
      'Already in use'
    );
    assert.strictEqual(messageFrom({ errors: [{ title: 'Not Authorized' }] }), 'Not Authorized');
  });

  test('an internal error does not show its text', function (assert) {
    assert.strictEqual(
      messageFrom(new Error('crypto.randomUUID needs to be available')),
      'Something went wrong. Try again.'
    );
  });
});
