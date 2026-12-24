type Responder = (sent: unknown, query: URLSearchParams) => { status?: number; body: unknown };

/**
 * Answers the app's requests, keyed by method and path, for one test.
 * Any other request fails.
 */
export function setupApi(hooks: NestedHooks) {
  const original = window.fetch.bind(window);
  const responders = new Map<string, Responder>();

  hooks.beforeEach(function () {
    window.fetch = async (input, init) => {
      const request = new Request(input, init);
      const { pathname, searchParams } = new URL(request.url);
      const key = `${request.method} ${pathname}`;
      const respond = responders.get(key);

      if (!respond) throw new Error(`No response for ${key}`);

      const sent = await request.text();
      const { status = 200, body } = respond(sent ? JSON.parse(sent) : undefined, searchParams);

      return new Response(JSON.stringify(body), {
        status,
        headers: { 'Content-Type': 'application/vnd.api+json' },
      });
    };
  });

  hooks.afterEach(function () {
    window.fetch = original;
    responders.clear();
  });

  return (key: string, responder: Responder) => responders.set(key, responder);
}
