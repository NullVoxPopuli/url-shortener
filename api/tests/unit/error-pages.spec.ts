import { test } from '@japa/runner';
import { assert } from 'chai';
import edge from 'edge.js';

/**
 * A request without a route skips the router middleware, so these pages
 * render without `auth`. Only production renders them over HTTP.
 */
test.group('error pages without auth', () => {
  test('not found', async () => {
    const html = await edge.render('errors/not-found');

    assert.include(html, 'Page not found');
    assert.include(html, 'Login');
  });

  test('server error', async () => {
    const html = await edge.render('errors/server-error');

    assert.include(html, 'The error is on our side');
    assert.notInclude(html, 'TODO');
    assert.include(html, 'Login');
  });
});
