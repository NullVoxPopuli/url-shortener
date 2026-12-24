import { DateTime } from 'luxon';
import Link from '#models/link';
import LinkVisit from '#models/link_visit';
import logger from '@adonisjs/core/services/logger';
import type { HttpContext } from '@adonisjs/core/http';
import { compressedUUID } from '@nullvoxpopuli/url-compression';
import { DOMAIN } from '#start/env';
import CustomLink from '#models/custom_link';
import CustomDomain from '#models/custom_domain';
import { glimdownOwner } from '#consts';
import { planForAccount } from '#services/plans';

export default class LinksController {
  /**
   * @no-swagger
   *
   * TODO: scope to domain
   */
  async findLink({ view, request, response }: HttpContext) {
    const { id } = request.params();
    const hostname = request.hostname();

    let link: Link | undefined;

    /*
     * Probably a UUID
     */
    if (id.length === 36) {
      link = await this.getBestResult(id, hostname);
    }

    if (!link) {
      let uuid: undefined | string;

      try {
        uuid = compressedUUID.decode(id);
      } catch (e) {
        // Deliberately swallow error
      }

      if (uuid) {
        link = await this.getBestResult(uuid, hostname);
      }
    }

    if (!link) {
      /**
       * Custom links may or may not be on a custom domain
       */
      let custom = await CustomLink.findBy({ name: id });
      await custom?.load('link');

      link = custom?.link ?? undefined;
    }

    if (!link) {
      response.status(404);

      return view.render('redirect/error', {
        id,
        host: request.host(),
      });
    }

    await this.recordVisit(link, request);

    /**
     * Not a permanent redirect: browsers cache a 301 or 308 forever, so
     * a repeat visitor would skip this server. Edits, expiration, and
     * visit counts all need every visit to reach it.
     */
    response.header('cache-control', 'no-store');
    response.redirect().status(302).toPath(link.original);
  }

  /**
   * Tracking must never break the redirect: failures are logged
   * and swallowed.
   */
  async recordVisit(link: Link, request: HttpContext['request']) {
    try {
      await Promise.all([
        Link.query().where('id', link.id).increment('visits', 1),
        LinkVisit.create({
          link_id: link.id,
          visitedAt: DateTime.utc(),
          referrer: request.header('referer')?.slice(0, 2048) ?? null,
          userAgent: request.header('user-agent')?.slice(0, 512) ?? null,
        }),
      ]);
    } catch (error) {
      logger.error({ err: error, linkId: link.id }, 'Failed to record link visit');
    }
  }

  /**
   * On the default short domain, only default-domain links resolve;
   * on a custom domain, only that domain's links resolve. Glimdown's
   * domains also resolve its links that have no domain.
   */
  async getBestResult(id: string, hostname?: string | null) {
    let query = Link.query().preload('ownedBy').where('id', '=', id);

    if (!hostname || hostname === DOMAIN) {
      query = query.whereNull('domain');
    } else {
      query = query.where((group) => {
        group.where('domain', hostname).orWhere((legacy) => {
          // Glimdown links were shared on its domain before links had one.
          legacy
            .whereNull('domain')
            .where('owned_by', glimdownOwner.id)
            .whereIn(
              'owned_by',
              CustomDomain.query().select('account_id').where('hostname', hostname)
            );
        });
      });
    }

    let link = await query.first();

    if (!link) {
      return;
    }

    if (link.expiresAt && link.expiresAt < DateTime.utc()) {
      return;
    }

    if (link.domain) {
      let { customDomains } = await planForAccount(link.ownedBy);
      let withStatus = await Link.query()
        .select('links.*')
        .withScopes((scopes) => scopes.withDomainStatus(customDomains))
        .where('links.id', link.id)
        .first();

      if (!withStatus?.$extras.domain_is_active) return;
    }

    return link;
  }
}
