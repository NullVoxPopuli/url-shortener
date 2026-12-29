import { module, test } from 'qunit';

import { messageFor, messageFrom } from '#app/data/errors';

module('Unit | data | errors', function () {
  test('an api error shows its detail, then its title', function (assert) {
    assert.strictEqual(
      messageFrom({ errors: [{ title: 'Unprocessable Content', detail: 'Already in use' }] }),
      'Already in use'
    );
    assert.strictEqual(messageFrom({ errors: [{ title: 'Not Authorized' }] }), 'Not Authorized');
  });

  test('a message about one attribute is found by its pointer', function (assert) {
    const error = {
      errors: [{ detail: 'Already used', source: { pointer: '/data/attributes/path' } }],
    };

    assert.strictEqual(messageFor(error, 'path'), 'Already used');
    assert.strictEqual(messageFor(error, 'domain'), null);
    assert.strictEqual(messageFor(new Error('offline'), 'path'), null);
  });

  test('an internal error does not show its text', function (assert) {
    assert.strictEqual(
      messageFrom(new Error('crypto.randomUUID needs to be available')),
      'Something went wrong. Try again.'
    );
  });
});
