import CustomDomain from '#models/custom_domain';
import { JsonApiResource } from '@evoactivity/jsonapi-adonis';
import { isDomainActive } from '#services/custom_domains';

export default class CustomDomainResource extends JsonApiResource<CustomDomain> {
  static model = () => CustomDomain;
  static type = 'custom-domain';
  static exposeRelationships = ['account'];

  attributes() {
    return {
      ...this.pick(['hostname', 'createdAt']),
      /** False when the domain is over the plan's limit. Its links do not redirect. */
      isActive: isDomainActive(this.ctx, this.resource.hostname),
    };
  }
}
