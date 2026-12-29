import type { TransactionClientContract } from '@adonisjs/lucid/types/database';
import type Link from '#models/link';
import LinkTarget from '#models/link_target';
import type { Target } from '#models/link_target';
import { parseDestination } from './destination.js';

/**
 * The kind of device that this visitor has, or null when it cannot have
 * its own destination.
 *
 * iPadOS Safari sends the same user agent as a Mac by default, so most
 * iPads get null.
 */
export function targetFor(userAgent: string | null | undefined): Target | null {
  // Windows Phone names both Android and iPhone in its user agent.
  if (!userAgent || /Windows Phone/i.test(userAgent)) return null;
  if (/iPhone|iPod|iPad/i.test(userAgent)) return 'ios';
  if (/Android/i.test(userAgent)) return 'android';

  return null;
}

/**
 * The URL to send this visitor to. A device without its own destination
 * goes to `original`.
 */
export async function destinationFor(link: Link, userAgent: string | null | undefined) {
  let target = targetFor(userAgent);

  if (!target) return link.original;

  let own = await LinkTarget.query().where({ link_id: link.id, target }).first();

  return own?.url ?? link.original;
}

/**
 * Sets or clears one destination of a saved link.
 */
export async function replaceTarget(
  link: Link,
  target: Target,
  url: string | null,
  trx: TransactionClientContract
) {
  await LinkTarget.query({ client: trx }).where({ link_id: link.id, target }).delete();

  if (url) await LinkTarget.create({ link_id: link.id, target, url }, { client: trx });
}

/**
 * Null and an empty string both mean no destination for the device.
 */
export function parseDeviceDestination(raw: unknown) {
  if (raw === null || raw === undefined || raw === '') return null;

  return parseDestination(String(raw)).toString();
}
