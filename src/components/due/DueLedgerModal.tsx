import React, { useMemo } from 'react';
import { useApp } from '../../context/AppContext';
import { Customer } from '../../types';
import { buildCustomerDueLedger, DueLedgerEntry } from '../../utils/dueLedger';
import { getCustomerStoreName } from '../../utils/brand';
import { BookOpen, X, Printer, Share2, PlusCircle, ArrowDownLeft, ArrowUpRight, FileText } from 'lucide-react';

interface Props {
  customer: Customer | null;
  onClose: () => void;
  onCollect?: (customer: Customer) => void;
  onShare?: (customer: Customer) => void;
}

const escapeHtml = (value: unknown): string =>
  String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

const entryLabel = (e: DueLedgerEntry): string =>
  e.kind === 'opening'
    ? 'বাকি যোগ / Due Added'
    : e.kind === 'sale'
      ? `বাকিতে বিক্রি / Sale on Due${e.invoiceNo ? ` (${e.invoiceNo})` : ''}`
      : `টাকা আদায় / Payment${e.paymentMethod ? ` (${e.paymentMethod})` : ''}`;

const fmtDate = (iso: string): string => {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso || '-';
  return d.toLocaleString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
};

/** Per-customer বাকি খাতা: every due entry with date + running balance. */
export const DueLedgerModal: React.FC<Props> = ({ customer, onClose, onCollect, onShare }) => {
  const { sales, dueCollections, customers, settings, user, formatCurrency } = useApp();

  const liveCustomer = customer ? customers.find((c) => c.id === customer.id) || customer : null;
  const ledger = useMemo(
    () => (liveCustomer ? buildCustomerDueLedger(liveCustomer, sales, dueCollections) : null),
    [liveCustomer, sales, dueCollections]
  );

  if (!liveCustomer || !ledger) return null;

  const handlePrint = () => {
    const storeName = getCustomerStoreName(settings.brandName || user?.brandName || '') || 'YearInvo';
    const rows = ledger.entries
      .map(
        (e) => `<tr>
          <td>${escapeHtml(fmtDate(e.date))}</td>
          <td>${escapeHtml(entryLabel(e))}${e.productName ? `<br><small>📦 ${escapeHtml(e.productName)}${e.productQty ? ` × ${escapeHtml(e.productQty)}` : ''}</small>` : ''}${e.note ? `<br><small>${escapeHtml(e.note)}</small>` : ''}</td>
          <td style="text-align:right;color:${e.amount > 0 ? '#dc2626' : '#059669'}">${e.amount > 0 ? '+' : '-'}${escapeHtml(formatCurrency(Math.abs(e.amount)))}</td>
          <td style="text-align:right;font-weight:bold">${escapeHtml(formatCurrency(e.balance))}</td>
        </tr>`
      )
      .join('');
    const win = window.open('', '_blank', 'width=800,height=900');
    if (!win) return;
    win.document.write(`<!doctype html><html lang="bn"><head><meta charset="utf-8">
      <title>বাকি খাতা - ${escapeHtml(liveCustomer.name)}</title>
      <style>body{font-family:'Hind Siliguri',sans-serif;padding:24px;color:#111}
      table{width:100%;border-collapse:collapse;font-size:13px}th,td{border-bottom:1px solid #ddd;padding:7px 6px;text-align:left}
      h2{margin:0}small{color:#666}</style></head><body>
      <h2>${escapeHtml(storeName)}</h2>
      <p><b>বাকি খাতা / Due Ledger</b><br>কাস্টমার: ${escapeHtml(liveCustomer.name)}${liveCustomer.phone ? ` (${escapeHtml(liveCustomer.phone)})` : ''}<br>
      মোট বাকি / Total Due: <b>${escapeHtml(formatCurrency(ledger.currentDue))}</b></p>
      <table><thead><tr><th>তারিখ / Date</th><th>বিবরণ / Details</th><th style="text-align:right">পরিমাণ / Amount</th><th style="text-align:right">বাকি / Balance</th></tr></thead>
      <tbody>${rows || '<tr><td colspan="4">কোনো এন্ট্রি নেই / No entries</td></tr>'}</tbody></table>
      </body></html>`);
    win.document.close();
    win.focus();
    win.print();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
      <div className="w-full max-w-2xl bg-white dark:bg-slate-900 rounded-3xl p-6 border border-slate-200 dark:border-slate-800 space-y-4 shadow-2xl max-h-[92dvh] flex flex-col">
        <div className="flex items-start justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
          <div>
            <h3 className="font-bold text-base text-slate-800 dark:text-slate-100 flex items-center gap-2">
              <BookOpen className="w-5 h-5 text-[#ff5c01]" />
              <span>বাকি খাতা / Due Ledger</span>
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              {liveCustomer.name}
              {liveCustomer.phone ? ` · ${liveCustomer.phone}` : ''}
              {liveCustomer.address ? ` · ${liveCustomer.address}` : ''}
            </p>
          </div>
          <button aria-label="Close" onClick={onClose} className="p-1 rounded-xl text-slate-400 hover:text-slate-800 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="grid grid-cols-3 gap-3 text-center">
          <div className="p-3 rounded-2xl bg-rose-50 dark:bg-rose-950/40">
            <p className="text-[11px] font-bold text-slate-500">মোট বাকি / Total Due</p>
            <p className="text-lg font-black text-rose-600 dark:text-rose-400">{formatCurrency(ledger.currentDue)}</p>
          </div>
          <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/60">
            <p className="text-[11px] font-bold text-slate-500">মোট বাকি নিয়েছে / Total Taken</p>
            <p className="text-lg font-black text-slate-800 dark:text-slate-100">{formatCurrency(ledger.totalAdded)}</p>
          </div>
          <div className="p-3 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40">
            <p className="text-[11px] font-bold text-slate-500">মোট আদায় / Total Paid</p>
            <p className="text-lg font-black text-emerald-600 dark:text-emerald-400">{formatCurrency(ledger.totalPaid)}</p>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto pr-1">
          {ledger.entries.length === 0 ? (
            <div className="text-center py-10 text-slate-400 text-xs">কোনো বাকির এন্ট্রি নেই / No due entries yet.</div>
          ) : (
            <table className="w-full text-left text-xs">
              <thead className="text-slate-500 font-bold uppercase border-b border-slate-100 dark:border-slate-800">
                <tr>
                  <th className="py-2 pr-2">তারিখ / Date</th>
                  <th className="py-2 pr-2">বিবরণ / Details</th>
                  <th className="py-2 pr-2 text-right">পরিমাণ / Amount</th>
                  <th className="py-2 text-right">বাকি / Balance</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {ledger.entries.map((e) => (
                  <tr key={e.id} className="align-top">
                    <td className="py-2.5 pr-2 text-slate-500 whitespace-nowrap">{fmtDate(e.date)}</td>
                    <td className="py-2.5 pr-2">
                      <span className="font-bold text-slate-800 dark:text-slate-100 inline-flex items-center gap-1">
                        {e.kind === 'payment' ? (
                          <ArrowDownLeft className="w-3.5 h-3.5 text-emerald-600" />
                        ) : e.kind === 'sale' ? (
                          <FileText className="w-3.5 h-3.5 text-rose-500" />
                        ) : (
                          <ArrowUpRight className="w-3.5 h-3.5 text-rose-500" />
                        )}
                        {entryLabel(e)}
                      </span>
                      {e.kind === 'sale' && e.saleTotal !== undefined && (
                        <span className="block text-[11px] text-slate-400">
                          মোট {formatCurrency(e.saleTotal)} · নগদ দিয়েছে {formatCurrency(e.salePaid || 0)}
                        </span>
                      )}
                      {e.productName && (
                        <span className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                          📦 {e.productName}{e.productQty ? ` × ${e.productQty}` : ''}{e.productUnitPrice ? ` (${formatCurrency(e.productUnitPrice)})` : ''}
                        </span>
                      )}
                      {e.note && <span className="block text-[11px] text-slate-400 italic">{e.note}</span>}
                    </td>
                    <td className={`py-2.5 pr-2 text-right font-black whitespace-nowrap ${e.amount > 0 ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-600 dark:text-emerald-400'}`}>
                      {e.amount > 0 ? '+' : '-'}{formatCurrency(Math.abs(e.amount))}
                    </td>
                    <td className="py-2.5 text-right font-black text-slate-800 dark:text-slate-100 whitespace-nowrap">
                      {formatCurrency(e.balance)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {Math.abs(ledger.difference) > 0.005 && (
            <p className="mt-3 text-[11px] text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 rounded-xl px-3 py-2">
              খাতার হিসাব {formatCurrency(ledger.ledgerBalance)}, কিন্তু বর্তমান বাকি {formatCurrency(ledger.currentDue)} —
              পার্থক্য {formatCurrency(Math.abs(ledger.difference))} পুরনো এন্ট্রি ছাড়া বাকি থেকে হতে পারে।
            </p>
          )}
        </div>

        <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap justify-between items-center gap-2">
          <div className="flex gap-2">
            {onCollect && ledger.currentDue > 0 && (
              <button type="button" onClick={() => onCollect(liveCustomer)} className="px-4 py-2 bg-[#ff5c01] hover:bg-[#e05100] text-white font-bold text-xs rounded-xl shadow-xs flex items-center gap-1.5 cursor-pointer">
                <PlusCircle className="w-4 h-4" /> টাকা আদায় / Collect
              </button>
            )}
            <button type="button" onClick={handlePrint} className="px-4 py-2 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 text-slate-700 dark:text-slate-200 font-bold text-xs rounded-xl flex items-center gap-1.5 cursor-pointer">
              <Printer className="w-4 h-4" /> প্রিন্ট / Print
            </button>
            {onShare && (
              <button type="button" onClick={() => onShare(liveCustomer)} className="px-4 py-2 bg-rose-50 dark:bg-rose-950/50 hover:bg-rose-100 text-rose-600 dark:text-rose-400 font-bold text-xs rounded-xl flex items-center gap-1.5 cursor-pointer">
                <Share2 className="w-4 h-4" /> শেয়ার / Share
              </button>
            )}
          </div>
          <button type="button" onClick={onClose} className="px-4 py-2 text-xs font-semibold text-slate-500 hover:text-slate-800 cursor-pointer">
            বন্ধ / Close
          </button>
        </div>
      </div>
    </div>
  );
};
