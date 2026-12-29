import { compressedUUID } from '@nullvoxpopuli/url-compression';

/**
 * Any version is fine: Postgres only rejects text with the wrong shape.
 */
export function isUUID(maybe: string) {
  return /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(maybe);
}

/**
 * The id that a generated code stands for. Text that is not one of our
 * codes can still decode, to a malformed uuid.
 */
export function decodeUUID(code: string) {
  try {
    let uuid = compressedUUID.decode(code);

    return isUUID(uuid) ? uuid : null;
  } catch {
    return null;
  }
}
