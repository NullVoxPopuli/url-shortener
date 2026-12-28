import CustomDomain from '#models/custom_domain';
import { JsonApiResource } from '@evoactivity/jsonapi-adonis';

export default class CustomDomainResource extends JsonApiResource<CustomDomain> {
  static model = () => CustomDomain;
  static type = 'custom-domain';
  static exposeRelationships = ['account'];

  attributes() {
    return {
      ...this.pick(['hostname', 'createdAt', 'iosAppIds', 'androidApps']),
      cnameTarget: this.resource.cnameTarget,
      isDnsVerified: Boolean(this.resource.dnsVerifiedAt),
      isVerified: Boolean(this.resource.verifiedAt),
      /** Loaded by the `withStatus` scope, which `domainsQuery` applies. */
      isActive: Boolean(this.resource.$extras.is_active),
    };
  }
}
