import { defineConfig } from '@adonisjs/cors';
import CorsMiddleware from '@adonisjs/cors/cors_middleware';
import { allowedOrigins } from '#config/cors';
import { isFreeDestination } from '#services/destination';

/**
 * The sites that can shorten their own URLs without an account can call
 * the API, but never as the logged-in user. repl.nvp.gg runs code from
 * shared links and is same-site with the API, so `SameSite=Lax` alone
 * does not keep the session cookie from it.
 *
 * The origins in `config/cors.ts` get credentials from the CORS
 * middleware of AdonisJS instead.
 */
export default class ReplCorsMiddleware extends CorsMiddleware {
  constructor() {
    super(
      defineConfig({
        enabled: ({ request }) => !allowedOrigins.includes(request.header('origin') ?? ''),
        origin: (origin) => URL.canParse(origin) && isFreeDestination(new URL(origin)),
        methods: ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE'],
        credentials: false,
      })
    );
  }
}
