import type { HttpContext } from '@adonisjs/core/http';
import { activeDomain, androidStatements, appleAssociation } from '#services/app_links';

/**
 * The files that iOS and Android read to learn which apps may open a
 * custom domain's links. Both must answer without a redirect.
 */
export default class AppLinksController {
  /**
   * @no-swagger
   */
  async apple({ request, response }: HttpContext) {
    let domain = await activeDomain(request.hostname());

    return send(response, domain?.iosAppIds.length ? appleAssociation(domain.iosAppIds) : null);
  }

  /**
   * @no-swagger
   */
  async android({ request, response }: HttpContext) {
    let domain = await activeDomain(request.hostname());

    return send(
      response,
      domain?.androidApps.length ? androidStatements(domain.androidApps) : null
    );
  }
}

function send(response: HttpContext['response'], file: object | null) {
  if (!file) {
    response.header('cache-control', 'no-store');

    return response.notFound({ error: 'No app is set up for this domain' });
  }

  /**
   * Short, because Apple's CDN and the devices keep their own copies for
   * longer: up to a day, and about a week.
   */
  response.header('cache-control', 'max-age=3600');

  return response.json(file);
}
