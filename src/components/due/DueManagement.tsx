import React, { useState } from 'react';
import { useApp } from '../../context/AppContext';
import { ShareDueModal } from './ShareDueModal';
import { DueLedgerModal } from './DueLedgerModal';
import { Customer, Product } from '../../types';
import {
  CreditCard,
  Users,
  Truck,
  ArrowDownLeft,
  ArrowUpRight,
  DollarSign,
  CheckCircle2,
  History,
  Search,
  Calendar,
  Eye,
  PlusCircle,
  X,
  FileText,
  Clock,
  Share2,
  BookOpen,
} from 'lucide-react';

export const DueManagement: React.FC = () => {
  const { customers, suppliers, products, dueCollections, collectDue, addOpeningDue, t, formatCurrency, displayCurrencySymbol, language, formatNumber } = useApp();
  const isBn = language === 'bn';
  const payLabel = (m: string): string => isBn ? ({ Cash: 'নগদ', 'bKash/Mobile': 'বিকাশ / মোবাইল ব্যাংকিং', bKash: 'বিকাশ', Nagad: 'নগদ মোবাইল ব্যাংকিং', Rocket: 'রকেট', Bank: 'ব্যাংক', 'Bank Transfer': 'ব্যাংক ট্রান্সফার', Card: 'কার্ড', Mobile: 'মোবাইল ব্যাংকিং', Cheque: 'চেক', Other: 'অন্যান্য' } as Record<string, string>)[m] || m : m;
  const symbol = displayCurrencySymbol;

  const [activeTab, setActiveTab] = useState<'customers' | 'suppliers' | 'history'>('customers');
  const [historySearch, setHistorySearch] = useState<string>('');
  const [historyTypeFilter, setHistoryTypeFilter] = useState<'all' | 'customer' | 'supplier'>('all');

  // Modal for new collection payment
  const [selectedEntityForPay, setSelectedEntityForPay] = useState<{
    id: string;
    name: string;
    type: 'customer' | 'supplier';
    currentDue: number;
  } | null>(null);

  const [showAddDue, setShowAddDue] = useState(false);
  const [addDueCustomerId, setAddDueCustomerId] = useState<string>('__new__');
  const [addDueName, setAddDueName] = useState('');
  const [addDuePhone, setAddDuePhone] = useState('');
  const [addDueAmount, setAddDueAmount] = useState<number>(0);
  const [addDueDate, setAddDueDate] = useState<string>(new Date().toISOString().split('T')[0]);
  const [addDueNote, setAddDueNote] = useState(language === 'bn' ? 'আগের বাকি' : 'Previous due');
  // Optional product reference for a manual due entry (record only,
  // stock is never deducted).
  const [addDueProduct, setAddDueProduct] = useState<Product | null>(null);
  const [addDueProductSearch, setAddDueProductSearch] = useState('');
  const [addDueProductQty, setAddDueProductQty] = useState<number>(1);
  const [showProductList, setShowProductList] = useState(false);
  const [payAmount, setPayAmount] = useState<number>(0);
  const [payMethod, setPayMethod] = useState<string>('Cash');
  const [note, setNote] = useState<string>('');

  // Modal for specific Entity History
  const [historyEntity, setHistoryEntity] = useState<{
    id: string;
    name: string;
    type: 'customer' | 'supplier';
  } | null>(null);

  // Modal for Share Due Statement
  const [selectedCustomerForShare, setSelectedCustomerForShare] = useState<Customer | null>(null);
  const [ledgerCustomer, setLedgerCustomer] = useState<Customer | null>(null);

  // Always read the CURRENT due from live data — the value captured when
  // the modal opened can be stale (another sale/collection since then).
  const liveDueFor = (type: 'customer' | 'supplier', id: string): number => {
    const entity =
      type === 'customer'
        ? customers.find((c) => c.id === id)
        : suppliers.find((sup) => sup.id === id);
    return Math.max(0, Number(entity?.dueAmount) || 0);
  };

  const liveCurrentDue = selectedEntityForPay
    ? liveDueFor(selectedEntityForPay.type, selectedEntityForPay.id)
    : 0;
  const payAmountClamped = Math.min(Math.max(0, Number(payAmount) || 0), liveCurrentDue);
  const isOverpayment = (Number(payAmount) || 0) > liveCurrentDue;

  const filteredDueProducts = (products || [])
    .filter((pr) => {
      const q = addDueProductSearch.trim().toLowerCase();
      if (!q) return true;
      return [pr.name, pr.sku, pr.barcode, pr.category, pr.brand]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q));
    })
    .slice(0, 30);

  const selectDueProduct = (pr: Product) => {
    setAddDueProduct(pr);
    setAddDueProductSearch(pr.name);
    setShowProductList(false);
    const qty = addDueProductQty > 0 ? addDueProductQty : 1;
    setAddDueAmount(Math.round((Number(pr.sellingPrice) || 0) * qty * 100) / 100);
  };

  const clearDueProduct = () => {
    setAddDueProduct(null);
    setAddDueProductSearch('');
    setAddDueProductQty(1);
  };

  const handleAddDue = async (e: React.FormEvent) => {
    e.preventDefault();
    if (addDueAmount <= 0) return;
    if (addDueCustomerId === '__new__' && !addDueName.trim()) return;
    await addOpeningDue({
      customerId: addDueCustomerId === '__new__' ? undefined : addDueCustomerId,
      newCustomerName: addDueName,
      newCustomerPhone: addDuePhone,
      amount: addDueAmount,
      date: addDueDate,
      note: addDueNote,
      productId: addDueProduct?.id,
      productName: addDueProduct?.name,
      productQty: addDueProduct && addDueProductQty > 0 ? addDueProductQty : undefined,
      productUnitPrice: addDueProduct ? Number(addDueProduct.sellingPrice) || undefined : undefined,
    });
    setShowAddDue(false);
    setAddDueAmount(0); setAddDueName(''); setAddDuePhone('');
    clearDueProduct(); setAddDueNote(isBn ? 'আগের বাকি' : 'Previous due');
  };

  const handleConfirmCollection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedEntityForPay || payAmountClamped <= 0) return;

    // Clamped to the live outstanding due — overpayment is never recorded
    // (collectDue would otherwise store amountPaid > previousDue with a
    // remainingDue of 0, corrupting the history).
    await collectDue({
      type: selectedEntityForPay.type,
      entityId: selectedEntityForPay.id,
      amountPaid: payAmountClamped,
      paymentMethod: payMethod,
      note,
    });

    setSelectedEntityForPay(null);
    setPayAmount(0);
    setNote('');
  };

  // A history row is inconsistent when the recorded payment exceeds the
  // due that existed before it, or remainingDue does not equal
  // previousDue - amountPaid (legacy overpayments look like this).
  const historyIssue = (rec: (typeof dueCollections)[number]): string | null => {
    if (rec.kind === 'opening') return null;
    if (rec.previousDue === undefined || rec.previousDue === null) return null;
    if ((Number(rec.amountPaid) || 0) > (Number(rec.previousDue) || 0) + 0.005) {
      return isBn ? 'অতিরিক্ত পরিশোধ লেখা হয়েছে: পরিশোধের অ্যামাউন্ট এই পরিশোধের আগের বাকির চেয়ে বেশি।' : 'Overpayment recorded: amount paid exceeds the due before this payment.';
    }
    const expectedRemaining = Math.max(
      0,
      (Number(rec.previousDue) || 0) - (Number(rec.amountPaid) || 0)
    );
    if (Math.abs(expectedRemaining - (Number(rec.remainingDue) || 0)) > 0.005) {
      return isBn ? 'বাকি মিলছে না: আগের বাকি থেকে পরিশোধ বাদ দিলে যে বাকি থাকার কথা, তা লেখা বাকির সঙ্গে মিলছে না।' : 'Remaining due does not match previous due minus amount paid.';
    }
    return null;
  };

  const inconsistentHistoryCount = dueCollections.filter((rec) => historyIssue(rec)).length;

  // Outstanding totals computed locally with negative dues (overpaid
  // credit) clamped out, instead of trusting a summed metric.
  const totalCustomerDueOutstanding = customers.reduce(
    (sum, c) => sum + Math.max(0, Number(c.dueAmount) || 0),
    0
  );
  const totalSupplierDueOutstanding = suppliers.reduce(
    (sum, sup) => sum + Math.max(0, Number(sup.dueAmount) || 0),
    0
  );

  // Calculate totals for dues received & paid history
  const totalCustomerDuesReceived = dueCollections
    .filter((d) => d.type === 'customer')
    .reduce((sum, d) => sum + d.amountPaid, 0);

  const totalSupplierDuesPaid = dueCollections
    .filter((d) => d.type === 'supplier')
    .reduce((sum, d) => sum + d.amountPaid, 0);

  // Filtered global payment history
  const filteredHistory = dueCollections.filter((item) => {
    const matchesType = historyTypeFilter === 'all' || item.type === historyTypeFilter;
    const matchesQuery =
      !historySearch ||
      item.entityName.toLowerCase().includes(historySearch.toLowerCase()) ||
      (item.note && item.note.toLowerCase().includes(historySearch.toLowerCase())) ||
      item.paymentMethod.toLowerCase().includes(historySearch.toLowerCase());
    return matchesType && matchesQuery;
  });

  return (
    <div className="space-y-6">
      {/* Header & Tabs */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-black text-slate-800 dark:text-slate-100 flex items-center gap-2">
            <CreditCard className="w-6 h-6 text-[#ff5c01]" />
            {t('dueTitle')}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {isBn ? 'কাস্টমারের পাওনা, সাপ্লায়ারের দেনা এবং বাকি আদায় ও পরিশোধের সম্পূর্ণ ইতিহাস ম্যানেজ করুন।' : 'Manage customer receivables, supplier payables, and complete due collection payment history logs.'}
          </p>
        </div>

        <button onClick={() => setShowAddDue(true)} className="px-4 py-2 bg-[#ff5c01] hover:bg-[#e05100] text-white font-bold text-xs rounded-xl shadow-md cursor-pointer flex items-center gap-1.5">
          <PlusCircle className="w-4 h-4" /> {isBn ? 'বাকি যোগ করুন' : 'Add Due'}
        </button>
        {/* Tab Switcher */}
        <div className="flex items-center gap-1.5 p-1 bg-slate-100 dark:bg-slate-800 rounded-2xl border border-slate-200 dark:border-slate-700">
          <button
            onClick={() => setActiveTab('customers')}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer ${
              activeTab === 'customers'
                ? 'bg-white dark:bg-slate-900 text-[#ff5c01] shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Users className="w-4 h-4" />
            <span>{isBn ? 'কাস্টমারের বাকি' : 'Customer Dues'}</span>
          </button>
          <button
            onClick={() => setActiveTab('suppliers')}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer ${
              activeTab === 'suppliers'
                ? 'bg-white dark:bg-slate-900 text-[#ff5c01] shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Truck className="w-4 h-4" />
            <span>{isBn ? 'সাপ্লায়ারের বাকি' : 'Supplier Dues'}</span>
          </button>
          <button
            onClick={() => setActiveTab('history')}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer ${
              activeTab === 'history'
                ? 'bg-white dark:bg-slate-900 text-[#ff5c01] shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <History className="w-4 h-4" />
            <span>{isBn ? 'পরিশোধের ইতিহাস' : 'Payment History'}</span>
          </button>
        </div>
      </div>

      {/* 4 Summary Cards Overview */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Outstanding Customer Dues */}
        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">{isBn ? 'কাস্টমারের বাকি (পাওনা)' : 'Customer Due (Arising)'}</span>
            <div className="w-8 h-8 rounded-xl bg-rose-50 dark:bg-rose-950/60 text-rose-600 flex items-center justify-center font-bold">
              <ArrowDownLeft className="w-4 h-4" />
            </div>
          </div>
          <h3 className="text-xl font-black text-rose-600 dark:text-rose-400 mt-2">
            {formatCurrency(totalCustomerDueOutstanding)}
          </h3>
          <p className="text-[11px] text-slate-400 mt-0.5">{isBn ? 'দোকানের বর্তমান মোট পাওনা বাকি' : 'Current outstanding store credit'}</p>
        </div>

        {/* Customer Dues Received */}
        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">{isBn ? 'আদায় করা বাকি' : 'Dues Received (Collected)'}</span>
            <div className="w-8 h-8 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 flex items-center justify-center font-bold">
              <CheckCircle2 className="w-4 h-4" />
            </div>
          </div>
          <h3 className="text-xl font-black text-emerald-600 dark:text-emerald-400 mt-2">
            {formatCurrency((totalCustomerDuesReceived || 0))}
          </h3>
          <p className="text-[11px] text-slate-400 mt-0.5">{isBn ? 'মোট আদায় করা টাকার হিসাব' : 'Total collected payment history'}</p>
        </div>

        {/* Supplier Dues Payable */}
        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">{isBn ? 'সাপ্লায়ারের পাওনা বাকি' : 'Supplier Owed Due'}</span>
            <div className="w-8 h-8 rounded-xl bg-amber-50 dark:bg-amber-950/60 text-amber-600 flex items-center justify-center font-bold">
              <ArrowUpRight className="w-4 h-4" />
            </div>
          </div>
          <h3 className="text-xl font-black text-slate-800 dark:text-slate-100 mt-2">
            {formatCurrency(totalSupplierDueOutstanding)}
          </h3>
          <p className="text-[11px] text-slate-400 mt-0.5">{isBn ? 'পাইকারি পারচেজের বর্তমান অপরিশোধিত বাকি' : 'Current unpaid bulk purchase debts'}</p>
        </div>

        {/* Supplier Dues Paid */}
        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">{isBn ? 'সাপ্লায়ারকে পরিশোধিত বাকি' : 'Supplier Dues Paid'}</span>
            <div className="w-8 h-8 rounded-xl bg-blue-50 dark:bg-blue-950/60 text-blue-600 flex items-center justify-center font-bold">
              <History className="w-4 h-4" />
            </div>
          </div>
          <h3 className="text-xl font-black text-blue-600 dark:text-blue-400 mt-2">
            {formatCurrency((totalSupplierDuesPaid || 0))}
          </h3>
          <p className="text-[11px] text-slate-400 mt-0.5">{isBn ? 'আজ পর্যন্ত সাপ্লায়ারদের মোট পরিশোধ' : 'Total paid to suppliers to date'}</p>
        </div>
      </div>

      {/* Main Content Sections */}
      {activeTab === 'customers' && (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs overflow-hidden">
          <div className="p-4 bg-slate-50/60 dark:bg-slate-800/40 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
            <div>
              <h3 className="text-sm font-bold text-slate-800 dark:text-slate-100">{isBn ? 'কাস্টমারের বাকি ও আদায়ের লিস্ট' : 'Customer Dues & Collection Directory'}</h3>
              <p className="text-xs text-slate-500">{isBn ? 'পরিশোধের ইতিহাস দেখতে আদায়ের অ্যামাউন্ট বা ইতিহাসের আইকনে ক্লিক করুন।' : 'Click on any collection amount or history icon to view payment logs.'}</p>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800/80 border-b border-slate-100 dark:border-slate-800 text-slate-500 font-bold uppercase">
                <tr>
                  <th className="p-3.5">{isBn ? 'Customers' : 'Customer'}</th>
                  <th className="p-3.5">{isBn ? 'যোগাযোগের মোবাইল' : 'Contact Phone'}</th>
                  <th className="p-3.5 text-right">{isBn ? 'মোট কেনাকাটা' : 'Total Spent'}</th>
                  <th className="p-3.5 text-right">{isBn ? 'আদায় করা বাকি (পরিশোধিত)' : 'Dues Received (Paid)'}</th>
                  <th className="p-3.5 text-right">{isBn ? 'বর্তমান বাকি' : 'Current Due'}</th>
                  <th className="p-3.5 text-center">{isBn ? 'কার্যক্রম' : 'Actions'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-medium text-slate-700 dark:text-slate-300">
                {customers.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="text-center py-12 text-slate-400">
                      {isBn ? 'কোনো কাস্টমারের বাকির হিসাব পাওয়া যায়নি।' : 'No customer due accounts found.'}
                    </td>
                  </tr>
                ) : (
                  customers.map((c) => {
                    const custPaidHistory = dueCollections
                      .filter((d) => d.type === 'customer' && d.entityId === c.id)
                      .reduce((sum, d) => sum + d.amountPaid, 0);

                    return (
                      <tr key={c.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors">
                        <td className="p-3.5 font-bold text-slate-800 dark:text-slate-100">
                          <button onClick={() => setLedgerCustomer(c)} className="hover:text-[#ff5c01] hover:underline cursor-pointer text-left" title={isBn ? 'বাকি খাতা দেখুন' : 'View due ledger'}>{c.name}</button>
                          {c.address && <div className="text-[11px] text-slate-400 font-normal">{c.address}</div>}
                        </td>
                        <td className="p-3.5 text-slate-500 font-medium">{c.phone}</td>
                        <td className="p-3.5 text-right font-bold text-slate-800 dark:text-slate-100">
                          {formatCurrency((c.totalSpent || 0))}
                        </td>
                        {/* Clickable Collection History Amount */}
                        <td className="p-3.5 text-right">
                          <button
                            onClick={() => setLedgerCustomer(c)}
                            className="px-2.5 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400 font-bold text-xs hover:bg-emerald-100 dark:hover:bg-emerald-900/60 transition-all inline-flex items-center gap-1 cursor-pointer"
                            title={isBn ? 'সম্পূর্ণ পরিশোধের ইতিহাস দেখতে ক্লিক করুন' : 'Click to view full payment history logs'} aria-label={isBn ? 'সম্পূর্ণ পরিশোধের ইতিহাস দেখতে ক্লিক করুন' : 'Click to view full payment history logs'}
                          >
                            <Eye className="w-3.5 h-3.5" />
                            <span>{formatCurrency((custPaidHistory || 0))}</span>
                          </button>
                        </td>
                        {/* Current Due */}
                        <td className="p-3.5 text-right font-black text-sm">
                          {(c.dueAmount || 0) < 0 ? (
                            <span className="text-emerald-600 dark:text-emerald-400" title={isBn ? 'বেশি পরিশোধ — কাস্টমারের জমা' : 'Overpaid — customer credit'} aria-label={isBn ? 'বেশি পরিশোধ — কাস্টমারের জমা' : 'Overpaid — customer credit'}>
                              {isBn ? 'জমা' : 'Credit'} {formatCurrency(Math.abs(c.dueAmount || 0))}
                            </span>
                          ) : (
                            <span className="text-rose-600 dark:text-rose-400">
                              {formatCurrency((c.dueAmount || 0))}
                            </span>
                          )}
                        </td>
                        <td className="p-3.5 text-center">
                          <div className="flex items-center justify-center gap-1.5">
                            <button
                              onClick={() => {
                                const currentDue = c.dueAmount || 0;
                                setSelectedEntityForPay({ id: c.id, name: c.name, type: 'customer', currentDue });
                                setPayAmount(currentDue);
                              }}
                              disabled={(c.dueAmount || 0) <= 0}
                              className="px-3 py-1.5 bg-[#ff5c01] hover:bg-[#e05100] disabled:bg-slate-200 dark:disabled:bg-slate-800 text-white font-bold rounded-xl shadow-xs transition-all text-xs cursor-pointer"
                            >
                              {isBn ? 'বাকি আদায় করুন' : 'Collect Due'}
                            </button>
                            <button
                              onClick={() => setLedgerCustomer(c)}
                              className="px-2.5 py-1.5 bg-blue-50 dark:bg-blue-950/50 hover:bg-blue-100 text-blue-600 dark:text-blue-400 font-bold rounded-lg transition-colors cursor-pointer inline-flex items-center gap-1"
                              title={isBn ? 'বাকি খাতা' : 'Due Ledger'} aria-label={isBn ? 'বাকি খাতা' : 'Due Ledger'}
                            >
                              <BookOpen className="w-4 h-4" /> {isBn ? 'খাতা' : 'Ledger'}
                            </button>
                            <button
                              onClick={() => setSelectedCustomerForShare(c)}
                              className="p-1.5 bg-rose-50 dark:bg-rose-950/50 hover:bg-rose-100 text-rose-600 dark:text-rose-400 rounded-lg transition-colors cursor-pointer"
                              title={isBn ? 'কাস্টমারের বাকির হিসাব শেয়ার করুন' : 'Share Customer Due Statement'} aria-label={isBn ? 'কাস্টমারের বাকির হিসাব শেয়ার করুন' : 'Share Customer Due Statement'}
                            >
                              <Share2 className="w-4 h-4" />
                            </button>
                            <button
                              onClick={() => setLedgerCustomer(c)}
                              className="p-1.5 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 text-slate-600 dark:text-slate-300 rounded-lg transition-colors cursor-pointer"
                              title={isBn ? 'আদায়ের ইতিহাস দেখুন' : 'View Collection History'} aria-label={isBn ? 'আদায়ের ইতিহাস দেখুন' : 'View Collection History'}
                            >
                              <History className="w-4 h-4" />
                            </button>
                          </div>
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

      {activeTab === 'suppliers' && (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs overflow-hidden">
          <div className="p-4 bg-slate-50/60 dark:bg-slate-800/40 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
            <div>
              <h3 className="text-sm font-bold text-slate-800 dark:text-slate-100">{isBn ? 'সাপ্লায়ারের দেনা ও পরিশোধের লিস্ট' : 'Supplier Debts & Payment Directory'}</h3>
              <p className="text-xs text-slate-500">{isBn ? 'সাপ্লায়ারের হিসাব দেখুন, টাকা পরিশোধ করুন এবং পরিশোধের ইতিহাস যাচাই করুন।' : 'Track and pay supplier accounts and inspect paid history logs.'}</p>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800/80 border-b border-slate-100 dark:border-slate-800 text-slate-500 font-bold uppercase">
                <tr>
                  <th className="p-3.5">{isBn ? 'সাপ্লায়ারের নাম' : 'Supplier Name'}</th>
                  <th className="p-3.5">{isBn ? 'প্রতিষ্ঠানের নাম' : 'Company Name'}</th>
                  <th className="p-3.5">{isBn ? 'মোবাইল' : 'Mobile'}</th>
                  <th className="p-3.5 text-right">{isBn ? 'পরিশোধিত বাকি' : 'Dues Paid'}</th>
                  <th className="p-3.5 text-right">{isBn ? 'বাকি বাকির অ্যামাউন্ট' : 'Owed Due Balance'}</th>
                  <th className="p-3.5 text-center">{isBn ? 'কার্যক্রম' : 'Actions'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-medium text-slate-700 dark:text-slate-300">
                {suppliers.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="text-center py-12 text-slate-400">
                      {isBn ? 'কোনো সাপ্লায়ারের হিসাব পাওয়া যায়নি।' : 'No supplier accounts found.'}
                    </td>
                  </tr>
                ) : (
                  suppliers.map((s) => {
                    const suppPaidHistory = dueCollections
                      .filter((d) => d.type === 'supplier' && d.entityId === s.id)
                      .reduce((sum, d) => sum + d.amountPaid, 0);

                    return (
                      <tr key={s.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors">
                        <td className="p-3.5 font-bold text-slate-800 dark:text-slate-100">{s.name}</td>
                        <td className="p-3.5 text-slate-500">{s.company}</td>
                        <td className="p-3.5 text-slate-500">{s.mobile}</td>
                        <td className="p-3.5 text-right">
                          <button
                            onClick={() => setHistoryEntity({ id: s.id, name: s.name, type: 'supplier' })}
                            className="px-2.5 py-1 rounded-lg bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-400 font-bold text-xs hover:bg-blue-100 transition-all inline-flex items-center gap-1 cursor-pointer"
                            title={isBn ? 'সম্পূর্ণ পরিশোধের ইতিহাস দেখতে ক্লিক করুন' : 'Click to view full payment logs'} aria-label={isBn ? 'সম্পূর্ণ পরিশোধের ইতিহাস দেখতে ক্লিক করুন' : 'Click to view full payment logs'}
                          >
                            <Eye className="w-3.5 h-3.5" />
                            <span>{formatCurrency((suppPaidHistory || 0))}</span>
                          </button>
                        </td>
                        <td className="p-3.5 text-right font-black text-sm">
                          {(s.dueAmount || 0) < 0 ? (
                            <span className="text-emerald-600 dark:text-emerald-400" title={isBn ? 'বেশি পরিশোধ — সাপ্লায়ারের জমা' : 'Overpaid — supplier credit'} aria-label={isBn ? 'বেশি পরিশোধ — সাপ্লায়ারের জমা' : 'Overpaid — supplier credit'}>
                              {isBn ? 'জমা' : 'Credit'} {formatCurrency(Math.abs(s.dueAmount || 0))}
                            </span>
                          ) : (
                            <span className="text-amber-600 dark:text-amber-400">
                              {formatCurrency((s.dueAmount || 0))}
                            </span>
                          )}
                        </td>
                        <td className="p-3.5 text-center">
                          <div className="flex items-center justify-center gap-2">
                            <button
                              onClick={() => {
                                setSelectedEntityForPay({ id: s.id, name: s.name, type: 'supplier', currentDue: s.dueAmount });
                                setPayAmount(s.dueAmount);
                              }}
                              disabled={s.dueAmount <= 0}
                              className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-200 dark:disabled:bg-slate-800 text-white font-bold rounded-xl shadow-xs transition-all text-xs cursor-pointer"
                            >
                              {isBn ? 'সাপ্লায়ারকে পরিশোধ করুন' : 'Pay Supplier'}
                            </button>
                            <button
                              onClick={() => setHistoryEntity({ id: s.id, name: s.name, type: 'supplier' })}
                              className="p-1.5 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 text-slate-600 dark:text-slate-300 rounded-lg transition-colors cursor-pointer"
                              title={isBn ? 'পরিশোধের ইতিহাস দেখুন' : 'View Payment History'} aria-label={isBn ? 'পরিশোধের ইতিহাস দেখুন' : 'View Payment History'}
                            >
                              <History className="w-4 h-4" />
                            </button>
                          </div>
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

      {/* Global History Tab */}
      {activeTab === 'history' && (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs overflow-hidden space-y-4">
          <div className="p-4 bg-slate-50/60 dark:bg-slate-800/40 border-b border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-slate-800 dark:text-slate-100 flex items-center gap-2">
                <History className="w-4 h-4 text-[#ff5c01]" />
                {isBn ? 'বাকি আদায় ও পরিশোধের সম্পূর্ণ ইতিহাস' : 'Complete Dues Collection & Payment History Log'}
              </h3>
              <p className="text-xs text-slate-500">{isBn ? 'লেখা প্রতিটি বাকি পরিশোধের তারিখ, সময়, ব্যক্তি ও অ্যামাউন্ট।' : 'Every recorded due payment date, time, entity, and amount.'}</p>
            </div>

            {/* Filter controls */}
            <div className="flex items-center gap-2 flex-wrap">
              <div className="relative">
                <Search className="w-3.5 h-3.5 absolute left-2.5 top-2 text-slate-400" />
                <input
                  type="text"
                  value={historySearch}
                  onChange={(e) => setHistorySearch(e.target.value)}
                  placeholder={isBn ? 'নাম বা নোট দিয়ে খুঁজুন...' : 'Search name or note...'}
                  className="pl-8 pr-3 py-1 text-xs bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl font-medium focus:outline-none focus:border-[#ff5c01]"
                />
              </div>

              <div className="flex bg-slate-100 dark:bg-slate-800 p-0.5 rounded-xl text-xs font-semibold">
                <button
                  onClick={() => setHistoryTypeFilter('all')}
                  className={`px-2.5 py-1 rounded-lg transition-all ${
                    historyTypeFilter === 'all' ? 'bg-white dark:bg-slate-900 text-[#ff5c01] shadow-xs' : 'text-slate-500'
                  }`}
                >
                  {isBn ? 'সব' : 'All'}
                </button>
                <button
                  onClick={() => setHistoryTypeFilter('customer')}
                  className={`px-2.5 py-1 rounded-lg transition-all ${
                    historyTypeFilter === 'customer' ? 'bg-white dark:bg-slate-900 text-[#ff5c01] shadow-xs' : 'text-slate-500'
                  }`}
                >
                  {isBn ? 'কাস্টমারের কাছ থেকে পেয়েছি' : 'Customer Received'}
                </button>
                <button
                  onClick={() => setHistoryTypeFilter('supplier')}
                  className={`px-2.5 py-1 rounded-lg transition-all ${
                    historyTypeFilter === 'supplier' ? 'bg-white dark:bg-slate-900 text-[#ff5c01] shadow-xs' : 'text-slate-500'
                  }`}
                >
                  {isBn ? 'সাপ্লায়ারকে দিয়েছি' : 'Supplier Paid'}
                </button>
              </div>
            </div>
          </div>

          {inconsistentHistoryCount > 0 && (
            <p className="mx-4 text-xs text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 rounded-xl px-3 py-2">
              {isBn
                ? `${formatNumber(inconsistentHistoryCount)}টি ইতিহাসের রেকর্ডে অসঙ্গতি আছে (অতিরিক্ত পরিশোধ বা অবশিষ্ট বাকির অমিল) এবং নিচে চিহ্নিত করা হয়েছে। নতুন আদায় বাকি বাকির মধ্যে সীমাবদ্ধ রাখা হয়, তাই এটি আর বাড়ার কথা নয়।`
                : `${inconsistentHistoryCount} history record(s) look inconsistent (overpayment or remaining-due mismatch) and are flagged below. New collections are clamped to the outstanding due, so this should not grow.`}
            </p>
          )}

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800/80 border-b border-slate-100 dark:border-slate-800 text-slate-500 font-bold uppercase">
                <tr>
                  <th className="p-3.5">{isBn ? 'তারিখ ও সময়' : 'Date & Time'}</th>
                  <th className="p-3.5">{isBn ? 'টাইপ' : 'Type'}</th>
                  <th className="p-3.5">{isBn ? 'কাস্টমার / সাপ্লায়ার' : 'Customer / Supplier'}</th>
                  <th className="p-3.5">{isBn ? 'পরিশোধের মাধ্যম' : 'Payment Method'}</th>
                  <th className="p-3.5 text-right">{isBn ? 'পরিশোধিত অ্যামাউন্ট' : 'Amount Paid'}</th>
                  <th className="p-3.5 text-right">{isBn ? 'অবশিষ্ট বাকি' : 'Remaining Due'}</th>
                  <th className="p-3.5">{isBn ? 'নোট' : 'Note'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-medium text-slate-700 dark:text-slate-300">
                {filteredHistory.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="text-center py-12 text-slate-400">
                      {isBn ? 'বাকি পরিশোধের কোনো ইতিহাস পাওয়া যায়নি।' : 'No due payment logs found.'}
                    </td>
                  </tr>
                ) : (
                  filteredHistory.map((rec) => (
                    <tr key={rec.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40">
                      <td className="p-3.5 text-slate-500 font-medium whitespace-nowrap">
                        <div className="flex items-center gap-1.5">
                          <Clock className="w-3.5 h-3.5 text-slate-400" />
                          <span>{new Date(rec.date).toLocaleString(isBn ? 'bn-BD' : 'en-US', { dateStyle: 'medium', timeStyle: 'short' })}</span>
                        </div>
                      </td>
                      <td className="p-3.5 uppercase font-bold text-[11px]">
                        <span
                          className={`px-2 py-0.5 rounded-full ${
                            rec.type === 'customer'
                              ? 'bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300'
                              : 'bg-blue-100 dark:bg-blue-950 text-blue-700 dark:text-blue-300'
                          }`}
                        >
                          {rec.kind === 'opening' ? (isBn ? 'বাকি যোগ' : 'Due Added') : rec.type === 'customer' ? (isBn ? 'কাস্টমারের কাছ থেকে পেয়েছি' : 'Customer Received') : isBn ? 'সাপ্লায়ারকে দিয়েছি' : 'Supplier Paid'}
                        </span>
                      </td>
                      <td className="p-3.5 font-bold text-slate-800 dark:text-slate-100">{rec.entityName}</td>
                      <td className="p-3.5 font-semibold text-slate-600 dark:text-slate-300">{payLabel(rec.paymentMethod)}</td>
                      <td className="p-3.5 text-right font-black text-emerald-600 dark:text-emerald-400 text-sm">
                        {rec.kind === 'opening' ? '+' + formatCurrency((rec.originalAmount || 0)) : formatCurrency((rec.amountPaid || 0))}
                      </td>
                      <td className="p-3.5 text-right font-bold text-slate-500">
                        {formatCurrency((rec.remainingDue || 0))}
                      </td>
                      <td className="p-3.5 text-slate-400 italic max-w-xs">
                        {rec.productName && <span className="block not-italic font-semibold text-slate-600 dark:text-slate-300">📦 {rec.productName}{rec.productQty ? ` × ${rec.productQty}` : ''}</span>}
                        <span className="truncate block">{rec.note || '-'}</span>
                        {historyIssue(rec) && (
                          <span
                            title={historyIssue(rec) || undefined} aria-label={historyIssue(rec) || undefined}
                            className="mt-1 inline-block not-italic text-[11px] font-bold px-2 py-0.5 rounded-full bg-amber-100 dark:bg-amber-950 text-amber-700 dark:text-amber-300"
                          >
                            {isBn ? 'অসঙ্গতিপূর্ণ রেকর্ড' : 'Inconsistent record'}
                          </span>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Specific Entity Payment History Modal */}
      {historyEntity && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <div className="w-full max-w-xl bg-white dark:bg-slate-900 rounded-3xl p-6 border border-slate-200 dark:border-slate-800 space-y-4 shadow-2xl max-h-[85vh] flex flex-col">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
              <div>
                <h3 className="font-bold text-sm text-slate-800 dark:text-slate-100 flex items-center gap-2">
                  <History className="w-4 h-4 text-[#ff5c01]" />
                  <span>{isBn ? 'বাকি পরিশোধের ইতিহাস' : 'Due Payment History'}: {historyEntity.name}</span>
                </h3>
                <p className="text-[11px] text-slate-500">{historyEntity.type === 'customer' ? (isBn ? 'কাস্টমারের হিসাবের ইতিহাস' : 'Customer Account Log') : isBn ? 'সাপ্লায়ারের হিসাবের ইতিহাস' : 'Supplier Account Log'}</p>
              </div>

              <button
                aria-label={isBn ? 'বন্ধ করুন' : 'Close'}
                onClick={() => setHistoryEntity(null)}
                className="p-1 rounded-xl text-slate-400 hover:text-slate-800 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* List of payments */}
            <div className="flex-1 overflow-y-auto space-y-2 pr-1">
              {dueCollections.filter((d) => d.type === historyEntity.type && d.entityId === historyEntity.id).length === 0 ? (
                <div className="text-center py-10 text-slate-400 text-xs">
                  {isBn ? `${historyEntity.name}-এর জন্য এখনো কোনো পরিশোধ লেখা হয়নি।` : `No payment collections recorded for ${historyEntity.name} yet.`}
                </div>
              ) : (
                dueCollections
                  .filter((d) => d.type === historyEntity.type && d.entityId === historyEntity.id)
                  .map((rec) => (
                    <div
                      key={rec.id}
                      className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3 text-xs"
                    >
                      <div>
                        <div className="flex items-center gap-2 text-slate-500 font-medium text-[11px]">
                          <Clock className="w-3.5 h-3.5 text-[#ff5c01]" />
                          <span>{new Date(rec.date).toLocaleString(isBn ? 'bn-BD' : 'en-US', { dateStyle: 'medium', timeStyle: 'short' })}</span>
                        </div>
                        <div className="font-bold text-slate-800 dark:text-slate-200 mt-1">
                          {isBn ? 'মাধ্যম' : 'Method'}: <span className="text-[#ff5c01]">{payLabel(rec.paymentMethod)}</span>
                          {rec.note && <span className="text-slate-400 font-normal ml-2">({rec.note})</span>}
                        </div>
                      </div>

                      <div className="text-right">
                        <div className="font-black text-sm text-emerald-600 dark:text-emerald-400">
                          {formatCurrency((rec.amountPaid || 0))}
                        </div>
                        <div className="text-[11px] text-slate-400 font-semibold">
                          {isBn ? 'অবশিষ্ট বাকি' : 'Remaining Due'}: {formatCurrency((rec.remainingDue || 0))}
                        </div>
                      </div>
                    </div>
                  ))
              )}
            </div>

            {(() => {
              const entityHistory = dueCollections.filter(
                (d) => d.type === historyEntity.type && d.entityId === historyEntity.id
              );
              const lastRecord = entityHistory[0];
              const currentDue = liveDueFor(historyEntity.type, historyEntity.id);
              if (!lastRecord) return null;
              const differs = Math.abs((Number(lastRecord.remainingDue) || 0) - currentDue) > 0.005;
              return (
                <p className="text-[11px] text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800 rounded-xl px-3 py-2">
                  {isBn
                    ? `শেষ আদায়ের পর বাকি ছিল ${formatCurrency(Number(lastRecord.remainingDue) || 0)}; বর্তমান বাকি ${formatCurrency(currentDue)}।${differs ? ' এই পার্থক্য ওই এন্ট্রির পরে লেখা বিক্রি, পারচেজ বা আদায় থেকে এসেছে।' : ' ইতিহাস ও বর্তমান বাকি মিলে গেছে।'}${historyIssue(lastRecord) ? ` নোট: ${historyIssue(lastRecord)}` : ''}`
                    : `Last collection left ${formatCurrency(Number(lastRecord.remainingDue) || 0)} due; current due is ${formatCurrency(currentDue)}.${differs ? ' The difference comes from sales/purchases or collections recorded after that entry.' : ' History and current balance agree.'}${historyIssue(lastRecord) ? ` Note: ${historyIssue(lastRecord)}` : ''}`}
                </p>
              );
            })()}

            <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex justify-between items-center">
              <button
                type="button"
                onClick={() => {
                  const match =
                    historyEntity.type === 'customer'
                      ? customers.find((c) => c.id === historyEntity.id)
                      : suppliers.find((s) => s.id === historyEntity.id);

                  if (match) {
                    setSelectedEntityForPay({
                      id: match.id,
                      name: match.name,
                      type: historyEntity.type,
                      currentDue: match.dueAmount,
                    });
                    setPayAmount(match.dueAmount);
                    setHistoryEntity(null);
                  }
                }}
                className="px-4 py-2 bg-[#ff5c01] hover:bg-[#e05100] text-white font-bold text-xs rounded-xl shadow-xs transition-all flex items-center gap-1.5 cursor-pointer"
              >
                <PlusCircle className="w-4 h-4" />
                <span>{isBn ? 'নতুন আদায় / পরিশোধ' : 'New Collection / Payment'}</span>
              </button>

              <button
                type="button"
                onClick={() => setHistoryEntity(null)}
                className="px-4 py-2 text-xs font-semibold text-slate-500 hover:text-slate-800"
              >
                {isBn ? 'বন্ধ করুন' : 'Close'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Due Collection / Payment Modal */}
      {selectedEntityForPay && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <div className="w-full max-w-sm bg-white dark:bg-slate-900 rounded-3xl p-6 border border-slate-200 dark:border-slate-800 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-2">
              <h3 className="font-bold text-sm text-slate-800 dark:text-slate-100">
                {selectedEntityForPay.type === 'customer' ? (isBn ? 'কাস্টমারের বাকি আদায় করুন' : 'Collect Customer Due') : isBn ? 'সাপ্লায়ারের বাকি পরিশোধ করুন' : 'Pay Supplier Debt'}
              </h3>
              <button
                aria-label={isBn ? 'বন্ধ করুন' : 'Close'}
                onClick={() => setSelectedEntityForPay(null)}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3 bg-slate-50 dark:bg-slate-800/80 rounded-2xl text-xs space-y-1">
              <p className="font-bold text-slate-800 dark:text-slate-100">{selectedEntityForPay.name}</p>
              <p className="text-slate-500">
                {isBn ? 'বর্তমান বাকি বাকি' : 'Current Due Balance'}:{' '}
                <span className="font-black text-rose-600">
                  {formatCurrency(liveCurrentDue)}
                </span>
              </p>
            </div>

            <form onSubmit={handleConfirmCollection} className="space-y-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  {isBn ? 'পরিশোধের অ্যামাউন্ট' : 'Payment Amount'} ({symbol})
                </label>
                <input
                  type="number"
                  min="0"
                  max={liveCurrentDue}
                  required
                  value={payAmount}
                  onChange={(e) => setPayAmount(Number(e.target.value))}
                  aria-invalid={isOverpayment}
                  aria-describedby="due-payment-hint"
                  className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl font-bold focus:outline-none focus:border-[#ff5c01]"
                />
                <p id="due-payment-hint" className={`mt-1 text-[11px] font-semibold ${isOverpayment ? 'text-rose-600 dark:text-rose-400' : 'text-slate-400'}`} role={isOverpayment ? 'alert' : undefined}>
                  {isOverpayment
                    ? isBn ? `অ্যামাউন্টটি বাকি বাকির চেয়ে বেশি — এটি ${formatCurrency(liveCurrentDue)}-এ সীমাবদ্ধ রাখা হবে। অতিরিক্ত পরিশোধ লেখা হবে না।` : `Amount exceeds the outstanding due — it will be clamped to ${formatCurrency(liveCurrentDue)}. Overpayment is not recorded.`
                    : isBn ? `এই পরিশোধের পর অবশিষ্ট বাকি: ${formatCurrency(Math.max(0, liveCurrentDue - payAmountClamped))}` : `Remaining due after this payment: ${formatCurrency(Math.max(0, liveCurrentDue - payAmountClamped))}`}
                </p>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  {isBn ? 'পরিশোধের মাধ্যম' : 'Payment Method'}
                </label>
                <select
                  value={payMethod}
                  onChange={(e) => setPayMethod(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl focus:outline-none focus:border-[#ff5c01]"
                >
                  <option value="Cash">{isBn ? 'নগদ' : 'Cash'}</option>
                  <option value="bKash/Mobile">{isBn ? 'বিকাশ / মোবাইল ব্যাংকিং' : 'bKash / Mobile Banking'}</option>
                  <option value="Bank">{isBn ? 'ব্যাংকে জমা' : 'Bank Deposit'}</option>
                  <option value="Card">{isBn ? 'কার্ডে পরিশোধ' : 'Card Payment'}</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">{isBn ? 'নোট (ঐচ্ছিক)' : 'Note (Optional)'}</label>
                <input
                  type="text"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder={isBn ? 'যেমন: বাকির আংশিক টাকা নগদে দিয়েছেন' : 'e.g. Paid partial cash due'}
                  className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl focus:outline-none focus:border-[#ff5c01]"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setSelectedEntityForPay(null)}
                  className="px-3 py-1.5 text-xs font-semibold text-slate-500"
                >
                  {isBn ? 'বাতিল' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  disabled={payAmountClamped <= 0}
                  className="px-5 py-2 bg-[#ff5c01] hover:bg-[#e05100] disabled:opacity-50 text-white font-bold text-xs rounded-xl shadow-md cursor-pointer"
                >
                  {isBn ? 'পরিশোধ কনফার্ম করুন' : 'Confirm Payment'} ({formatCurrency(payAmountClamped)})
                </button>
              </div>
            </form>
          </div>
        </div>
      )}


      {showAddDue && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <div className="w-full max-w-md bg-white dark:bg-slate-900 rounded-3xl p-6 border border-slate-200 dark:border-slate-800 space-y-4 shadow-2xl max-h-[92dvh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-sm text-slate-800 dark:text-slate-100">{isBn ? 'বাকি যোগ করুন (বিক্রি ছাড়া)' : 'Add Due (without a sale)'}</h3>
              <button aria-label={isBn ? 'বন্ধ করুন' : 'Close'} onClick={() => setShowAddDue(false)} className="p-1 rounded-xl text-slate-400 cursor-pointer"><X className="w-5 h-5" /></button>
            </div>
            <p className="text-[11px] text-slate-500">{isBn ? 'খাতার আগের বাকি যোগ করুন। এটা বিক্রি বা আয় হিসেবে যোগ হবে না, শুধু বাকি বাড়বে।' : 'Add a previous due from the ledger. It will not count as a sale or income; it only increases the due.'}</p>
            <form onSubmit={handleAddDue} className="space-y-3">
              <div>
                <label className="block text-xs font-bold mb-1">{isBn ? 'Customers' : 'Customer'}</label>
                <select value={addDueCustomerId} onChange={(e) => setAddDueCustomerId(e.target.value)} className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl">
                  <option value="__new__">{isBn ? '+ নতুন কাস্টমার' : '+ New Customer'}</option>
                  {customers.map((c) => (<option key={c.id} value={c.id}>{c.name}{c.phone ? ` (${c.phone})` : ''} — {isBn ? 'বাকি' : 'Due'} {formatCurrency(c.dueAmount || 0)}</option>))}
                </select>
              </div>
              {addDueCustomerId === '__new__' && (
                <>
                  <div><label className="block text-xs font-bold mb-1">{isBn ? 'নাম *' : 'Name *'}</label>
                  <input required value={addDueName} onChange={(e) => setAddDueName(e.target.value)} placeholder={isBn ? 'কাস্টমারের নাম' : 'Customer name'} className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl" /></div>
                  <div><label className="block text-xs font-bold mb-1">{isBn ? 'মোবাইল' : 'Phone'}</label>
                  <input value={addDuePhone} onChange={(e) => setAddDuePhone(e.target.value)} placeholder="01XXXXXXXXX" className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl" /></div>
                </>
              )}
              <div className="relative">
                <label className="block text-xs font-bold mb-1">{isBn ? 'Products' : 'Product'} <span className="font-semibold text-slate-400">{isBn ? '(ঐচ্ছিক)' : '(Optional)'}</span></label>
                <div className="flex gap-2">
                  <input
                    value={addDueProductSearch}
                    onChange={(e) => { setAddDueProductSearch(e.target.value); setShowProductList(true); if (addDueProduct && e.target.value !== addDueProduct.name) setAddDueProduct(null); }}
                    onFocus={() => setShowProductList(true)}
                    placeholder={isBn ? 'প্রোডাক্ট খুঁজুন...' : 'Search product...'}
                    className="flex-1 px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl"
                  />
                  {addDueProduct && (
                    <button type="button" onClick={clearDueProduct} className="px-3 py-2 text-xs font-bold text-rose-600 bg-rose-50 dark:bg-rose-950/50 rounded-xl cursor-pointer">{isBn ? 'বাদ দিন' : 'Remove'}</button>
                  )}
                </div>
                {showProductList && !addDueProduct && (
                  <div className="absolute z-20 mt-1 w-full max-h-52 overflow-y-auto bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-xl">
                    {filteredDueProducts.length === 0 ? (
                      <p className="px-3 py-2 text-xs text-slate-400">{isBn ? 'কোনো প্রোডাক্ট পাওয়া যায়নি' : 'No product found'}</p>
                    ) : filteredDueProducts.map((pr) => (
                      <button key={pr.id} type="button" onClick={() => selectDueProduct(pr)} className="w-full text-left px-3 py-2 text-xs hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer flex justify-between gap-2">
                        <span className="font-semibold text-slate-700 dark:text-slate-200">{pr.name}{pr.sku ? <span className="text-slate-400 font-normal"> ({pr.sku})</span> : null}</span>
                        <span className="text-slate-500 whitespace-nowrap">{formatCurrency(pr.sellingPrice || 0)}{pr.unit ? ` / ${pr.unit}` : ''}</span>
                      </button>
                    ))}
                  </div>
                )}
                {addDueProduct && (
                  <div className="mt-2 flex items-center gap-2">
                    <label className="text-xs font-bold">{isBn ? 'অ্যামাউন্ট' : 'Qty'}</label>
                    <input type="number" min="0" step="any" value={addDueProductQty || ''} onChange={(e) => { const q = Number(e.target.value); setAddDueProductQty(q); if (q > 0) setAddDueAmount(Math.round((Number(addDueProduct.sellingPrice) || 0) * q * 100) / 100); }} className="w-24 px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl" />
                    <span className="text-[11px] text-slate-500">{addDueProduct.unit || ''} × {formatCurrency(addDueProduct.sellingPrice || 0)}</span>
                  </div>
                )}
                <p className="mt-1 text-[11px] text-slate-400">{isBn ? 'প্রোডাক্ট দিলে টাকার অ্যামাউন্ট নিজে বসবে, চাইলে বদলানো যাবে। এটা শুধু খাতার রেকর্ড — স্টক কমবে না।' : 'Adding a product fills the amount automatically; you can still change it. This is only a ledger record — stock will not decrease.'}</p>
              </div>
              <div><label className="block text-xs font-bold mb-1">{isBn ? 'বাকির অ্যামাউন্ট' : 'Amount'} ({symbol}) *</label>
              <input required type="number" min="1" step="any" value={addDueAmount || ''} onChange={(e) => setAddDueAmount(Number(e.target.value))} placeholder="0" className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl" /></div>
              <div><label className="block text-xs font-bold mb-1">{isBn ? 'তারিখ' : 'Date'}</label>
              <input type="date" value={addDueDate} onChange={(e) => setAddDueDate(e.target.value)} className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl" /></div>
              <div><label className="block text-xs font-bold mb-1">{isBn ? 'ছোট নোট' : 'Short Note'} <span className="font-semibold text-slate-400">{isBn ? '(ঐচ্ছিক)' : '(Optional)'}</span></label>
              <input value={addDueNote} onChange={(e) => setAddDueNote(e.target.value)} maxLength={120} placeholder={isBn ? 'যেমন: আগের বাকি, ঈদের আগে দেবে...' : 'e.g. Previous due, will pay before Eid...'} className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl" />
              <p className="mt-1 text-[11px] text-slate-400">{isBn ? 'নোটটা কাস্টমারের বাকি খাতায় এই এন্ট্রির নিচে দেখাবে।' : 'The note will appear under this entry in the customer due ledger.'}</p></div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setShowAddDue(false)} className="px-3 py-1.5 text-xs font-semibold text-slate-500">{isBn ? 'বাতিল' : 'Cancel'}</button>
                <button type="submit" disabled={addDueAmount <= 0} className="px-5 py-2 bg-[#ff5c01] hover:bg-[#e05100] disabled:opacity-50 text-white font-bold text-xs rounded-xl shadow-md cursor-pointer">{isBn ? 'বাকি যোগ করুন' : 'Add Due'} ({formatCurrency(addDueAmount || 0)})</button>
              </div>
            </form>
          </div>
        </div>
      )}

      <DueLedgerModal
        customer={ledgerCustomer}
        onClose={() => setLedgerCustomer(null)}
        onCollect={(c) => { setLedgerCustomer(null); setSelectedEntityForPay({ id: c.id, name: c.name, type: 'customer', currentDue: c.dueAmount || 0 }); setPayAmount(c.dueAmount || 0); }}
        onShare={(c) => { setLedgerCustomer(null); setSelectedCustomerForShare(c); }}
      />

      {/* Share Customer Due Modal */}
      <ShareDueModal
        customer={selectedCustomerForShare}
        isOpen={Boolean(selectedCustomerForShare)}
        onClose={() => setSelectedCustomerForShare(null)}
      />
    </div>
  );
};

