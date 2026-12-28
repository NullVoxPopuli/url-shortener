import { test } from '@japa/runner';
import { assert } from 'chai';
import { destinationFor } from '#services/device_destinations';
import { USER_AGENTS } from '#tests/user_agents';

const link = {
  original: 'https://example.com/',
  iosUrl: 'https://apps.apple.com/app/id123456789',
  androidUrl: 'https://play.google.com/store/apps/details?id=com.example',
};

test.group('destinationFor', () => {
  for (const device of ['iphone', 'ipod', 'oldIpad'] as const) {
    test(`${device} → iosUrl`, () => {
      assert.strictEqual(destinationFor(link, USER_AGENTS[device]), link.iosUrl);
    });
  }

  test('android → androidUrl', () => {
    assert.strictEqual(destinationFor(link, USER_AGENTS.android), link.androidUrl);
  });

  for (const device of [
    'modernIpad',
    'windows',
    'linux',
    'windowsPhone',
    'windowsPhoneEdge',
  ] as const) {
    test(`${device} → original`, () => {
      assert.strictEqual(destinationFor(link, USER_AGENTS[device]), link.original);
    });
  }

  test('no user agent → original', () => {
    assert.strictEqual(destinationFor(link, undefined), link.original);
    assert.strictEqual(destinationFor(link, null), link.original);
    assert.strictEqual(destinationFor(link, ''), link.original);
  });

  test('a device without its own destination → original', () => {
    const iosOnly = { ...link, androidUrl: null };
    const androidOnly = { ...link, iosUrl: null };

    assert.strictEqual(destinationFor(iosOnly, USER_AGENTS.android), link.original);
    assert.strictEqual(destinationFor(androidOnly, USER_AGENTS.iphone), link.original);
  });
});
