/**
 * Any version is fine: Postgres only rejects text with the wrong shape.
 */
export function isUUID(maybe: string) {
  return /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(maybe);
}
