import React, { useState } from 'react';
import { useApp } from '../../context/AppContext';
import { Customer } from '../../types';
import { Users, Plus, Search, Phone, MapPin, DollarSign, Edit, Trash2, AlertTriangle, X, BookOpen } from 'lucide-react';
import { DueLedgerModal } from '../due/DueLedgerModal';
import { ShareDueModal } from '../due/ShareDueModal';

export const CustomerDirectoryView: React.FC = () => {
  const { customers, addCustomer, updateCustomer, deleteCustomer, settings, t, formatCurrency, language, formatNumber } = useApp();
  const isBn = language === 'bn';

  const [searchQuery, setSearchQuery] = useState('');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingCustomer, setEditingCustomer] = useState<Customer | null>(null);
  const [custToDelete, setCustToDelete] = useState<Customer | null>(null);
  const [ledgerCustomer, setLedgerCustomer] = useState<Customer | null>(null);
  const [shareCustomer, setShareCustomer] = useState<Customer | null>(null);

  const [formData, setFormData] = useState({ name: '', phone: '', email: '', address: '' });

  const filteredCustomers = customers.filter(
    (c) =>
      c.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      c.phone.includes(searchQuery)
  );

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.name) return;

    if (editingCustomer) {
      // Spread the freshest existing record so loyalty points, due balance
      // and purchase totals are preserved, not overwritten by the form.
      const existing = customers.find((c) => c.id === editingCustomer.id) || editingCustomer;
      updateCustomer(editingCustomer.id, { ...existing, ...formData });
    } else {
      addCustomer(formData);
    }
    setIsModalOpen(false);
    setFormData({ name: '', phone: '', email: '', address: '' });
  };

  const handleDeleteConfirm = () => {
    if (custToDelete) {
      deleteCustomer(custToDelete.id);
      setCustToDelete(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-800 dark:text-slate-100 flex items-center gap-2">
            <Users className="w-6 h-6 text-[#ff5c01]" />
            {t('navCustomers')} ({formatNumber(customers.length)})
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {isBn ? 'নিবন্ধিত কাস্টমার ম্যানেজ করুন, কেনাকাটার ইতিহাস দেখুন এবং দোকানের বাকি আদায় করুন।' : 'Manage registered clients, track purchasing history, and collect store dues.'}
          </p>
        </div>

        <div className="flex items-center gap-3">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={isBn ? 'নাম বা মোবাইল দিয়ে কাস্টমার খুঁজুন...' : 'Search customer by name or phone...'}
              className="pl-9 pr-4 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl text-slate-800 dark:text-slate-200 focus:outline-hidden focus:border-[#ff5c01] w-64"
            />
          </div>
          <button
            onClick={() => {
              setEditingCustomer(null);
              setFormData({ name: '', phone: '', email: '', address: '' });
              setIsModalOpen(true);
            }}
            className="flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-[#ff5c01] hover:bg-[#e05100] rounded-xl shadow-md shadow-[#ff5c01]/20 transition-all cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>{isBn ? 'নতুন কাস্টমার যোগ করুন' : 'Add New Customer'}</span>
          </button>
        </div>
      </div>

      {/* Customer Directory Table */}
      <div className="overflow-x-auto rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-xs">
        {filteredCustomers.length === 0 ? (
          <div className="p-12 text-center text-slate-400 dark:text-slate-500">
            <Users className="w-12 h-12 mx-auto mb-3 stroke-1 opacity-50" />
            <p className="text-sm font-semibold">{isBn ? 'কোনো কাস্টমার পাওয়া যায়নি' : 'No customers found'}</p>
            <p className="text-xs mt-1">{isBn ? 'প্রথম কাস্টমার নিবন্ধন করতে উপরে “নতুন কাস্টমার যোগ করুন” বোতামে ক্লিক করুন।' : 'Click "Add New Customer" above to register your first client.'}</p>
          </div>
        ) : (
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-100 dark:border-slate-800 text-slate-500 dark:text-slate-400 font-bold uppercase">
              <tr>
                <th className="p-4">{isBn ? 'কাস্টমারের নাম' : 'Customer Name'}</th>
                <th className="p-4">{isBn ? 'Mobile Number' : 'Phone Number'}</th>
                <th className="p-4">{isBn ? 'ঠিকানা' : 'Address'}</th>
                <th className="p-4 text-right">{isBn ? 'মোট কেনাকাটা' : 'Total Spent'}</th>
                <th className="p-4 text-right">{isBn ? 'বাকি বাকি' : 'Outstanding Due'}</th>
                <th className="p-4 text-center">{isBn ? 'কার্যক্রম' : 'Actions'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-medium text-slate-700 dark:text-slate-300">
              {filteredCustomers.map((cust) => (
                <tr key={cust.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40">
                  <td className="p-4 font-bold text-slate-800 dark:text-slate-100"><button onClick={() => setLedgerCustomer(cust)} className="hover:text-[#ff5c01] hover:underline cursor-pointer text-left" title={isBn ? 'বাকি খাতা দেখুন' : 'View due ledger'}>{cust.name}</button></td>
                  <td className="p-4 text-slate-500 dark:text-slate-400 font-mono">{cust.phone || (isBn ? 'দেওয়া নেই' : 'N/A')}</td>
                  <td className="p-4 text-slate-500 dark:text-slate-400">{cust.address || (isBn ? 'দেওয়া নেই' : 'N/A')}</td>
                  <td className="p-4 text-right font-black text-slate-800 dark:text-slate-100">
                    {formatCurrency((cust.totalSpent || 0))}
                  </td>
                  <td className="p-4 text-right font-black text-rose-600 dark:text-rose-400">
                    {formatCurrency((cust.dueAmount || 0))}
                  </td>
                  <td className="p-4 text-center">
                    <div className="flex items-center justify-center gap-1.5">
                      <button aria-label={isBn ? 'বাকি খাতা' : 'Due Ledger'}
                        onClick={() => setLedgerCustomer(cust)}
                        className="px-2.5 py-1.5 rounded-lg text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-950/50 hover:bg-blue-100 transition-colors cursor-pointer inline-flex items-center gap-1 font-bold"
                        title={isBn ? 'বাকি খাতা' : 'Due Ledger'}
                      >
                        <BookOpen className="w-4 h-4" /> {isBn ? 'খাতা' : 'Ledger'}
                      </button>
                      <button aria-label={isBn ? 'কাস্টমারের তথ্য বদলান' : 'Edit Customer'}
                        onClick={() => {
                          setEditingCustomer(cust);
                          setFormData({ name: cust.name, phone: cust.phone, email: cust.email || '', address: cust.address || '' });
                          setIsModalOpen(true);
                        }}
                        className="p-1.5 rounded-lg text-slate-500 dark:text-slate-400 hover:text-[#ff5c01] hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                        title={isBn ? 'কাস্টমারের তথ্য বদলান' : 'Edit Customer'}
                      >
                        <Edit className="w-4 h-4" />
                      </button>
                      <button aria-label={isBn ? 'কাস্টমার ডিলিট করুন' : 'Delete Customer'}
                        onClick={() => setCustToDelete(cust)}
                        className="p-1.5 rounded-lg text-slate-500 dark:text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 transition-colors cursor-pointer"
                        title={isBn ? 'কাস্টমার ডিলিট করুন' : 'Delete Customer'}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <DueLedgerModal customer={ledgerCustomer} onClose={() => setLedgerCustomer(null)} onShare={(c) => { setLedgerCustomer(null); setShareCustomer(c); }} />
      <ShareDueModal customer={shareCustomer} isOpen={Boolean(shareCustomer)} onClose={() => setShareCustomer(null)} />

      {/* Add / Edit Customer Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <div className="w-full max-w-md bg-white dark:bg-slate-900 rounded-3xl p-6 border border-slate-200 dark:border-slate-800 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-sm text-slate-800 dark:text-slate-100">
                {editingCustomer ? (isBn ? 'কাস্টমারের তথ্য বদলান' : 'Edit Customer') : isBn ? 'নতুন কাস্টমার যোগ করুন' : 'Add New Customer'}
              </h3>
              <button aria-label={isBn ? 'বন্ধ করুন' : 'Close'} onClick={() => setIsModalOpen(false)} className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSubmit} className="space-y-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">{isBn ? 'কাস্টমারের নাম *' : 'Customer Name *'}</label>
                <input
                  type="text"
                  required
                  value={formData.name}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  placeholder={isBn ? 'যেমন: তানভীর হোসেন' : 'e.g. Tanvir Hossain'}
                  className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 rounded-xl focus:outline-hidden focus:border-[#ff5c01]"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">{isBn ? 'Mobile Number' : 'Phone Number'}</label>
                <input
                  type="text"
                  value={formData.phone}
                  onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                  placeholder="01XXXXXXXXX"
                  className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 rounded-xl focus:outline-hidden focus:border-[#ff5c01]"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">{isBn ? 'ইমেইল ঠিকানা' : 'Email Address'}</label>
                <input
                  type="email"
                  value={formData.email}
                  onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                  placeholder="customer@example.com"
                  className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 rounded-xl focus:outline-hidden focus:border-[#ff5c01]"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">{isBn ? 'ঠিকানা' : 'Address'}</label>
                <input
                  type="text"
                  value={formData.address}
                  onChange={(e) => setFormData({ ...formData, address: e.target.value })}
                  placeholder={isBn ? 'বাসা/সড়ক, শহর, দেশ' : 'House/Street, City, Country'}
                  className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 rounded-xl focus:outline-hidden focus:border-[#ff5c01]"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-3 py-1.5 text-xs font-semibold text-slate-500 hover:text-slate-700 dark:hover:text-slate-300 cursor-pointer"
                >
                  {t('cancel')}
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-[#ff5c01] text-white font-bold text-xs rounded-xl shadow-md shadow-[#ff5c01]/20 cursor-pointer hover:bg-[#e05100]"
                >
                  {t('save')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {custToDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4">
          <div className="w-full max-w-sm bg-white dark:bg-slate-900 rounded-3xl p-6 border border-slate-200 dark:border-slate-800 space-y-4 shadow-2xl text-center">
            <div className="w-12 h-12 bg-rose-100 dark:bg-rose-950/50 text-rose-600 rounded-2xl flex items-center justify-center mx-auto">
              <AlertTriangle className="w-6 h-6" />
            </div>
            <div>
              <h3 className="font-bold text-base text-slate-900 dark:text-slate-100">{isBn ? 'কাস্টমার মুছে ফেলবেন?' : 'Delete Customer?'}</h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                {isBn ? 'আপনি কি সত্যিই কাস্টমার' : 'Are you sure you want to delete customer'} <strong className="text-slate-800 dark:text-slate-200">{custToDelete.name}</strong>{isBn ? '-কে মুছে ফেলতে চান? এই কাজটি আর ফেরানো যাবে না।' : '? This action cannot be undone.'}
              </p>
            </div>
            <div className="flex justify-center gap-3 pt-2">
              <button
                onClick={() => setCustToDelete(null)}
                className="px-4 py-2 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-xs font-bold rounded-xl hover:bg-slate-200 cursor-pointer"
              >
                {isBn ? 'বাতিল' : 'Cancel'}
              </button>
              <button
                onClick={handleDeleteConfirm}
                className="px-5 py-2 bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold rounded-xl shadow-md shadow-rose-600/20 cursor-pointer"
              >
                {isBn ? 'কাস্টমার ডিলিট করুন' : 'Delete Customer'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

