import env from '#start/env';
import { unprocessable } from '#exceptions/api_errors';

const DOMAINS_URL = 'https://api.heroku.com/apps/nvp-url-shortener/domains';

/**
 * Null outside production, where no token is set: local domains work
 * without Heroku.
 */
async function heroku(method: string, path = '', body?: object) {
  const token = env.get('CUSTOM_DOMAINS_HEROKU_TOKEN');

  if (!token) return null;

  return fetch(`${DOMAINS_URL}${path}`, {
    method,
    headers: {
      Accept: 'application/vnd.heroku+json; version=3',
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: body && JSON.stringify(body),
    signal: AbortSignal.timeout(10_000),
  });
}

async function failure(response: Response) {
  return new Error(`Heroku answered ${response.status}: ${await response.text()}`);
}

export async function addToHeroku(hostname: string) {
  const response = await heroku('POST', '', { hostname, sni_endpoint: null });

  if (!response || response.ok) return;

  // The hostname is at fault, for example when another Heroku app uses it.
  if (response.status === 409 || response.status === 422) {
    const { message } = (await response.json()) as { message: string };

    throw unprocessable(message);
  }

  throw await failure(response);
}

export async function removeFromHeroku(hostname: string) {
  const response = await heroku('DELETE', `/${hostname}`);

  if (!response || response.ok || response.status === 404) return;

  throw await failure(response);
}

export async function hasCertificate(hostname: string) {
  const response = await heroku('GET', `/${hostname}`);

  if (!response) return true;
  if (!response.ok) throw await failure(response);

  const { acm_status: status } = (await response.json()) as { acm_status: string | null };

  return status === 'cert issued';
}
