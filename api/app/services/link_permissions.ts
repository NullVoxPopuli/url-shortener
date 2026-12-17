import type { HttpContext } from '@adonisjs/core/http';
import type AccountMembership from '#models/account_membership';
import type Link from '#models/link';

/**
 * Until accounts have their own permission settings, a member can change
 * only the links they made, and an admin can change every link.
 */
export function canChangeLink(membership: AccountMembership, link: Link) {
  return membership.role === 'admin' || link.created_by === membership.user_id;
}

/**
 * The membership a request acts as, so a serialized link can say whether
 * the caller can change it.
 */
const actingMemberships = new WeakMap<HttpContext, AccountMembership>();

export function actAs(context: HttpContext, membership: AccountMembership) {
  actingMemberships.set(context, membership);
}

export function actingMembership(context: HttpContext | undefined) {
  return context ? actingMemberships.get(context) : undefined;
}
