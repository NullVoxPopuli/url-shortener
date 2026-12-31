import app from '@adonisjs/core/services/app';
import { safeEqual } from '@adonisjs/core/helpers';
import { defineConfig } from '@adonisjs/core/http';

import env, { DOMAIN } from '#start/env';
import { isCloudflare } from '#utils/cloudflare';

/**
 * The configuration settings used by the HTTP server
 */
export const http = defineConfig({
  generateRequestId: true,
  allowMethodSpoofing: false,

  /**
   * Which addresses in `X-Forwarded-For` are proxies, nearest first.
   * The first address that is not a proxy is the visitor.
   *
   *   our domains:     visitor -> Cloudflare -> Heroku -> server
   *   custom domains:  visitor -> Heroku -> server
   *
   * In development, apache is in Heroku's place.
   *
   * Heroku is also reachable without Cloudflare, so the second address
   * is checked. Otherwise, a visitor could send a fake one.
   */
  trustProxy: (address, distance) => distance === 0 || (distance === 1 && isCloudflare(address)),

  /**
   * Requests to links.<domain> come from a Cloudflare Worker, so
   * `X-Forwarded-For` can have the address of the Worker instead of the
   * visitor. Anyone can run a Worker, so only ours can name the visitor.
   */
  getIp: (request) => {
    const secret = env.get('PROXY_SECRET');
    const visitor = request.header('X-Visitor-IP');
    const isOurs = secret && safeEqual(request.header('X-Proxy-Secret') ?? '', secret);

    return isOurs && visitor ? visitor : request.ips().at(-1)!;
  },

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
