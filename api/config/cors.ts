import { defineConfig } from '@adonisjs/cors';

import { APP_ORIGIN, DOMAIN } from '#start/env';

// app. is the former address of the dashboard, and open tabs still call the API from it
export const allowedOrigins = [APP_ORIGIN, `https://links.${DOMAIN}`, `https://app.${DOMAIN}`];

/**
 * Configuration options to tweak the CORS policy. The following
 * options are documented on the official documentation website.
 *
 * https://docs.adonisjs.com/guides/security/cors
 */
const corsConfig = defineConfig({
  enabled: true,
  origin: allowedOrigins,
  methods: ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE'],
  headers: true,
  exposeHeaders: [],
  credentials: true,
  maxAge: 90,
});

export default corsConfig;
