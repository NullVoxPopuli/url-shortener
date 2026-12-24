import Link from '#models/link';

/**
 * Erases the links that can no longer be restored. Their visits and
 * edit history go with them, because those rows cascade.
 */
export async function eraseOldDeletedLinks() {
  await Link.query().where('deleted_at', '<', Link.restorableSince().toSQL()!).delete();
}
