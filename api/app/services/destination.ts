import { unprocessable } from '#exceptions/api_errors';

const FREE_DOMAINS = ['glimdown.com', 'repl.nvp.gg'];

/**
 * The URL a short link goes to.
 */
export function parseDestination(raw: string): URL {
  if (!URL.canParse(raw)) {
    throw unprocessable('Cannot parse URL, check the URL');
  }

  let url = new URL(raw);

  /** The dashboard renders the destination as a link, where a `javascript:` URL would run. */
  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    throw unprocessable('Only http and https URLs can be shortened');
  }

  return url;
}

/**
 * Links to these domains, and to their subdomains, need no account.
 */
export function isFreeDestination(url: URL) {
  return FREE_DOMAINS.some(
    (domain) => url.hostname === domain || url.hostname.endsWith(`.${domain}`)
  );
}
