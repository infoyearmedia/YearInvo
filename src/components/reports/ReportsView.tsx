import React, { useState } from 'react';
import { useApp } from '../../context/AppContext';
import { getDisplayBrandName } from '../../utils/brand';
import {
  FileSpreadsheet,
  Download,
  Calendar,
  TrendingUp,
  TrendingDown,
  AlertTriangle,
  CheckCircle2,
  DollarSign,
  ShoppingCart,
  Receipt,
  CreditCard,
  Building2,
  Truck,
  Boxes,
  Wallet,
  ArrowRight,
  Info,
  Scale,
} from 'lucide-react';

export const ReportsView: React.FC = () => {
  const {
    metrics,
    sales,
    onlineOrders,
    expenses,
    purchases,
    dueCollections,
    adjustments,
    products,
    settings,
    language,
    formatCurrency,
    storeBaseCurrency,
  } = useApp();
  const isBn = language === 'bn';
  const periodLabel = (p: string) =>
    isBn
      ? ({ daily: 'আজ', weekly: '৭ দিন', monthly: 'চলতি মাস', yearly: 'চলতি বছর', all: 'সব সময়' } as Record<string, string>)[p] || p
      : p.toUpperCase();
  // Stored expense categories / payment methods are English values;
  // map the known ones for display without changing the data.
  const categoryLabel = (cat?: string) =>
    isBn
      ? ({ Salary: 'বেতন', Rent: 'ভাড়া', Utilities: 'ইউটিলিটি', Electricity: 'বিদ্যুৎ', Transport: 'পরিবহন', Marketing: 'বিপণন', Other: 'অন্যান্য', Purchase: 'Purchase', Courier: 'কুরিয়ার', Delivery: 'ডেলিভারি', Maintenance: 'মেইনটেন্যান্স', Food: 'খাবার', Internet: 'ইন্টারনেট', Mobile: 'মোবাইল', Tax: 'কর', Commission: 'কমিশন', Bonus: 'বোনাস', Advance: 'অগ্রিম' } as Record<string, string>)[cat || ''] || cat || 'অন্যান্য'
      : cat || 'Other';
  const methodLabel = (m?: string) =>
    isBn
      ? ({ Cash: 'নগদ', 'Bank Transfer': 'ব্যাংক ট্রান্সফার', Card: 'কার্ড', bKash: 'bKash', Nagad: 'Nagad', Rocket: 'Rocket' } as Record<string, string>)[m || ''] || m || ''
      : m || '';

  const [period, setPeriod] = useState<'daily' | 'weekly' | 'monthly' | 'yearly' | 'all'>('monthly');
  const [activeTab, setActiveTab] = useState<'statement' | 'sales_breakdown' | 'expense_breakdown'>('statement');

  // Calendar date (YYYY-MM-DD) of a record in the STORE timezone.
  // Sale dates are UTC ISO datetimes; slicing them directly shifts
  // late-evening/early-morning Dhaka sales into the wrong day.
  // Date-only strings are already calendar dates and pass through.
  const storeTimeZone = settings.timeZone || undefined;
  const dateKey = (value?: string | null): string => {
    if (!value) return '';
    if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
    const d = new Date(value);
    if (isNaN(d.getTime())) return value.split('T')[0];
    try {
      return new Intl.DateTimeFormat('en-CA', {
        timeZone: storeTimeZone,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }).format(d);
    } catch (e) {
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    }
  };
  const todayStr = dateKey(new Date().toISOString());
  const weekStart = (() => {
    const d = new Date(`${todayStr}T00:00:00`);
    d.setDate(d.getDate() - 6);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  })();

  // Bounded periods never include future-dated records.
  const inPeriod = (value?: string | null): boolean => {
    if (period === 'all') return true;
    const key = dateKey(value);
    if (!key || key > todayStr) return false;
    if (period === 'daily') return key === todayStr;
    if (period === 'weekly') return key >= weekStart && key <= todayStr;
    if (period === 'monthly') return key.startsWith(todayStr.substring(0, 7));
    if (period === 'yearly') return key.startsWith(todayStr.substring(0, 4));
    return true;
  };

  const isVoidOrReturned = (s: any): boolean =>
    ['void', 'voided', 'returned', 'cancelled', 'canceled', 'refunded'].includes(
      String(s?.status || '').toLowerCase()
    ) || (Number(s?.returnedAmount) || 0) > 0;

  const periodSalesAll = sales.filter((s) => inPeriod(s.date));
  const returnedSales = periodSalesAll.filter(isVoidOrReturned);
  const filteredSales = periodSalesAll.filter((s) => !isVoidOrReturned(s));
  const filteredExpenses = expenses.filter((e) => inPeriod(e.date));
  const filteredPurchases = (purchases || []).filter((pur) => inPeriod(pur.date));
  const filteredDueCollections = (dueCollections || []).filter((d) => inPeriod(d.date));
  const filteredAdjustments = (adjustments || []).filter((a) => inPeriod(a.date));
  const futureDatedCount =
    period === 'all'
      ? 0
      : sales.filter((s) => dateKey(s.date) > todayStr).length +
        expenses.filter((e) => dateKey(e.date) > todayStr).length;

  // 1. Revenue (audit Medium 8): POS sales EXCLUDING tax (tax collected
  // is money held for the government, not income) PLUS online orders.
  // Cancelled/returned online orders earn nothing and are excluded.
  const totalSubtotal = filteredSales.reduce((acc, s) => acc + (Number(s.subtotal) || 0), 0);
  const totalDiscounts = filteredSales.reduce((acc, s) => acc + (Number(s.discount) || 0), 0);
  const totalTax = filteredSales.reduce((acc, s) => acc + (Number(s.tax) || 0), 0);
  const posRevenueExTax = filteredSales.reduce(
    (acc, s) => acc + (Number(s.total) || 0) - (Number(s.tax) || 0),
    0
  );
  const totalReturns = returnedSales.reduce(
    (acc, s) => acc + (Number((s as any).returnedAmount) || Number(s.total) || 0),
    0
  );

  const filteredOnlineOrders = (onlineOrders || []).filter(
    (o) =>
      inPeriod(o.createdAt) && o.status !== 'Cancelled' && o.status !== 'Returned'
  );
  // Goods revenue after discount; any discount beyond the goods
  // subtotal eats into the delivery charge collected instead.
  const onlineGoodsRevenue = filteredOnlineOrders.reduce(
    (acc, o) => acc + Math.max(0, (Number(o.subtotal) || 0) - (Number(o.discount) || 0)),
    0
  );
  const onlineDeliveryCollected = filteredOnlineOrders.reduce((acc, o) => {
    if (o.deliveryPayer !== 'Customer') return acc;
    const discountBeyondGoods = Math.max(
      0,
      (Number(o.discount) || 0) - (Number(o.subtotal) || 0)
    );
    return acc + Math.max(0, (Number(o.deliveryCharge) || 0) - discountBeyondGoods);
  }, 0);
  const onlineCourierCost = filteredOnlineOrders.reduce(
    (acc, o) => acc + Math.max(0, Number(o.courierCost ?? o.deliveryCharge) || 0),
    0
  );
  const totalSales = posRevenueExTax + onlineGoodsRevenue + onlineDeliveryCollected;

  // 2. Cost of Goods Sold (POS + online items, at buying price)
  const costOfGoodsSold =
    filteredSales.reduce(
      (acc, s) =>
        acc +
        s.items.reduce(
          (sum, item) => sum + (Number(item.buyingPrice) || 0) * (Number(item.quantity) || 1),
          0
        ),
      0
    ) +
    filteredOnlineOrders.reduce(
      (acc, o) =>
        acc +
        (o.items || []).reduce(
          (sum, item) => sum + (Number(item.buyingPrice) || 0) * (Number(item.quantity) || 1),
          0
        ),
      0
    );

  // 3. Gross Profit = Total Sales - Cost of Goods Sold
  const grossProfit = totalSales - costOfGoodsSold;
  const grossMarginPercent = totalSales > 0 ? ((grossProfit / totalSales) * 100).toFixed(1) : '0';

  // 4. Total Operating Expenses (incl. courier cost paid on online
  // orders — the delivery charge collected from customers is in
  // revenue above, so its cost must be counted here).
  const totalExpenses =
    filteredExpenses.reduce((acc, e) => acc + (Number(e.amount) || 0), 0) + onlineCourierCost;

  // 5. Net Profit & Net Loss
  const netResult = grossProfit - totalExpenses;
  const isLoss = netResult < 0;
  const isProfit = netResult > 0;

  const netProfit = isProfit ? netResult : 0;
  const netLoss = isLoss ? totalExpenses - grossProfit : 0;

  // Signed: negative in a loss period, never shown as a positive margin.
  const netMarginPercent =
    totalSales > 0 ? ((netResult / totalSales) * 100).toFixed(1) : '0';
  // All-time sales minus expenses is NOT a cash balance (it includes
  // unpaid due sales and ignores purchases/capital), and context's
  // totalBalance clamps it at 0 — compute it honestly here.
  const allTimeSalesMinusExpenses =
    sales
      .filter((s) => !isVoidOrReturned(s))
      .reduce((acc, s) => acc + (Number(s.total) || 0), 0) -
    expenses.reduce((acc, e) => acc + (Number(e.amount) || 0), 0);

  const periodNewDue = filteredSales.reduce((acc, s) => acc + (Number(s.dueAmount) || 0), 0);

  // Cash-flow sections (NOT part of P&L above — revenue/COGS are already
  // recognised at sale time, so counting collections or purchase payments
  // again would double-count).
  const customerDueCollected = filteredDueCollections
    .filter((d) => d.type === 'customer')
    .reduce((acc, d) => acc + (Number(d.amountPaid) || 0), 0);
  const supplierDuePaid = filteredDueCollections
    .filter((d) => d.type === 'supplier')
    .reduce((acc, d) => acc + (Number(d.amountPaid) || 0), 0);
  const purchaseTotal = filteredPurchases.reduce((acc, pur) => acc + (Number(pur.totalAmount) || 0), 0);
  const purchasePaidAtPurchase = filteredPurchases.reduce((acc, pur) => acc + (Number(pur.paidAmount) || 0), 0);
  const purchaseDueCreated = filteredPurchases.reduce((acc, pur) => acc + (Number(pur.dueAmount) || 0), 0);

  // Inventory adjustments valued at current buying price (estimate).
  const buyingPriceById = new Map<string, number>(
    (products || []).map((prod): [string, number] => [prod.id, Number(prod.buyingPrice) || 0])
  );
  const adjustmentNetQty = filteredAdjustments.reduce((acc, a) => acc + (Number(a.quantity) || 0), 0);
  const adjustmentValue = filteredAdjustments.reduce(
    (acc, a) => acc + (Number(a.quantity) || 0) * (buyingPriceById.get(a.productId) || 0),
    0
  );

  // Group expenses by category for itemized breakdown
  const expensesByCategory = filteredExpenses.reduce<Record<string, number>>((acc, exp) => {
    const cat = exp.category || 'Other';
    acc[cat] = (acc[cat] || 0) + Number(exp.amount || 0);
    return acc;
  }, {});

  const formatVal = (val: unknown) => formatCurrency(val as number);

  const handleDownloadCSV = () => {
    // Raw numbers only (no currency symbols / % signs) so spreadsheet
    // formulas work; the currency is stated once as its own row.
    const raw = (v: number | undefined | null) => (Number(v) || 0).toFixed(2);
    const L = (bn: string, en: string) => (isBn ? bn : en);
    const reportData: string[][] = [
       [L('প্রফিট-লস ও আর্থিক হিসাব', 'PROFIT & LOSS FINANCIAL STATEMENT'), ''],
      [L('স্টোর / ব্র্যান্ড', 'Store / Brand'), getDisplayBrandName(settings.brandName)],
      [L('সময়কাল', 'Period'), periodLabel(period)],
      [L('রিপোর্টের তারিখ', 'Report Date'), todayStr],
      [L('মুদ্রা (সব অ্যামাউন্ট এই মুদ্রায় খাঁটি সংখ্যা)', 'Currency (all amounts are raw numbers in this currency)'), storeBaseCurrency || settings.baseCurrency || settings.currency || ''],
      ['', ''],
      [L('--- মূল প্রফিট-লসর নির্দেশক ---', '--- CORE PROFIT & LOSS METRICS ---'), ''],
      [L('POS বিক্রির উপমোট (ছাড়/করের আগে)', 'POS Sales Subtotal (before discount/tax)'), raw(totalSubtotal)],
      [L('বাদ: POSে দেওয়া ছাড়', 'Less: POS Discounts Given'), raw(totalDiscounts)],
      [L('আদায়কৃত কর (আয় নয় — পরিশোধযোগ্য, আয় হিসেবে ধরা হয়নি)', 'Tax Collected (excluded from income - payable, not revenue)'), raw(totalTax)],
      [L(`অনলাইন অর্ডারের আয় - ছাড়ের পর প্রোডাক্ট (${filteredOnlineOrders.length}টি অর্ডার)`, `Online Orders Revenue - goods after discount (${filteredOnlineOrders.length} orders)`), raw(onlineGoodsRevenue)],
      [L('অনলাইন কাস্টমার থেকে নেওয়া ডেলিভারি ভাড়া', 'Delivery Charges Collected From Online Customers'), raw(onlineDeliveryCollected)],
      [L('১. মোট বিক্রি (ছাড়ের পর, কর বাদে, অনলাইন অর্ডারসহ)', '1. Total Sales (after discount, excl. tax, incl. online orders)'), raw(totalSales)],
      [L('ফেরত / বাতিল বিক্রি আয় থেকে বাদ', 'Returns / Voided Sales Excluded From Revenue'), raw(totalReturns)],
      [L('২. বিক্রিত প্রোডাক্টের কেনা দাম', '2. Cost of Goods Sold (COGS)'), raw(costOfGoodsSold)],
      [L('৩. মোট লাভ (বিক্রি - বিক্রিত প্রোডাক্টের কেনা দাম)', '3. Gross Profit (Sales - COGS)'), raw(grossProfit)],
      [L('মোট লাভের হার (%)', 'Gross Profit Margin (%)'), grossMarginPercent],
      [L('অনলাইন কুরিয়ার খরচ (নিচের পরিচালন খরচে ধরা হয়েছে)', 'Online Courier Cost (included in operating expenses below)'), raw(onlineCourierCost)],
      [L('৪. মোট পরিচালন খরচ (অনলাইন কুরিয়ার খরচসহ)', '4. Total Operating Expenses (incl. online courier cost)'), raw(totalExpenses)],
      ['', ''],
      [L('--- নিট আর্থিক ফলাফল ---', '--- NET FINANCIAL OUTCOME ---'), ''],
      [L('অবস্থা', 'Status'), isLoss ? L('নিট ক্ষতি', 'NET LOSS') : isProfit ? L('নিট লাভ', 'NET PROFIT') : L('সমতা', 'BREAK-EVEN')],
      [L('৫. নিট লাভ', '5. Net Profit'), raw(netProfit)],
      [L('৬. নিট ক্ষতি (মোট ক্ষতি)', '6. Net Loss (Total Loss)'), raw(netLoss)],
      [L('নিট লাভের হার (%)', 'Net Margin (%)'), netMarginPercent],
      ['', ''],
      [L('--- নগদ প্রবাহ (উপরের প্রফিট-লসতে নয়) ---', '--- CASH FLOW (NOT IN P&L ABOVE) ---'), ''],
      [L('এই সময়ে নতুন কাস্টমার বাকি', 'New Customer Due Created in Period'), raw(periodNewDue)],
      [L('এই সময়ে কাস্টমার বাকি আদায়', 'Customer Due Collected in Period'), raw(customerDueCollected)],
      [L('এই সময়ে সাপ্লায়ার বাকি পরিশোধ', 'Supplier Due Paid in Period'), raw(supplierDuePaid)],
      [L('এই সময়ে পারচেজ (মোট)', 'Purchases in Period (total)'), raw(purchaseTotal)],
      [L('পারচেজের সময় সাপ্লায়ারকে পরিশোধ', 'Paid to Suppliers at Purchase'), raw(purchasePaidAtPurchase)],
      [L('এই সময়ে নতুন সাপ্লায়ার বাকি', 'New Supplier Due Created in Period'), raw(purchaseDueCreated)],
      ['', ''],
      [L('--- স্টক সমন্বয় (উপরের প্রফিট-লসতে নয়) ---', '--- INVENTORY ADJUSTMENTS (NOT IN P&L ABOVE) ---'), ''],
      [L('এই সময়ে সমন্বয়ের রেকর্ড', 'Adjustment Records in Period'), String(filteredAdjustments.length)],
      [L('নিট অ্যামাউন্ট পরিবর্তন', 'Net Quantity Adjusted'), String(adjustmentNetQty)],
      [L('কেনা দামে আনুমানিক দাম', 'Estimated Value at Buying Price'), raw(adjustmentValue)],
      ['', ''],
      [L('--- মোট জমা বাকি ও স্টক ---', '--- CUMULATIVE BALANCE & INVENTORY ---'), ''],
      [L('মোট কাস্টমার বাকি পাওনা (সর্বমোট)', 'Total Customer Due Receivable (Cumulative)'), raw(metrics?.totalDueCustomers)],
      [L('মোট সাপ্লায়ার বাকি দেনা (সর্বমোট)', 'Total Supplier Due Payable (Cumulative)'), raw(metrics?.totalDueSuppliers)],
      [L('স্টকের কেনা দামের দাম', 'Inventory Cost Valuation'), raw(metrics?.totalInventoryCostValue)],
      [L('স্টকের সম্ভাব্য খুচরা দাম', 'Inventory Retail Potential Value'), raw(metrics?.totalInventorySellingValue)],
      [L('সর্বমোট বিক্রি বিয়োগ খরচ (নগদ ব্যালেন্স নয়)', 'All-Time Sales Minus Expenses (not a cash balance)'), raw(allTimeSalesMinusExpenses)],
    ];

    // Quote every cell, double embedded quotes, and neutralise
    // spreadsheet formula injection (=, +, -, @ at cell start).
    const csvCell = (v: unknown): string => {
      if (typeof v === 'number') return String(v);
      const text = String(v ?? '');
      const safe = /^[=+\-@\t\r]/.test(text) && !/^-?\d+(\.\d+)?$/.test(text) ? `'${text}` : text;
      return `"${safe.replace(/"/g, '""')}"`;
    };
    const csvContent = reportData
      .map((row) => row.map(csvCell).join(','))
      .join('\r\n');
    const blob = new Blob(['\uFEFF' + csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `profit_loss_report_${period}_${todayStr}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      {/* Header & Period Selector */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-800 dark:text-slate-100 flex items-center gap-2">
            <FileSpreadsheet className="w-6 h-6 text-blue-600 dark:text-blue-400" />
            {isBn ? 'প্রফিট-লস ও আর্থিক হিসাব' : 'Profit & Loss Statement'}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {isBn
              ? 'বিক্রি, বিক্রিত প্রোডাক্টের কেনা দাম, মোট লাভ, খরচ এবং নিট লাভ বা নিট ক্ষতির হিসাব।'
              : 'Accurate financial statement tracking Total Sales, Cost of Goods Sold, Gross Profit, Total Expenses, Net Profit, and Net Loss.'}
          </p>
        </div>

        {/* Period Selector Tabs */}
        <div className="flex items-center gap-1.5 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl">
          {(['daily', 'weekly', 'monthly', 'yearly', 'all'] as const).map((p) => {
            const labels: Record<typeof p, { en: string; bn: string }> = {
              daily: { en: 'Daily', bn: 'আজ' },
              weekly: { en: '7 Days', bn: '৭ দিন' },
              monthly: { en: 'Monthly', bn: 'চলতি মাস' },
              yearly: { en: 'Yearly', bn: 'চলতি বছর' },
              all: { en: 'All-Time', bn: 'সব সময়' },
            };
            return (
              <button
                key={p}
                onClick={() => setPeriod(p)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold uppercase transition-all ${
                  period === p
                    ? 'bg-white dark:bg-slate-900 text-blue-600 dark:text-blue-400 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {isBn ? labels[p].bn : labels[p].en}
              </button>
            );
          })}
        </div>
      </div>

      {/* Main Container Card */}
      <div className="p-5 sm:p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-xs space-y-6">
        {/* Title Bar & Export */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 border-b border-slate-100 dark:border-slate-800 gap-3">
          <div>
            <h3 className="font-black text-lg text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <span>{getDisplayBrandName(settings.brandName)}</span>
              <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 uppercase tracking-wider">
                {periodLabel(period)}
              </span>
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {isBn ? 'রিপোর্ট তৈরির তারিখ:' : 'Statement generated on'}{' '}
              {new Date().toLocaleDateString(isBn ? 'bn-BD' : 'en-US', {
                year: 'numeric',
                month: 'short',
                day: 'numeric',
              })}
            </p>
          </div>

          <button
            onClick={handleDownloadCSV}
            className="flex items-center gap-2 px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs rounded-xl shadow-xs transition-all self-start sm:self-auto cursor-pointer"
          >
            <Download className="w-4 h-4" />
            <span>{isBn ? 'সিএসভি রিপোর্ট নামান' : 'Export CSV'}</span>
          </button>
        </div>

        {futureDatedCount > 0 && (
          <p className="text-xs text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 rounded-xl px-3 py-2">
            {isBn
              ? `${futureDatedCount}টি ভবিষ্যৎ তারিখের রেকর্ড এই সময়ের হিসাব থেকে বাদ দেওয়া হয়েছে।`
              : `${futureDatedCount} future-dated record(s) are excluded from this period.`}
          </p>
        )}

        {/* ========================================================================= */}
        {/* 1. DYNAMIC OUTCOME ALERT BANNER (High Visibility Net Profit vs Total Loss) */}
        {/* ========================================================================= */}
        {isLoss ? (
          <div className="p-4 sm:p-5 rounded-2xl bg-rose-500/10 border border-rose-500/30 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start sm:items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-rose-500/20 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <span className="inline-block w-2.5 h-2.5 rounded-full bg-rose-600 animate-pulse" />
                  <h4 className="text-sm font-black text-rose-700 dark:text-rose-400 uppercase tracking-wider">
                    {isBn ? 'নিট ক্ষতি' : 'Net Loss Status'}
                  </h4>
                </div>
                <p className="text-xs text-rose-600/90 dark:text-rose-400/90 mt-0.5">
                  {isBn
                    ? `মোট খরচ (${formatVal(totalExpenses)}) মোট লাভের (${formatVal(grossProfit)}) চেয়ে বেশি হওয়ায় এই সময়ে ক্ষতি হয়েছে।`
                    : `Total Expenses exceed Gross Profit by ${formatVal(netLoss)} in this period.`}
                </p>
              </div>
            </div>

            <div className="text-left sm:text-right shrink-0 bg-white/70 dark:bg-slate-900/80 px-4 py-2.5 rounded-xl border border-rose-500/20">
              <span className="text-[11px] font-bold text-rose-700 dark:text-rose-400 uppercase tracking-wider block">
                🔴 {isBn ? 'মোট ক্ষতি' : 'Total Loss'}
              </span>
              <span className="text-2xl sm:text-3xl font-black text-rose-600 dark:text-rose-400">
                {formatVal(netLoss)}
              </span>
            </div>
          </div>
        ) : isProfit ? (
          <div className="p-4 sm:p-5 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start sm:items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                <TrendingUp className="w-5 h-5" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <span className="inline-block w-2.5 h-2.5 rounded-full bg-emerald-600" />
                  <h4 className="text-sm font-black text-emerald-700 dark:text-emerald-400 uppercase tracking-wider">
                    {isBn ? 'নিট লাভ' : 'Profitable Business Period'}
                  </h4>
                </div>
                <p className="text-xs text-emerald-700/90 dark:text-emerald-400/90 mt-0.5">
                  {isBn
                    ? `মোট লাভ (${formatVal(grossProfit)}) থেকে সব খরচ বাদ দেওয়ার পর নিট লাভ অর্জিত হয়েছে।`
                    : `Gross Profit covers all operating expenses with a positive net profit margin of ${netMarginPercent}%.`}
                </p>
              </div>
            </div>

            <div className="text-left sm:text-right shrink-0 bg-white/70 dark:bg-slate-900/80 px-4 py-2.5 rounded-xl border border-emerald-500/20">
              <span className="text-[11px] font-bold text-emerald-700 dark:text-emerald-400 uppercase tracking-wider block">
                🟢 {isBn ? 'নিট লাভ' : 'Net Profit'}
              </span>
              <span className="text-2xl sm:text-3xl font-black text-emerald-600 dark:text-emerald-400">
                {formatVal(netProfit)}
              </span>
            </div>
          </div>
        ) : (
          <div className="p-4 sm:p-5 rounded-2xl bg-slate-100 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <Scale className="w-5 h-5 text-slate-500" />
              <div>
                <h4 className="text-sm font-bold text-slate-700 dark:text-slate-300">
                  {isBn ? 'সমতার অবস্থা' : 'Break-Even Status'}
                </h4>
                <p className="text-xs text-slate-500">
                  {isBn ? 'মোট লাভ ও মোট খরচের অ্যামাউন্ট সমান।' : 'Gross profit equals operating expenses exactly.'}
                </p>
              </div>
            </div>
            <span className="text-xl font-bold text-slate-700 dark:text-slate-300">{formatCurrency(0)}</span>
          </div>
        )}

        {/* ========================================================================= */}
        {/* 2. CORE PROFIT & LOSS METRICS GRID (Required 6 Essential Financial Items) */}
        {/* ========================================================================= */}
        <div>
          <div className="flex items-center justify-between mb-3">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400">
              {isBn ? 'মূল আর্থিক নির্দেশকসমূহ' : 'Financial Breakdown Overview'}
            </h4>
            <span className="text-[11px] text-slate-400">
              {isBn ? 'সূত্র: নিট লাভ = মোট লাভ - খরচ' : 'Net Profit = Gross Profit - Expenses'}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-3">
            {/* 1. Total Sales */}
            <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-800">
              <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase block">
                1. {isBn ? 'মোট বিক্রি' : 'Total Sales'}
              </span>
              <span className="text-lg sm:text-xl font-black text-blue-600 dark:text-blue-400 mt-1 block">
                {formatVal(totalSales)}
              </span>
              <span className="text-[11px] text-slate-400 dark:text-slate-500 block mt-0.5">
                {filteredSales.length} {isBn ? 'টি ইনভয়েস' : 'invoices'} + {filteredOnlineOrders.length}{' '}
                {isBn ? 'টি অনলাইন অর্ডার (কর বাদে)' : 'online orders (excl. tax)'}
              </span>
            </div>

            {/* 2. Cost of Goods Sold (COGS) */}
            <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-800">
              <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase block">
                2. {isBn ? 'বিক্রিত প্রোডাক্টের কেনা দাম' : 'Cost of Goods Sold'}
              </span>
              <span className="text-lg sm:text-xl font-black text-slate-700 dark:text-slate-300 mt-1 block">
                {formatVal(costOfGoodsSold)}
              </span>
              <span className="text-[11px] text-slate-400 dark:text-slate-500 block mt-0.5">
                {isBn ? 'প্রোডাক্টের মোট কেনা দাম' : 'Item buying cost'}
              </span>
            </div>

            {/* 3. Gross Profit */}
            <div className="p-3.5 rounded-xl bg-indigo-50/50 dark:bg-indigo-950/30 border border-indigo-100 dark:border-indigo-900/40">
              <span className="text-[11px] font-bold text-indigo-700 dark:text-indigo-400 uppercase block">
                3. {isBn ? 'মোট লাভ' : 'Gross Profit'}
              </span>
              <span className="text-lg sm:text-xl font-black text-indigo-600 dark:text-indigo-400 mt-1 block">
                {formatVal(grossProfit)}
              </span>
              <span className="text-[11px] text-indigo-600/70 dark:text-indigo-400/70 block mt-0.5 font-medium">
                {grossMarginPercent}% {isBn ? 'মার্জিন' : 'margin'}
              </span>
            </div>

            {/* 4. Total Expenses */}
            <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-800">
              <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase block">
                4. {isBn ? 'মোট খরচ' : 'Total Expenses'}
              </span>
              <span className="text-lg sm:text-xl font-black text-amber-600 dark:text-amber-400 mt-1 block">
                {formatVal(totalExpenses)}
              </span>
              <span className="text-[11px] text-slate-400 dark:text-slate-500 block mt-0.5">
                {filteredExpenses.length} {isBn ? 'টি নথি' : 'expense entries'}
              </span>
            </div>

            {/* 5. Net Profit */}
            <div
              className={`p-3.5 rounded-xl border transition-all ${
                isProfit
                  ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800'
                  : 'bg-slate-50 dark:bg-slate-800/30 border-slate-200 dark:border-slate-800 opacity-60'
              }`}
            >
              <span className="text-[11px] font-bold text-emerald-700 dark:text-emerald-400 uppercase block">
                5. {isBn ? 'নিট লাভ' : 'Net Profit'}
              </span>
              <span className="text-lg sm:text-xl font-black text-emerald-600 dark:text-emerald-400 mt-1 block">
                {formatVal(netProfit)}
              </span>
              <span className="text-[11px] text-emerald-700/80 dark:text-emerald-400/80 block mt-0.5">
                {isProfit ? `${netMarginPercent}% ${isBn ? 'লাভ' : 'margin'}` : isBn ? 'লাভ হয়নি' : 'No profit'}
              </span>
            </div>

            {/* 6. Net Loss (Total Loss) */}
            <div
              className={`p-3.5 rounded-xl border transition-all ${
                isLoss
                  ? 'bg-rose-50 dark:bg-rose-950/40 border-rose-300 dark:border-rose-800'
                  : 'bg-slate-50 dark:bg-slate-800/30 border-slate-200 dark:border-slate-800 opacity-60'
              }`}
            >
              <span className="text-[11px] font-bold text-rose-700 dark:text-rose-400 uppercase block">
                6. {isBn ? 'নিট ক্ষতি' : 'Net Loss'}
              </span>
              <span className="text-lg sm:text-xl font-black text-rose-600 dark:text-rose-400 mt-1 block">
                {formatVal(netLoss)}
              </span>
              <span className="text-[11px] text-rose-700/80 dark:text-rose-400/80 block mt-0.5">
                {isLoss ? (isBn ? '🔴 ক্ষতি হয়েছে' : '🔴 Net loss incurred') : isBn ? 'ক্ষতি হয়নি' : 'No loss'}
              </span>
            </div>
          </div>
        </div>

        {/* Secondary Cumulative Financial Indicators */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 pt-2">
          <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-100 dark:border-slate-800">
            <span className="text-[11px] font-semibold text-slate-500 uppercase block">
              {isBn ? 'নতুন বাকি (এই সময়ে)' : 'Period New Due Created'}
            </span>
            <span className="text-sm sm:text-base font-bold text-amber-600 dark:text-amber-400 mt-0.5 block">
              {formatVal(periodNewDue)}
            </span>
          </div>

          <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-100 dark:border-slate-800">
            <span className="text-[11px] font-semibold text-slate-500 uppercase block">
              {isBn ? 'কাস্টমার বাকি (পাওনা)' : 'Total Customer Receivable'}
            </span>
            <span className="text-sm sm:text-base font-bold text-rose-600 dark:text-rose-400 mt-0.5 block">
              {formatVal(metrics?.totalDueCustomers)}
            </span>
          </div>

          <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-100 dark:border-slate-800">
            <span className="text-[11px] font-semibold text-slate-500 uppercase block">
              {isBn ? 'সাপ্লায়ার বাকি (দেনা)' : 'Supplier Payable Due'}
            </span>
            <span className="text-sm sm:text-base font-bold text-orange-600 dark:text-orange-400 mt-0.5 block">
              {formatVal(metrics?.totalDueSuppliers)}
            </span>
          </div>

          <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-100 dark:border-slate-800">
            <span className="text-[11px] font-semibold text-slate-500 uppercase block">
              {isBn ? 'স্টকের কেনা দাম' : 'Inventory Cost Value'}
            </span>
            <span className="text-sm sm:text-base font-bold text-slate-700 dark:text-slate-300 mt-0.5 block">
              {formatVal(metrics?.totalInventoryCostValue)}
            </span>
          </div>

          <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-100 dark:border-slate-800 col-span-2 sm:col-span-1">
            <span className="text-[11px] font-semibold text-slate-500 uppercase block">
              {isBn ? 'সর্বমোট বিক্রি − খরচ (নগদ ব্যালেন্স নয়)' : 'All-Time Sales − Expenses (not cash)'}
            </span>
            <span className="text-sm sm:text-base font-bold text-indigo-600 dark:text-indigo-400 mt-0.5 block">
              {formatVal(allTimeSalesMinusExpenses)}
            </span>
          </div>
        </div>

        {/* Cash flow & inventory adjustments — shown for clarity, NOT added
            into the P&L above (revenue/COGS already recognised at sale). */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-100 dark:border-slate-800 space-y-2">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400">
              {isBn ? 'বাকি ও পারচেজের পরিশোধ (নগদ প্রবাহ)' : 'Due Collections & Purchase Payments (Cash Flow)'}
            </h4>
            {[
              [isBn ? 'কাস্টমার বাকি আদায়' : 'Customer Due Collected', customerDueCollected],
              [isBn ? 'সাপ্লায়ার বাকি পরিশোধ' : 'Supplier Due Paid', supplierDuePaid],
              [isBn ? 'মোট পারচেজ' : 'Purchases (Total)', purchaseTotal],
              [isBn ? 'পারচেজের সময় পরিশোধ' : 'Paid to Suppliers at Purchase', purchasePaidAtPurchase],
              [isBn ? 'নতুন সাপ্লায়ার বাকি' : 'New Supplier Due Created', purchaseDueCreated],
            ].map(([label, value]) => (
              <div key={label as string} className="flex justify-between text-xs text-slate-600 dark:text-slate-300">
                <span>{label}</span>
                <span className="font-bold text-slate-800 dark:text-slate-100">{formatVal(value as number)}</span>
              </div>
            ))}
            <p className="text-[11px] text-slate-400">
              {isBn
                ? 'এগুলো উপরের প্রফিট-লসতে যোগ করা হয়নি — বিক্রির সময়ই আয় ও বিক্রিত প্রোডাক্টের কেনা দাম ধরা হয়েছে, আবার যোগ করলে দ্বিগুণ হিসাব হবে।'
                : 'Not added into profit above — revenue and COGS are already recognised at sale time; adding collections/purchase payments again would double-count.'}
            </p>
          </div>

          <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-100 dark:border-slate-800 space-y-2">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400">
              {isBn ? 'ইনভেন্টরি অ্যাডজাস্টমেন্ট' : 'Inventory Adjustments'}
            </h4>
            <div className="flex justify-between text-xs text-slate-600 dark:text-slate-300">
              <span>{isBn ? 'অ্যাডজাস্টমেন্ট রেকর্ড' : 'Adjustment Records'}</span>
              <span className="font-bold text-slate-800 dark:text-slate-100">{filteredAdjustments.length}</span>
            </div>
            <div className="flex justify-between text-xs text-slate-600 dark:text-slate-300">
              <span>{isBn ? 'নিট অ্যামাউন্ট পরিবর্তন' : 'Net Quantity Adjusted'}</span>
              <span className="font-bold text-slate-800 dark:text-slate-100">{adjustmentNetQty}</span>
            </div>
            <div className="flex justify-between text-xs text-slate-600 dark:text-slate-300">
              <span>{isBn ? 'আনুমানিক দাম (কেনা দামে)' : 'Estimated Value at Buying Price'}</span>
              <span className="font-bold text-slate-800 dark:text-slate-100">{formatVal(adjustmentValue)}</span>
            </div>
            <p className="text-[11px] text-slate-400">
              {isBn
                ? 'ক্ষতি/রাইট-অফসহ অ্যাডজাস্টমেন্ট উপরের নিট লাভে ধরা হয়নি; এখানে আলাদা করে দেখানো হয়েছে।'
                : 'Adjustments (including damage/write-offs) are not included in net profit above; they are shown separately here.'}
            </p>
          </div>
        </div>

        {/* ========================================================================= */}
        {/* 3. DETAILED VIEW TABS (Income Statement Ledger, Sales Log, Expenses Log)  */}
        {/* ========================================================================= */}
        <div className="pt-4 border-t border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-2 border-b border-slate-100 dark:border-slate-800 mb-4 pb-2">
            <button
              onClick={() => setActiveTab('statement')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                activeTab === 'statement'
                  ? 'bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-400'
                  : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
            >
              {isBn ? 'আয় স্টেটমেন্ট খতিয়ান' : 'Income Statement Ledger'}
            </button>
            <button
              onClick={() => setActiveTab('sales_breakdown')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                activeTab === 'sales_breakdown'
                  ? 'bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-400'
                  : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
            >
              {isBn ? 'বিক্রি ও লাভের লিস্ট' : 'Sales & Margins Log'} ({filteredSales.length})
            </button>
            <button
              onClick={() => setActiveTab('expense_breakdown')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                activeTab === 'expense_breakdown'
                  ? 'bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-400'
                  : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
            >
              {isBn ? 'খরচের লিস্ট' : 'Expense Breakdown'} ({filteredExpenses.length})
            </button>
          </div>

          {/* TAB 1: FORMAL INCOME STATEMENT TABLE */}
          {activeTab === 'statement' && (
            <div className="space-y-4">
              <div className="overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800">
                <table className="w-full text-left text-xs sm:text-sm">
                  <thead className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-slate-500 font-bold uppercase text-[11px]">
                    <tr>
                      <th className="p-3 sm:p-4">{isBn ? 'হিসাবের ডিটেইলস' : 'Account Line Item'}</th>
                      <th className="p-3 sm:p-4 text-center">{isBn ? 'অপারেশন' : 'Formula'}</th>
                      <th className="p-3 sm:p-4 text-right">{isBn ? 'অ্যামাউন্ট' : 'Amount'}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                    <tr className="bg-white dark:bg-slate-900">
                      <td className="p-3 sm:p-4 text-slate-600 dark:text-slate-400 pl-6">
                        {isBn ? 'POS বিক্রির উপমোট (ছাড়/করের আগে)' : 'POS Sales Subtotal (before discount/tax)'}
                      </td>
                      <td className="p-3 sm:p-4 text-center text-slate-400 font-mono"></td>
                      <td className="p-3 sm:p-4 text-right font-bold text-slate-600 dark:text-slate-400">
                        {formatVal(totalSubtotal)}
                      </td>
                    </tr>
                    <tr className="bg-white dark:bg-slate-900">
                      <td className="p-3 sm:p-4 text-slate-600 dark:text-slate-400 pl-6">
                        {isBn ? 'বাদ: POSে দেওয়া ছাড়' : 'Less: POS Discounts Given'}
                      </td>
                      <td className="p-3 sm:p-4 text-center text-slate-400 font-mono">(-)</td>
                      <td className="p-3 sm:p-4 text-right font-bold text-slate-600 dark:text-slate-400">
                        {formatVal(totalDiscounts)}
                      </td>
                    </tr>
                    <tr className="bg-white dark:bg-slate-900">
                      <td className="p-3 sm:p-4 text-slate-600 dark:text-slate-400 pl-6">
                        {isBn ? 'আদায়কৃত কর (আয় নয় — সরকারকে দেওয়ার টাকা, হিসাবে ধরা হয়নি)' : 'Tax Collected (not income — payable, excluded)'}
                      </td>
                      <td className="p-3 sm:p-4 text-center text-slate-400 font-mono"></td>
                      <td className="p-3 sm:p-4 text-right font-bold text-slate-600 dark:text-slate-400">
                        {formatVal(totalTax)}
                      </td>
                    </tr>
                    {returnedSales.length > 0 && (
                      <tr className="bg-white dark:bg-slate-900">
                        <td className="p-3 sm:p-4 text-slate-600 dark:text-slate-400 pl-6">
                          {isBn
                            ? `ফেরত/বাতিল বিক্রি (${returnedSales.length}টি) — আয় থেকে বাদ`
                            : `Returns / Voided Sales (${returnedSales.length}) — excluded from revenue`}
                        </td>
                        <td className="p-3 sm:p-4 text-center text-slate-400 font-mono">(-)</td>
                        <td className="p-3 sm:p-4 text-right font-bold text-rose-600 dark:text-rose-400">
                          {formatVal(totalReturns)}
                        </td>
                      </tr>
                    )}
                    {filteredOnlineOrders.length > 0 && (
                      <>
                        <tr className="bg-white dark:bg-slate-900">
                          <td className="p-3 sm:p-4 text-slate-600 dark:text-slate-400 pl-6">
                            {isBn
                              ? `যোগ: অনলাইন অর্ডারের আয় (${filteredOnlineOrders.length}টি অর্ডার, ছাড়ের পর)`
                              : `Plus: Online Orders Revenue (${filteredOnlineOrders.length} orders, after discount)`}
                          </td>
                          <td className="p-3 sm:p-4 text-center text-slate-400 font-mono">(+)</td>
                          <td className="p-3 sm:p-4 text-right font-bold text-slate-600 dark:text-slate-400">
                            {formatVal(onlineGoodsRevenue)}
                          </td>
                        </tr>
                        <tr className="bg-white dark:bg-slate-900">
                          <td className="p-3 sm:p-4 text-slate-600 dark:text-slate-400 pl-6">
                            {isBn ? 'যোগ: অনলাইন কাস্টমার থেকে নেওয়া ডেলিভারি ভাড়া' : 'Plus: Delivery Charges Collected (online)'}
                          </td>
                          <td className="p-3 sm:p-4 text-center text-slate-400 font-mono">(+)</td>
                          <td className="p-3 sm:p-4 text-right font-bold text-slate-600 dark:text-slate-400">
                            {formatVal(onlineDeliveryCollected)}
                          </td>
                        </tr>
                      </>
                    )}
                    {/* Revenue */}
                    <tr className="bg-white dark:bg-slate-900">
                      <td className="p-3 sm:p-4 font-bold text-slate-800 dark:text-slate-200">
                        {isBn ? '১. মোট বিক্রি (ছাড়ের পর, কর বাদে, অনলাইন অর্ডারসহ)' : '1. Total Sales (after discount, excl. tax, incl. online orders)'}
                      </td>
                      <td className="p-3 sm:p-4 text-center text-slate-400 font-mono">(+)</td>
                      <td className="p-3 sm:p-4 text-right font-black text-blue-600 dark:text-blue-400">
                        {formatVal(totalSales)}
                      </td>
                    </tr>

                    {/* COGS */}
                    <tr className="bg-white dark:bg-slate-900">
                      <td className="p-3 sm:p-4 text-slate-600 dark:text-slate-400 pl-6">
                        {isBn ? '২. বিক্রিত প্রোডাক্টের কেনা দাম' : '2. Less: Cost of Goods Sold (COGS)'}
                      </td>
                      <td className="p-3 sm:p-4 text-center text-slate-400 font-mono">(-)</td>
                      <td className="p-3 sm:p-4 text-right font-bold text-slate-600 dark:text-slate-400">
                        {formatVal(costOfGoodsSold)}
                      </td>
                    </tr>

                    {/* Gross Profit Subtotal */}
                    <tr className="bg-indigo-50/40 dark:bg-indigo-950/20 font-bold">
                      <td className="p-3 sm:p-4 text-indigo-900 dark:text-indigo-200">
                        {isBn ? '৩. মোট লাভ' : '3. Gross Profit (Sales - COGS)'}
                      </td>
                      <td className="p-3 sm:p-4 text-center text-indigo-600 font-mono">(=)</td>
                      <td className="p-3 sm:p-4 text-right font-black text-indigo-600 dark:text-indigo-400">
                        {formatVal(grossProfit)}
                      </td>
                    </tr>

                    {/* Operating Expenses */}
                    <tr className="bg-white dark:bg-slate-900">
                      <td className="p-3 sm:p-4 text-slate-600 dark:text-slate-400 pl-6">
                        {isBn ? '৪. মোট অপারেটিং খরচ (অনলাইন কুরিয়ার খরচসহ)' : '4. Less: Operating Expenses (incl. online courier cost)'}
                      </td>
                      <td className="p-3 sm:p-4 text-center text-slate-400 font-mono">(-)</td>
                      <td className="p-3 sm:p-4 text-right font-bold text-amber-600 dark:text-amber-400">
                        {formatVal(totalExpenses)}
                      </td>
                    </tr>

                    {/* Final Net Outcome Row */}
                    <tr
                      className={`${
                        isLoss
                          ? 'bg-rose-500/10 dark:bg-rose-950/40 border-t-2 border-rose-500'
                          : 'bg-emerald-500/10 dark:bg-emerald-950/40 border-t-2 border-emerald-500'
                      }`}
                    >
                      <td className="p-4 font-black text-slate-900 dark:text-white">
                        {isLoss ? (
                          <div className="flex items-center gap-2 text-rose-600 dark:text-rose-400">
                            <span>🔴 {isBn ? 'নিট ক্ষতি' : 'Net Loss (Total Loss)'}</span>
                            <span className="text-xs font-normal">
                              ({isBn ? 'মোট খরচ মোট লাভের চেয়ে বেশি' : 'Expenses exceed Gross Profit'})
                            </span>
                          </div>
                        ) : isProfit ? (
                          <div className="flex items-center gap-2 text-emerald-600 dark:text-emerald-400">
                            <span>🟢 {isBn ? 'নিট লাভ' : 'Net Profit'}</span>
                            <span className="text-xs font-normal">
                              ({isBn ? 'লাভ মার্জিন' : 'Profit Margin'}: {netMarginPercent}%)
                            </span>
                          </div>
                        ) : (
                          <span className="text-slate-700 dark:text-slate-300">
                            {isBn ? 'সমতা' : 'Break-Even Result'}
                          </span>
                        )}
                      </td>
                      <td className="p-4 text-center font-mono font-bold">(=)</td>
                      <td
                        className={`p-4 text-right font-black text-lg sm:text-xl ${
                          isLoss
                            ? 'text-rose-600 dark:text-rose-400'
                            : isProfit
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-slate-700 dark:text-slate-300'
                        }`}
                      >
                        {isLoss ? `${formatVal(netLoss)}` : `${formatVal(netProfit)}`}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>

              {/* Categorized Expense Breakdown Summary */}
              {Object.keys(expensesByCategory).length > 0 && (
                <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-100 dark:border-slate-800">
                  <h5 className="text-xs font-bold text-slate-700 dark:text-slate-300 mb-2">
                    {isBn ? 'খরচের ক্যাটাগরি অ্যানালাইসিস' : 'Operating Expenses by Category'}
                  </h5>
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">
                    {Object.entries(expensesByCategory).map(([cat, amt]) => (
                      <div
                        key={cat}
                        className="p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 text-xs"
                      >
                        <span className="text-slate-500 dark:text-slate-400 block truncate">{categoryLabel(cat)}</span>
                        <span className="font-bold text-slate-800 dark:text-slate-200 block mt-0.5">
                          {formatVal(amt)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* TAB 2: SALES & GROSS MARGIN PER INVOICE */}
          {activeTab === 'sales_breakdown' && (
            <div>
              <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-slate-500 font-bold uppercase text-[11px]">
                    <tr>
                      <th className="p-3">{isBn ? 'ইনভয়েস নম্বর' : 'Invoice No'}</th>
                      <th className="p-3">{isBn ? 'তারিখ' : 'Date'}</th>
                      <th className="p-3">{isBn ? 'Customers' : 'Customer'}</th>
                      <th className="p-3">{isBn ? 'Products' : 'Items'}</th>
                      <th className="p-3 text-right">{isBn ? 'বিক্রির দাম' : 'Sale Price'}</th>
                      <th className="p-3 text-right">{isBn ? 'কেনা দাম' : 'COGS'}</th>
                      <th className="p-3 text-right">{isBn ? 'মোট লাভ (অ্যামাউন্ট)' : 'Gross Profit (amount)'}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {filteredSales.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="p-6 text-center text-slate-400">
                          {isBn ? 'এই সময়ে কোনো বিক্রি নেই' : 'No sales records found in this period.'}
                        </td>
                      </tr>
                    ) : (
                      filteredSales.map((s) => {
                        const saleBuyingCost = s.items.reduce(
                          (sum, item) => sum + (Number(item.buyingPrice) || 0) * (Number(item.quantity) || 1),
                          0
                        );
                        const saleGrossMargin = s.total - saleBuyingCost;
                        return (
                          <tr key={s.id} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/30">
                            <td className="p-3 font-mono font-bold text-slate-800 dark:text-slate-200">{s.invoiceNo}</td>
                            <td className="p-3 text-slate-500">{new Date(s.date).toLocaleDateString(isBn ? 'bn-BD' : 'en-US')}</td>
                            <td className="p-3 text-slate-700 dark:text-slate-300 font-medium">{s.customerName}</td>
                            <td className="p-3 text-slate-500">{s.items.length} {isBn ? 'টি প্রোডাক্ট' : 'items'}</td>
                            <td className="p-3 text-right font-bold text-blue-600 dark:text-blue-400">
                              {formatVal(s.total)}
                            </td>
                            <td className="p-3 text-right text-slate-500">
                              {formatVal(saleBuyingCost)}
                            </td>
                            <td
                              className={`p-3 text-right font-black ${
                                saleGrossMargin >= 0
                                  ? 'text-emerald-600 dark:text-emerald-400'
                                  : 'text-rose-600 dark:text-rose-400'
                              }`}
                            >
                              {formatVal(saleGrossMargin)}
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* TAB 3: EXPENSE BREAKDOWN LOG */}
          {activeTab === 'expense_breakdown' && (
            <div>
              <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-slate-500 font-bold uppercase text-[11px]">
                    <tr>
                      <th className="p-3">{isBn ? 'তারিখ' : 'Date'}</th>
                      <th className="p-3">{isBn ? 'Category' : 'Category'}</th>
                      <th className="p-3">{isBn ? 'ডিটেইলস' : 'Description'}</th>
                      <th className="p-3">{isBn ? 'মাধ্যম' : 'Method'}</th>
                      <th className="p-3 text-right">{isBn ? 'অ্যামাউন্ট' : 'Amount'}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {filteredExpenses.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="p-6 text-center text-slate-400">
                          {isBn ? 'এই সময়ে কোনো খরচের তথ্য নেই' : 'No expenses recorded in this period.'}
                        </td>
                      </tr>
                    ) : (
                      filteredExpenses.map((e) => (
                        <tr key={e.id} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/30">
                          <td className="p-3 text-slate-500">{new Date(e.date).toLocaleDateString(isBn ? 'bn-BD' : 'en-US')}</td>
                          <td className="p-3">
                            <span className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-semibold text-[11px]">
                              {categoryLabel(e.category)}
                            </span>
                          </td>
                          <td className="p-3 text-slate-700 dark:text-slate-300">{e.title}</td>
                          <td className="p-3 text-slate-500">{methodLabel(e.paymentMethod)}</td>
                          <td className="p-3 text-right font-black text-rose-600 dark:text-rose-400">
                            {formatVal(e.amount)}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
