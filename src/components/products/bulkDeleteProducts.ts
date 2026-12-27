import { Product } from '../../types';
import { saveUserCloudCollection } from '../../services/cloudSyncService';

/**
 * Deletes many products in ONE filter/update.
 *
 * Why not loop over context `deleteProduct(id)`? That function computes
 * the next list from the `products` array captured in its closure, so
 * every call in a loop starts from the same stale list and only the last
 * deletion survives. AppContext exposes no bulk-delete API, so this uses
 * the exposed single-update path (`importDataJSON`, which sets the whole
 * products collection at once) and mirrors deleteProduct's persistence:
 * localStorage cache + one cloud collection save of the remaining items.
 */
export async function bulkDeleteProducts(args: {
  products: Product[];
  idsToDelete: Iterable<string>;
  /** Store owner id the products belong to (NOT the signed-in team member's own id). */
  storeOwnerId?: string | null;
  isDemoMode?: boolean;
  importDataJSON: (jsonStr: string) => boolean;
}): Promise<Product[]> {
  const ids = new Set(args.idsToDelete);
  const remaining = args.products.filter((p) => !ids.has(p.id));
  if (remaining.length === args.products.length) return remaining;

  args.importDataJSON(JSON.stringify({ products: remaining }));

  // Store-scoped cache only — an unscoped biz_products key would leak
  // this store's catalog into whichever account signs in next.
  try {
    if (args.storeOwnerId && !args.isDemoMode) {
      localStorage.setItem(`biz_products_${args.storeOwnerId}`, JSON.stringify(remaining));
    }
  } catch (e) {}

  if (args.storeOwnerId && !args.isDemoMode) {
    await saveUserCloudCollection(args.storeOwnerId, 'products', { items: remaining });
  }

  return remaining;
}
