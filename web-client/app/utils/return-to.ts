import type RouterService from '@ember/routing/router-service';

/**
 * Carries `return_to` from the current URL over to a login URL.
 * The visitor then comes back to the page that sent them to log in.
 */
export function keepReturnTo(router: RouterService, url: string) {
  const returnTo = router.currentRoute?.queryParams.return_to;

  if (typeof returnTo !== 'string' || !returnTo) return url;

  return `${url}?${new URLSearchParams({ return_to: returnTo }).toString()}`;
}
