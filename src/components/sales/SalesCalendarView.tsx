import React, { useState, useMemo } from 'react';
import { useApp } from '../../context/AppContext';
import { Sale, DueCollection } from '../../types';
import {
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  TrendingUp,
  ShoppingBag,
  DollarSign,
  Receipt,
  Eye,
  Clock,
  User,
  X,
  CreditCard,
} from 'lucide-react';

export const SalesCalendarView: React.FC = () => {
  const { sales, dueCollections, settings, formatMoney, formatCurrency, displayCurrency, language } = useApp();
  const isBn = language === 'bn';

  const [currentDate, setCurrentDate] = useState(() => new Date());
  const [selectedDaySales, setSelectedDaySales] = useState<{
    dateStr: string;
    sales: Sale[];
    dueGiven: number;
    dueCollected: number;
    collections: DueCollection[];
  } | null>(null);

  const year = currentDate.getFullYear();
  const month = currentDate.getMonth(); // 0-indexed

  // Month navigation
  const prevMonth = () => {
    setCurrentDate(new Date(year, month - 1, 1));
  };

  const nextMonth = () => {
    setCurrentDate(new Date(year, month + 1, 1));
  };

  const monthNames = isBn
    ? ['জানুয়ারি', 'ফেব্রুয়ারি', 'মার্চ', 'এপ্রিল', 'মে', 'জুন', 'জুলাই', 'আগস্ট', 'সেপ্টেম্বর', 'অক্টোবর', 'নভেম্বর', 'ডিসেম্বর']
    : [
        'January', 'February', 'March', 'April', 'May', 'June',
        'July', 'August', 'September', 'October', 'November', 'December'
      ];

  // Days in current month calculation
  const calendarData = useMemo(() => {
    const firstDayIndex = new Date(year, month, 1).getDay(); // 0 = Sunday
    const totalDays = new Date(year, month + 1, 0).getDate();

    // Map sales by date string (YYYY-MM-DD)
    const salesByDate: Record<string, { totalRevenue: number; orderCount: number; sales: Sale[]; dueGiven: number; dueCollected: number; collections: DueCollection[] }> = {};

    // Group by store-local calendar date (sale dates are UTC ISO).
    const localDateKey = (value: string): string => {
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

    sales.forEach((s) => {
      if (!s.date) return;
      const datePart = localDateKey(s.date);
      if (!salesByDate[datePart]) {
        salesByDate[datePart] = { totalRevenue: 0, orderCount: 0, sales: [], dueGiven: 0, dueCollected: 0, collections: [] };
      }
      salesByDate[datePart].totalRevenue += s.total;
      salesByDate[datePart].orderCount += 1;
      salesByDate[datePart].dueGiven += Number(s.dueAmount) || 0;
      salesByDate[datePart].sales.push(s);
    });

    // বাকি: manual/opening due given + due collected that day (customer only)
    (dueCollections || []).forEach((c) => {
      if (!c.date || c.type !== 'customer') return;
      const datePart = localDateKey(c.date);
      if (!salesByDate[datePart]) {
        salesByDate[datePart] = { totalRevenue: 0, orderCount: 0, sales: [], dueGiven: 0, dueCollected: 0, collections: [] };
      }
      if (c.kind === 'opening') {
        salesByDate[datePart].dueGiven += Number(c.originalAmount) || 0;
      } else {
        salesByDate[datePart].dueCollected += Number(c.amountPaid) || 0;
      }
      salesByDate[datePart].collections.push(c);
    });

    const days = [];

    // Empty padding slots for days before 1st of month
    for (let i = 0; i < firstDayIndex; i++) {
      days.push(null);
    }

    // Actual days
    for (let day = 1; day <= totalDays; day++) {
      const dateStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      const dayData = salesByDate[dateStr] || { totalRevenue: 0, orderCount: 0, sales: [], dueGiven: 0, dueCollected: 0, collections: [] };
      days.push({
        day,
        dateStr,
        ...dayData,
      });
    }

    return days;
  }, [year, month, sales, dueCollections, settings.timeZone]);

  // Current month aggregates
  // Derive from the store-local grouped calendar data, not UTC prefixes.
  const monthSales = useMemo(
    () => calendarData.flatMap((d) => (d ? d.sales : [])),
    [calendarData]
  );

  const monthTotalRevenue = monthSales.reduce((sum, s) => sum + s.total, 0);
  const monthTotalOrders = monthSales.length;
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const dailyAverageRevenue = monthTotalRevenue / daysInMonth;
  const monthDueGiven = calendarData.reduce((sum, d) => sum + (d ? d.dueGiven : 0), 0);
  const monthDueCollected = calendarData.reduce((sum, d) => sum + (d ? d.dueCollected : 0), 0);

  return (
    <div className="space-y-6">
      {/* Top Banner */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-sm">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 mb-1.5">
              <span className="text-[11px] font-bold uppercase tracking-wider text-[#ff5c01] bg-[#ff5c01]/10 px-2 py-0.5 rounded-full flex items-center gap-1">
                <CalendarIcon className="w-3 h-3" />
                <span>{isBn ? 'বিক্রির সময়সূচি ও ধারাবাহিকতা' : 'Sales Schedule & Timeline'}</span>
              </span>
            </div>
            <h1 className="text-2xl font-black text-white flex items-center gap-2.5">
              <CalendarIcon className="w-6 h-6 text-[#ff5c01]" />
              <span>{isBn ? 'বিক্রি ক্যালেন্ডার' : 'Sales Calendar'}</span>
            </h1>
            <p className="text-xs text-slate-400 mt-1 max-w-xl">
              {isBn ? 'মাসিক ক্যালেন্ডারে প্রতিদিনের লেনদেনের অ্যামাউন্ট, আয়ের ওঠানামা ও অর্ডারের ইতিহাস দেখুন।' : 'Inspect daily transaction volume, revenue spikes, and order histories on an interactive monthly calendar.'}
            </p>
          </div>

          {/* Month Navigator */}
          <div className="flex items-center gap-3 bg-slate-800/80 border border-slate-700 p-1.5 rounded-2xl self-start sm:self-auto">
            <button
              onClick={prevMonth}
              className="p-2 rounded-xl text-slate-300 hover:text-white hover:bg-slate-750 transition-colors cursor-pointer"
            >
              <ChevronLeft className="w-5 h-5" />
            </button>
            <span className="text-sm font-bold text-white px-2">
              {monthNames[month]} {year}
            </span>
            <button
              onClick={nextMonth}
              className="p-2 rounded-xl text-slate-300 hover:text-white hover:bg-slate-750 transition-colors cursor-pointer"
            >
              <ChevronRight className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Metrics Row */}
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 mt-6 pt-5 border-t border-slate-800/80">
          <div className="bg-slate-850/60 border border-slate-800 rounded-xl p-3">
            <p className="text-[11px] font-semibold text-slate-400">{isBn ? 'মাসিক আয়' : 'Monthly Revenue'}</p>
            <p className="text-xl font-bold text-white mt-0.5">{formatMoney(monthTotalRevenue)}</p>
          </div>
          <div className="bg-slate-850/60 border border-slate-800 rounded-xl p-3">
            <p className="text-[11px] font-semibold text-emerald-400">{isBn ? 'মোট ইনভয়েসের সংখ্যা' : 'Total Invoices Issued'}</p>
            <p className="text-xl font-bold text-emerald-400 mt-0.5">{monthTotalOrders}</p>
          </div>
          <div className="bg-slate-850/60 border border-slate-800 rounded-xl p-3">
            <p className="text-[11px] font-semibold text-rose-400">{isBn ? 'মাসে বাকি দেওয়া' : 'Due Given (Month)'}</p>
            <p className="text-xl font-bold text-rose-400 mt-0.5">{formatMoney(monthDueGiven)}</p>
          </div>
          <div className="bg-slate-850/60 border border-slate-800 rounded-xl p-3">
            <p className="text-[11px] font-semibold text-sky-400">{isBn ? 'মাসে বাকি আদায়' : 'Due Collected (Month)'}</p>
            <p className="text-xl font-bold text-sky-400 mt-0.5">{formatMoney(monthDueCollected)}</p>
          </div>
          <div className="bg-slate-850/60 border border-slate-800 rounded-xl p-3">
            <p className="text-[11px] font-semibold text-amber-400">{isBn ? 'দৈনিক গড়' : 'Daily Average'}</p>
            <p className="text-xl font-bold text-amber-400 mt-0.5">
              {formatMoney(dailyAverageRevenue)}
            </p>
          </div>
        </div>
      </div>

      {/* Calendar Grid */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-sm">
        {/* Day of Week Headers */}
        <div className="grid grid-cols-7 gap-2 mb-2 text-center text-[11px] font-bold uppercase text-slate-400">
          <div className="py-1 text-rose-400">{isBn ? 'রবি' : 'Sun'}</div>
          <div className="py-1">{isBn ? 'সোম' : 'Mon'}</div>
          <div className="py-1">{isBn ? 'মঙ্গল' : 'Tue'}</div>
          <div className="py-1">{isBn ? 'বুধ' : 'Wed'}</div>
          <div className="py-1">{isBn ? 'বৃহস্পতি' : 'Thu'}</div>
          <div className="py-1">{isBn ? 'শুক্র' : 'Fri'}</div>
          <div className="py-1 text-blue-400">{isBn ? 'শনি' : 'Sat'}</div>
        </div>

        {/* Days Grid */}
        <div className="grid grid-cols-7 gap-2">
          {calendarData.map((item, idx) => {
            if (!item) {
              return (
                <div
                  key={`empty-${idx}`}
                  className="min-h-[85px] rounded-xl bg-slate-950/20 border border-transparent opacity-30"
                />
              );
            }

            const hasSales = item.orderCount > 0;
            const hasActivity = hasSales || item.dueGiven > 0 || item.dueCollected > 0;
            const isToday = item.dateStr === (() => {
              try {
                return new Intl.DateTimeFormat('en-CA', {
                  timeZone: settings.timeZone || undefined,
                  year: 'numeric',
                  month: '2-digit',
                  day: '2-digit',
                }).format(new Date());
              } catch (e) {
                const d = new Date();
                return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
              }
            })();

            return (
              <div
                key={item.dateStr}
                onClick={() => hasActivity && setSelectedDaySales({ dateStr: item.dateStr, sales: item.sales, dueGiven: item.dueGiven, dueCollected: item.dueCollected, collections: item.collections })}
                className={`min-h-[85px] p-2.5 rounded-xl border flex flex-col justify-between transition-all select-none ${
                  hasActivity
                    ? 'bg-slate-850 hover:bg-slate-800 border-slate-700/80 cursor-pointer shadow-xs hover:border-[#ff5c01]/60'
                    : 'bg-slate-900/50 border-slate-800/60 opacity-60'
                } ${isToday ? 'ring-1 ring-[#ff5c01] border-[#ff5c01]' : ''}`}
              >
                <div className="flex items-center justify-between">
                  <span
                    className={`text-xs font-bold ${
                      isToday
                        ? 'bg-[#ff5c01] text-white px-1.5 py-0.2 rounded-md'
                        : 'text-slate-300'
                    }`}
                  >
                    {item.day}
                  </span>
                  {hasSales && (
                    <span className="text-[11px] font-semibold text-slate-400 bg-slate-800 px-1.5 py-0.5 rounded-md">
                      {item.orderCount} {isBn ? 'টি অর্ডার' : 'orders'}
                    </span>
                  )}
                </div>

                {hasActivity ? (
                  <div className="mt-2 text-right space-y-0.5">
                    {hasSales && (
                      <p className="text-xs font-black text-emerald-400">
                        {formatMoney(item.totalRevenue)}
                      </p>
                    )}
                    {item.dueGiven > 0 && (
                      <p className="text-[11px] font-bold text-rose-400">
                        {isBn ? 'বাকি:' : 'Due:'} {formatMoney(item.dueGiven)}
                      </p>
                    )}
                    {item.dueCollected > 0 && (
                      <p className="text-[11px] font-bold text-sky-400">
                        {isBn ? 'আদায়:' : 'Collected:'} {formatMoney(item.dueCollected)}
                      </p>
                    )}
                  </div>
                ) : (
                  <div className="mt-2 text-[11px] text-slate-600 text-right">{isBn ? 'কোনো বিক্রি নেই' : 'No sales'}</div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* SELECTED DAY SALES MODAL / DRAWER */}
      {selectedDaySales && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-xs overflow-y-auto">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-2xl overflow-hidden shadow-2xl p-6 text-slate-200 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div>
                <h2 className="text-lg font-bold text-white flex items-center gap-2">
                  <Receipt className="w-5 h-5 text-[#ff5c01]" />
                  <span>{isBn ? `${selectedDaySales.dateStr} তারিখের ইনভয়েস` : `Invoices for ${selectedDaySales.dateStr}`}</span>
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  {selectedDaySales.sales.length} {isBn ? 'টি লেনদেন • মোট:' : 'transactions • Total:'}{' '}
                  <span className="text-emerald-400 font-bold">
                    {formatMoney(
                      selectedDaySales.sales.reduce((sum, s) => sum + s.total, 0)
                    )}
                  </span>
                </p>
              </div>
              <button
                aria-label={isBn ? 'বন্ধ করুন' : 'Close'}
                onClick={() => setSelectedDaySales(null)}
                className="p-1 text-slate-400 hover:text-white rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {(selectedDaySales.dueGiven > 0 || selectedDaySales.dueCollected > 0) && (
              <div className="grid grid-cols-2 gap-3">
                <div className="bg-slate-850/60 border border-slate-800 rounded-xl p-3">
                  <p className="text-[11px] font-semibold text-rose-400">{isBn ? 'এই দিনে বাকি দেওয়া' : 'Due Given'}</p>
                  <p className="text-lg font-bold text-rose-400">{formatMoney(selectedDaySales.dueGiven)}</p>
                </div>
                <div className="bg-slate-850/60 border border-slate-800 rounded-xl p-3">
                  <p className="text-[11px] font-semibold text-sky-400">{isBn ? 'এই দিনে বাকি আদায়' : 'Due Collected'}</p>
                  <p className="text-lg font-bold text-sky-400">{formatMoney(selectedDaySales.dueCollected)}</p>
                </div>
              </div>
            )}
            {selectedDaySales.collections.length > 0 && (
              <div className="divide-y divide-slate-800">
                {selectedDaySales.collections.map((c) => (
                  <div key={c.id} className="py-2.5 flex items-center justify-between gap-3">
                    <div>
                      <p className="text-xs font-bold text-white">{c.entityName}</p>
                      <p className="text-[11px] text-slate-400">{c.kind === 'opening' ? (isBn ? 'বাকি যোগ' : 'Due added') : (isBn ? 'বাকি আদায়' : 'Due collected')}{c.note ? ` • ${c.note}` : ''}</p>
                    </div>
                    <p className={`text-sm font-black ${c.kind === 'opening' ? 'text-rose-400' : 'text-sky-400'}`}>
                      {formatMoney(c.kind === 'opening' ? (Number(c.originalAmount) || 0) : (Number(c.amountPaid) || 0))}
                    </p>
                  </div>
                ))}
              </div>
            )}

            {/* Invoices List */}
            <div className="max-h-[60vh] overflow-y-auto custom-scrollbar divide-y divide-slate-800">
              {selectedDaySales.sales.map((sale) => (
                <div key={sale.id} className="py-3.5 flex items-center justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold text-white uppercase">{sale.invoiceNo}</span>
                      <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-slate-800 text-slate-300">
                        {isBn ? ({ Cash: 'নগদ', Card: 'কার্ড', 'bKash/Mobile': 'bKash/মোবাইল ব্যাংকিং', 'Due/Credit': 'বাকি', Split: 'ভাগ করে পরিশোধ', Nagad: 'Nagad', Rocket: 'Rocket', Bank: 'ব্যাংক' } as Record<string, string>)[sale.paymentMethod] || sale.paymentMethod : sale.paymentMethod}
                      </span>
                    </div>
                    <p className="text-xs text-slate-300 mt-0.5">
                      {isBn ? 'কাস্টমার:' : 'Customer:'} {!sale.customerName || ['Walk-in Customer', 'সাধারণ কাস্টমার'].includes(sale.customerName) ? (isBn ? 'সাধারণ কাস্টমার' : 'Walk-in Customer') : sale.customerName}
                    </p>
                    <p className="text-[11px] text-slate-400">
                      {sale.items?.length || 0} {isBn ? 'টি প্রোডাক্ট' : 'items'} ({sale.items?.map((i) => i.productName).join(', ')})
                    </p>
                  </div>

                  <div className="text-right">
                    <p className="text-sm font-black text-emerald-400">{formatMoney(sale.total)}</p>
                    {sale.dueAmount > 0 && (
                      <p className="text-[11px] text-amber-400">
                        {isBn ? 'বাকি:' : 'Due:'} {formatMoney(sale.dueAmount)}
                      </p>
                    )}
                  </div>
                </div>
              ))}
            </div>

            <div className="flex justify-end pt-2 border-t border-slate-800">
              <button
                onClick={() => setSelectedDaySales(null)}
                className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-white"
              >
                {isBn ? 'বন্ধ করুন' : 'Close'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
