import React, { useState } from 'react';
import { useApp } from '../../context/AppContext';
import { PersonalContact, PersonalTransaction } from '../../types';
import {
  X,
  Printer,
  Share2,
  Phone,
  Calendar,
  DollarSign,
  ArrowUpRight,
  ArrowDownLeft,
  CheckCircle2,
  Trash2,
  Edit2,
  MessageSquare,
} from 'lucide-react';

interface PersonalContactStatementModalProps {
  isOpen: boolean;
  onClose: () => void;
  contact: PersonalContact;
  onAddTransaction: (contactId: string) => void;
  onSettleDue: (contact: PersonalContact, balance: number) => void;
}

export const PersonalContactStatementModal: React.FC<PersonalContactStatementModalProps> = ({
  isOpen,
  onClose,
  contact,
  onAddTransaction,
  onSettleDue,
}) => {
  const {
    personalTransactions,
    deletePersonalTransaction,
    displayCurrencySymbol,
    formatCurrency,
    settings,
    language,
    formatNumber,
  } = useApp();
  const isBn = language === 'bn';
  const payLabel = (m: string): string => isBn ? ({ Cash: 'নগদ', bKash: 'বিকাশ', Nagad: 'নগদ মোবাইল ব্যাংকিং', Rocket: 'রকেট', Bank: 'ব্যাংক', 'Bank Transfer': 'ব্যাংক ট্রান্সফার', Card: 'কার্ড', Mobile: 'মোবাইল ব্যাংকিং', Cheque: 'চেক', Other: 'অন্যান্য' } as Record<string, string>)[m] || m : m;

  const [dateFilter, setDateFilter] = useState<'all' | 'this_month' | 'last_30_days'>('all');

  if (!isOpen) return null;

  // Filter transactions for this contact
  const contactTxs = personalTransactions
    .filter((tx) => tx.contactId === contact.id)
    .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());

  // Calculate totals
  let totalGiven = 0; // RECEIVABLE (I gave money)
  let totalTaken = 0; // PAYABLE (I borrowed money)
  let totalReceivedBack = 0; // SETTLEMENT_RECEIVED
  let totalPaidBack = 0; // SETTLEMENT_PAID

  contactTxs.forEach((tx) => {
    if (tx.type === 'RECEIVABLE') totalGiven += tx.amount;
    else if (tx.type === 'PAYABLE') totalTaken += tx.amount;
    else if (tx.type === 'SETTLEMENT_RECEIVED') totalReceivedBack += tx.amount;
    else if (tx.type === 'SETTLEMENT_PAID') totalPaidBack += tx.amount;
  });

  // Net Receivable from Contact = totalGiven - totalReceivedBack
  // Net Payable to Contact = totalTaken - totalPaidBack
  // Net overall balance for this contact: (totalGiven - totalReceivedBack) - (totalTaken - totalPaidBack)
  const netReceivable = Math.max(0, totalGiven - totalReceivedBack);
  const netPayable = Math.max(0, totalTaken - totalPaidBack);
  const netBalance = (totalGiven - totalReceivedBack) - (totalTaken - totalPaidBack);

  const handlePrint = () => {
    window.print();
  };

  const handleShareWhatsApp = () => {
    if (!contact.phone) return;
    const cleanPhone = contact.phone.replace(/[^0-9]/g, '');
    let msg = '';

    if (netBalance > 0) {
      msg = isBn ? `আসসালামু আলাইকুম ${contact.name},\nপার্সোনাল লেজারের হিসাব অনুযায়ী আপনার কাছে বর্তমান পাওনা রয়েছে ${formatCurrency(netBalance)}।\nধন্যবাদ।` : `Hello ${contact.name},\nAccording to the personal ledger, the current amount receivable from you is ${formatCurrency(netBalance)}.\nThank you.`;
    } else if (netBalance < 0) {
      msg = isBn ? `আসসালামু আলাইকুম ${contact.name},\nপার্সোনাল লেজারের হিসাব অনুযায়ী আপনার দেনা রয়েছে ${formatCurrency(Math.abs(netBalance))}।\nধন্যবাদ।` : `Hello ${contact.name},\nAccording to the personal ledger, your outstanding payable is ${formatCurrency(Math.abs(netBalance))}.\nThank you.`;
    } else {
      msg = isBn ? `আসসালামু আলাইকুম ${contact.name},\nপার্সোনাল লেজারের হিসাব অনুযায়ী আমাদের মধ্যে কোনো বাকি নেই (হিসাব পরিষ্কার ${formatCurrency(0)})।\nধন্যবাদ।` : `Hello ${contact.name},\nAccording to the personal ledger, there is no outstanding balance between us (settled ${formatCurrency(0)}).\nThank you.`;
    }

    window.open(`https://wa.me/${cleanPhone}?text=${encodeURIComponent(msg)}`, '_blank');
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-xs animate-in fade-in duration-200 print:p-0 print:bg-white">
      <div className="bg-slate-900 border border-slate-800 w-full max-w-3xl rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh] print:max-h-none print:border-none print:shadow-none print:bg-white print:text-black">
        {/* Modal Header */}
        <div className="px-6 py-4 border-b border-slate-800 flex items-center justify-between bg-slate-900/50 print:hidden">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-orange-500/10 text-orange-400 border border-orange-500/20 flex items-center justify-center font-bold text-lg">
              {contact.name.charAt(0).toUpperCase()}
            </div>
            <div>
              <h3 className="text-lg font-bold text-white flex items-center gap-2">
                {contact.name}
              </h3>
              <p className="text-xs text-slate-400 flex items-center gap-2">
                {contact.phone && (
                  <span className="flex items-center gap-1">
                    <Phone className="w-3 h-3" /> {contact.phone}
                  </span>
                )}
                {contact.address && <span>• {contact.address}</span>}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {contact.phone && (
              <button
                onClick={handleShareWhatsApp}
                title={isBn ? 'হোয়াটসঅ্যাপে মনে করিয়ে দিন' : 'WhatsApp Reminder'}
                className="p-2 rounded-xl bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-400 border border-emerald-500/20 text-xs font-semibold flex items-center gap-1.5 transition-colors"
              >
                <MessageSquare className="w-4 h-4" />
                <span className="hidden sm:inline">WhatsApp</span>
              </button>
            )}
            <button
              onClick={handlePrint}
              title={isBn ? 'হিসাব স্টেটমেন্ট ছাপুন' : 'Print Statement'}
              className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold flex items-center gap-1.5 transition-colors"
            >
              <Printer className="w-4 h-4" />
              <span className="hidden sm:inline">{isBn ? 'ছাপুন' : 'Print'}</span>
            </button>
            <button aria-label={isBn ? 'বন্ধ করুন' : 'Close'}
              onClick={onClose}
              className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Print Header */}
        <div className="hidden print:block p-6 border-b border-gray-200">
          <div className="flex justify-between items-start">
            <div>
              <h1 className="text-2xl font-bold text-gray-900">{isBn ? 'পার্সোনাল লেজারের হিসাব স্টেটমেন্ট' : 'Personal Ledger Statement'}</h1>
              <p className="text-sm text-gray-600">{isBn ? 'পার্সোনাল ঋণ প্রদান ও গ্রহণের হিসাব' : 'Personal lending and borrowing statement'}</p>
            </div>
            <div className="text-right text-xs text-gray-500">
              <p>{isBn ? 'তারিখ' : 'Date'}: {new Date().toLocaleDateString(isBn ? 'bn-BD' : 'en-GB')}</p>
            </div>
          </div>
          <div className="mt-4 p-3 bg-gray-50 rounded-lg flex justify-between items-center text-sm">
            <div>
              <p className="font-bold text-gray-900">{contact.name}</p>
              {contact.phone && <p className="text-gray-600">{isBn ? 'মোবাইল' : 'Phone'}: {contact.phone}</p>}
              {contact.address && <p className="text-gray-600">{isBn ? 'ঠিকানা' : 'Address'}: {contact.address}</p>}
            </div>
            <div className="text-right">
              <p className="text-xs text-gray-500">{isBn ? 'বর্তমান অবস্থা' : 'Current Balance'}</p>
              <p className="text-lg font-bold text-gray-900">
                {netBalance > 0
                  ? `${isBn ? 'আমি পাব' : 'I will receive'}: ${formatCurrency(netBalance)}`
                  : netBalance < 0
                  ? `${isBn ? 'আমি দেব' : 'I will pay'}: ${formatCurrency(Math.abs(netBalance))}`
                  : `${isBn ? 'পরিশোধিত' : 'Settled'} (${formatCurrency(0)})`}
              </p>
            </div>
          </div>
        </div>

        {/* Content Body */}
        <div className="p-6 space-y-6 overflow-y-auto custom-scrollbar flex-1 print:p-6 print:overflow-visible">
          {/* Summary Balance Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 print:grid-cols-3">
            <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 print:bg-gray-50 print:border-gray-200 print:text-gray-900">
              <span className="text-xs font-semibold text-emerald-300/80 block print:text-gray-500">
                {isBn ? 'মোট আমি পাব (ঋণ দেওয়া)' : 'Total I Will Receive (Lent)'}
              </span>
              <span className="text-xl font-bold mt-1 block">
                {formatCurrency(totalGiven)}
              </span>
              <span className="text-[11px] text-emerald-400/70 block mt-0.5 print:text-gray-500">
                {isBn ? 'আদায় এসেছে' : 'Received back'}: {formatCurrency(totalReceivedBack)}
              </span>
            </div>

            <div className="p-4 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-400 print:bg-gray-50 print:border-gray-200 print:text-gray-900">
              <span className="text-xs font-semibold text-rose-300/80 block print:text-gray-500">
                {isBn ? 'মোট আমি দেব (ঋণ নেওয়া)' : 'Total I Will Pay (Borrowed)'}
              </span>
              <span className="text-xl font-bold mt-1 block">
                {formatCurrency(totalTaken)}
              </span>
              <span className="text-[11px] text-rose-400/70 block mt-0.5 print:text-gray-500">
                {isBn ? 'পরিশোধ করেছি' : 'Paid back'}: {formatCurrency(totalPaidBack)}
              </span>
            </div>

            <div
              className={`p-4 rounded-xl border print:bg-gray-100 print:border-gray-300 ${
                netBalance > 0
                  ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                  : netBalance < 0
                  ? 'bg-rose-500/15 border-rose-500/40 text-rose-300'
                  : 'bg-slate-800/40 border-slate-700 text-slate-300'
              }`}
            >
              <span className="text-xs font-semibold opacity-80 block print:text-gray-600">
                {isBn ? 'বর্তমান নিট অবস্থা' : 'Current Net Balance'}
              </span>
              <span className="text-xl font-black mt-1 block">
                {formatCurrency(Math.abs(netBalance))}
              </span>
              <span className="text-[11px] font-medium block mt-0.5">
                {netBalance > 0
                  ? isBn ? '• আপনার কাছে পাওনা' : '• Receivable from this person'
                  : netBalance < 0
                  ? isBn ? '• আপনার দেনা পরিশোধযোগ্য' : '• Payable to this person'
                  : isBn ? '• হিসাব পরিশোধিত (শূন্য)' : '• Settled (zero)'}
              </span>
            </div>
          </div>

          {/* Action Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
            <h4 className="text-sm font-bold text-white flex items-center gap-2">
              <Calendar className="w-4 h-4 text-orange-400" />
              <span>{isBn ? 'লেনদেনের স্টেটমেন্ট' : 'Transaction Statement'} ({formatNumber(contactTxs.length)})</span>
            </h4>
            <div className="flex items-center gap-2">
              {Math.abs(netBalance) > 0 && (
                <button
                  type="button"
                  onClick={() => onSettleDue(contact, netBalance)}
                  className="px-3 py-1.5 rounded-lg bg-teal-500/20 hover:bg-teal-500/30 text-teal-300 border border-teal-500/30 text-xs font-bold flex items-center gap-1.5 transition-colors"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>{netBalance > 0 ? (isBn ? 'টাকা আদায় নিন' : 'Collect Money') : isBn ? 'টাকা পরিশোধ দিন' : 'Pay Money'}</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => onAddTransaction(contact.id)}
                className="px-3 py-1.5 rounded-lg bg-orange-500 hover:bg-orange-600 text-white text-xs font-bold flex items-center gap-1.5 transition-colors"
              >
                <span>{isBn ? '+ নতুন লেনদেন' : '+ New Transaction'}</span>
              </button>
            </div>
          </div>

          {/* Transactions Table / List */}
          <div className="rounded-xl border border-slate-800 overflow-hidden print:border-gray-300">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-slate-950/60 border-b border-slate-800 text-slate-400 font-semibold print:bg-gray-100 print:text-gray-700 print:border-gray-300">
                  <th className="py-2.5 px-3">{isBn ? 'তারিখ' : 'Date'}</th>
                  <th className="py-2.5 px-3">{isBn ? 'লেনদেনের ডিটেইলস' : 'Transaction Details'}</th>
                  <th className="py-2.5 px-3">{isBn ? 'মাধ্যম' : 'Method'}</th>
                  <th className="py-2.5 px-3 text-right">{isBn ? 'আমি পাব / আদায়' : 'I Will Receive / Collected'}</th>
                  <th className="py-2.5 px-3 text-right">{isBn ? 'আমি দেব / পরিশোধ' : 'I Will Pay / Paid'}</th>
                  <th className="py-2.5 px-3 text-center print:hidden">{isBn ? 'কার্যক্রম' : 'Action'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60 print:divide-gray-200">
                {contactTxs.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-slate-500 print:text-gray-500">
                      {isBn ? 'কোনো লেনদেনের রেকর্ড পাওয়া যায়নি' : 'No transaction records found'}
                    </td>
                  </tr>
                ) : (
                  contactTxs.map((tx) => {
                    const isReceivableTx = tx.type === 'RECEIVABLE';
                    const isPayableTx = tx.type === 'PAYABLE';
                    const isSettleRec = tx.type === 'SETTLEMENT_RECEIVED';
                    const isSettlePaid = tx.type === 'SETTLEMENT_PAID';

                    return (
                      <tr
                        key={tx.id}
                        className="hover:bg-slate-800/30 transition-colors print:hover:bg-transparent"
                      >
                        <td className="py-2.5 px-3 text-slate-300 whitespace-nowrap print:text-gray-800">
                          {tx.date}
                          {tx.dueDate && (
                            <span className="block text-[11px] text-amber-400">
                              {isBn ? 'ফেরত' : 'Due'}: {tx.dueDate}
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="font-semibold text-white print:text-gray-900 flex items-center gap-1.5">
                            {isReceivableTx && (
                              <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-400 text-[11px]">
                                {isBn ? 'টাকা দিয়েছি (আমি পাব)' : 'Lent Money (I Will Receive)'}
                              </span>
                            )}
                            {isPayableTx && (
                              <span className="px-1.5 py-0.5 rounded bg-rose-500/20 text-rose-400 text-[11px]">
                                {isBn ? 'টাকা নিয়েছি (আমি দেব)' : 'Borrowed Money (I Will Pay)'}
                              </span>
                            )}
                            {isSettleRec && (
                              <span className="px-1.5 py-0.5 rounded bg-teal-500/20 text-teal-400 text-[11px]">
                                {isBn ? 'আদায় পেলাম' : 'Received Back'}
                              </span>
                            )}
                            {isSettlePaid && (
                              <span className="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-400 text-[11px]">
                                {isBn ? 'পরিশোধ দিয়েছি' : 'Paid Back'}
                              </span>
                            )}
                          </div>
                          {tx.notes && (
                            <p className="text-slate-400 text-[11px] mt-0.5 print:text-gray-600">
                              {tx.notes}
                            </p>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-slate-400 print:text-gray-600 whitespace-nowrap">
                          {payLabel(tx.paymentMethod || 'Cash')}
                        </td>
                        <td className="py-2.5 px-3 text-right font-bold whitespace-nowrap">
                          {isReceivableTx && (
                            <span className="text-emerald-400 print:text-emerald-700">
                              +{formatCurrency(tx.amount)}
                            </span>
                          )}
                          {isSettleRec && (
                            <span className="text-teal-400 print:text-teal-700">
                              -{formatCurrency(tx.amount)} ({isBn ? 'আদায়' : 'Collected'})
                            </span>
                          )}
                          {!isReceivableTx && !isSettleRec && <span className="text-slate-600">-</span>}
                        </td>
                        <td className="py-2.5 px-3 text-right font-bold whitespace-nowrap">
                          {isPayableTx && (
                            <span className="text-rose-400 print:text-rose-700">
                              +{formatCurrency(tx.amount)}
                            </span>
                          )}
                          {isSettlePaid && (
                            <span className="text-amber-400 print:text-amber-700">
                              -{formatCurrency(tx.amount)} ({isBn ? 'শোধ' : 'Paid'})
                            </span>
                          )}
                          {!isPayableTx && !isSettlePaid && <span className="text-slate-600">-</span>}
                        </td>
                        <td className="py-2.5 px-3 text-center print:hidden whitespace-nowrap">
                          <button aria-label={isBn ? 'লেনদেন ডিলিট করুন' : 'Delete Transaction'}
                            type="button"
                            onClick={() => {
                              if (window.confirm(isBn ? 'এই লেনদেনটি মুছে ফেলতে চান?' : 'Do you want to delete this transaction?')) {
                                deletePersonalTransaction(tx.id);
                              }
                            }}
                            className="p-1 text-slate-500 hover:text-rose-400 transition-colors"
                            title={isBn ? 'লেনদেন ডিলিট করুন' : 'Delete Transaction'}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
};
