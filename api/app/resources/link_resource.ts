import Link from '#models/link';
import { DOMAIN } from '#start/env';
import { JsonApiResource } from '@evoactivity/jsonapi-adonis';
import { isDomainActive } from '#services/custom_domains';

export default class LinkResource extends JsonApiResource<Link> {
  static model = () => Link;
  /** The client's schemas use singular types. */
  static type = 'link';
  static exposeRelationships = ['ownedBy', 'createdBy'];

  attributes() {
    return {
      ...this.pick(['domain', 'original', 'visits', 'createdAt', 'updatedAt', 'expiresAt']),
      shortUrl: `https://${this.resource.domain ?? DOMAIN}/${this.resource.encodedId}`,
      /** False when the link's custom domain is over the plan's limit. */
      isActive: isDomainActive(this.ctx, this.resource.domain),
    };
  }
}
