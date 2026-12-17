import Link from '#models/link';
import { DOMAIN } from '#start/env';
import { JsonApiResource } from '@evoactivity/jsonapi-adonis';
import { actingMembership, canChangeLink } from '#services/link_permissions';

export default class LinkResource extends JsonApiResource<Link> {
  static model = () => Link;
  /** The client's schemas use singular types. */
  static type = 'link';
  static exposeRelationships = ['ownedBy', 'createdBy'];

  attributes() {
    let membership = actingMembership(this.ctx);

    return {
      ...this.pick(['domain', 'original', 'visits', 'createdAt', 'updatedAt', 'expiresAt']),
      shortUrl: `https://${this.resource.domain ?? DOMAIN}/${this.resource.encodedId}`,
      /** Loaded by the `withDomainStatus` scope, which `linksQuery` applies. */
      isActive: Boolean(this.resource.$extras.domain_is_active),
      canChange: membership ? canChangeLink(membership, this.resource) : false,
    };
  }
}
