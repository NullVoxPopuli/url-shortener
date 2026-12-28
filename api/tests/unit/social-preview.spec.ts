import { test } from '@japa/runner';
import { assert } from 'chai';
import { isPreviewCrawler, parsePreview, setsPreview } from '#services/social_preview';

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15';
const ANDROID = 'Mozilla/5.0 (Linux; Android 15; Pixel 9; wv) AppleWebKit/537.36';

const CRAWLERS = {
  facebook: 'facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)',
  facebot: 'Facebot',
  twitter: 'Twitterbot/1.0',
  iMessage:
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_11_1) AppleWebKit/601.2.4 (KHTML, like Gecko) Version/9.0.1 Safari/601.2.4 facebookexternalhit/1.1 Facebot Twitterbot/1.0',
  slack: 'Slackbot-LinkExpanding 1.0 (+https://api.slack.com/robots)',
  discord: 'Mozilla/5.0 (compatible; Discordbot/2.0; +https://discordapp.com)',
  linkedin: 'LinkedInBot/1.0 (compatible; Mozilla/5.0; Apache-HttpClient +http://www.linkedin.com)',
  whatsapp: 'WhatsApp/2.23.20.0 A',
  telegram: 'TelegramBot (like TwitterBot)',
  skype: 'Mozilla/5.0 (Windows NT 6.1; WOW64) SkypeUriPreview Preview/0.5',
  reddit: 'Mozilla/5.0 (compatible; redditbot/1.0; +http://www.reddit.com/feedback)',
  pinterest: 'Mozilla/5.0 (compatible; Pinterestbot/1.0; +http://www.pinterest.com/bot.html)',
  mastodon: 'http.rb/5.1.1 (Mastodon/4.2.1; +https://mastodon.social/)',
  'mastodon, newer': 'Mastodon/4.3.0 (http.rb/5.2.0; +https://mastodon.social/)',
  bluesky: 'Mozilla/5.0 (compatible; Bluesky Cardyb/1.1; +mailto:support@bsky.app)',
  iframely: 'Iframely/1.3.1 (+https://iframely.com/docs/about)',
  embedly: 'Mozilla/5.0 (compatible; Embedly/0.2; +http://support.embed.ly/)',
};

const OTHERS = {
  'no user agent': null,
  'an empty user agent': '',
  curl: 'curl/8.7.1',
  Chrome:
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36',
  Googlebot: 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)',
  Bingbot: 'Mozilla/5.0 (compatible; bingbot/2.0; +http://www.bing.com/bingbot.htm)',
  'Facebook app, iOS': `${IPHONE} (KHTML, like Gecko) Mobile/15E148 [FBAN/FBIOS;FBAV/480.0.0.32.108;FBDV/iPhone16,1]`,
  'Facebook app, Android': `${ANDROID} (KHTML, like Gecko) Version/4.0 Chrome/140.0.0.0 Mobile Safari/537.36 [FB_IAB/FB4A;FBAV/480.0.0.54.88;]`,
  'Pinterest app, iOS': `${IPHONE} (KHTML, like Gecko) Mobile/15E148 [Pinterest/iOS]`,
  'Pinterest app, Android': `${ANDROID} (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36 [Pinterest/Android]`,
  'WhatsApp, in-app browser': `${IPHONE} (KHTML, like Gecko) Mobile/15E148 WhatsApp/2.24.1`,
  'LinkedIn app': `${IPHONE} (KHTML, like Gecko) Mobile/15E148 [LinkedInApp]/9.30`,
  'Twitter app': `${IPHONE} (KHTML, like Gecko) Mobile/15E148 Twitter for iPhone/10.60`,
};

test.group('isPreviewCrawler', () => {
  for (const [name, userAgent] of Object.entries(CRAWLERS)) {
    test(`matches ${name}`, () => assert.isTrue(isPreviewCrawler(userAgent)));
  }

  for (const [name, userAgent] of Object.entries(OTHERS)) {
    test(`does not match ${name}`, () => assert.isFalse(isPreviewCrawler(userAgent)));
  }
});

test.group('parsePreview', () => {
  test('keeps only the fields that were sent', () => {
    assert.deepEqual(parsePreview({ original: 'https://example.com', previewTitle: 'Hi' }), {
      previewTitle: 'Hi',
    });
  });

  test('trims, and empty text clears', () => {
    assert.deepEqual(
      parsePreview({ previewTitle: '  Hi ', previewDescription: '   ', previewImageUrl: null }),
      { previewTitle: 'Hi', previewDescription: null, previewImageUrl: null }
    );
  });

  test('accepts the maximum lengths', () => {
    assert.doesNotThrow(() =>
      parsePreview({ previewTitle: 'a'.repeat(200), previewDescription: 'a'.repeat(500) })
    );
  });

  for (const [name, attributes] of Object.entries({
    'a long title': { previewTitle: 'a'.repeat(201) },
    'a long description': { previewDescription: 'a'.repeat(501) },
    'a long image URL': { previewImageUrl: `https://example.com/${'a'.repeat(2048)}` },
    'an http image': { previewImageUrl: 'http://example.com/a.png' },
    'a javascript: image': { previewImageUrl: 'javascript:alert(1)' },
    'an unparseable image': { previewImageUrl: 'a.png' },
    'a number': { previewTitle: 1 },
    'an object': { previewDescription: {} },
    'a NUL character': { previewTitle: 'a\0b' },
  })) {
    test(`rejects ${name}`, () => assert.throws(() => parsePreview(attributes)));
  }
});

test.group('setsPreview', () => {
  test('a new or changed value sets a preview, the same value or null does not', () => {
    const current = { previewTitle: 'Old' };

    assert.isTrue(setsPreview({ previewTitle: 'New' }));
    assert.isTrue(setsPreview({ previewTitle: 'New' }, current));
    assert.isFalse(setsPreview({ previewTitle: 'Old' }, current));
    assert.isFalse(setsPreview({ previewTitle: null }, current));
  });
});
