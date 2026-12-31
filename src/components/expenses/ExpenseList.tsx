import React, { useState } from 'react';
import { useApp } from '../../context/AppContext';
import { Expense } from '../../types';
import { ConfirmModal } from '../common/ConfirmModal';
import { Receipt, Plus, Search, Calendar, FileText, ArrowDown, CreditCard, Banknote, Pencil, Trash2 } from 'lucide-react';

export const ExpenseList: React.FC = () => {
  const { expenses, addExpense, updateExpense, deleteExpense, metrics, settings, t, formatCurrency, displayCurrencySymbol, language } = useApp();
  const isBn = language === 'bn';
  const catLabel = (c: string): string => isBn ? ({ Rent: 'ভাড়া', Electricity: 'বিদ্যুৎ', Salary: 'বেতন', Internet: 'ইন্টারনেট', Transport: 'পরিবহন', Marketing: 'বিপণন', Packaging: 'মোড়ক', 'Office Expense': 'অফিসের খরচ', Miscellaneous: 'বিবিধ' } as Record<string, string>)[c] || c : c;
  const payLabel = (m: string): string => isBn ? ({ Cash: 'নগদ', Bank: 'ব্যাংক', Mobile: 'মোবাইল ব্যাংকিং', bKash: 'বিকাশ', Nagad: 'নগদ মোবাইল ব্যাংকিং', Rocket: 'রকেট', Card: 'কার্ড', 'Bank Transfer': 'ব্যাংক ট্রান্সফার', Cheque: 'চেক', Other: 'অন্যান্য' } as Record<string, string>)[m] || m : m;
  const symbol = displayCurrencySymbol;

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingExpense, setEditingExpense] = useState<Expense | null>(null);
  const [expenseToDelete, setExpenseToDelete] = useState<Expense | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('All');

  const [formData, setFormData] = useState<Omit<Expense, 'id'>>({
    title: '',
    category: 'Rent',
    amount: 1000,
    date: new Date().toISOString().split('T')[0],
    note: '',
    paymentMethod: 'Cash',
  });

  const categoriesList = [
    'Rent',
    'Electricity',
    'Salary',
    'Internet',
    'Transport',
    'Marketing',
    'Packaging',
    'Office Expense',
    'Miscellaneous',
  ];

  const filteredExpenses = expenses.filter((e) => {
    const matchesSearch = e.title.toLowerCase().includes(searchQuery.toLowerCase()) || (e.note && e.note.toLowerCase().includes(searchQuery.toLowerCase()));
    const matchesCategory = selectedCategory === 'All' || e.category === selectedCategory;
    return matchesSearch && matchesCategory;
  });

  const totalExpenseFiltered = filteredExpenses.reduce((sum, e) => sum + e.amount, 0);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.title || formData.amount <= 0) return;
    if (editingExpense) {
      const existingExpense = expenses.find((exp) => exp.id === editingExpense.id) || editingExpense;
      updateExpense(editingExpense.id, { ...existingExpense, ...formData });
    } else {
      addExpense(formData);
    }
    setFormData({
      title: '',
      category: 'Rent',
      amount: 1000,
      date: new Date().toISOString().split('T')[0],
      note: '',
      paymentMethod: 'Cash',
    });
    setEditingExpense(null);
    setIsModalOpen(false);
  };

  const openAddModal = () => {
    setEditingExpense(null);
    setFormData({
      title: '',
      category: 'Rent',
      amount: 1000,
      date: new Date().toISOString().split('T')[0],
      note: '',
      paymentMethod: 'Cash',
    });
    setIsModalOpen(true);
  };

  const openEditModal = (exp: Expense) => {
    setEditingExpense(exp);
    setFormData({
      title: exp.title,
      category: exp.category,
      amount: exp.amount,
      date: exp.date,
      note: exp.note || '',
      paymentMethod: exp.paymentMethod,
    });
    setIsModalOpen(true);
  };

  return (
    <div className="space-y-6">
      {/* Header & Add Expense Button */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-800 dark:text-slate-100 flex items-center gap-2">
            <Receipt className="w-6 h-6 text-rose-600" />
            {t('navExpenses')}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {isBn ? 'দোকান ভাড়া, স্টাফদের বেতন, বিদ্যুৎ বিল, ইন্টারনেট ও দৈনন্দিন অফিস খরচ লিখুন।' : 'Log shop rent, staff salary, electricity bills, internet, and daily office expenditures.'}
          </p>
        </div>

        <button
          onClick={openAddModal}
          className="flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-rose-600 hover:bg-rose-700 rounded-xl shadow-md shadow-rose-600/30 transition-all"
        >
          <Plus className="w-4 h-4" />
          <span>{isBn ? 'নতুন খরচ লিখুন' : 'Record New Expense'}</span>
        </button>
      </div>

      {/* Summary Banner */}
      <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-xs flex items-center justify-between">
        <div>
          <span className="text-xs font-semibold text-slate-500 uppercase">{t('todayExpense')}</span>
          <h3 className="text-2xl font-black text-rose-600 dark:text-rose-400 mt-1">
            {formatCurrency(metrics.todayExpense)}
          </h3>
        </div>
        <div className="text-right">
          <span className="text-xs font-semibold text-slate-500 uppercase">{isBn ? 'ছাঁকনি অনুযায়ী মোট' : 'Filtered Total'}</span>
          <p className="text-lg font-bold text-slate-800 dark:text-slate-100 mt-1">
            {formatCurrency(totalExpenseFiltered)}
          </p>
        </div>
      </div>

      {/* Search & Category Filter */}
      <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-xs flex flex-col md:flex-row items-center gap-3">
        <div className="relative flex-1 w-full">
          <Search className="absolute left-3.5 top-2.5 w-4 h-4 text-slate-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={isBn ? 'শিরোনাম বা নোট দিয়ে খরচ খুঁজুন...' : 'Search expense by title or note...'}
            className="w-full pl-10 pr-4 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl focus:outline-hidden text-slate-800 dark:text-slate-100"
          />
        </div>

        <select
          value={selectedCategory}
          onChange={(e) => setSelectedCategory(e.target.value)}
          className="px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-700 dark:text-slate-300 w-full md:w-auto"
        >
          <option value="All">{isBn ? 'সব টাইপের খরচ' : 'All Categories'}</option>
          {categoriesList.map((cat) => (
            <option key={cat} value={cat}>{catLabel(cat)}</option>
          ))}
        </select>
      </div>

      {/* Expense History Table */}
      <div className="overflow-x-auto rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-xs">
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-100 dark:border-slate-800 text-slate-500 font-bold uppercase">
            <tr>
              <th className="p-4">{isBn ? 'তারিখ' : 'Date'}</th>
              <th className="p-4">{isBn ? 'শিরোনাম / কারণ' : 'Title / Reason'}</th>
              <th className="p-4">{isBn ? 'খরচের টাইপ' : 'Category'}</th>
              <th className="p-4">{isBn ? 'পরিশোধের মাধ্যম' : 'Payment Method'}</th>
              <th className="p-4 text-right">{isBn ? 'অ্যামাউন্ট' : 'Amount'}</th>
              <th className="p-4 text-right">{isBn ? 'কার্যক্রম' : 'Actions'}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-medium text-slate-700 dark:text-slate-300">
            {filteredExpenses.map((exp) => (
              <tr key={exp.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40">
                <td className="p-4 text-slate-500 font-mono">{exp.date}</td>
                <td className="p-4">
                  <span className="font-bold text-slate-800 dark:text-slate-100 block">{exp.title}</span>
                  {exp.note && <span className="text-[11px] text-slate-400 block">{exp.note}</span>}
                </td>
                <td className="p-4">
                  <span className="px-2.5 py-0.5 rounded-full bg-rose-50 dark:bg-rose-950/60 text-rose-600 font-bold text-[11px]">
                    {catLabel(exp.category)}
                  </span>
                </td>
                <td className="p-4 text-slate-600 dark:text-slate-400">{payLabel(exp.paymentMethod)}</td>
                <td className="p-4 text-right font-black text-rose-600 dark:text-rose-400">
                  − {formatCurrency(exp.amount)}
                </td>
                <td className="p-4 text-right">
                  <div className="flex items-center justify-end gap-1">
                    <button aria-label={isBn ? 'খরচ বদলান' : 'Edit expense'}
                      type="button"
                      onClick={() => openEditModal(exp)}
                      title={isBn ? 'খরচ বদলান' : 'Edit expense'}
                      className="text-slate-400 hover:text-indigo-600 transition-colors p-1.5 cursor-pointer"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button aria-label={isBn ? 'খরচ ডিলিট করুন' : 'Delete expense'}
                      type="button"
                      onClick={() => setExpenseToDelete(exp)}
                      title={isBn ? 'খরচ ডিলিট করুন' : 'Delete expense'}
                      className="text-slate-400 hover:text-rose-500 transition-colors p-1.5 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Record Expense Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <div className="w-full max-w-md bg-white dark:bg-slate-900 rounded-3xl p-6 border border-slate-200 dark:border-slate-800 space-y-4">
            <h3 className="font-bold text-sm text-slate-800 dark:text-slate-100">{editingExpense ? (isBn ? 'খরচ বদলান' : 'Edit Expense') : isBn ? 'নতুন ব্যবসায়িক খরচ লিখুন' : 'Record New Business Expense'}</h3>
            <form onSubmit={handleSubmit} className="space-y-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">{isBn ? 'খরচের শিরোনাম *' : 'Expense Title *'}</label>
                <input
                  type="text"
                  required
                  placeholder={isBn ? 'যেমন: দোকানের জুলাই মাসের ভাড়া পরিশোধ' : 'e.g. Shop July Rent Payment'}
                  value={formData.title}
                  onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                  className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">{isBn ? 'খরচের টাইপ' : 'Category'}</label>
                  <select
                    value={formData.category}
                    onChange={(e) => setFormData({ ...formData, category: e.target.value as any })}
                    className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl"
                  >
                    {categoriesList.map((cat) => (
                      <option key={cat} value={cat}>{catLabel(cat)}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">{isBn ? 'অ্যামাউন্ট' : 'Amount'} ({symbol}) *</label>
                  <input
                    type="number"
                    min="1"
                    required
                    value={formData.amount}
                    onChange={(e) => setFormData({ ...formData, amount: Number(e.target.value) })}
                    className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl font-bold"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">{isBn ? 'তারিখ' : 'Date'}</label>
                  <input
                    type="date"
                    value={formData.date}
                    onChange={(e) => setFormData({ ...formData, date: e.target.value })}
                    className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">{isBn ? 'পরিশোধের মাধ্যম' : 'Payment Method'}</label>
                  <select
                    value={formData.paymentMethod}
                    onChange={(e) => setFormData({ ...formData, paymentMethod: e.target.value as any })}
                    className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl"
                  >
                    <option value="Cash">{isBn ? 'নগদ' : 'Cash'}</option>
                    <option value="Bank">{isBn ? 'ব্যাংক' : 'Bank'}</option>
                    <option value="Mobile">{isBn ? 'মোবাইল ব্যাংকিং' : 'Mobile Banking'}</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">{isBn ? 'নোট (ঐচ্ছিক)' : 'Note (Optional)'}</label>
                <input
                  type="text"
                  placeholder={isBn ? 'রসিদ নম্বর বা নোট...' : 'Receipt number or notes...'}
                  value={formData.note}
                  onChange={(e) => setFormData({ ...formData, note: e.target.value })}
                  className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => { setIsModalOpen(false); setEditingExpense(null); }}
                  className="px-3 py-1.5 text-xs font-semibold text-slate-500"
                >
                  {t('cancel')}
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-rose-600 text-white font-bold text-xs rounded-xl shadow-md"
                >
                  {t('save')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Expense Confirmation Modal */}
      <ConfirmModal
        isOpen={Boolean(expenseToDelete)}
        title={isBn ? 'খরচ ডিলিট করুন' : 'Delete Expense'}
        message={isBn ? `আপনি কি সত্যিই “${expenseToDelete?.title}” খরচটি মুছে ফেলতে চান? এই কাজটি আর ফেরানো যাবে না।` : `Are you sure you want to delete expense "${expenseToDelete?.title}"? This action cannot be undone.`}
        confirmText={isBn ? 'খরচ ডিলিট করুন' : 'Delete Expense'}
        cancelText={isBn ? 'বাতিল' : 'Cancel'}
        onConfirm={() => {
          if (expenseToDelete) {
            deleteExpense(expenseToDelete.id);
            setExpenseToDelete(null);
          }
        }}
        onCancel={() => setExpenseToDelete(null)}
      />
    </div>
  );
};
