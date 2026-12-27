// Boss barcode protections (2026-12-27):
// 1) Label copies can never exceed the product's current stock
//    (honey stock 25 -> at most 25 labels; stock 0 -> no labels).
// 2) The same product scanned again within 2 seconds is treated as an
//    accidental double-scan and must not add a second quantity. After
//    the window an intentional second piece scan adds qty+1.

export const MAX_LABEL_COPIES = 500;
export const DUPLICATE_SCAN_WINDOW_MS = 2000;

export const stockLimit = (stock: unknown): number =>
  Math.max(0, Math.floor(Number(stock) || 0));

/** Clamp requested label copies to [1, min(500, stock)]; 0 when stock is 0. */
export const clampLabelCopies = (value: unknown, stock: unknown): number => {
  const max = Math.min(MAX_LABEL_COPIES, stockLimit(stock));
  if (max <= 0) return 0;
  return Math.min(max, Math.max(1, Math.floor(Number(value) || 1)));
};

/** Default copies when a product is selected: min(24, stock). */
export const defaultLabelCopies = (stock: unknown): number =>
  clampLabelCopies(24, stock);

export interface LastScan {
  productId: string;
  at: number;
}

export const isDuplicateScan = (
  last: LastScan | null | undefined,
  productId: string,
  now: number = Date.now()
): boolean =>
  !!last &&
  last.productId === productId &&
  now - last.at >= 0 &&
  now - last.at < DUPLICATE_SCAN_WINDOW_MS;
