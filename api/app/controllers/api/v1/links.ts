import type { HttpContext } from '@adonisjs/core/http';
import { action } from '../base.js';
import { createLink } from './actions/create.js';
import { deleteLink } from './actions/delete.js';
import { importLinks } from './actions/import.js';
import { restoreLink } from './actions/restore.js';
import { showLink } from './actions/show.js';
import { updateLink } from './actions/update.js';
import { listLinks } from './actions/list.js';
import { listVisits } from './actions/visits.js';

export default class LinksController {
  /**
   * @create
   * @summary create a link
   * @description Sending a POST to this action will create a Link record, which will can then be used to generate a short URL.
   * @operationId null
   * @responseHeader 201 - Content-Type - application/vnd+api.json
   */
  async create(context: HttpContext) {
    /**
     * NOTE: authentication checks happens internally
     *       as there are some domains which are allowed
     *       to be created from anywhere.
     *
     *       To prevent DoS with garbage requests,
     *       the whole API is rate limited by IP.
     */
    return action(context, createLink);
  }

  /**
   * @import
   * @summary create many links
   * @description Creates up to 500 links, with one result for each row.
   */
  async import(context: HttpContext) {
    return action(context, importLinks);
  }

  /**
   * @delete
   * @description delete a link
   */
  /**
   * NOTE: the links actions authenticate internally — they accept
   *       either the browser session or an API key (Bearer), with
   *       per-scope enforcement.
   */
  async delete(context: HttpContext) {
    return action(context, deleteLink);
  }

  /**
   * @restore
   * @description restore a deleted link
   */
  async restore(context: HttpContext) {
    return action(context, restoreLink);
  }

  /**
   * @update
   * @description change a link's destination or expiration
   */
  async update(context: HttpContext) {
    return action(context, updateLink);
  }

  /**
   * @show
   * @description show a link
   */
  async show(context: HttpContext) {
    return action(context, showLink);
  }

  /**
   * @index
   * @operationId getLinks
   * @description list links
   */
  async index(context: HttpContext) {
    return action(context, listLinks);
  }

  /**
   * @visits
   * @operationId getLinkVisits
   * @summary list visits for a link
   * @description Lists recorded visits ("clicks") for one of the caller's links, most recent first.
   */
  async visits(context: HttpContext) {
    return action(context, listVisits);
  }
}
