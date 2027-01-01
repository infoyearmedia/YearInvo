import React, { useEffect, useState } from 'react';
import { useApp } from '../../context/AppContext';
import { supabase } from '../../lib/supabase';
import type { Customer, Sale } from '../../types';
import { getCustomerStoreName } from '../../utils/brand';
import {
  CheckCircle,
  AlertCircle,
  Printer,
  RefreshCw,
  Phone,
  Mail,
  MapPin,
  Calendar,
  FileText,
  DollarSign,
  TrendingDown,
  ArrowLeft,
  ExternalLink,
  ShieldCheck,
  Send,
} from 'lucide-react';

interface LivePublicViewProps {
  dueCustomerId?: string | null;
  invoiceNo?: string | null;
  onExitLiveView?: () => void;
}

export const LivePublicView: React.FC<LivePublicViewProps> = ({
  dueCustomerId,
  invoiceNo,
  onExitLiveView,
}) => {
  const { customers, sales, dueCollections, settings, user, language, formatCurrency } = useApp();
  const isBn = language === 'bn';
  const payLabel = (m?: string) => !isBn ? (m === 'bKash/Mobile' ? 'Mobile Banking' : (m || 'Cash')) : ({ Cash: 'নগদ', 'bKash/Mobile': 'মোবাইল ব্যাংকিং', 'Mobile Banking': 'মোবাইল ব্যাংকিং', Card: 'কার্ড', 'Bank Transfer': 'ব্যাংক স্থানান্তর', Due: 'বাকি', 'Due/Credit': 'বাকি', COD: 'COD' } as Record<string,string>)[m || 'Cash'] || m;
  const dateLocale = isBn ? 'bn-BD' : undefined;

  // Public (logged-out) visitors have empty context data, so fetch the
  // statement via the public RPCs when the requested customer/invoice
  // is not already in this browser's (signed-in owner's) data.
  const [publicCustomer, setPublicCustomer] = useState<Customer | null>(null);
  const [publicSales, setPublicSales] = useState<Sale[]>([]);
  const [publicInvoice, setPublicInvoice] = useState<Sale | null>(null);
  const [publicStore, setPublicStore] = useState<{ brandName?: string; phone?: string; email?: string; address?: string } | null>(null);
  const [publicChecked, setPublicChecked] = useState(false);

  // 1. If customer due statement mode
  const contextCustomer = dueCustomerId
    ? customers.find(
        (c) =>
          c.id.toLowerCase() === dueCustomerId.toLowerCase() ||
          (c.phone && c.phone.replace(/[^0-9]/g, '').includes(dueCustomerId.replace(/[^0-9]/g, '')))
      )
    : null;

  // 2. If single invoice view mode
  const contextInvoice = invoiceNo
    ? sales.find((s) => s.invoiceNo.toLowerCase() === invoiceNo.toLowerCase())
    : null;

  useEffect(() => {
    let cancelled = false;
    // Public data comes ONLY from the get_public_invoice / get_public_due
    // RPCs (audit 38): no direct table reads, so anon visitors can never
    // enumerate customers/sales/users. The RPC returns just the minimal
    // statement/invoice fields for the exact link that was shared.
    const pick = (o: any, ...keys: string[]) => {
      for (const k of keys) if (o && o[k] !== undefined && o[k] !== null) return o[k];
      return undefined;
    };
    const num = (v: any) => Number(v) || 0;
    const unwrap = (data: any) => (Array.isArray(data) ? data[0] : data);
    const callRpc = async (fn: string, argSets: Record<string, string>[]) => {
      for (const args of argSets) {
        const { data, error } = await (supabase as any).rpc(fn, args);
        if (!error && data) return unwrap(data);
      }
      return null;
    };
    const mapStore = (root: any) => {
      const st = pick(root, 'store', 'shop', 'business') || root;
      const brandName = pick(st, 'brandName', 'brand_name', 'storeName', 'store_name', 'name');
      if (brandName || pick(st, 'phone', 'email')) {
        setPublicStore({
          brandName: brandName || '',
          phone: pick(st, 'phone', 'mobile') || '',
          email: pick(st, 'email') || '',
          address: pick(st, 'address', 'storeAddress', 'store_address') || '',
        });
      }
    };
    const mapSale = (r: any): Sale =>
      ({
        id: String(pick(r, 'id', 'saleId', 'sale_id') || pick(r, 'invoiceNo', 'invoice_no') || ''),
        invoiceNo: String(pick(r, 'invoiceNo', 'invoice_no', 'invoiceNumber') || ''),
        date: pick(r, 'date', 'createdAt', 'created_at') || new Date().toISOString(),
        total: num(pick(r, 'total', 'grandTotal', 'grand_total')),
        paidAmount: num(pick(r, 'paidAmount', 'paid_amount', 'paid')),
        dueAmount: num(pick(r, 'dueAmount', 'due_amount', 'due')),
        paymentMethod: pick(r, 'paymentMethod', 'payment_method', 'method') || 'Cash',
        customerName: pick(r, 'customerName', 'customer_name') || '',
        subtotal: num(pick(r, 'subtotal', 'subTotal')),
        discount: num(pick(r, 'discount')),
        tax: num(pick(r, 'tax')),
        items: (pick(r, 'items', 'lineItems', 'line_items') || []).map((it: any) => ({
          productName: pick(it, 'productName', 'product_name', 'name') || (isBn ? 'Products' : 'Item'),
          quantity: num(pick(it, 'quantity', 'qty')) || 1,
          sellingPrice: num(pick(it, 'sellingPrice', 'selling_price', 'price', 'unitPrice', 'unit_price')),
          total: num(pick(it, 'total', 'lineTotal', 'line_total', 'amount')),
        })),
      }) as Sale;

    const loadPublic = async () => {
      try {
        if (dueCustomerId && !contextCustomer) {
          const root = await callRpc('get_public_due', [
            { p_customer_id: dueCustomerId },
            { customer_id: dueCustomerId },
            { p_due_customer_id: dueCustomerId },
            { p_customer: dueCustomerId },
          ]);
          if (root && !cancelled) {
            const c = pick(root, 'customer') || root;
            setPublicCustomer({
              id: String(pick(c, 'id', 'customerId', 'customer_id') || dueCustomerId),
              name: pick(c, 'name', 'customerName', 'customer_name') || (isBn ? 'Customers' : 'Customer'),
              phone: pick(c, 'phone', 'mobile') || '',
              address: pick(c, 'address') || '',
              dueAmount: num(pick(c, 'dueAmount', 'due_amount', 'totalDue', 'total_due', 'balance', 'outstanding')),
              totalDue: num(pick(c, 'totalDue', 'total_due', 'dueAmount', 'due_amount', 'balance', 'outstanding')),
            } as unknown as Customer);
            const rows = pick(root, 'sales', 'invoices', 'transactions', 'history') || [];
            setPublicSales(Array.isArray(rows) ? rows.map(mapSale) : []);
            mapStore(root);
          }
        } else if (invoiceNo && !contextInvoice) {
          const root = await callRpc('get_public_invoice', [
            { p_invoice_number: invoiceNo },
            { p_invoice_no: invoiceNo },
            { invoice_no: invoiceNo },
            { p_invoice: invoiceNo },
            { invoice: invoiceNo },
          ]);
          if (root && !cancelled) {
            setPublicInvoice(mapSale(pick(root, 'invoice', 'sale') || root));
            mapStore(root);
          }
        }
      } catch {
        // Keep the existing Not Found state; a failed public fetch must
        // never break the page.
      }
      if (!cancelled) setPublicChecked(true);
    };
    loadPublic();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dueCustomerId, invoiceNo]);

  const targetCustomer = contextCustomer || publicCustomer;

  const rawBrand = settings.brandName || user?.brandName || publicStore?.brandName || '';
  const storeName = getCustomerStoreName(rawBrand) || rawBrand || (isBn ? 'YearInvo খুচরা দোকান' : 'YearInvo Retail');
  const storePhone = settings.phone || user?.mobile || publicStore?.phone || '';
  const storeEmail = settings.email || user?.email || publicStore?.email || '';
  const storeAddress = settings.storeAddress || user?.storeAddress || publicStore?.address || '';

  // Filter sales & collections for target customer
  const customerSales = contextCustomer
    ? sales.filter(
        (s) =>
          (s.customerId && s.customerId === contextCustomer.id) ||
          (s.customerName && s.customerName.toLowerCase() === contextCustomer.name.toLowerCase())
      )
    : publicSales;

  const customerCollections = targetCustomer
    ? dueCollections.filter((d) => d.entityId === targetCustomer.id && d.type === 'customer')
    : [];

  // Calculate live dynamic due amount
  const liveDueBalance = targetCustomer ? targetCustomer.dueAmount ?? targetCustomer.totalDue ?? 0 : 0;

  const targetInvoice = contextInvoice || publicInvoice;

  const showLoading =
    !publicChecked && ((dueCustomerId && !targetCustomer) || (invoiceNo && !targetInvoice));

  const handlePrint = () => {
    window.print();
  };

  const whatsappStoreUrl = storePhone
    ? `https://api.whatsapp.com/send?phone=${storePhone.replace(/[^0-9]/g, '')}&text=${encodeURIComponent(
        isBn ? `আসসালামু আলাইকুম ${storeName}, আমি আমার সরাসরি হিসাব স্টেটমেন্ট দেখছি। আমার বর্তমান বাকি ${formatCurrency(liveDueBalance)}।` : `Hello ${storeName}, I am viewing my live account statement. My current balance is ${formatCurrency(liveDueBalance)}.`
      )}`
    : '#';

  return (
    <div className="min-h-screen bg-slate-100 dark:bg-slate-950 text-slate-800 dark:text-slate-100 font-sans p-3 sm:p-6 lg:p-8 flex flex-col items-center">
      {/* Top Banner indicating Live Connection */}
      <div className="w-full max-w-4xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl shadow-xl overflow-hidden mb-6">
        <div className="bg-gradient-to-r from-emerald-600 to-teal-600 text-white px-5 py-3 flex items-center justify-between text-xs font-extrabold shadow-sm flex-wrap gap-2">
          <div className="flex items-center gap-2">
            <span className="relative flex h-2.5 w-2.5">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-300 opacity-75"></span>
              <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-white"></span>
            </span>
            <span>{isBn ? 'কাস্টমার স্টেটমেন্ট' : 'CUSTOMER STATEMENT'}</span>
            <span className="hidden sm:inline-block opacity-80 font-normal">{isBn ? '| দোকানের ক্লাউড রেকর্ড থেকে সরাসরি তথ্য' : '| Live data from the store’s cloud records'}</span>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => window.location.reload()}
              className="px-2.5 py-1 bg-white/20 hover:bg-white/30 rounded-lg text-[11px] transition-colors flex items-center gap-1 cursor-pointer"
            >
              <RefreshCw className="w-3 h-3" />
              <span>{isBn ? 'আবার লোড করুন' : 'Refresh'}</span>
            </button>
            {onExitLiveView && (
              <button
                onClick={onExitLiveView}
                className="px-2.5 py-1 bg-white text-emerald-800 hover:bg-emerald-50 rounded-lg text-[11px] transition-colors flex items-center gap-1 cursor-pointer font-black"
              >
                <ArrowLeft className="w-3 h-3" />
                <span>{isBn ? 'দোকান ম্যানেজমেন্টের অ্যাপ' : 'Store Admin App'}</span>
              </button>
            )}
          </div>
        </div>

        {/* Store Header Branding */}
        <div className="p-6 sm:p-8 border-b border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 bg-slate-50/50 dark:bg-slate-900/50">
          <div className="space-y-1">
            <h1 className="text-2xl sm:text-3xl font-black text-slate-900 dark:text-white">{storeName}</h1>
            <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500 dark:text-slate-400 font-medium pt-1">
              {storePhone && (
                <span className="flex items-center gap-1">
                  <Phone className="w-3.5 h-3.5 text-slate-400" />
                  {storePhone}
                </span>
              )}
              {storeEmail && (
                <span className="flex items-center gap-1">
                  <Mail className="w-3.5 h-3.5 text-slate-400" />
                  {storeEmail}
                </span>
              )}
              {storeAddress && (
                <span className="flex items-center gap-1">
                  <MapPin className="w-3.5 h-3.5 text-slate-400" />
                  {storeAddress}
                </span>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={handlePrint}
              className="px-4 py-2.5 rounded-2xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 font-extrabold text-xs shadow-md hover:opacity-90 transition-all flex items-center gap-2 cursor-pointer"
            >
              <Printer className="w-4 h-4" />
              <span>{isBn ? 'স্টেটমেন্ট ছাপুন' : 'Print Statement'}</span>
            </button>
          </div>
        </div>

        {/* CONTENT AREA: 1. Customer Due Statement */}
        {dueCustomerId && (
          <div className="p-6 sm:p-8 space-y-6">
            {showLoading ? (
              <div className="p-8 text-center bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl space-y-2">
                <RefreshCw className="w-8 h-8 text-slate-400 mx-auto animate-spin" />
                <h3 className="font-bold text-sm text-slate-700 dark:text-slate-200">{isBn ? 'স্টেটমেন্ট লোড হচ্ছে…' : 'Loading statement…'}</h3>
              </div>
            ) : !targetCustomer ? (
              <div className="p-8 text-center bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 rounded-2xl space-y-2">
                <AlertCircle className="w-8 h-8 text-rose-500 mx-auto" />
                <h3 className="font-bold text-sm text-rose-800 dark:text-rose-200">{isBn ? 'কাস্টমারের স্টেটমেন্ট পাওয়া যায়নি' : 'Customer Statement Not Found'}</h3>
                <p className="text-xs text-rose-600 dark:text-rose-400">
                  {isBn ? `চাওয়া সরাসরি কাস্টমারের আইডিটি নেই অথবা সরিয়ে ফেলা হয়ে থাকতে পারে। অনুগ্রহ করে লিংকটি যাচাই করুন বা ${storeName}-এর সঙ্গে যোগাযোগ করুন।` : <>The requested live customer ID does not exist or may have been removed. Please check the link or contact {storeName}.</>}
                </p>
              </div>
            ) : (
              <>
                {/* Customer Account Summary Card */}
                <div className="p-6 rounded-3xl bg-slate-900 dark:bg-slate-800 text-white shadow-xl flex flex-col md:flex-row justify-between items-start md:items-center gap-6">
                  <div className="space-y-2">
                    <span className="px-3 py-1 rounded-full text-[10px] font-extrabold tracking-wider uppercase bg-[#ff5c01] text-white">
                      {isBn ? 'কাস্টমারের সরাসরি হিসাব' : 'Customer Live Account'}
                    </span>
                    <h2 className="text-2xl font-black">{targetCustomer.name}</h2>
                    <p className="text-xs text-slate-300 font-mono">
                      {isBn ? 'ফোন:' : 'Phone:'} {targetCustomer.phone || (isBn ? 'নেই' : 'N/A')} • {isBn ? 'ঠিকানা:' : 'Address:'} {targetCustomer.address || (isBn ? 'নেই' : 'N/A')}
                    </p>
                  </div>

                  {/* Live Outstanding Due Balance Box */}
                  <div className="p-4 sm:p-5 rounded-2xl bg-white/10 backdrop-blur-md border border-white/20 text-right min-w-[220px]">
                    <span className="text-[11px] font-bold text-slate-300 uppercase tracking-wider block">
                      {isBn ? 'সরাসরি বাকির অ্যামাউন্ট' : 'Live Outstanding Balance'}
                    </span>
                    <h3 className={`text-3xl font-black mt-1 ${liveDueBalance > 0 ? 'text-rose-400' : 'text-emerald-400'}`}>
                      {formatCurrency(liveDueBalance)}
                    </h3>
                    <div className="mt-2 flex items-center justify-end gap-1.5">
                      {liveDueBalance > 0 ? (
                        <span className="inline-flex items-center gap-1 text-[10px] font-bold text-rose-300 bg-rose-500/20 px-2 py-0.5 rounded-md">
                          <AlertCircle className="w-3 h-3" /> {isBn ? 'বাকি আছে' : 'Due Pending'}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-300 bg-emerald-500/20 px-2 py-0.5 rounded-md">
                          <CheckCircle className="w-3 h-3" /> {isBn ? 'সম্পূর্ণ পরিশোধিত' : 'Fully Clear'}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {/* Quick WhatsApp Contact Link */}
                {storePhone && (
                  <div className="flex justify-end">
                    <a
                      href={whatsappStoreUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-white text-xs font-bold transition-all flex items-center gap-2 shadow-sm"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>{isBn ? `WhatsApp-এ ${storeName}-কে বার্তা পাঠান` : `Message ${storeName} on WhatsApp`}</span>
                    </a>
                  </div>
                )}

                {/* Live Sales & Invoice History Table */}
                <div className="space-y-3">
                  <h3 className="font-extrabold text-sm text-slate-900 dark:text-white flex items-center gap-2">
                    <FileText className="w-4 h-4 text-[#ff5c01]" />
                    <span>{isBn ? 'সরাসরি লেনদেন ও কেনাকাটার ইতিহাস' : 'Live Transaction & Purchases History'} ({customerSales.length})</span>
                  </h3>

                  <div className="overflow-x-auto rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-50 dark:bg-slate-800 text-slate-500 font-bold uppercase">
                        <tr>
                          <th className="p-3.5">{isBn ? 'ইনভয়েস নম্বর' : 'Invoice No'}</th>
                          <th className="p-3.5">{isBn ? 'তারিখ ও সময়' : 'Date & Time'}</th>
                          <th className="p-3.5 text-right">{isBn ? 'মোট' : 'Total'}</th>
                          <th className="p-3.5 text-right">{isBn ? 'পরিশোধিত' : 'Paid'}</th>
                          <th className="p-3.5 text-right">{isBn ? 'বাকির অ্যামাউন্ট' : 'Due Balance'}</th>
                          <th className="p-3.5 text-center">{isBn ? 'অবস্থা' : 'Status'}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-medium">
                        {customerSales.length === 0 ? (
                          <tr>
                            <td colSpan={6} className="p-6 text-center text-slate-400">
                              {isBn ? 'এই কাস্টমারের কোনো কেনাকাটার রেকর্ড পাওয়া যায়নি।' : 'No purchase records found for this customer.'}
                            </td>
                          </tr>
                        ) : (
                          customerSales.map((s) => (
                            <tr key={s.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                              <td className="p-3.5 font-mono font-bold text-slate-900 dark:text-white">{s.invoiceNo}</td>
                              <td className="p-3.5 text-slate-500 font-mono text-[11px]">
                                {new Date(s.date).toLocaleString(dateLocale)}
                              </td>
                              <td className="p-3.5 text-right font-bold">{formatCurrency(s.total)}</td>
                              <td className="p-3.5 text-right text-emerald-600 dark:text-emerald-400 font-bold">
                                {formatCurrency(s.paidAmount)}
                              </td>
                              <td className="p-3.5 text-right text-rose-600 dark:text-rose-400 font-black">
                                {formatCurrency(s.dueAmount)}
                              </td>
                              <td className="p-3.5 text-center">
                                <span className={`px-2 py-0.5 rounded-md text-[10px] font-bold ${
                                  s.dueAmount > 0
                                    ? 'bg-rose-500/10 text-rose-600 dark:text-rose-400'
                                    : 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                                }`}>
                                  {s.dueAmount > 0 ? (isBn ? 'বাকি আছে' : 'Due Pending') : (isBn ? 'পরিশোধিত' : 'Paid')}
                                </span>
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Live Payment Collections Received History */}
                {customerCollections.length > 0 && (
                  <div className="space-y-3">
                    <h3 className="font-extrabold text-sm text-slate-900 dark:text-white flex items-center gap-2">
                      <TrendingDown className="w-4 h-4 text-emerald-500" />
                      <span>{isBn ? 'পাওয়া পেমেন্ট আদায়' : 'Payment Collections Received'} ({customerCollections.length})</span>
                    </h3>

                    <div className="overflow-x-auto rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-slate-50 dark:bg-slate-800 text-slate-500 font-bold uppercase">
                          <tr>
                            <th className="p-3.5">{isBn ? 'তারিখ' : 'Date'}</th>
                            <th className="p-3.5">{isBn ? 'মাধ্যম' : 'Method'}</th>
                            <th className="p-3.5 text-right">{isBn ? 'আদায় করা টাকা' : 'Amount Collected'}</th>
                            <th className="p-3.5">{isBn ? 'নোট' : 'Note'}</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-medium">
                          {customerCollections.map((col) => (
                            <tr key={col.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                              <td className="p-3.5 font-mono text-slate-500 text-[11px]">
                                {new Date(col.date).toLocaleString(dateLocale)}
                              </td>
                              <td className="p-3.5 font-bold text-slate-800 dark:text-slate-200">{payLabel(col.paymentMethod)}</td>
                              <td className="p-3.5 text-right font-black text-emerald-600 dark:text-emerald-400">
                                + {formatCurrency(col.amountPaid)}
                              </td>
                              <td className="p-3.5 text-slate-400 text-[11px]">{col.note || (isBn ? 'বাকির টাকা আদায়' : 'Due payment collection')}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        )}

        {/* CONTENT AREA: 2. Single Digital Invoice View */}
        {invoiceNo && !dueCustomerId && (
          <div className="p-6 sm:p-8 space-y-6">
            {showLoading ? (
              <div className="p-8 text-center bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl space-y-2">
                <RefreshCw className="w-8 h-8 text-slate-400 mx-auto animate-spin" />
                <h3 className="font-bold text-sm text-slate-700 dark:text-slate-200">{isBn ? 'ইনভয়েস লোড হচ্ছে…' : 'Loading invoice…'}</h3>
              </div>
            ) : !targetInvoice ? (
              <div className="p-8 text-center bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 rounded-2xl space-y-2">
                <AlertCircle className="w-8 h-8 text-rose-500 mx-auto" />
                <h3 className="font-bold text-sm text-rose-800 dark:text-rose-200">{isBn ? `ইনভয়েস #${invoiceNo} পাওয়া যায়নি` : `Invoice #${invoiceNo} Not Found`}</h3>
                <p className="text-xs text-rose-600 dark:text-rose-400">
                  {isBn ? 'চাওয়া সরাসরি ইনভয়েস নম্বরটি খুঁজে পাওয়া যায়নি।' : 'The requested live invoice number could not be located.'}
                </p>
              </div>
            ) : (
              <div className="max-w-2xl mx-auto bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-6 sm:p-8 space-y-6 shadow-md">
                {/* Receipt Header */}
                <div className="text-center space-y-1 border-b border-slate-100 dark:border-slate-800 pb-4">
                  <h2 className="text-xl font-black text-slate-900 dark:text-white uppercase">{storeName}</h2>
                  <p className="text-xs text-slate-500 font-mono">{isBn ? 'ইনভয়েস' : 'Invoice'} #{targetInvoice.invoiceNo}</p>
                  <p className="text-[11px] text-slate-400">
                    {new Date(targetInvoice.date).toLocaleString(dateLocale)}
                  </p>
                </div>

                {/* Items List */}
                <div className="space-y-2">
                  <h4 className="text-xs font-bold text-slate-500 uppercase tracking-wider">{isBn ? 'অর্ডারের প্রোডাক্ট' : 'Order Items'}</h4>
                  <div className="divide-y divide-slate-100 dark:divide-slate-800">
                    {targetInvoice.items.map((item, idx) => (
                      <div key={idx} className="py-2.5 flex justify-between items-center text-xs">
                        <div>
                          <p className="font-bold text-slate-800 dark:text-slate-200">{item.productName}</p>
                          <p className="text-[10px] text-slate-400 font-mono">
                            {item.quantity} x {formatCurrency(item.sellingPrice)}
                          </p>
                        </div>
                        <span className="font-black text-slate-900 dark:text-white">
                          {formatCurrency(item.total)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Calculations */}
                <div className="border-t border-slate-100 dark:border-slate-800 pt-4 space-y-1.5 text-xs font-medium">
                  <div className="flex justify-between text-slate-500">
                    <span>{isBn ? 'উপমোট' : 'Subtotal'}</span>
                    <span>{formatCurrency(targetInvoice.subtotal)}</span>
                  </div>
                  {targetInvoice.discount > 0 && (
                    <div className="flex justify-between text-emerald-600">
                      <span>{isBn ? 'ছাড়' : 'Discount'}</span>
                      <span>- {formatCurrency(targetInvoice.discount)}</span>
                    </div>
                  )}
                  {targetInvoice.tax > 0 && (
                    <div className="flex justify-between text-slate-500">
                      <span>{isBn ? 'কর' : 'Tax'}</span>
                      <span>+ {formatCurrency(targetInvoice.tax)}</span>
                    </div>
                  )}
                  <div className="flex justify-between text-sm font-black text-slate-900 dark:text-white pt-2 border-t border-slate-200 dark:border-slate-700">
                    <span>{isBn ? 'সর্বমোট' : 'Grand Total'}</span>
                    <span>{formatCurrency(targetInvoice.total)}</span>
                  </div>
                  <div className="flex justify-between text-emerald-600 font-bold">
                    <span>{isBn ? 'পরিশোধিত টাকা' : 'Paid Amount'}</span>
                    <span>{formatCurrency(targetInvoice.paidAmount)}</span>
                  </div>
                  <div className={`flex justify-between font-black text-sm pt-1 ${targetInvoice.dueAmount > 0 ? 'text-rose-600' : 'text-emerald-600'}`}>
                    <span>{isBn ? 'বাকি' : 'Remaining Due'}</span>
                    <span>{formatCurrency(targetInvoice.dueAmount)}</span>
                  </div>
                  <div className="flex justify-between text-slate-600 dark:text-slate-300 font-bold">
                    <span>{isBn ? 'পেমেন্ট মাধ্যম' : 'Payment Method'}</span>
                    <span>{payLabel(targetInvoice.paymentMethod)}</span>
                  </div>
                  <div className="flex justify-between text-slate-600 dark:text-slate-300 font-bold">
                    <span>{isBn ? 'পেমেন্ট অবস্থা' : 'Payment Status'}</span>
                    <span>{targetInvoice.dueAmount > 0 ? (targetInvoice.paidAmount > 0 ? (isBn ? 'আংশিক পরিশোধিত' : 'Partially Paid') : (isBn ? 'বাকি' : 'Due')) : (isBn ? 'সম্পূর্ণ পরিশোধিত' : 'Fully Paid')}</span>
                  </div>
                </div>

                {/* Status Badge */}
                <div className="pt-2 text-center">
                  <span className={`px-4 py-1.5 rounded-full text-xs font-black uppercase tracking-wider inline-flex items-center gap-1.5 ${
                    targetInvoice.dueAmount > 0
                      ? 'bg-rose-500/10 text-rose-600 border border-rose-500/20'
                      : 'bg-emerald-500/10 text-emerald-600 border border-emerald-500/20'
                  }`}>
                    <ShieldCheck className="w-4 h-4" />
                    {targetInvoice.dueAmount > 0 ? (isBn ? 'আংশিক পেমেন্ট (বাকি আছে)' : 'Partial Payment (Due Outstanding)') : (isBn ? 'যাচাইকৃত সম্পূর্ণ পরিশোধিত' : 'Verified Fully Paid')}
                  </span>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Footer */}
        <div className="p-4 bg-slate-50 dark:bg-slate-900/80 border-t border-slate-100 dark:border-slate-800 text-center text-[11px] text-slate-400 font-medium">
          {isBn ? <>Year Media-র <strong className="text-slate-700 dark:text-slate-300">YearInvo</strong> দ্বারা পরিচালিত • যাচাইকৃত সরাসরি স্টেটমেন্টের পোর্টাল</> : <>Powered by <strong className="text-slate-700 dark:text-slate-300">YearInvo</strong> by Year Media • Verified Live Statement Portal</>}
        </div>
      </div>
    </div>
  );
};
