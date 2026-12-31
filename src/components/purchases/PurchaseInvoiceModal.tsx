import React from 'react';
import { Purchase } from '../../types';
import { useApp } from '../../context/AppContext';
import { esc } from '../../utils/receipt';
import { X, Printer, Download, Share2, Building2, Phone, Calendar, ShoppingBag, CheckCircle, AlertCircle } from 'lucide-react';

interface PurchaseInvoiceModalProps {
  purchase: Purchase;
  onClose: () => void;
}

export const PurchaseInvoiceModal: React.FC<PurchaseInvoiceModalProps> = ({ purchase, onClose }) => {
  const { settings, suppliers, formatCurrency, language, formatNumber } = useApp();
  const isBn = language === 'bn';
  const payLabel = (m: string): string => isBn ? ({ Cash: 'নগদ', bKash: 'বিকাশ', Nagad: 'নগদ মোবাইল ব্যাংকিং', Rocket: 'রকেট', Bank: 'ব্যাংক', 'Bank Transfer': 'ব্যাংক ট্রান্সফার', Card: 'কার্ড', Mobile: 'মোবাইল ব্যাংকিং', Cheque: 'চেক', Other: 'অন্যান্য', 'bKash/Mobile': 'বিকাশ / মোবাইল ব্যাংকিং' } as Record<string, string>)[m] || m : m;

  const supplier = suppliers.find((s) => s.id === purchase.supplierId);

  const handlePrint = () => {
    const printWindow = window.open('', '_blank');
    if (!printWindow) {
      window.print();
      return;
    }

    const html = `
      <!DOCTYPE html>
      <html lang="${isBn ? 'bn' : 'en'}">
        <head>
          <title>${isBn ? 'পারচেজের ইনভয়েস' : 'Purchase Invoice'} - ${esc(purchase.purchaseNo)}</title>
          <meta charset="utf-8" />
          <style>
            @page { size: A4; margin: 15mm; }
            body { font-family: 'Hind Siliguri', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; color: #1e293b; padding: 20px; }
            .header { display: flex; justify-content: space-between; border-bottom: 2px solid #0f172a; padding-bottom: 16px; margin-bottom: 20px; }
            .brand-name { font-size: 24px; font-weight: 900; color: #0f172a; }
            .brand-sub { font-size: 12px; color: #64748b; margin-top: 4px; }
            .invoice-title { font-size: 20px; font-weight: 800; text-align: right; color: #2563eb; }
            .invoice-no { font-size: 13px; font-family: monospace; color: #475569; }
            .info-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 20px; margin-bottom: 24px; }
            .info-box { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 12px; font-size: 12px; }
            .info-box h4 { margin: 0 0 6px 0; font-size: 13px; color: #0f172a; text-transform: uppercase; font-weight: 800; }
            table { width: 100%; border-collapse: collapse; margin-bottom: 20px; font-size: 12px; }
            th { background: #0f172a; color: white; padding: 8px 10px; text-align: left; text-transform: uppercase; font-size: 11px; }
            td { padding: 8px 10px; border-bottom: 1px solid #e2e8f0; }
            .text-right { text-align: right; }
            .text-center { text-align: center; }
            .totals { margin-left: auto; width: 280px; font-size: 13px; }
            .totals-row { display: flex; justify-content: space-between; padding: 5px 0; border-bottom: 1px dashed #cbd5e1; }
            .totals-row.grand { font-weight: 900; font-size: 15px; border-bottom: 2px solid #0f172a; border-top: 2px solid #0f172a; color: #0f172a; margin-top: 6px; }
            .badge { display: inline-block; padding: 3px 8px; border-radius: 4px; font-size: 11px; font-weight: 800; }
            .badge-paid { background: #dcfce7; color: #166534; }
            .badge-due { background: #fee2e2; color: #991b1b; }
            .footer { margin-top: 40px; text-align: center; font-size: 11px; color: #94a3b8; border-top: 1px solid #e2e8f0; padding-top: 15px; }
          </style>
        </head>
        <body>
          <div class="header">
            <div>
              <div class="brand-name">${esc(settings.businessName || (isBn ? 'আমাদের ব্যবসা' : 'Business Suite'))}</div>
              <div class="brand-sub">${esc(settings.address || (isBn ? 'স্টক ও দোকান ম্যানেজমেন্ট' : 'Inventory & Store Management'))} | ${esc(settings.phone || '')}</div>
            </div>
            <div>
              <div class="invoice-title">${isBn ? 'পারচেজের ইনভয়েস' : 'PURCHASE INVOICE'}</div>
              <div class="invoice-no">${isBn ? 'ইনভয়েস নম্বর:' : 'Invoice #:'} ${esc(purchase.purchaseNo)}</div>
              <div class="brand-sub">${isBn ? 'তারিখ' : 'Date'}: ${esc(new Date(purchase.date).toLocaleDateString(isBn ? 'bn-BD' : 'en-GB'))}</div>
            </div>
          </div>

          <div class="info-grid">
            <div class="info-box">
              <h4>${isBn ? 'সাপ্লায়ারের তথ্য' : 'Supplier Information'}</h4>
              <div><strong>${isBn ? 'নাম:' : 'Name:'}</strong> ${esc(purchase.supplierName)}</div>
              ${supplier?.company ? `<div><strong>${isBn ? 'প্রতিষ্ঠান:' : 'Company:'}</strong> ${esc(supplier.company)}</div>` : ''}
              ${supplier?.mobile ? `<div><strong>${isBn ? 'মোবাইল:' : 'Phone:'}</strong> ${esc(supplier.mobile)}</div>` : ''}
              ${supplier?.address ? `<div><strong>${isBn ? 'ঠিকানা:' : 'Address:'}</strong> ${esc(supplier.address)}</div>` : ''}
            </div>
            <div class="info-box">
              <h4>${isBn ? 'পারচেজের ডিটেইলস' : 'Purchase Details'}</h4>
              <div><strong>${isBn ? 'পরিশোধের মাধ্যম:' : 'Payment Method:'}</strong> ${esc(payLabel(purchase.paymentMethod))}</div>
              <div><strong>${isBn ? 'অবস্থা:' : 'Status:'}</strong> ${esc(purchase.dueAmount > 0 ? (isBn ? 'আংশিক পরিশোধিত / বাকি আছে' : 'PARTIALLY PAID / DUE') : isBn ? 'সম্পূর্ণ পরিশোধিত' : 'PAID IN FULL')}</div>
              ${purchase.note ? `<div><strong>${isBn ? 'নোট:' : 'Note:'}</strong> ${esc(purchase.note)}</div>` : ''}
            </div>
          </div>

          <table>
            <thead>
              <tr>
                <th style="width: 40px;">#</th>
                <th>${isBn ? 'প্রোডাক্ট / প্রোডাক্টের ডিটেইলস' : 'Item / Product Description'}</th>
                <th class="text-center">${isBn ? 'অ্যামাউন্ট' : 'Quantity'}</th>
                <th class="text-right">${isBn ? 'কেনা দাম' : 'Buying Price'}</th>
                <th class="text-right">${isBn ? 'মোট' : 'Total'}</th>
              </tr>
            </thead>
            <tbody>
              ${purchase.items
                .map(
                  (item, idx) => `
                <tr>
                  <td class="text-center">${esc(formatNumber(idx + 1))}</td>
                  <td><strong>${esc(item.productName)}</strong></td>
                  <td class="text-center">${esc(formatNumber(item.quantity))} ${esc(item.unit || (isBn ? 'টি' : 'pcs'))}</td>
                  <td class="text-right">${esc(formatCurrency(item.buyingPrice || 0))}</td>
                  <td class="text-right"><strong>${esc(formatCurrency(item.total || 0))}</strong></td>
                </tr>
              `
                )
                .join('')}
            </tbody>
          </table>

          <div class="totals">
            <div class="totals-row">
              <span>${isBn ? 'উপমোট:' : 'Subtotal:'}</span>
              <span>${esc(formatCurrency(purchase.totalAmount || 0))}</span>
            </div>
            <div class="totals-row">
              <span>${isBn ? 'পরিশোধিত অ্যামাউন্ট:' : 'Paid Amount:'}</span>
              <span>${esc(formatCurrency(purchase.paidAmount || 0))}</span>
            </div>
            <div class="totals-row grand">
              <span>${isBn ? 'সাপ্লায়ারের বাকি বাকি:' : 'Supplier Due Balance:'}</span>
              <span>${esc(formatCurrency(purchase.dueAmount || 0))}</span>
            </div>
          </div>

          <div class="footer">
            <p>${isBn ? 'তৈরি করেছে' : 'Generated by'} ${esc(settings.businessName || (isBn ? 'ব্যবসায়িক ব্যবস্থা' : 'Business System'))} • ${isBn ? 'পারচেজ যাচাইয়ের অনুলিপি' : 'Purchase verification copy'}</p>
          </div>
        </body>
      </html>
    `;

    printWindow.document.open();
    printWindow.document.write(html);
    printWindow.document.close();
    printWindow.focus();
    setTimeout(() => {
      printWindow.print();
    }, 400);
  };

  const handleShare = () => {
    const text = isBn
      ? `পারচেজের ইনভয়েস: ${purchase.purchaseNo}\nসাপ্লায়ার: ${purchase.supplierName}\nতারিখ: ${new Date(purchase.date).toLocaleDateString('bn-BD')}\nমোট: ${formatCurrency(purchase.totalAmount || 0)}\nপরিশোধিত: ${formatCurrency(purchase.paidAmount || 0)}\nবাকি: ${formatCurrency(purchase.dueAmount || 0)}\nপ্রোডাক্ট: ${purchase.items.map((i) => `${i.productName} (${formatNumber(i.quantity)}টি)`).join(', ')}`
      : `PURCHASE INVOICE: ${purchase.purchaseNo}\nSupplier: ${purchase.supplierName}\nDate: ${new Date(purchase.date).toLocaleDateString()}\nTotal: ${formatCurrency(purchase.totalAmount || 0)}\nPaid: ${formatCurrency(purchase.paidAmount || 0)}\nDue: ${formatCurrency(purchase.dueAmount || 0)}\nItems: ${purchase.items.map((i) => `${i.productName} (${i.quantity}x)`).join(', ')}`;
    if (navigator.clipboard) {
      navigator.clipboard.writeText(text);
      alert(isBn ? 'পারচেজের ইনভয়েসের ডিটেইলস অনুলিপি করা হয়েছে!' : 'Purchase invoice details copied to clipboard!');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-xs overflow-y-auto">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl w-full max-w-2xl max-h-[90vh] flex flex-col shadow-2xl overflow-hidden my-auto animate-in fade-in zoom-in-95 duration-200">
        {/* Header */}
        <div className="p-5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between bg-slate-50/70 dark:bg-slate-800/40">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-blue-600/10 text-blue-600 flex items-center justify-center font-bold">
              <ShoppingBag className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-base font-black text-slate-800 dark:text-slate-100">
                  {isBn ? 'পারচেজের ইনভয়েস' : 'Purchase Invoice'}
                </h3>
                <span className="px-2 py-0.5 rounded-md bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-300 font-mono text-xs font-bold">
                  {purchase.purchaseNo}
                </span>
              </div>
              <p className="text-xs text-slate-500">
                {isBn ? 'সাপ্লায়ার' : 'Supplier'}: <span className="font-semibold text-slate-700 dark:text-slate-300">{purchase.supplierName}</span>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              onClick={handlePrint}
              className="p-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors"
              title={isBn ? 'ইনভয়েস ছাপুন' : 'Print Invoice'} aria-label={isBn ? 'ইনভয়েস ছাপুন' : 'Print Invoice'}
            >
              <Printer className="w-4 h-4" />
            </button>
            <button
              onClick={handleShare}
              className="p-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors"
              title={isBn ? 'সারসংক্ষেপ অনুলিপি করুন' : 'Copy Summary'} aria-label={isBn ? 'সারসংক্ষেপ অনুলিপি করুন' : 'Copy Summary'}
            >
              <Share2 className="w-4 h-4" />
            </button>
            <button
              aria-label={isBn ? 'বন্ধ করুন' : 'Close'}
              onClick={onClose}
              className="p-2 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Invoice Body */}
        <div className="p-6 overflow-y-auto space-y-6 text-xs text-slate-600 dark:text-slate-300">
          {/* Top Info Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/40 border border-slate-100 dark:border-slate-800 space-y-1.5">
              <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-400 block mb-1">
                {isBn ? 'সাপ্লায়ারের তথ্য' : 'Supplier Information'}
              </span>
              <p className="font-black text-sm text-slate-800 dark:text-slate-100">{purchase.supplierName}</p>
              {supplier?.company && (
                <p className="flex items-center gap-1 text-slate-500">
                  <Building2 className="w-3.5 h-3.5 text-slate-400" />
                  {supplier.company}
                </p>
              )}
              {supplier?.mobile && (
                <p className="flex items-center gap-1 text-slate-500">
                  <Phone className="w-3.5 h-3.5 text-slate-400" />
                  {supplier.mobile}
                </p>
              )}
            </div>

            <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/40 border border-slate-100 dark:border-slate-800 space-y-1.5">
              <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-400 block mb-1">
                {isBn ? 'ইনভয়েসের ডিটেইলস' : 'Invoice Details'}
              </span>
              <p className="flex items-center gap-1 text-slate-600 dark:text-slate-400">
                <Calendar className="w-3.5 h-3.5 text-slate-400" />
                {isBn ? 'তারিখ' : 'Date'}: <strong className="text-slate-700 dark:text-slate-200">{new Date(purchase.date).toLocaleString(isBn ? 'bn-BD' : 'en-GB')}</strong>
              </p>
              <p className="text-slate-600 dark:text-slate-400">
                {isBn ? 'পরিশোধের মাধ্যম' : 'Payment Method'}: <strong className="text-slate-700 dark:text-slate-200">{payLabel(purchase.paymentMethod)}</strong>
              </p>
              <div className="pt-1">
                {purchase.dueAmount > 0 ? (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-400 font-bold text-[11px]">
                    <AlertCircle className="w-3.5 h-3.5" />
                    {isBn ? 'বাকি বাকি' : 'Due Pending'}: {formatCurrency(purchase.dueAmount || 0)}
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-400 font-bold text-[11px]">
                    <CheckCircle className="w-3.5 h-3.5" />
                    {isBn ? 'সম্পূর্ণ পরিশোধিত' : 'Paid in Full'}
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Items Table */}
          <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 overflow-hidden">
            <table className="w-full text-left">
              <thead className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200/80 dark:border-slate-800 text-[11px] font-bold text-slate-500 uppercase">
                <tr>
                  <th className="p-3">#</th>
                  <th className="p-3">{isBn ? 'প্রোডাক্টের নাম' : 'Product Name'}</th>
                  <th className="p-3 text-center">{isBn ? 'অ্যামাউন্ট' : 'Quantity'}</th>
                  <th className="p-3 text-right">{isBn ? 'কেনা দাম' : 'Buying Price'}</th>
                  <th className="p-3 text-right">{isBn ? 'সারির মোট' : 'Line Total'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {purchase.items.map((item, idx) => (
                  <tr key={idx} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/20">
                    <td className="p-3 text-slate-400 font-mono">{formatNumber(idx + 1)}</td>
                    <td className="p-3 font-bold text-slate-800 dark:text-slate-100">{item.productName}</td>
                    <td className="p-3 text-center font-semibold">
                      {formatNumber(item.quantity)} <span className="text-[11px] text-slate-400">{item.unit || (isBn ? 'টি' : 'pcs')}</span>
                    </td>
                    <td className="p-3 text-right font-mono">
                      {formatCurrency(item.buyingPrice || 0)}
                    </td>
                    <td className="p-3 text-right font-bold text-slate-800 dark:text-slate-100 font-mono">
                      {formatCurrency(item.total || 0)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Totals & Notes */}
          <div className="flex flex-col sm:flex-row justify-between gap-4 pt-2">
            <div className="text-xs text-slate-500 max-w-sm">
              {purchase.note && (
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-100 dark:border-slate-800">
                  <strong className="text-slate-700 dark:text-slate-300 block mb-1">{isBn ? 'ইনভয়েসের নোট:' : 'Invoice Notes:'}</strong>
                  <p>{purchase.note}</p>
                </div>
              )}
            </div>

            <div className="w-full sm:w-64 space-y-2 p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/40 border border-slate-100 dark:border-slate-800">
              <div className="flex justify-between font-medium">
                <span className="text-slate-500">{isBn ? 'মোট পারচেজ:' : 'Total Purchase:'}</span>
                <span className="font-bold text-slate-800 dark:text-slate-100">{formatCurrency(purchase.totalAmount || 0)}</span>
              </div>
              <div className="flex justify-between font-medium">
                <span className="text-slate-500">{isBn ? 'পরিশোধিত অ্যামাউন্ট:' : 'Paid Amount:'}</span>
                <span className="font-bold text-emerald-600 dark:text-emerald-400">{formatCurrency(purchase.paidAmount || 0)}</span>
              </div>
              <div className="pt-2 border-t border-slate-200 dark:border-slate-700 flex justify-between font-black text-sm">
                <span className="text-slate-700 dark:text-slate-300">{isBn ? 'সাপ্লায়ারের বাকি:' : 'Supplier Due:'}</span>
                <span className={purchase.dueAmount > 0 ? 'text-rose-600 dark:text-rose-400' : 'text-slate-500'}>
                  {formatCurrency(purchase.dueAmount || 0)}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Modal Footer */}
        <div className="p-4 border-t border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 flex items-center justify-end gap-3">
          <button
            onClick={onClose}
            className="px-4 py-2 rounded-xl text-xs font-bold text-slate-600 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors"
          >
            {isBn ? 'বন্ধ করুন' : 'Close'}
          </button>
          <button
            onClick={handlePrint}
            className="px-4 py-2 rounded-xl text-xs font-black bg-blue-600 hover:bg-blue-700 text-white shadow-xs flex items-center gap-1.5 transition-all"
          >
            <Printer className="w-4 h-4" />
            {isBn ? 'ইনভয়েস ছাপুন' : 'Print Invoice'}
          </button>
        </div>
      </div>
    </div>
  );
};
