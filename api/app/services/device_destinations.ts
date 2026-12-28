import { parseDestination } from './destination.js';

interface Destinations {
  original: string;
  iosUrl: string | null;
  androidUrl: string | null;
}

/**
 * The URL to send this visitor to. A device without its own destination
 * goes to `original`.
 *
 * iPadOS Safari sends the same user agent as a Mac by default, so most
 * iPads go to `original`.
 */
export function destinationFor(link: Destinations, userAgent: string | null | undefined) {
  // Windows Phone names both Android and iPhone in its user agent.
  if (!userAgent || /Windows Phone/i.test(userAgent)) return link.original;
  if (/iPhone|iPod|iPad/i.test(userAgent)) return link.iosUrl ?? link.original;
  if (/Android/i.test(userAgent)) return link.androidUrl ?? link.original;

  return link.original;
}

/**
 * Null and an empty string both mean no destination for the device.
 */
export function parseDeviceDestination(raw: unknown) {
  if (raw === null || raw === undefined || raw === '') return null;

  return parseDestination(String(raw)).toString();
}
