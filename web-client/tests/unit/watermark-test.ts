import { module, test } from 'qunit';

import { isWatermarked } from '#app/routes/dashboard/qr-code.gts';
import { makeBilling } from '#test-helpers/fixtures';

module('Unit | isWatermarked', function () {
  test('only free accounts get the watermark', function (assert) {
    assert.true(isWatermarked(makeBilling()), 'free');
    assert.false(isWatermarked(makeBilling({ planKey: 'internal' })), 'internal');
    assert.false(isWatermarked(makeBilling({ planKey: 'pro', hasActiveSubscription: true })), 'paid');
  });
});
