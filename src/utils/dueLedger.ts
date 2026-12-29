import type { Customer, DueCollection, Sale } from '../types';

export type DueLedgerEntryKind = 'opening' | 'sale' | 'payment';

export interface DueLedgerEntry {
  id: string;
  kind: DueLedgerEntryKind;
  date: string;
  /** Positive = due increased, negative = payment collected. */
  amount: number;
  /** Running due balance after this entry. */
  balance: number;
  invoiceNo?: string;
  paymentMethod?: string;
  note?: string;
  /** Sale total / paid-at-sale, for context on sale entries. */
  saleTotal?: number;
  salePaid?: number;
  /** Optional product recorded on a manual due entry (no stock change). */
  productName?: string;
  productQty?: number;
  productUnitPrice?: number;
}

export interface DueLedger {
  entries: DueLedgerEntry[];
  totalAdded: number;
  totalPaid: number;
  /** Balance computed from ledger entries alone. */
  ledgerBalance: number;
  /** Live outstanding due stored on the customer record. */
  currentDue: number;
  /** currentDue - ledgerBalance; non-zero for legacy data with no entries. */
  difference: number;
}

const round2 = (n: number) => Math.round((Number(n) || 0) * 100) / 100;

const timeOf = (date: string): number => {
  const t = new Date(date).getTime();
  return Number.isFinite(t) ? t : 0;
};

/**
 * Builds one customer's বাকি খাতা (due ledger) from existing data:
 * manual/opening due additions, sales left on due, and collections.
 * Chronological (oldest first) with a running balance after each entry.
 */
export function buildCustomerDueLedger(
  customer: Pick<Customer, 'id' | 'name' | 'phone' | 'dueAmount'>,
  sales: Sale[],
  dueCollections: DueCollection[]
): DueLedger {
  const raw: Omit<DueLedgerEntry, 'balance'>[] = [];

  for (const sale of sales) {
    const due = round2(sale.dueAmount);
    if (due <= 0) continue;
    const matches = sale.customerId
      ? sale.customerId === customer.id
      : sale.customerName === customer.name &&
        (!customer.phone || !sale.customerPhone || sale.customerPhone === customer.phone);
    if (!matches) continue;
    raw.push({
      id: `sale-${sale.id}`,
      kind: 'sale',
      date: sale.date,
      amount: due,
      invoiceNo: sale.invoiceNo,
      note: sale.note,
      saleTotal: round2(sale.total),
      salePaid: round2(sale.paidAmount),
    });
  }

  for (const rec of dueCollections) {
    if (rec.type !== 'customer' || rec.entityId !== customer.id) continue;
    if (rec.kind === 'opening') {
      const added = round2(rec.originalAmount ?? 0);
      if (added <= 0) continue;
      raw.push({
        id: `opening-${rec.id}`,
        kind: 'opening',
        date: rec.date,
        amount: added,
        note: rec.note,
        productName: rec.productName,
        productQty: rec.productQty,
        productUnitPrice: rec.productUnitPrice,
      });
    } else {
      const paid = round2(rec.amountPaid);
      if (paid <= 0) continue;
      raw.push({
        id: `payment-${rec.id}`,
        kind: 'payment',
        date: rec.date,
        amount: -paid,
        paymentMethod: rec.paymentMethod,
        note: rec.note,
      });
    }
  }

  raw.sort((a, b) => timeOf(a.date) - timeOf(b.date) || a.id.localeCompare(b.id));

  let balance = 0;
  let totalAdded = 0;
  let totalPaid = 0;
  const entries: DueLedgerEntry[] = raw.map((e) => {
    balance = round2(balance + e.amount);
    if (e.amount > 0) totalAdded = round2(totalAdded + e.amount);
    else totalPaid = round2(totalPaid - e.amount);
    return { ...e, balance };
  });

  const currentDue = round2(customer.dueAmount || 0);
  return {
    entries,
    totalAdded,
    totalPaid,
    ledgerBalance: balance,
    currentDue,
    difference: round2(currentDue - balance),
  };
}
