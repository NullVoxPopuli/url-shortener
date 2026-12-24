import app from '@adonisjs/core/services/app';
import { defineConfig } from '@adonisjs/core/http';

import { DOMAIN } from '#start/env';

/**
 * The configuration settings used by the HTTP server
 */
export const http = defineConfig({
  generateRequestId: true,
  allowMethodSpoofing: false,

  /**
   * One proxy sits in front of the server:
   * Heroku's router in production, apache in development.
   *
   * It appends the client's address to `X-Forwarded-For`.
   * A client can send its own earlier entries,
   * so only the entry from the proxy is trusted.
   */
  trustProxy: (_address, distance) => distance === 0,

  /**
   * Enabling async local storage will let you access HTTP context
   * from anywhere inside your application.
   */
  useAsyncLocalStorage: false,

  /**
   * Manage cookies configuration. The settings for the session id cookie are
   * defined inside the "config/session.ts" file.
   */
  cookie: {
    domain: `.${DOMAIN}`,
    path: '/',
    maxAge: '2h',
    httpOnly: true,
    secure: app.inProduction,
    sameSite: 'lax',
  },
});
