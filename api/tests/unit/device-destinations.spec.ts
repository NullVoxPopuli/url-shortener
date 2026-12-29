import { test } from '@japa/runner';
import { assert } from 'chai';
import { targetFor } from '#services/device_destinations';
import { USER_AGENTS } from '#tests/user_agents';

test.group('targetFor', () => {
  for (const device of ['iphone', 'ipod', 'oldIpad'] as const) {
    test(`${device} → ios`, () => {
      assert.strictEqual(targetFor(USER_AGENTS[device]), 'ios');
    });
  }

  test('android → android', () => {
    assert.strictEqual(targetFor(USER_AGENTS.android), 'android');
  });

  for (const device of [
    'modernIpad',
    'windows',
    'linux',
    'windowsPhone',
    'windowsPhoneEdge',
  ] as const) {
    test(`${device} → none`, () => {
      assert.isNull(targetFor(USER_AGENTS[device]));
    });
  }

  test('no user agent → none', () => {
    assert.isNull(targetFor(undefined));
    assert.isNull(targetFor(null));
    assert.isNull(targetFor(''));
  });
});
