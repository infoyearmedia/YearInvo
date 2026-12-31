import React, { useState } from 'react';
import { useApp } from '../../context/AppContext';
import { Sale } from '../../types';
import { ReceiptModal } from '../pos/ReceiptModal';
import { ShoppingBag, Search, Eye, Calendar, TrendingUp, TrendingDown, DollarSign, Undo2, X } from 'lucide-react';
import { saveUserCloudCollectionsBatch } from '../../services/cloudSyncService';

export const SalesHistoryView: React.FC = () => {
  const { sales, products, customers, storeOwnerId, importDataJSON, isDemoMode, t, language, formatCurrency } = useApp();
  const isBn = language === 'bn';

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedSale, setSelectedSale] = useState<Sale | null>(null);
  const [isReceiptOpen, setIsReceiptOpen] = useState(false);
  const [dateRange, setDateRange] = useState<'1m' | '3m'>('1m');
  const [saleToReverse, setSaleToReverse] = useState<Sale | null>(null);
  const [isReversing, setIsReversing] = useState(false);

  /**
   * Void/return a sale: AppContext exposes no deleteSale/updateSale, so
   * this reverses the sale's effects in ONE update of each collection
   * (importDataJSON sets whole collections at once) and persists the
   * same collections to the cloud. Stock is restored, the customer's
   * due/total-spent/purchase-count are rolled back, and the sale record
   * is removed so every total (dashboard, reports) stays consistent.
   */
  const handleReverseSale = async () => {
    if (!saleToReverse || isReversing) return;
    setIsReversing(true);
    try {
      const sale = saleToReverse;
      const qtyByProduct = new Map<string, number>();
      sale.items.forEach((item) => {
        qtyByProduct.set(item.productId, (qtyByProduct.get(item.productId) || 0) + (Number(item.quantity) || 0));
      });
      const nextProducts = products.map((prod) => {
        const restore = qtyByProduct.get(prod.id);
        if (!restore) return prod;
        const newStock = (Number(prod.currentStock) || 0) + restore;
        return {
          ...prod,
          currentStock: newStock,
          status: (newStock === 0
            ? 'out_of_stock'
            : newStock <= (Number(prod.minStockAlert) || 0)
              ? 'low'
              : 'active') as typeof prod.status,
        };
      });
      const nextCustomers = sale.customerId
        ? customers.map((c) =>
            c.id === sale.customerId
              ? {
                  ...c,
                  totalSpent: Math.max(0, (Number(c.totalSpent) || 0) - (Number(sale.total) || 0)),
                  dueAmount: Math.max(0, (Number(c.dueAmount) || 0) - (Number(sale.dueAmount) || 0)),
                  lifetimePurchasesCount: Math.max(0, (Number(c.lifetimePurchasesCount) || 0) - 1),
                }
              : c
          )
        : customers;
      const nextSales = sales.filter((x) => x.id !== sale.id);

      importDataJSON(
        JSON.stringify({ sales: nextSales, products: nextProducts, customers: nextCustomers })
      );
      // Store-scoped cache + cloud writes only: a team member's data
      // belongs to the store owner, never to their own user id, and
      // unscoped biz_* keys would leak this store into other accounts.
      try {
        if (storeOwnerId && !isDemoMode) {
          localStorage.setItem(`biz_sales_${storeOwnerId}`, JSON.stringify(nextSales));
          localStorage.setItem(`biz_products_${storeOwnerId}`, JSON.stringify(nextProducts));
          localStorage.setItem(`biz_customers_${storeOwnerId}`, JSON.stringify(nextCustomers));
        }
      } catch (e) {}
      if (storeOwnerId && !isDemoMode) {
        await saveUserCloudCollectionsBatch(storeOwnerId, {
          sales: { items: nextSales },
          products: { items: nextProducts },
          customers: { items: nextCustomers },
        });
      }
      setSaleToReverse(null);
    } finally {
      setIsReversing(false);
    }
  };

  // Filter sales by date range (1 Month default = 30 days, 3 Months = 90 days)
  const now = new Date();
  const daysThreshold = dateRange === '3m' ? 90 : 30;
  const cutoffDate = new Date(now.getTime() - daysThreshold * 24 * 60 * 60 * 1000);

  const rangeFilteredSales = sales.filter((s) => {
    const saleDate = new Date(s.date);
    return saleDate >= cutoffDate && saleDate <= now;
  });

  const finalFilteredSales = rangeFilteredSales.filter(
    (s) =>
      s.invoiceNo.toLowerCase().includes(searchQuery.toLowerCase()) ||
      s.customerName.toLowerCase().includes(searchQuery.toLowerCase())
  );

  // Calculate Total Sales Revenue & Profit/Loss for selected range
  const totalPeriodSales = rangeFilteredSales.reduce((sum, s) => sum + s.total, 0);

  const totalPeriodProfit = rangeFilteredSales.reduce((acc, sale) => {
    const saleProfit = sale.items.reduce((itemAcc, item) => {
      // Real buying price whenever present; only items missing a buying
      // price fall back to an assumed 30% margin (cost = 70% of selling
      // price) — that part of the total is an estimate, labelled below.
      const buyingPrice = item.buyingPrice || (item.sellingPrice * 0.7);
      const itemCost = buyingPrice * item.quantity;
      return itemAcc + (item.total - itemCost);
    }, 0);
    return acc + saleProfit;
  }, 0);

  const hasEstimatedProfit = rangeFilteredSales.some((sale) =>
    sale.items.some((item) => !item.buyingPrice)
  );

  return (
    <div className="space-y-6">
      {/* Header & Date Range Controls */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-800 dark:text-slate-100 flex items-center gap-2">
            <ShoppingBag className="w-6 h-6 text-[#ff5c01]" />
            {t('navSales')} ({sales.length})
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {isBn
              ? 'বিক্রির ইতিহাস, ফিল্টার এবং সময়কাল অনুযায়ী লাভ/ক্ষতির হিসাব'
              : 'Complete transaction history with period-based revenue and profit/loss calculations.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {/* Date Range Selector Pills */}
          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-2xl border border-slate-200 dark:border-slate-700">
            <button
              onClick={() => setDateRange('1m')}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer ${
                dateRange === '1m'
                  ? 'bg-[#ff5c01] text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Calendar className="w-3.5 h-3.5" />
              <span>{isBn ? '১ মাস' : '1 Month'}</span>
            </button>
            <button
              onClick={() => setDateRange('3m')}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer ${
                dateRange === '3m'
                  ? 'bg-[#ff5c01] text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Calendar className="w-3.5 h-3.5" />
              <span>{isBn ? '৩ মাস' : '3 Months'}</span>
            </button>
          </div>

          {/* Search Bar */}
          <div className="relative w-full sm:w-64">
            <Search className="absolute left-3.5 top-2.5 w-4 h-4 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={isBn ? 'ইনভয়েস বা কাস্টমার খুঁজুন...' : 'Search invoice or customer...'}
              className="w-full pl-10 pr-4 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl focus:outline-hidden text-slate-800 dark:text-slate-100"
            />
          </div>
        </div>
      </div>

      {/* Period Profit & Sales Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {/* Total Sales Metric */}
        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-xs flex items-center justify-between">
          <div>
            <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider block">
              {dateRange === '1m'
                ? (isBn ? 'গত ১ মাসের মোট বিক্রি' : 'Selected 1 Month Sales Revenue')
                : (isBn ? 'গত ৩ মাসের মোট বিক্রি' : 'Selected 3 Months Sales Revenue')}
            </span>
            <h3 className="text-2xl font-black text-slate-900 dark:text-white mt-1">
              {formatCurrency((totalPeriodSales || 0))}
            </h3>
            <p className="text-[11px] text-slate-400 mt-0.5">
              {rangeFilteredSales.length} {isBn ? 'টি লেনদেন কমপ্লিট হয়েছে' : 'transactions recorded'}
            </p>
          </div>
          <div className="w-12 h-12 rounded-2xl bg-blue-50 dark:bg-blue-950/60 text-blue-600 flex items-center justify-center font-bold shrink-0">
            <DollarSign className="w-6 h-6" />
          </div>
        </div>

        {/* Dynamic Profit / Loss Metric */}
        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-xs flex items-center justify-between">
          <div>
            <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider block">
              {dateRange === '1m'
                ? (isBn ? 'গত ১ মাসের নিট লাভ/ক্ষতি' : 'Selected 1 Month Profit / Loss')
                : (isBn ? 'গত ৩ মাসের নিট লাভ/ক্ষতি' : 'Selected 3 Months Profit / Loss')}
            </span>
            <h3 className={`text-2xl font-black mt-1 ${totalPeriodProfit >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
              {formatCurrency(Math.abs(totalPeriodProfit || 0))} {totalPeriodProfit < 0 ? (isBn ? '(ক্ষতি)' : '(Loss)') : ''}
            </h3>
            <p className="text-[11px] text-slate-400 mt-0.5">
              {hasEstimatedProfit
                ? (isBn
                  ? 'আনুমানিক লাভ (৩০% মার্জিন ধরা হয়েছে — কিছু আইটেমের কেনা দাম নেই)'
                  : 'Estimated profit (30% margin assumed — buying price missing for some items)')
                : (isBn ? 'কেনা দাম ও বিক্রি দামের সমন্বিত হিসাব' : 'Calculated based on item buying vs selling prices')}
            </p>
          </div>
          <div className={`w-12 h-12 rounded-2xl flex items-center justify-center font-bold shrink-0 ${
            totalPeriodProfit >= 0
              ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600'
              : 'bg-rose-50 dark:bg-rose-950/60 text-rose-600'
          }`}>
            {totalPeriodProfit >= 0 ? <TrendingUp className="w-6 h-6" /> : <TrendingDown className="w-6 h-6" />}
          </div>
        </div>
      </div>

      {/* Sales Table */}
      <div className="overflow-x-auto rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-xs">
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-100 dark:border-slate-800 text-slate-500 font-bold uppercase">
            <tr>
              <th className="p-4">{isBn ? 'ইনভয়েস নম্বর' : 'Invoice No'}</th>
              <th className="p-4">{isBn ? 'তারিখ ও সময়' : 'Date & Time'}</th>
              <th className="p-4">{isBn ? 'কাস্টমার' : 'Customer'}</th>
              <th className="p-4">{isBn ? 'পরিশোধের মাধ্যম' : 'Payment Method'}</th>
              <th className="p-4 text-right">{isBn ? 'প্রোডাক্ট' : 'Items'}</th>
              <th className="p-4 text-right">{isBn ? 'মোট অ্যামাউন্ট' : 'Total Amount'}</th>
              <th className="p-4 text-right">{isBn ? 'পরিশোধিত' : 'Paid'}</th>
              <th className="p-4 text-right">{isBn ? 'বাকি' : 'Due'}</th>
              <th className="p-4 text-center">{isBn ? 'রসিদ / বাতিল' : 'Receipt / Reverse'}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-medium text-slate-700 dark:text-slate-300">
            {finalFilteredSales.length === 0 ? (
              <tr>
                <td colSpan={9} className="p-8 text-center text-slate-400">
                  {isBn ? 'বাছাইকৃত সময়কালে কোনো বিক্রি তথ্য পাওয়া যায়নি' : 'No transactions recorded for the selected date range.'}
                </td>
              </tr>
            ) : (
              finalFilteredSales.map((sale) => (
                <tr key={sale.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40">
                  <td className="p-4 font-mono font-bold text-slate-800 dark:text-slate-100">{sale.invoiceNo}</td>
                  <td className="p-4 text-slate-500 font-mono text-[11px]">
                    {sale.date ? new Date(sale.date).toLocaleString(isBn ? 'bn-BD' : undefined) : (isBn ? 'নেই' : 'N/A')}
                  </td>
                  <td className="p-4 font-bold text-slate-800 dark:text-slate-200">{['Walk-in Customer', 'সাধারণ কাস্টমার'].includes(sale.customerName) ? (isBn ? 'সাধারণ কাস্টমার' : 'Walk-in Customer') : sale.customerName}</td>
                  <td className="p-4">
                    <span className="px-2.5 py-0.5 rounded-full bg-blue-50 dark:bg-blue-950 text-blue-600 font-bold text-[11px]">
                      {isBn ? ({ Cash: 'নগদ', Card: 'কার্ড', 'bKash/Mobile': 'bKash/মোবাইল ব্যাংকিং', 'Due/Credit': 'বাকি', Split: 'ভাগ করে পরিশোধ', Nagad: 'Nagad', Rocket: 'Rocket', Bank: 'ব্যাংক' } as Record<string, string>)[sale.paymentMethod] || sale.paymentMethod : sale.paymentMethod}
                    </span>
                  </td>
                  <td className="p-4 text-right font-bold">{sale.items.length} {isBn ? 'টি প্রোডাক্ট' : 'items'}</td>
                  <td className="p-4 text-right font-black text-emerald-600 dark:text-emerald-400">
                    {formatCurrency((sale.total || 0))}
                  </td>
                  <td className="p-4 text-right font-bold text-sky-600 dark:text-sky-400">
                    {formatCurrency((sale.paidAmount || 0))}
                  </td>
                  <td className={`p-4 text-right font-bold ${(sale.dueAmount || 0) > 0 ? 'text-rose-600 dark:text-rose-400' : 'text-slate-400'}`}>
                    {formatCurrency((sale.dueAmount || 0))}
                  </td>
                  <td className="p-4 text-center">
                    <div className="flex items-center justify-center gap-1.5">
                      <button
                        onClick={() => {
                          setSelectedSale(sale);
                          setIsReceiptOpen(true);
                        }}
                        className="p-1.5 rounded-lg text-slate-500 hover:text-blue-600 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                        title={isBn ? 'রসিদ দেখুন ও ছাপুন' : 'View & Print Receipt'}
                        aria-label={isBn ? `${sale.invoiceNo} রসিদ দেখুন` : `View receipt ${sale.invoiceNo}`}
                      >
                        <Eye className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() => setSaleToReverse(sale)}
                        className="p-1.5 rounded-lg text-slate-500 hover:text-rose-600 hover:bg-rose-500/10 transition-colors cursor-pointer"
                        title={isBn ? 'এই বিক্রি বাতিল / ফেরত করুন' : 'Void / return this sale'}
                        aria-label={isBn ? `${sale.invoiceNo} বিক্রি বাতিল বা ফেরত করুন` : `Void or return sale ${sale.invoiceNo}`}
                      >
                        <Undo2 className="w-4 h-4" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {saleToReverse && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <div className="w-full max-w-md bg-white dark:bg-slate-900 rounded-3xl p-6 border border-slate-200 dark:border-slate-800 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-2">
              <h3 className="font-bold text-sm text-slate-800 dark:text-slate-100">
                {isBn ? 'বিক্রি বাতিল / রিটার্ন' : 'Void / Return Sale'} — {saleToReverse.invoiceNo}
              </h3>
              <button
                onClick={() => setSaleToReverse(null)}
                aria-label={isBn ? 'বন্ধ করুন' : 'Close'}
                className="text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <ul className="text-xs text-slate-600 dark:text-slate-300 space-y-1.5 list-disc pl-4">
              <li>
                {isBn ? 'সব আইটেমের স্টক ফেরত যাবে' : 'Stock for all items will be restored'} (
                {saleToReverse.items.reduce((sum, i) => sum + (Number(i.quantity) || 0), 0)}{' '}
                {isBn ? 'টি' : 'units'}).
              </li>
              <li>
                {isBn ? 'কাস্টমারকে ফেরত দিতে হবে' : 'Refund to customer'}:{' '}
                <strong>{formatCurrency(saleToReverse.paidAmount || 0)}</strong>
                {(saleToReverse.dueAmount || 0) > 0 &&
                  ` • ${isBn ? 'বাকি বাতিল হবে' : 'due cancelled'}: ${formatCurrency(saleToReverse.dueAmount)}`}
              </li>
              <li>
                {isBn
                  ? 'বিক্রির রেকর্ড মুছে যাবে এবং সব রিপোর্ট থেকে বাদ যাবে। এই কাজ ফেরানো যাবে না।'
                  : 'The sale record will be removed from all reports. This cannot be undone.'}
              </li>
              {(saleToReverse.dueAmount || 0) > 0 && (
                <li>
                  {isBn
                    ? 'এই বিক্রির বাকি আগেই আদায় হয়ে থাকলে, সেই টাকাও কাস্টমারকে ফেরত দিতে হবে।'
                    : 'If this sale’s due was already collected, that money must also be refunded to the customer.'}
                </li>
              )}
            </ul>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setSaleToReverse(null)}
                className="px-3 py-1.5 text-xs font-semibold text-slate-500 cursor-pointer"
              >
                {isBn ? 'বাতিল' : 'Cancel'}
              </button>
              <button
                type="button"
                disabled={isReversing}
                onClick={handleReverseSale}
                className="px-5 py-2 bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white font-bold text-xs rounded-xl shadow-md cursor-pointer"
              >
                {isReversing
                  ? isBn
                    ? 'হচ্ছে...'
                    : 'Reversing...'
                  : isBn
                    ? 'হ্যাঁ, বিক্রি বাতিল করুন'
                    : 'Yes, Void This Sale'}
              </button>
            </div>
          </div>
        </div>
      )}

      <ReceiptModal
        sale={selectedSale}
        isOpen={isReceiptOpen}
        onClose={() => setIsReceiptOpen(false)}
      />
    </div>
  );
};
