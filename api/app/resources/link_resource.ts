import Link from '#models/link';
import { filter, JsonApiResource } from '@evoactivity/jsonapi-adonis';

export default class LinkResource extends JsonApiResource<Link> {
  static model = () => Link;
  /** The client's schemas use singular types. */
  static type = 'link';
  static exposeRelationships = ['ownedBy', 'createdBy'];

  static filters = {
    /** `?filter[deleted]=true` lists the links that can be restored. */
    deleted: filter.custom<typeof Link>((query, value) => {
      if (value === 'true') query.withScopes((scopes) => scopes.restorable());
    }),
  };

  attributes() {
    return {
      ...this.pick([
        'domain',
        'original',
        'visits',
        'createdAt',
        'updatedAt',
        'expiresAt',
        'previewTitle',
        'previewDescription',
        'previewImageUrl',
        'deletedAt',
      ]),
      /** From `customLinks`, which `linksQuery` loads. */
      path: this.resource.path,
      /** From `targets`, which `linksQuery` loads. */
      iosUrl: this.resource.iosUrl,
      androidUrl: this.resource.androidUrl,
      shortUrl: this.resource.shortUrl,
      /** Loaded by the `withDomainStatus` scope, which `linksQuery` applies. */
      isActive: Boolean(this.resource.$extras.domain_is_active),
      /** False until the custom domain's DNS and certificate are ready. */
      isDomainReady: Boolean(this.resource.$extras.domain_is_ready),
      /** Loaded by the `withPermissions` scope, which `linksQuery` applies. */
      canChange: Boolean(this.resource.$extras.can_change),
    };
  }
}
