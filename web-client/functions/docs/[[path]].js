export function onRequest({ request }) {
  const { pathname, search } = new URL(request.url);

  return fetch(new URL(pathname + search, 'https://api.nvp.gg'), request);
}
