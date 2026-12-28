import type { HttpContext } from '@adonisjs/core/http';
import { authenticatedAction } from '../base.js';
import {
  createDomain,
  deleteDomain,
  listDomains,
  updateDomain,
  verifyDomain,
} from './actions/domains.js';

export default class DomainsController {
  /**
   * @index
   * @summary list custom domains
   * @description Lists the active account's custom domains.
   */
  async index(context: HttpContext) {
    return authenticatedAction(context, listDomains);
  }

  /**
   * @create
   * @summary add a custom domain
   * @description Adds a custom domain (account admins only; gated by the plan's domain limit).
   */
  async create(context: HttpContext) {
    return authenticatedAction(context, createDomain);
  }

  /**
   * @verify
   * @summary check a custom domain's setup
   * @description Checks the CNAME record and the certificate (account admins only).
   */
  async verify(context: HttpContext) {
    return authenticatedAction(context, verifyDomain);
  }

  /**
   * @update
   * @summary change a custom domain's apps
   * @description Sets the apps that open the domain's links (account admins only; gated by the plan).
   */
  async update(context: HttpContext) {
    return authenticatedAction(context, updateDomain);
  }

  /**
   * @delete
   * @summary remove a custom domain
   * @description Removes a custom domain (account admins only).
   */
  async delete(context: HttpContext) {
    return authenticatedAction(context, deleteDomain);
  }
}
