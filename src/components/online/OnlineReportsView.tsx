import React, { useState, useMemo } from 'react';
import { useApp } from '../../context/AppContext';
import {
  TrendingUp,
  BarChart3,
  Truck,
  MapPin,
  Calendar,
  DollarSign,
  Package,
  CheckCircle2,
  XCircle,
  RotateCcw,
} from 'lucide-react';

export const OnlineReportsView: React.FC = () => {
  const {
    onlineOrders,
    formatCurrency,
    formatDate,
    settings,
    language,
  } = useApp();
  const isBn = language === 'bn';

  const [dateRange, setDateRange] = useState<'all' | '7d' | '30d' | 'today'>('all');

  // Calendar date in the store timezone; future-dated orders are excluded
  // from bounded ranges.
  const dateKey = (value?: string | null): string => {
    if (!value) return '';
    if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
    const d = new Date(value);
    if (isNaN(d.getTime())) return value.split('T')[0];
    try {
      return new Intl.DateTimeFormat('en-CA', {
        timeZone: settings.timeZone || undefined,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }).format(d);
    } catch (e) {
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    }
  };

  const filteredOrders = useMemo(() => {
    const list = onlineOrders || [];
    if (dateRange === 'all') return list;
    const today = dateKey(new Date().toISOString());
    const start = new Date(`${today}T00:00:00`);
    start.setDate(start.getDate() - (dateRange === 'today' ? 0 : dateRange === '7d' ? 6 : 29));
    const startKey = `${start.getFullYear()}-${String(start.getMonth() + 1).padStart(2, '0')}-${String(start.getDate()).padStart(2, '0')}`;
    return list.filter((ord) => {
      const key = dateKey(ord.createdAt);
      return key >= startKey && key <= today;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onlineOrders, dateRange, settings.timeZone]);

  const report = useMemo(() => {
    // Revenue is recognised ONLY for delivered orders that are actually
    // paid. Cancelled/returned/refunded orders never count, and delivered
    // but unpaid (e.g. COD not yet collected) orders are receivable, not
    // revenue. Partially paid orders count only the collected amount.
    const isCancelledOrReturned = (order: (typeof filteredOrders)[number]) =>
      order.status === 'Cancelled' ||
      order.status === 'Returned' ||
      order.paymentStatus === 'Cancelled' ||
      order.paymentStatus === 'Refunded';

    const recognizedAmount = (order: (typeof filteredOrders)[number]): number => {
      if (isCancelledOrReturned(order) || order.status !== 'Delivered') return 0;
      if (order.paymentStatus === 'Paid') return order.grandTotal || 0;
      if (order.codCollected) return order.codCollectedAmount || order.grandTotal || 0;
      if (order.paymentStatus === 'Partially Paid') return order.codCollectedAmount || 0;
      return 0;
    };

    let recognizedRevenue = 0;
    let grossOrderValue = 0; // non-cancelled/returned pipeline value, NOT revenue
    let excludedValue = 0; // cancelled/returned value kept out of revenue
    let unpaidDeliveredValue = 0;
    let unpaidDeliveredCount = 0;
    let shippingBilledToCustomer = 0;
    let shippingAbsorbedByOwner = 0;
    let deliveredCount = 0;
    let cancelledCount = 0;
    let returnedCount = 0;
    let pendingCount = 0;

    const courierMap: Record<string, { totalOrders: number; delivered: number; revenue: number }> = {};
    const cityMap: Record<string, { orders: number; revenue: number }> = {
      'Inside City': { orders: 0, revenue: 0 },
      'Outside City': { orders: 0, revenue: 0 },
    };
    const productMap: Record<string, { name: string; quantity: number; revenue: number }> = {};

    filteredOrders.forEach((order) => {
      const recognized = recognizedAmount(order);
      recognizedRevenue += recognized;

      if (isCancelledOrReturned(order)) {
        excludedValue += order.grandTotal || 0;
        if (order.status === 'Returned') returnedCount++;
        else cancelledCount++;
      } else {
        grossOrderValue += order.grandTotal || 0;
        if (order.status === 'Delivered') {
          deliveredCount++;
          const unpaid = Math.max(0, (order.grandTotal || 0) - recognized);
          if (unpaid > 0) {
            unpaidDeliveredValue += unpaid;
            unpaidDeliveredCount++;
          }
          // Shipping figures only for delivered orders.
          if (order.deliveryPayer === 'Customer') {
            shippingBilledToCustomer += order.deliveryCharge || 0;
          } else {
            shippingAbsorbedByOwner += order.deliveryCharge || 0;
          }
        } else {
          pendingCount++;
        }
      }

      // Courier performance (revenue = recognised only)
      const courier = order.courierName || 'In-House';
      if (!courierMap[courier]) {
        courierMap[courier] = { totalOrders: 0, delivered: 0, revenue: 0 };
      }
      courierMap[courier].totalOrders++;
      courierMap[courier].revenue += recognized;
      if (order.status === 'Delivered' && !isCancelledOrReturned(order)) {
        courierMap[courier].delivered++;
      }

      // City distribution (revenue = recognised only)
      const cityKey = order.deliveryCity === 'Outside City' ? 'Outside City' : 'Inside City';
      cityMap[cityKey].orders++;
      cityMap[cityKey].revenue += recognized;

      // Top products from recognised (delivered + paid) orders only
      if (recognized > 0) {
        (order.items || []).forEach((item) => {
          if (!productMap[item.productId]) {
            productMap[item.productId] = { name: item.productName, quantity: 0, revenue: 0 };
          }
          productMap[item.productId].quantity += item.quantity || 0;
          productMap[item.productId].revenue += item.total || 0;
        });
      }
    });

    const totalOrders = filteredOrders.length;
    const fulfillmentRate = totalOrders > 0 ? (deliveredCount / totalOrders) * 100 : 0;
    const returnRate =
      totalOrders > 0 ? ((cancelledCount + returnedCount) / totalOrders) * 100 : 0;

    const topProducts = Object.values(productMap)
      .sort((a, b) => b.quantity - a.quantity)
      .slice(0, 5);

    return {
      recognizedRevenue,
      grossOrderValue,
      excludedValue,
      unpaidDeliveredValue,
      unpaidDeliveredCount,
      shippingBilledToCustomer,
      shippingAbsorbedByOwner,
      totalOrders,
      deliveredCount,
      cancelledCount,
      returnedCount,
      pendingCount,
      fulfillmentRate,
      returnRate,
      courierMap,
      cityMap,
      topProducts,
    };
  }, [filteredOrders]);

  return (
    <div className="space-y-6">
      {/* Header & Date Range */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
        <div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2.5">
            <BarChart3 className="w-6 h-6 text-indigo-600 dark:text-indigo-400" />
            <span>{isBn ? 'অনলাইন বিজনেসের অ্যানালাইসিস ও রিপোর্ট' : 'Online Business Analytics & Reports'}</span>
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            {isBn ? 'অনলাইন বিক্রির অ্যামাউন্ট, ডেলিভারি খরচ, কুরিয়ারের সফল ডেলিভারির হার ও সেরা প্রোডাক্ট অ্যানালাইসিস করুন।' : 'Analyze online sales volume, shipping expenses, courier fulfillment rates, and top products.'}
          </p>
        </div>

        {/* Date Filter */}
        <div className="flex items-center gap-2 bg-slate-100 dark:bg-slate-800 p-1 rounded-xl">
          {(['today', '7d', '30d', 'all'] as const).map((r) => (
            <button
              key={r}
              onClick={() => setDateRange(r)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                dateRange === r
                  ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-800'
              }`}
            >
              {r === 'today' ? (isBn ? 'আজ' : 'Today') : r === '7d' ? (isBn ? 'গত ৭ দিন' : 'Last 7 Days') : r === '30d' ? (isBn ? 'গত ৩০ দিন' : 'Last 30 Days') : (isBn ? 'সব সময়' : 'All Time')}
            </button>
          ))}
        </div>
      </div>

      {/* Primary KPI Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm space-y-1">
          <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
            {isBn ? 'স্বীকৃত অনলাইন আয়' : 'Recognised Online Revenue'}
          </span>
          <div className="text-2xl font-black text-slate-900 dark:text-white">
            {formatCurrency(report.recognizedRevenue)}
          </div>
          <span className="text-xs text-indigo-600 dark:text-indigo-400 font-semibold">
            {isBn ? `শুধু ডেলিভারি ও পেমেন্ট কমপ্লিট • ${report.totalOrders}টি অনলাইন অর্ডার` : <>Delivered &amp; paid only • {report.totalOrders} online orders</>}
          </span>
          <span className="block text-[11px] text-slate-400">
            {isBn ? `মোট অর্ডারের দাম ${formatCurrency(report.grossOrderValue)} (বাতিল/ফেরত বাদে)` : <>Gross order value {formatCurrency(report.grossOrderValue)} (excl. cancelled/returned)</>}
          </span>
        </div>

        <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm space-y-1">
          <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
            {isBn ? 'সফল ডেলিভারির হার' : 'Delivery Success Rate'}
          </span>
          <div className="text-2xl font-black text-emerald-600 dark:text-emerald-400">
            {report.fulfillmentRate.toFixed(1)}%
          </div>
          <span className="text-xs text-slate-400">
            {isBn ? `${report.deliveredCount}টি সফলভাবে ডেলিভারি হয়েছে` : `${report.deliveredCount} delivered successfully`}
          </span>
        </div>

        <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm space-y-1">
          <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
            {isBn ? 'কাস্টমারের কাছ থেকে নেওয়া ডেলিভারি চার্জ' : 'Shipping Billed To Customer'}
          </span>
          <div className="text-2xl font-black text-indigo-600 dark:text-indigo-400">
            {formatCurrency(report.shippingBilledToCustomer)}
          </div>
          <span className="text-xs text-slate-400">{isBn ? 'কাস্টমার ডেলিভারি চার্জ দিয়েছেন' : 'Customer paid shipping'}</span>
        </div>

        <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm space-y-1">
          <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
            {isBn ? 'মালিকের ডেলিভারি খরচ' : 'Owner Shipping Expense'}
          </span>
          <div className="text-2xl font-black text-purple-600 dark:text-purple-400">
            {formatCurrency(report.shippingAbsorbedByOwner)}
          </div>
          <span className="text-xs text-slate-400">{isBn ? 'ফ্রি ডেলিভারির অফারে মালিক বহন করেছেন' : 'Absorbed for free delivery promotions'}</span>
        </div>
      </div>

      <p className="text-xs text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800 rounded-xl px-3 py-2">
        {isBn ? `আয়ে শুধু ডেলিভারি ও পেমেন্ট কমপ্লিট অর্ডার ধরা হয়। বাদ দেওয়া হয়েছে: ${report.cancelledCount}টি বাতিল + ${report.returnedCount}টি ফেরত (${formatCurrency(report.excludedValue)}), আর ডেলিভারি হলেও পেমেন্ট বাকি থাকা ${report.unpaidDeliveredCount}টি অর্ডারের ${formatCurrency(report.unpaidDeliveredValue)} এখনো পাওনা আছে।` : <>Revenue counts delivered &amp; paid orders only. Excluded:{' '}{report.cancelledCount} cancelled + {report.returnedCount} returned ({formatCurrency(report.excludedValue)}), and {report.unpaidDeliveredCount} delivered but unpaid order(s) worth {formatCurrency(report.unpaidDeliveredValue)} still receivable.</>}
      </p>

      {/* Detailed Tables Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Courier Success Breakdown */}
        <div className="p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm space-y-4">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Truck className="w-4 h-4 text-indigo-600" />
            <span>{isBn ? 'কুরিয়ার অংশীদারের কার্যকারিতা' : 'Courier Partner Performance'}</span>
          </h3>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-100 dark:border-slate-800 text-slate-400 uppercase">
                <tr>
                  <th className="pb-2">{isBn ? 'কুরিয়ার' : 'Courier'}</th>
                  <th className="pb-2 text-center">{isBn ? 'অর্ডার' : 'Orders'}</th>
                  <th className="pb-2 text-center">{isBn ? 'ডেলিভারি হয়েছে' : 'Delivered'}</th>
                  <th className="pb-2 text-right">{isBn ? 'অ্যামাউন্ট' : 'Volume'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-medium">
                {(Object.entries(report.courierMap) as [string, { totalOrders: number; delivered: number; revenue: number }][]).map(([courier, data]) => {
                  const rate = data.totalOrders > 0 ? (data.delivered / data.totalOrders) * 100 : 0;
                  return (
                    <tr key={courier}>
                      <td className="py-2.5 font-bold text-slate-800 dark:text-slate-200">
                        {isBn && (courier === 'In-House' || courier === 'In-House Courier') ? 'নিজস্ব কুরিয়ার' : courier}
                      </td>
                      <td className="py-2.5 text-center">{data.totalOrders}</td>
                      <td className="py-2.5 text-center text-emerald-600 dark:text-emerald-400 font-semibold">
                        {data.delivered} ({rate.toFixed(0)}%)
                      </td>
                      <td className="py-2.5 text-right font-bold">
                        {formatCurrency(data.revenue)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        {/* Top Online Products */}
        <div className="p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm space-y-4">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Package className="w-4 h-4 text-emerald-600" />
            <span>{isBn ? 'অনলাইনে সবচেয়ে বেশি বিক্রিত প্রোডাক্ট' : 'Top Selling Products Online'}</span>
          </h3>

          {report.topProducts.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-400">
              {isBn ? 'এই সময়ে কোনো প্রোডাক্ট বিক্রি হয়নি।' : 'No product sales in this timeframe.'}
            </div>
          ) : (
            <div className="space-y-3">
              {report.topProducts.map((p, idx) => (
                <div
                  key={idx}
                  className="flex items-center justify-between p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-100 dark:border-slate-800 text-xs"
                >
                  <div className="flex items-center gap-2.5">
                    <span className="w-5 h-5 rounded-full bg-indigo-100 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 font-bold flex items-center justify-center text-[11px]">
                      {idx + 1}
                    </span>
                    <span className="font-bold text-slate-800 dark:text-slate-200">
                      {p.name}
                    </span>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="text-slate-500 font-semibold">
                      {isBn ? `${p.quantity}টি বিক্রি হয়েছে` : `${p.quantity} sold`}
                    </span>
                    <span className="font-bold text-indigo-600 dark:text-indigo-400">
                      {formatCurrency(p.revenue)}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
