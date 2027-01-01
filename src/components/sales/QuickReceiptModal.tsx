import React, { useEffect, useRef, useState } from 'react';
import { Sale } from '../../types';
import { useApp } from '../../context/AppContext';
import { ReceiptModal } from '../pos/ReceiptModal';
import { ShareInvoiceModal } from './ShareInvoiceModal';
import { getCustomerStoreName } from '../../utils/brand';
import { publicInvoiceUrl, printThermalReceipt, type ThermalWidth } from '../../utils/receipt';
import { isAutoPrintEnabled } from '../../utils/autoPrint';
import { CheckCircle, Eye, Share2, X } from 'lucide-react';

interface QuickReceiptModalProps {
  sale: Sale | null;
  isOpen: boolean;
  onClose: () => void;
  mode?: 'quicksale' | 'pos';
}

export const QuickReceiptModal: React.FC<QuickReceiptModalProps> = ({ sale, isOpen, onClose, mode = 'quicksale' }) => {
  const { settings, user, formatCurrency, language, storeOwnerId } = useApp();
  const isBn = language === 'bn';
  const [isFullReceiptOpen, setIsFullReceiptOpen] = useState(false);
  const [isShareOpen, setIsShareOpen] = useState(false);

  // Auto Print (Settings toggle, default off): print thermal receipt
  // once when this invoice modal opens after a POS/Quick Sale.
  const autoPrintedFor = useRef<string | null>(null);
  useEffect(() => {
    if (!isOpen || !sale) return;
    if (autoPrintedFor.current === sale.id) return;
    if (!isAutoPrintEnabled(storeOwnerId)) return;
    autoPrintedFor.current = sale.id;
    const rawBrand2 = settings.brandName || user?.brandName || '';
    const width: ThermalWidth = localStorage.getItem('biz_thermal_width') === '58' ? 58 : 80;
    const timer = setTimeout(() => {
      printThermalReceipt(sale, {
        storeName: getCustomerStoreName(rawBrand2) || rawBrand2 || 'Our Store',
        invoiceUrl: publicInvoiceUrl(sale),
        storePhone: settings.phone || user?.mobile || '',
        storeAddress: settings.address,
        formatCurrency,
      }, width);
    }, 400);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, sale?.id]);

  if (!isOpen || !sale) return null;

  const rawBrand = settings.brandName || user?.brandName || '';
  const storeName = getCustomerStoreName(rawBrand) || rawBrand || (isBn ? 'আমাদের দোকান' : 'Our Store');
  const customerDisplay = !sale.customerName || ['Walk-in Customer', 'সাধারণ কাস্টমার', 'Valued Customer'].includes(sale.customerName) ? (isBn ? 'সম্মানিত কাস্টমার' : 'Valued Customer') : sale.customerName;
  const paymentDisplay = isBn ? ({ Cash: 'নগদ', Card: 'কার্ড', 'bKash/Mobile': 'bKash/মোবাইল ব্যাংকিং', 'Due/Credit': 'বাকি', Split: 'ভাগ করে পরিশোধ', Nagad: 'Nagad', Rocket: 'Rocket', Bank: 'ব্যাংক' } as Record<string, string>)[sale.paymentMethod] || sale.paymentMethod : sale.paymentMethod;
  const storePhone = settings.phone || user?.mobile || '';
  const currentUrl = publicInvoiceUrl(sale);

  const handleShareClick = async () => {
    const invoiceText = `
🧾 ${isBn ? 'ইনভয়েস' : 'INVOICE FROM'} ${isBn ? storeName : storeName.toUpperCase()}
----------------------------------
${isBn ? 'ইনভয়েস নম্বর' : 'Invoice No'}: ${sale.invoiceNo}
${isBn ? 'তারিখ' : 'Date'}: ${new Date(sale.date).toLocaleDateString(isBn ? 'bn-BD' : undefined)} ${new Date(sale.date).toLocaleTimeString(isBn ? 'bn-BD' : [], { hour: '2-digit', minute: '2-digit' })}
${isBn ? 'Customers' : 'Customer'}: ${customerDisplay}

${isBn ? 'Products' : 'ITEMS'}:
${sale.items.map((item) => `- ${item.productName} x${item.quantity} = ${formatCurrency((item.total || 0))}`).join('\n')}

${isBn ? 'উপমোট' : 'Subtotal'}: ${formatCurrency((sale.subtotal || 0))}
${(sale.discount || 0) > 0 ? `${isBn ? 'ছাড়' : 'Discount'}: -${formatCurrency((sale.discount || 0))}\n` : ''}${(sale.tax || 0) > 0 ? `${isBn ? 'কর' : 'Tax'}: +${formatCurrency((sale.tax || 0))}\n` : ''}${isBn ? 'সর্বমোট' : 'GRAND TOTAL'}: ${formatCurrency((sale.total || 0))}
${isBn ? 'পরিশোধিত অ্যামাউন্ট' : 'Paid Amount'}: ${formatCurrency((sale.paidAmount || 0))}
${(sale.dueAmount || 0) > 0 ? `${isBn ? 'বাকির অ্যামাউন্ট' : 'DUE AMOUNT'}: ${formatCurrency((sale.dueAmount || 0))} (${isBn ? 'আংশিক পরিশোধিত' : 'Partially Paid'})\n` : `${isBn ? 'অবস্থা: সম্পূর্ণ পরিশোধিত' : 'STATUS: Fully Paid'}\n`}${isBn ? 'পরিশোধের মাধ্যম' : 'Payment Method'}: ${paymentDisplay}
${storePhone ? `${isBn ? 'যোগাযোগ' : 'Contact'}: ${storePhone}\n` : ''}${isBn ? 'আপনার ব্যবসার জন্য ধন্যবাদ!' : 'Thank you for your business!'}
`.trim();

    if (navigator.share) {
      try {
        await navigator.share({
          title: isBn ? `ইনভয়েস #${sale.invoiceNo} - ${storeName}` : `Invoice #${sale.invoiceNo} - ${storeName}`,
          text: invoiceText,
          url: currentUrl,
        });
        return;
      } catch (err: any) {
        if (err?.name === 'AbortError') return;
        console.log('Native share cancelled or failed, opening share modal:', err);
      }
    }
    setIsShareOpen(true);
  };

  return (
    <>
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-xs p-4 overflow-y-auto">
        <div className="relative w-full max-w-sm bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl shadow-2xl overflow-hidden my-auto animate-in fade-in zoom-in-95">
          {/* Header */}
          <div className="bg-emerald-500/10 border-b border-emerald-500/20 p-5 text-center relative">
            <button
              onClick={onClose}
              className="absolute top-3 right-3 p-1.5 rounded-full text-slate-400 hover:text-slate-700 dark:hover:text-white bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors cursor-pointer"
              title={isBn ? 'বন্ধ করুন' : 'Close'} aria-label={isBn ? 'বন্ধ করুন' : 'Close'}
            >
              <X className="w-4 h-4" />
            </button>
            <div className="w-12 h-12 rounded-full bg-emerald-500 text-white flex items-center justify-center mx-auto mb-2 shadow-lg shadow-emerald-500/30 animate-bounce">
              <CheckCircle className="w-7 h-7" />
            </div>
            <h3 className="font-extrabold text-base text-slate-900 dark:text-white">
              {mode === 'pos' ? (isBn ? 'বিক্রি সফল হয়েছে' : 'Sale Successful') : (isBn ? 'অর্ডার সফল হয়েছে' : 'Order Successful')}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 font-medium">
              {mode === 'pos' ? (isBn ? 'POS লেনদেন কমপ্লিট হয়েছে' : 'POS Transaction Complete') : (isBn ? 'কুইক সেলের লেনদেন কমপ্লিট হয়েছে' : 'Quick Sale Transaction Complete')}
            </p>
          </div>

          {/* Compact Order Details */}
          <div className="p-5 space-y-3.5">
            <div className="bg-slate-50 dark:bg-slate-800/60 rounded-2xl p-4 border border-slate-200 dark:border-slate-700/80 space-y-2 text-xs">
              <div className="flex justify-between items-center">
                <span className="text-slate-500 font-medium">{isBn ? 'ইনভয়েস নম্বর:' : 'Invoice Number:'}</span>
                <span className="font-mono font-bold text-slate-900 dark:text-slate-100">
                  #{sale.invoiceNo}
                </span>
              </div>

              <div className="flex justify-between items-center pt-2 border-t border-slate-200/60 dark:border-slate-700/60">
                <span className="text-slate-500 font-medium">{isBn ? 'মোট অ্যামাউন্ট:' : 'Total Amount:'}</span>
                <span className="font-black text-slate-900 dark:text-white text-base">
                  {formatCurrency((sale.total || 0))}
                </span>
              </div>

              <div className="flex justify-between items-center text-emerald-600 dark:text-emerald-400 font-bold">
                <span>{isBn ? 'পরিশোধিত অ্যামাউন্ট:' : 'Paid Amount:'}</span>
                <span>{formatCurrency((sale.paidAmount || 0))}</span>
              </div>

              {(sale.dueAmount || 0) > 0 && (
                <div className="flex justify-between items-center text-rose-600 dark:text-rose-400 font-bold">
                  <span>{isBn ? 'বাকির অ্যামাউন্ট:' : 'Due Amount:'}</span>
                  <span>{formatCurrency((sale.dueAmount || 0))}</span>
                </div>
              )}

              <div className="flex justify-between items-center pt-2 border-t border-slate-200/60 dark:border-slate-700/60">
                <span className="text-slate-500 text-[11px]">{isBn ? 'পরিশোধের অবস্থা:' : 'Payment Status:'}</span>
                <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-black ${
                  sale.dueAmount > 0
                    ? 'bg-amber-500/10 text-amber-600 border border-amber-500/20'
                    : 'bg-emerald-500/10 text-emerald-600 border border-emerald-500/20'
                }`}>
                  {sale.dueAmount > 0 ? (isBn ? 'আংশিক পরিশোধিত' : 'PARTIALLY PAID') : (isBn ? 'সম্পূর্ণ পরিশোধিত' : 'PAID IN FULL')}
                </span>
              </div>
            </div>

            {/* Action Buttons: 1. View Invoice  2. Share Invoice  3. Close */}
            <div className="space-y-2 pt-1">
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setIsFullReceiptOpen(true)}
                  className="py-2.5 px-3 bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 dark:hover:bg-slate-700 text-white text-xs font-extrabold rounded-xl transition-all flex items-center justify-center gap-1.5 cursor-pointer shadow-xs"
                >
                  <Eye className="w-3.5 h-3.5 text-[#ff5c01]" />
                  <span>{isBn ? 'ইনভয়েস দেখুন' : 'View Invoice'}</span>
                </button>

                <button
                  type="button"
                  onClick={handleShareClick}
                  className="py-2.5 px-3 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-extrabold rounded-xl transition-all flex items-center justify-center gap-1.5 cursor-pointer shadow-xs shadow-indigo-600/20"
                >
                  <Share2 className="w-3.5 h-3.5" />
                  <span>{isBn ? 'ইনভয়েস শেয়ার করুন' : 'Share Invoice'}</span>
                </button>
              </div>

              <button
                type="button"
                onClick={onClose}
                className="w-full py-2.5 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 text-xs font-bold rounded-xl transition-all cursor-pointer"
              >
                {isBn ? 'বন্ধ করুন' : 'Close'}
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Detailed Full Invoice View Modal */}
      <ReceiptModal
        sale={sale}
        isOpen={isFullReceiptOpen}
        onClose={() => setIsFullReceiptOpen(false)}
      />

      {/* Share Invoice Modal (Desktop & Fallback) */}
      <ShareInvoiceModal
        sale={sale}
        isOpen={isShareOpen}
        onClose={() => setIsShareOpen(false)}
      />
    </>
  );
};
