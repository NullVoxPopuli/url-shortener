export function onRequest({ request, env }) {
  const { pathname, search } = new URL(request.url);
  const forwarded = new Request(new URL(pathname + search, 'https://api.nvp.gg'), request);

  // Anonymous rate limits need the visitor, but the API sees a request from Cloudflare
  forwarded.headers.set('X-Visitor-IP', request.headers.get('CF-Connecting-IP') ?? '');
  forwarded.headers.set('X-Proxy-Secret', env.PROXY_SECRET ?? '');

  return fetch(forwarded);
}
