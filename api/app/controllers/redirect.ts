import { DateTime } from 'luxon';
import Link from '#models/link';
import LinkVisit from '#models/link_visit';
import logger from '@adonisjs/core/services/logger';
import type { HttpContext } from '@adonisjs/core/http';
import { DOMAIN } from '#start/env';
import CustomLink from '#models/custom_link';
import CustomDomain from '#models/custom_domain';
import { glimdownOwner } from '#consts';
import { destinationFor } from '#services/device_destinations';
import { planForAccount } from '#services/plans';
import { hasPreview, isPreviewCrawler } from '#services/social_preview';
import { decodeUUID, isUUID } from '#utils/uuid';

export default class LinksController {
  /**
   * @no-swagger
   */
  async findLink({ view, request, response }: HttpContext) {
    const { id } = request.params();
    const hostname = request.hostname();

    let link: Link | undefined;

    if (isUUID(id)) {
      link = await this.getBestResult(id, hostname);
    }

    if (!link) {
      let uuid = decodeUUID(id);

      if (uuid) {
        link = await this.getBestResult(uuid, hostname);
      }
    }

    if (!link && hostname) {
      // A former account of the domain can still have the same name.
      let named = await CustomLink.query()
        .where({ domain: hostname, name: id })
        .whereIn(
          'account_id',
          CustomDomain.query().select('account_id').where('hostname', hostname)
        )
        .first();

      if (named) {
        link = await this.getBestResult(named.link_id, hostname);
      }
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
     *
     * The destination depends on the user agent, but no Vary header is
     * needed, because nothing stores the response.
     */
    response.header('cache-control', 'no-store');

    if (hasPreview(link) && isPreviewCrawler(request.header('user-agent'))) {
      // For the short URL on the page.
      await link.load('customLinks');

      return view.render('redirect/preview', { link });
    }

    let destination = await destinationFor(link, request.header('user-agent'));

    response.redirect().status(302).toPath(destination);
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
