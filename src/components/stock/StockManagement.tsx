import React, { useState, useMemo } from 'react';
import { useApp } from '../../context/AppContext';
import { getPlanLimits } from '../../config/pricing';
import { Product, StockAdjustment } from '../../types';
import {
  Boxes,
  AlertTriangle,
  CheckCircle,
  Calendar,
  Plus,
  Search,
  SlidersHorizontal,
  TrendingDown,
  TrendingUp,
  AlertOctagon,
  ArrowRightLeft,
  DollarSign,
  PackageX,
  FileSpreadsheet,
  Download,
  History,
  ShieldAlert,
  ClipboardList,
  RefreshCw,
  Lock,
} from 'lucide-react';

export const StockManagement: React.FC = () => {
  const {
    user,
    products,
    updateProduct,
    adjustments,
    adjustStock,
    sales,
    purchases,
    settings,
    language,
    setActiveTab,
    formatCurrency,
    t,
  } = useApp();
  const isBn = language === 'bn';
  const unitLabel = (u?: string) => (isBn ? ({ Piece: 'পিস', pcs: 'পিস', KG: 'কেজি', Liter: 'লিটার', Box: 'বক্স', Packet: 'প্যাকেট', Jar: 'জার', Bag: 'বস্তা' } as Record<string, string>)[u || 'pcs'] || u || 'পিস' : u || 'pcs');
  const reasonLabel = (r?: string) => {
    if (!r) return r;
    const bnMap: Record<string, string> = {
      'Broken / Damaged in Storage': 'সেভের সময় ভাঙা / ক্ষতিগ্রস্ত',
      'Expired Product Write-off': 'এক্সপায়ার্ড প্রোডাক্ট বাতিল',
      'Water / Moisture Damage': 'পানি / আর্দ্রতায় ক্ষতি',
      'Lost in Transit / Shrinkage': 'পরিবহনে হারানো / ঘাটতি',
      'Quality Inspection Rejection': 'মান যাচাইয়ে বাতিল',
      'Damaged / Expired stock write-off': 'ক্ষতিগ্রস্ত / এক্সপায়ার্ড স্টক বাতিল',
      'Physical stock inventory audit': 'ভৌত স্টক গণনা যাচাই',
      'Manual stock adjustment': 'হাতে স্টক সমন্বয়',
      'Expired product write-off': 'এক্সপায়ার্ড প্রোডাক্ট বাতিল',
      'Bulk expired product write-off': 'সব এক্সপায়ার্ড প্রোডাক্ট বাতিল',
    };
    const enMap: Record<string, string> = Object.fromEntries(Object.entries(bnMap).map(([en, bn]) => [bn, en]));
    return isBn ? bnMap[r] || r : enMap[r] || r;
  };

  // Smart Reorder is Premium-only: show a lock so Free/Pro users are warned
  // before landing on the upgrade screen. Navigation is unchanged.
  const isSmartReorderAllowed = getPlanLimits(user?.subscriptionPlan, user?.subscriptionStatus === 'expired').isSmartReorderAllowed;

  // Sub-tabs: 'current' | 'adjustments' | 'lowstock' | 'damaged' | 'movement'
  const [subTab, setSubTab] = useState<'current' | 'adjustments' | 'lowstock' | 'damaged' | 'movement'>('current');

  // Search & Filters for Current Stock
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'instock' | 'low' | 'out'>('all');

  // Modal 1: Stock Adjustment Modal
  const [isAdjustModalOpen, setIsAdjustModalOpen] = useState(false);
  const [adjustProductId, setAdjustProductId] = useState('');
  const [adjustType, setAdjustType] = useState<'addition' | 'reduction' | 'audit_correction'>('audit_correction');
  const [adjustQty, setAdjustQty] = useState<number>(1);
  const [adjustReason, setAdjustReason] = useState('');

  // Modal 2: Damaged / Expired Write-off Modal
  const [isDamageModalOpen, setIsDamageModalOpen] = useState(false);
  const [damageProductId, setDamageProductId] = useState('');
  const [damageQty, setDamageQty] = useState<number>(1);
  const [damageReason, setDamageReason] = useState('Broken / Damaged in Storage');

  // Categories list
  const categories = useMemo(() => {
    return Array.from(new Set(products.map((p) => p.category).filter(Boolean)));
  }, [products]);

  // Filtered Products for Current Stock
  const filteredProducts = useMemo(() => {
    return products.filter((p) => {
      const matchesSearch =
        p.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        p.sku.toLowerCase().includes(searchQuery.toLowerCase());

      const matchesCat = categoryFilter === 'all' || p.category === categoryFilter;

      let matchesStatus = true;
      if (statusFilter === 'instock') matchesStatus = p.currentStock > p.minStockAlert;
      if (statusFilter === 'low') matchesStatus = p.currentStock <= p.minStockAlert && p.currentStock > 0;
      if (statusFilter === 'out') matchesStatus = p.currentStock === 0;

      return matchesSearch && matchesCat && matchesStatus;
    });
  }, [products, searchQuery, categoryFilter, statusFilter]);

  // Low stock products
  const lowStockProducts = useMemo(() => {
    return products.filter((p) => p.currentStock <= p.minStockAlert);
  }, [products]);

  // Expired or near-expiry products
  const now = new Date();
  const expiredProducts = useMemo(() => {
    return products.filter((p) => {
      if (!p.expiryDate) return false;
      const exp = new Date(p.expiryDate);
      return exp < now && p.currentStock > 0;
    });
  }, [products, now]);

  // Damaged write-off history
  const damagedAdjustments = useMemo(() => {
    return adjustments.filter((a) => a.type === 'damage_writeoff');
  }, [adjustments]);

  // Stock Movement Log (Aggregated from Sales, Purchases, Adjustments)
  const stockMovements = useMemo(() => {
    interface MovementItem {
      id: string;
      date: string;
      productName: string;
      type: 'Sale' | 'Purchase Restock' | 'Adjustment Addition' | 'Adjustment Reduction' | 'Damage Write-off' | 'Audit Correction';
      quantityDelta: number;
      reference: string;
      reason: string;
    }

    const items: MovementItem[] = [];

    // Adjustments
    adjustments.forEach((adj) => {
      let mType: MovementItem['type'] = 'Adjustment Addition';
      if (adj.type === 'damage_writeoff') mType = 'Damage Write-off';
      else if (adj.type === 'reduction') mType = 'Adjustment Reduction';
      else if (adj.type === 'audit_correction') mType = 'Audit Correction';

      items.push({
        id: adj.id,
        date: adj.date,
        productName: adj.productName,
        type: mType,
        quantityDelta: adj.quantity,
        reference: `ADJ-${adj.id.slice(-6)}`,
        reason: `${reasonLabel(adj.reason)} (${isBn ? 'করেছেন:' : 'By:'} ${adj.adjustedBy || (isBn ? 'অ্যাডমিন' : 'Admin')})`,
      });
    });

    // Purchases
    purchases.forEach((pur) => {
      pur.items.forEach((pItem, idx) => {
        items.push({
          id: `${pur.id}-${idx}`,
          date: pur.date.split('T')[0],
          productName: pItem.productName,
          type: 'Purchase Restock',
          quantityDelta: pItem.quantity,
          reference: pur.purchaseNo,
          reason: `${isBn ? 'সাপ্লায়ার:' : 'Supplier:'} ${['No supplier linked', 'কোনো সাপ্লায়ার যুক্ত নেই'].includes(pur.supplierName) ? (isBn ? 'কোনো সাপ্লায়ার যুক্ত নেই' : 'No supplier linked') : pur.supplierName}`,
        });
      });
    });

    // Recent Sales
    sales.slice(0, 100).forEach((sale) => {
      sale.items.forEach((sItem, idx) => {
        items.push({
          id: `${sale.id}-${idx}`,
          date: sale.date.split('T')[0],
          productName: sItem.productName,
          type: 'Sale',
          quantityDelta: -sItem.quantity,
          reference: sale.invoiceNo,
          reason: isBn ? `কাস্টমারের কাছে বিক্রি (${({ Cash: 'নগদ', Card: 'কার্ড', 'bKash/Mobile': 'bKash/মোবাইল ব্যাংকিং', 'Due/Credit': 'বাকি', Split: 'ভাগ করে পরিশোধ', Nagad: 'Nagad', Rocket: 'Rocket', Bank: 'ব্যাংক' } as Record<string, string>)[sale.paymentMethod] || sale.paymentMethod})` : `Customer Sale (${sale.paymentMethod})`,
        });
      });
    });

    // Sort by Date descending
    return items.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
  }, [adjustments, purchases, sales, isBn]);

  // Overall Inventory Stats
  const totalStockQuantity = products.reduce((acc, p) => acc + p.currentStock, 0);
  const totalCostValuation = products.reduce((acc, p) => acc + p.currentStock * p.buyingPrice, 0);
  const totalSellingValuation = products.reduce((acc, p) => acc + p.currentStock * p.sellingPrice, 0);
  const totalDamagedLoss = damagedAdjustments.reduce((acc, a) => {
    const prod = products.find((p) => p.id === a.productId);
    const cost = prod?.buyingPrice || 0;
    return acc + Math.abs(a.quantity) * cost;
  }, 0);

  // Handle Manual Stock Adjustment
  const handleSaveAdjustment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjustProductId || adjustQty === 0) return;

    const prod = products.find((p) => p.id === adjustProductId);
    if (!prod) return;

    let delta = adjustQty;
    if (adjustType === 'reduction') {
      delta = -Math.abs(adjustQty);
    } else if (adjustType === 'addition') {
      delta = Math.abs(adjustQty);
    } else if (adjustType === 'audit_correction') {
      // Direct count set to adjustQty
      delta = adjustQty - prod.currentStock;
    }

    try {
      await adjustStock(
        prod.id,
        delta,
        adjustReason || (adjustType === 'audit_correction' ? (isBn ? 'ভৌত স্টক গণনা যাচাই' : 'Physical stock inventory audit') : (isBn ? 'হাতে স্টক সমন্বয়' : 'Manual stock adjustment')),
        adjustType
      );

      setIsAdjustModalOpen(false);
      setAdjustProductId('');
      setAdjustQty(1);
      setAdjustReason('');
    } catch (err: any) {
      alert(isBn ? `সমন্বয় করা যায়নি: ${err?.message || 'এরর হয়েছে'}` : `Adjustment failed: ${err?.message || 'Error occurred'}`);
    }
  };

  // Handle Damaged Stock Write-off
  const handleSaveDamageWriteoff = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!damageProductId || damageQty <= 0) return;

    const prod = products.find((p) => p.id === damageProductId);
    if (!prod) return;

    if (damageQty > prod.currentStock) {
      alert(isBn ? `ক্ষতিগ্রস্ত অ্যামাউন্ট (${damageQty}) বর্তমান স্টকের (${prod.currentStock}) বেশি হতে পারে না` : `Damaged quantity (${damageQty}) cannot exceed current stock (${prod.currentStock})`);
      return;
    }

    try {
      await adjustStock(
        prod.id,
        -damageQty,
        isBn ? reasonLabel(damageReason || 'Damaged / Expired stock write-off') : (damageReason || 'Damaged / Expired stock write-off'),
        'damage_writeoff'
      );

      setIsDamageModalOpen(false);
      setDamageProductId('');
      setDamageQty(1);
      setDamageReason('Broken / Damaged in Storage');
    } catch (err: any) {
      alert(isBn ? `ক্ষতিগ্রস্ত স্টক বাতিল করা যায়নি: ${err?.message || 'এরর হয়েছে'}` : `Damage write-off failed: ${err?.message || 'Error occurred'}`);
    }
  };

  // Export Inventory CSV
  const handleExportStockCSV = () => {
    // Quote every cell, double embedded quotes, and neutralise
    // spreadsheet formula injection (=, +, -, @ at cell start).
    const csvCell = (v: unknown): string => {
      if (typeof v === 'number') return String(v);
      const text = String(v ?? '');
      const safe = /^[=+\-@\t\r]/.test(text) && !/^-?\d+(\.\d+)?$/.test(text) ? `'${text}` : text;
      return `"${safe.replace(/"/g, '""')}"`;
    };
    const rows = [
      isBn ? ['প্রোডাক্টের নাম', 'SKU', 'ক্যাটাগরি', 'ইউনিট', 'বর্তমান স্টক', 'মিনিমাম অ্যালার্ট', 'কেনা দাম', 'বিক্রির দাম', 'কেনা দামে মোট দাম', 'সম্ভাব্য দাম', 'মেয়াদ শেষের তারিখ'] : ['Product Name', 'SKU', 'Category', 'Unit', 'Current Stock', 'Min Alert', 'Buying Price', 'Selling Price', 'Cost Valuation', 'Potential Value', 'Expiry Date'],
      ...products.map((p) => [
        p.name,
        p.sku,
        p.category,
        unitLabel(p.unit),
        p.currentStock,
        p.minStockAlert,
        p.buyingPrice,
        p.sellingPrice,
        p.currentStock * p.buyingPrice,
        p.currentStock * p.sellingPrice,
        p.expiryDate || (isBn ? 'নেই' : 'N/A'),
      ]),
    ];

    const csvContent = rows.map((r) => r.map(csvCell).join(',')).join('\r\n');
    const blob = new Blob(['\uFEFF' + csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.setAttribute('href', url);
    link.setAttribute('download', `inventory-stock-${new Date().toISOString().split('T')[0]}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <div className="w-9 h-9 rounded-xl bg-amber-500/10 text-amber-600 flex items-center justify-center font-black">
              <Boxes className="w-5 h-5" />
            </div>
            <h2 className="text-xl font-bold text-slate-800 dark:text-slate-100">
              {isBn ? 'স্টক ও স্টক ম্যানেজমেন্ট' : 'Stock Management'}
            </h2>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            {isBn ? 'স্টক যাচাই, স্টক সমন্বয়, কম স্টক লিমিট, ক্ষতিগ্রস্ত প্রোডাক্ট বাতিল ও স্টক চলাচলের হিসাব।' : 'Stock audit, inventory adjustments, low-stock thresholds, damaged write-offs, and stock movement logs.'}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={handleExportStockCSV}
            className="px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 font-bold text-xs flex items-center gap-1.5 transition-all shadow-xs"
            title={isBn ? 'স্টকের CSV ডাউনলোড করুন' : 'Download Inventory CSV'}
          >
            <Download className="w-4 h-4" />
            <span className="hidden sm:inline">{isBn ? 'রপ্তানি করুন' : 'Export'}</span>
          </button>
          <button
            onClick={() => setIsDamageModalOpen(true)}
            className="px-3.5 py-2 rounded-xl bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400 hover:bg-rose-100 dark:hover:bg-rose-900/60 font-bold text-xs flex items-center gap-1.5 transition-all"
          >
            <PackageX className="w-4 h-4" />
            <span>{language === 'bn' ? 'নষ্ট/ক্ষতিগ্রস্ত প্রোডাক্ট' : 'Damage Write-off'}</span>
          </button>
          <button
            onClick={() => setIsAdjustModalOpen(true)}
            className="px-4 py-2 bg-amber-500 hover:bg-amber-600 text-white font-black rounded-xl text-xs flex items-center gap-1.5 shadow-sm transition-all cursor-pointer"
          >
            <SlidersHorizontal className="w-4 h-4" />
            <span>{language === 'bn' ? '+ স্টক সমন্বয়' : '+ Adjust Stock'}</span>
          </button>
        </div>
      </div>

      {/* KPI Overview Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-xs">
          <div className="flex items-center justify-between text-slate-500 mb-1">
            <span className="text-[11px] font-bold uppercase tracking-wider">
              {language === 'bn' ? 'মোট স্টক অ্যামাউন্ট' : 'Total Stock Qty'}
            </span>
            <div className="w-6 h-6 rounded-lg bg-blue-500/10 text-blue-600 flex items-center justify-center">
              <Boxes className="w-3.5 h-3.5" />
            </div>
          </div>
          <p className="text-xl font-black text-slate-800 dark:text-slate-100">
            {(totalStockQuantity || 0).toLocaleString()} <span className="text-xs text-slate-400 font-semibold">{isBn ? 'ইউনিট' : 'units'}</span>
          </p>
          <span className="text-[11px] text-slate-400 font-semibold">{products.length} unique products</span>
        </div>

        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-xs">
          <div className="flex items-center justify-between text-slate-500 mb-1">
            <span className="text-[11px] font-bold uppercase tracking-wider">
              {language === 'bn' ? 'ইনভেন্টরি কেনা দাম' : 'Inventory Cost Value'}
            </span>
            <div className="w-6 h-6 rounded-lg bg-indigo-500/10 text-indigo-600 flex items-center justify-center">
              <DollarSign className="w-3.5 h-3.5" />
            </div>
          </div>
          <p className="text-xl font-black text-indigo-600 dark:text-indigo-400">
            {formatCurrency((totalCostValuation || 0))}
          </p>
          <span className="text-[11px] text-slate-400 font-semibold">
            {isBn ? 'বিক্রির দামে মোট:' : 'Selling Val:'} {formatCurrency((totalSellingValuation || 0))}
          </span>
        </div>

        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-xs">
          <div className="flex items-center justify-between text-slate-500 mb-1">
            <span className="text-[11px] font-bold uppercase tracking-wider">
              {isBn ? 'কম স্টকের অ্যালার্ট' : 'Low Stock Alerts'}
            </span>
            <div className="w-6 h-6 rounded-lg bg-amber-500/10 text-amber-600 flex items-center justify-center">
              <AlertTriangle className="w-3.5 h-3.5" />
            </div>
          </div>
          <p className={`text-xl font-black ${lowStockProducts.length > 0 ? 'text-amber-600 dark:text-amber-400' : 'text-slate-800 dark:text-slate-100'}`}>
            {lowStockProducts.length} <span className="text-xs text-slate-400 font-semibold">{isBn ? 'টি প্রোডাক্ট' : 'items'}</span>
          </p>
          <span className="text-[11px] text-slate-400 font-semibold">{isBn ? 'মিনিমাম লিমিটর নিচে' : 'Below minimum threshold'}</span>
        </div>

        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-xs">
          <div className="flex items-center justify-between text-slate-500 mb-1">
            <span className="text-[11px] font-bold uppercase tracking-wider">
              {isBn ? 'ক্ষতিগ্রস্ত/নষ্ট প্রোডাক্টের ক্ষতি' : 'Damaged Losses'}
            </span>
            <div className="w-6 h-6 rounded-lg bg-rose-500/10 text-rose-600 flex items-center justify-center">
              <PackageX className="w-3.5 h-3.5" />
            </div>
          </div>
          <p className="text-xl font-black text-rose-600 dark:text-rose-400">
            {formatCurrency((totalDamagedLoss || 0))}
          </p>
          <span className="text-[11px] text-slate-400 font-semibold">{damagedAdjustments.length} write-off incidents</span>
        </div>
      </div>

      {/* Sub-tabs Navigation */}
      <div className="flex items-center gap-1.5 p-1 bg-slate-100 dark:bg-slate-800/60 rounded-2xl overflow-x-auto">
        {[
          { id: 'current', label: language === 'bn' ? 'বর্তমান স্টক স্টক' : 'Current Stock', icon: Boxes },
          { id: 'adjustments', label: language === 'bn' ? 'স্টক সমন্বয় লগ' : 'Stock Adjustments', count: adjustments.length, icon: SlidersHorizontal },
          { id: 'lowstock', label: isBn ? 'কম স্টকের অ্যালার্ট' : 'Low Stock Alerts', count: lowStockProducts.length, alert: lowStockProducts.length > 0, icon: AlertTriangle },
          { id: 'damaged', label: language === 'bn' ? 'ক্ষতিগ্রস্ত ও নষ্ট' : 'Damaged / Expired', count: damagedAdjustments.length + expiredProducts.length, icon: PackageX },
          { id: 'movement', label: isBn ? 'স্টক চলাচলের হিসাব' : 'Stock Movement Log', icon: ArrowRightLeft },
        ].map((tItem) => {
          const Icon = tItem.icon;
          const isActive = subTab === tItem.id;

          return (
            <button
              key={tItem.id}
              onClick={() => setSubTab(tItem.id as any)}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 whitespace-nowrap cursor-pointer ${
                isActive
                  ? 'bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
            >
              <Icon className={`w-3.5 h-3.5 ${isActive ? 'text-amber-500' : 'text-slate-400'}`} />
              <span>{tItem.label}</span>
              {typeof tItem.count === 'number' && tItem.count > 0 && (
                <span
                  className={`px-1.5 py-0.2 rounded-full text-[11px] font-black ${
                    tItem.alert
                      ? 'bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-400'
                      : 'bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-300'
                  }`}
                >
                  {tItem.count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* VIEW 1: Current Stock */}
      {subTab === 'current' && (
        <div className="space-y-4">
          {/* Filters Bar */}
          <div className="p-3.5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 flex flex-col md:flex-row items-center justify-between gap-3 shadow-xs">
            <div className="relative w-full md:w-80">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={isBn ? 'প্রোডাক্টের নাম বা SKU দিয়ে খুঁজুন...' : 'Search by product name or SKU...'}
                className="w-full pl-9 pr-3 py-2 text-xs rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 focus:outline-hidden font-medium"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2 w-full md:w-auto">
              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                className="px-2.5 py-1.5 text-xs rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 font-semibold focus:outline-hidden"
              >
                <option value="all">{isBn ? 'সব ক্যাটাগরি' : 'All Categories'}</option>
                {categories.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>

              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as any)}
                className="px-2.5 py-1.5 text-xs rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 font-semibold focus:outline-hidden"
              >
                <option value="all">{isBn ? 'স্টকের সব অবস্থা' : 'All Stock Status'}</option>
                <option value="instock">{isBn ? 'স্টকে আছে' : 'In Stock'}</option>
                <option value="low">{isBn ? 'কম স্টক' : 'Low Stock'}</option>
                <option value="out">{isBn ? 'স্টক শেষ' : 'Out of Stock'}</option>
              </select>
            </div>
          </div>

          {/* Current Stock Table */}
          <div className="overflow-x-auto rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-xs">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200/80 dark:border-slate-800 text-[11px] font-bold text-slate-500 uppercase">
                <tr>
                  <th className="p-3.5">{isBn ? 'প্রোডাক্ট ও SKU' : 'Product & SKU'}</th>
                  <th className="p-3.5">{isBn ? 'ক্যাটাগরি' : 'Category'}</th>
                  <th className="p-3.5 text-center">{isBn ? 'স্টকের অ্যামাউন্ট' : 'Stock Level'}</th>
                  <th className="p-3.5 text-center">{isBn ? 'মিনিমাম অ্যালার্ট' : 'Min Alert'}</th>
                  <th className="p-3.5 text-right">{isBn ? 'কেনা দাম' : 'Cost Price'}</th>
                  <th className="p-3.5 text-right">{isBn ? 'বিক্রির দাম' : 'Selling Price'}</th>
                  <th className="p-3.5 text-right">{isBn ? 'কেনা দামে মোট' : 'Cost Value'}</th>
                  <th className="p-3.5 text-center">{isBn ? 'স্টক সমন্বয়' : 'Stock Adjust'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-medium text-slate-700 dark:text-slate-300">
                {filteredProducts.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="text-center py-12 text-slate-400">
                      No products match your search filter.
                    </td>
                  </tr>
                ) : (
                  filteredProducts.map((p) => (
                    <tr key={p.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors">
                      <td className="p-3.5">
                        <span className="font-bold text-slate-800 dark:text-slate-100 block">{p.name}</span>
                        <span className="text-[11px] text-slate-400 font-mono">SKU: {p.sku}</span>
                      </td>

                      <td className="p-3.5">
                        <span className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-[11px] font-bold">
                          {p.category}
                        </span>
                      </td>

                      <td className="p-3.5 text-center">
                        <span
                          className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-black ${
                            p.currentStock === 0
                              ? 'bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-400'
                              : p.currentStock <= p.minStockAlert
                              ? 'bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-400'
                              : 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-400'
                          }`}
                        >
                          {p.currentStock} {unitLabel(p.unit)}
                        </span>
                      </td>

                      <td className="p-3.5 text-center font-bold text-slate-500 font-mono">
                        {p.minStockAlert} {unitLabel(p.unit)}
                      </td>

                      <td className="p-3.5 text-right font-mono text-slate-600 dark:text-slate-300">
                        {formatCurrency((p.buyingPrice || 0))}
                      </td>

                      <td className="p-3.5 text-right font-mono text-slate-800 dark:text-slate-100 font-bold">
                        {formatCurrency((p.sellingPrice || 0))}
                      </td>

                      <td className="p-3.5 text-right font-mono font-black text-indigo-600 dark:text-indigo-400">
                        {formatCurrency(((p.currentStock || 0) * (p.buyingPrice || 0)))}
                      </td>

                      <td className="p-3.5 text-center">
                        <button
                          onClick={() => {
                            setAdjustProductId(p.id);
                            setAdjustType('audit_correction');
                            setAdjustQty(p.currentStock);
                            setIsAdjustModalOpen(true);
                          }}
                          className="px-2.5 py-1 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 font-bold rounded-lg text-xs transition-all inline-flex items-center gap-1"
                        >
                          <SlidersHorizontal className="w-3 h-3" />
                          {isBn ? 'সমন্বয় করুন' : 'Adjust'}
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* VIEW 2: Stock Adjustments History */}
      {subTab === 'adjustments' && (
        <div className="space-y-4">
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            {isBn ? 'সমন্বয়ের ইতিহাস এই ডিভাইসে সংরক্ষিত তথ্য থেকে দেখানো হচ্ছে। সিঙ্ক নিশ্চিত না হওয়া পর্যন্ত রিসেন্ট সমন্বয় অন্য ডিভাইসে নাও দেখা যেতে পারে।' : "Adjustment history is shown from this device's saved records. Until sync confirms, recent adjustments may not appear on another device yet."}
          </p>
          <div className="overflow-x-auto rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-xs">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200/80 dark:border-slate-800 text-[11px] font-bold text-slate-500 uppercase">
                <tr>
                  <th className="p-3.5">{isBn ? 'তারিখ' : 'Date'}</th>
                  <th className="p-3.5">{isBn ? 'প্রোডাক্টের নাম' : 'Product Name'}</th>
                  <th className="p-3.5">{isBn ? 'সমন্বয়ের টাইপ' : 'Adjustment Type'}</th>
                  <th className="p-3.5 text-center">{isBn ? 'অ্যামাউন্টের পরিবর্তন' : 'Change Qty'}</th>
                  <th className="p-3.5">{isBn ? 'কারণ / মন্তব্য' : 'Reason / Note'}</th>
                  <th className="p-3.5">{isBn ? 'সমন্বয় করেছেন' : 'Adjusted By'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-medium text-slate-700 dark:text-slate-300">
                {adjustments.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="text-center py-12 text-slate-400">
                      <SlidersHorizontal className="w-8 h-8 mx-auto mb-2 text-slate-300 dark:text-slate-600 opacity-60" />
                      <p className="font-semibold">{isBn ? 'এখনো কোনো স্টক সমন্বয় লিপিবদ্ধ হয়নি।' : 'No stock adjustments logged yet.'}</p>
                      <p className="text-[11px] text-slate-400 mt-1">{isBn ? 'ভৌত গণনা বা সংশোধন লিপিবদ্ধ করতে "+ স্টক সমন্বয়" বাটনটি ব্যবহার করুন।' : 'Use the "+ Adjust Stock" button to record physical counts or corrections.'}</p>
                    </td>
                  </tr>
                ) : (
                  adjustments.map((adj) => (
                    <tr key={adj.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40">
                      <td className="p-3.5 font-mono text-slate-500">{adj.date}</td>
                      <td className="p-3.5 font-bold text-slate-800 dark:text-slate-100">{adj.productName}</td>
                      <td className="p-3.5">
                        <span
                          className={`px-2 py-0.5 rounded-md text-[11px] font-black uppercase ${
                            adj.type === 'addition'
                              ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-400'
                              : adj.type === 'damage_writeoff'
                              ? 'bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-400'
                              : adj.type === 'audit_correction'
                              ? 'bg-blue-100 dark:bg-blue-950/60 text-blue-700 dark:text-blue-400'
                              : 'bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-400'
                          }`}
                        >
                          {isBn ? ({ addition: 'যোগ করা হয়েছে', reduction: 'কমানো হয়েছে', damage_writeoff: 'ক্ষতিগ্রস্ত বাতিল', audit_correction: 'গণনা সংশোধন' } as Record<string, string>)[adj.type] || adj.type : adj.type.replace('_', ' ')}
                        </span>
                      </td>
                      <td className="p-3.5 text-center font-mono font-black text-sm">
                        <span className={adj.quantity >= 0 ? 'text-emerald-600' : 'text-rose-600'}>
                          {adj.quantity >= 0 ? `+${adj.quantity}` : adj.quantity}
                        </span>
                      </td>
                      <td className="p-3.5 text-slate-600 dark:text-slate-400">{reasonLabel(adj.reason)}</td>
                      <td className="p-3.5 text-slate-500 font-semibold">{adj.adjustedBy || (isBn ? 'অ্যাডমিন' : 'Admin')}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* VIEW 3: Low Stock Alerts */}
      {subTab === 'lowstock' && (
        <div className="space-y-4">
          <div className="overflow-x-auto rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-xs">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200/80 dark:border-slate-800 text-[11px] font-bold text-slate-500 uppercase">
                <tr>
                  <th className="p-3.5">{isBn ? 'প্রোডাক্ট ও SKU' : 'Product & SKU'}</th>
                  <th className="p-3.5 text-center">{isBn ? 'বর্তমান স্টক' : 'Current Stock'}</th>
                  <th className="p-3.5 text-center">{isBn ? 'অ্যালার্ট লিমিট' : 'Threshold Alert'}</th>
                  <th className="p-3.5 text-center">{isBn ? 'ঘাটতি' : 'Deficit'}</th>
                  <th className="p-3.5 text-right">{isBn ? 'আনুমানিক স্টক পূরণের খরচ' : 'Est. Restock Cost'}</th>
                  <th className="p-3.5 text-center">{isBn ? 'কার্যক্রম' : 'Action'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-medium text-slate-700 dark:text-slate-300">
                {lowStockProducts.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="text-center py-12 text-emerald-600 dark:text-emerald-400">
                      <CheckCircle className="w-8 h-8 mx-auto mb-2 opacity-80" />
                      <p className="font-bold">{isBn ? 'সব প্রোডাক্টের স্টক ঠিক আছে ও মিনিমাম লিমিটর উপরে আছে!' : 'All products are healthy & above minimum stock levels!'}</p>
                    </td>
                  </tr>
                ) : (
                  lowStockProducts.map((p) => {
                    const deficit = Math.max(0, p.minStockAlert - p.currentStock + 10);
                    const restockCost = deficit * p.buyingPrice;

                    return (
                      <tr key={p.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40">
                        <td className="p-3.5">
                          <span className="font-bold text-slate-800 dark:text-slate-100 block">{p.name}</span>
                          <span className="text-[11px] text-slate-400 font-mono">SKU: {p.sku}</span>
                        </td>
                        <td className="p-3.5 text-center">
                          <span className="px-2.5 py-1 rounded-full bg-rose-100 text-rose-700 font-black text-xs">
                            {p.currentStock} {unitLabel(p.unit)}
                          </span>
                        </td>
                        <td className="p-3.5 text-center font-bold text-slate-500 font-mono">
                          {p.minStockAlert} {unitLabel(p.unit)}
                        </td>
                        <td className="p-3.5 text-center font-bold text-amber-600 font-mono">
                          +{deficit} {unitLabel(p.unit)}
                        </td>
                        <td className="p-3.5 text-right font-mono font-bold text-slate-800 dark:text-slate-200">
                          {formatCurrency((restockCost || 0))}
                        </td>
                        <td className="p-3.5 text-center">
                          <button
                            onClick={() => setActiveTab('smart-reorder')}
                            className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl text-xs inline-flex items-center gap-1 shadow-xs"
                          >
                            <RefreshCw className="w-3.5 h-3.5" />
                            {isBn ? 'স্মার্ট রি-অর্ডার' : 'Smart Reorder'}
                            {!isSmartReorderAllowed && <Lock className="w-3.5 h-3.5" />}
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
      )}

      {/* VIEW 4: Damaged / Expired Stock */}
      {subTab === 'damaged' && (
        <div className="space-y-6">
          {/* Expired Stock Alert Box */}
          {expiredProducts.length > 0 && (
            <div className="p-4 rounded-2xl bg-rose-500/10 border border-rose-500/20 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <ShieldAlert className="w-6 h-6 text-rose-600 shrink-0" />
                <div>
                  <h4 className="font-black text-sm text-rose-700 dark:text-rose-400">
                    {isBn ? `${expiredProducts.length}টি এক্সপায়ার্ড প্রোডাক্ট পাওয়া গেছে` : `${expiredProducts.length} Expired Products Detected`}
                  </h4>
                  <p className="text-xs text-rose-600/80">
                    {isBn ? 'মেয়াদ শেষ হয়ে যাওয়া প্রোডাক্ট আলাদা করে স্টক থেকে বাতিল করা উচিত।' : 'Items that passed expiration date should be quarantined and written off from inventory.'}
                  </p>
                </div>
              </div>
              <button
                onClick={() => setActiveTab('expired')}
                className="px-3.5 py-1.5 rounded-xl bg-rose-600 text-white text-xs font-bold shadow-xs hover:bg-rose-700"
              >
                {isBn ? 'এক্সপায়ার্ড প্রোডাক্ট ম্যানেজ করুন' : 'Manage Expired'}
              </button>
            </div>
          )}

          {/* Damaged Write-off Ledger */}
          <div className="overflow-x-auto rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-xs">
            <div className="p-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
              <h3 className="font-black text-sm text-slate-800 dark:text-slate-100">
                {isBn ? 'ক্ষতিগ্রস্ত ও নষ্ট স্টক বাতিলের হিসাব' : 'Damaged & Spoiled Stock Write-Off Log'}
              </h3>
              <button
                onClick={() => setIsDamageModalOpen(true)}
                className="px-3 py-1.5 bg-rose-600 hover:bg-rose-700 text-white font-bold rounded-xl text-xs flex items-center gap-1.5"
              >
                <Plus className="w-3.5 h-3.5" />
                {isBn ? 'ক্ষতিগ্রস্ত স্টক লিপিবদ্ধ করুন' : 'Record Damaged Stock'}
              </button>
            </div>

            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200/80 dark:border-slate-800 text-[11px] font-bold text-slate-500 uppercase">
                <tr>
                  <th className="p-3.5">{isBn ? 'তারিখ' : 'Date'}</th>
                  <th className="p-3.5">{isBn ? 'প্রোডাক্টের নাম' : 'Product Name'}</th>
                  <th className="p-3.5 text-center">{isBn ? 'বাতিল করা অ্যামাউন্ট' : 'Written-off Qty'}</th>
                  <th className="p-3.5">{isBn ? 'ক্ষতির কারণ' : 'Damage Reason'}</th>
                  <th className="p-3.5 text-right">{isBn ? 'আর্থিক ক্ষতি' : 'Financial Loss'}</th>
                  <th className="p-3.5">{isBn ? 'লিপিবদ্ধ করেছেন' : 'Logged By'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-medium text-slate-700 dark:text-slate-300">
                {damagedAdjustments.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="text-center py-12 text-slate-400">
                      {isBn ? 'কোনো ক্ষতিগ্রস্ত বা নষ্ট স্টক বাতিল করা হয়নি।' : 'No damaged or spoiled stock written off.'}
                    </td>
                  </tr>
                ) : (
                  damagedAdjustments.map((dam) => {
                    const prod = products.find((p) => p.id === dam.productId);
                    const loss = Math.abs(dam.quantity) * (prod?.buyingPrice || 0);

                    return (
                      <tr key={dam.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40">
                        <td className="p-3.5 font-mono text-slate-500">{dam.date}</td>
                        <td className="p-3.5 font-bold text-slate-800 dark:text-slate-100">{dam.productName}</td>
                        <td className="p-3.5 text-center font-bold text-rose-600 font-mono">
                          {Math.abs(dam.quantity)} {isBn ? 'ইউনিট' : 'units'}
                        </td>
                        <td className="p-3.5 text-slate-600 dark:text-slate-300">{reasonLabel(dam.reason)}</td>
                        <td className="p-3.5 text-right font-mono font-black text-rose-600 dark:text-rose-400">
                          {formatCurrency((loss || 0))}
                        </td>
                        <td className="p-3.5 text-slate-500 font-semibold">{dam.adjustedBy || (isBn ? 'অ্যাডমিন' : 'Admin')}</td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* VIEW 5: Stock Movement Log */}
      {subTab === 'movement' && (
        <div className="space-y-4">
          <div className="overflow-x-auto rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-xs">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200/80 dark:border-slate-800 text-[11px] font-bold text-slate-500 uppercase">
                <tr>
                  <th className="p-3.5">{isBn ? 'তারিখ' : 'Date'}</th>
                  <th className="p-3.5">{isBn ? 'প্রোডাক্টের নাম' : 'Product Name'}</th>
                  <th className="p-3.5">{isBn ? 'চলাচলের টাইপ' : 'Movement Type'}</th>
                  <th className="p-3.5 text-center">{isBn ? 'স্টকের পরিবর্তন' : 'Stock Delta'}</th>
                  <th className="p-3.5">{isBn ? 'তথ্যসূত্র নম্বর' : 'Reference #'}</th>
                  <th className="p-3.5">{isBn ? 'লেনদেনের ডিটেইলস' : 'Transaction Details'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-medium text-slate-700 dark:text-slate-300">
                {stockMovements.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="text-center py-12 text-slate-400">
                      No stock movement history recorded yet.
                    </td>
                  </tr>
                ) : (
                  stockMovements.slice(0, 150).map((m) => (
                    <tr key={m.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40">
                      <td className="p-3.5 font-mono text-slate-500">{m.date}</td>
                      <td className="p-3.5 font-bold text-slate-800 dark:text-slate-100">{m.productName}</td>
                      <td className="p-3.5">
                        <span
                          className={`px-2 py-0.5 rounded-md text-[11px] font-black uppercase ${
                            m.type === 'Purchase Restock' || m.type === 'Adjustment Addition'
                              ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-400'
                              : m.type === 'Sale'
                              ? 'bg-blue-100 dark:bg-blue-950/60 text-blue-700 dark:text-blue-400'
                              : 'bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-400'
                          }`}
                        >
                          {isBn ? ({ Sale: 'বিক্রি', 'Purchase Restock': 'পারচেজে স্টক পূরণ', 'Adjustment Addition': 'সমন্বয়ে যোগ', 'Adjustment Reduction': 'সমন্বয়ে কমানো', 'Damage Write-off': 'ক্ষতিগ্রস্ত বাতিল', 'Audit Correction': 'গণনা সংশোধন' } as Record<string, string>)[m.type] : m.type}
                        </span>
                      </td>
                      <td className="p-3.5 text-center font-mono font-black text-sm">
                        <span className={m.quantityDelta >= 0 ? 'text-emerald-600' : 'text-rose-600'}>
                          {m.quantityDelta >= 0 ? `+${m.quantityDelta}` : m.quantityDelta}
                        </span>
                      </td>
                      <td className="p-3.5 font-mono text-slate-500 font-bold">{m.reference}</td>
                      <td className="p-3.5 text-slate-600 dark:text-slate-400">{m.reason}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Modal: Manual Stock Adjustment */}
      {isAdjustModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-xs">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl w-full max-w-md p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <h4 className="font-black text-base text-slate-800 dark:text-slate-100 flex items-center gap-2">
                <SlidersHorizontal className="w-5 h-5 text-amber-500" />
                {isBn ? 'স্টকের অ্যামাউন্ট সমন্বয় করুন' : 'Adjust Stock Level'}
              </h4>
              <button aria-label={isBn ? 'বন্ধ করুন' : 'Close'} onClick={() => setIsAdjustModalOpen(false)} className="text-slate-400 hover:text-slate-600">
                ✕
              </button>
            </div>

            <form onSubmit={handleSaveAdjustment} className="space-y-3.5 text-xs">
              <div>
                <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">
                  {isBn ? 'প্রোডাক্ট বেছে নিন' : 'Select Product'} <span className="text-rose-500">*</span>
                </label>
                <select
                  required
                  value={adjustProductId}
                  onChange={(e) => {
                    setAdjustProductId(e.target.value);
                    const prod = products.find((p) => p.id === e.target.value);
                    if (prod && adjustType === 'audit_correction') {
                      setAdjustQty(prod.currentStock);
                    }
                  }}
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-semibold"
                >
                  <option value="">{isBn ? '-- প্রোডাক্ট বেছে নিন --' : '-- Choose Product --'}</option>
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({isBn ? 'বর্তমান:' : 'Current:'} {p.currentStock} {unitLabel(p.unit)})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">{isBn ? 'সমন্বয়ের টাইপ' : 'Adjustment Type'}</label>
                <select
                  value={adjustType}
                  onChange={(e) => {
                    const newType = e.target.value as any;
                    setAdjustType(newType);
                    const prod = products.find((p) => p.id === adjustProductId);
                    if (prod && newType === 'audit_correction') {
                      setAdjustQty(prod.currentStock);
                    } else if (newType !== 'audit_correction') {
                      setAdjustQty(1);
                    }
                  }}
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-semibold"
                >
                  <option value="audit_correction">{isBn ? 'গণনা সংশোধন (সঠিক ভৌত সংখ্যা বসান)' : 'Audit Correction (Set exact physical count)'}</option>
                  <option value="addition">{isBn ? 'যোগ করুন (+ অ্যামাউন্ট বাড়ান)' : 'Addition (+ Increase quantity)'}</option>
                  <option value="reduction">{isBn ? 'কমান (- অ্যামাউন্ট কমান)' : 'Reduction (- Decrease quantity)'}</option>
                </select>
              </div>

              <div>
                <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">
                  {adjustType === 'audit_correction' ? (isBn ? 'সঠিক ভৌত গণনার অ্যামাউন্ট' : 'Exact Physical Count Quantity') : (isBn ? 'সমন্বয়ের অ্যামাউন্টের পার্থক্য' : 'Quantity Delta to Adjust')}
                </label>
                <input
                  type="number"
                  min="0"
                  required
                  value={adjustQty}
                  onChange={(e) => setAdjustQty(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-black text-sm"
                />
              </div>

              <div>
                <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">{isBn ? 'সমন্বয়ের কারণ' : 'Adjustment Reason'}</label>
                <input
                  type="text"
                  value={adjustReason}
                  onChange={(e) => setAdjustReason(e.target.value)}
                  placeholder={isBn ? 'যেমন: মাস শেষে স্টক গণনা যাচাই' : 'e.g. Month-end inventory audit count'}
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-semibold"
                />
              </div>

              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsAdjustModalOpen(false)}
                  className="px-3.5 py-1.5 rounded-xl font-bold text-slate-500"
                >
                  {isBn ? 'বাতিল করুন' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl font-black bg-amber-500 hover:bg-amber-600 text-white shadow-xs"
                >
                  {isBn ? 'স্টক সমন্বয় সেভ করুন' : 'Save Stock Adjustment'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Damaged / Expired Write-Off */}
      {isDamageModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-xs">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl w-full max-w-md p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <h4 className="font-black text-base text-slate-800 dark:text-slate-100 flex items-center gap-2">
                <PackageX className="w-5 h-5 text-rose-600" />
                {isBn ? 'ক্ষতিগ্রস্ত স্টক বাতিল করুন' : 'Write-off Damaged Stock'}
              </h4>
              <button aria-label={isBn ? 'বন্ধ করুন' : 'Close'} onClick={() => setIsDamageModalOpen(false)} className="text-slate-400 hover:text-slate-600">
                ✕
              </button>
            </div>

            <form onSubmit={handleSaveDamageWriteoff} className="space-y-3.5 text-xs">
              <div>
                <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">
                  {isBn ? 'প্রোডাক্ট বেছে নিন' : 'Select Product'} <span className="text-rose-500">*</span>
                </label>
                <select
                  required
                  value={damageProductId}
                  onChange={(e) => setDamageProductId(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-semibold"
                >
                  <option value="">{isBn ? '-- প্রোডাক্ট বেছে নিন --' : '-- Choose Product --'}</option>
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({isBn ? 'স্টক:' : 'Stock:'} {p.currentStock} {unitLabel(p.unit)})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">
                  {isBn ? 'ক্ষতিগ্রস্ত / এক্সপায়ার্ড অ্যামাউন্ট' : 'Damaged / Expired Quantity'} <span className="text-rose-500">*</span>
                </label>
                <input
                  type="number"
                  min="1"
                  required
                  value={damageQty}
                  onChange={(e) => setDamageQty(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-black text-rose-600 text-sm"
                />
              </div>

              <div>
                <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">{isBn ? 'ক্ষতির কারণ' : 'Reason for Damage'}</label>
                <select
                  value={damageReason}
                  onChange={(e) => setDamageReason(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-semibold"
                >
                  <option value="Broken / Damaged in Storage">{isBn ? 'সেভের সময় ভাঙা / ক্ষতিগ্রস্ত' : 'Broken / Damaged in Storage'}</option>
                  <option value="Expired Product Write-off">{isBn ? 'এক্সপায়ার্ড প্রোডাক্ট বাতিল' : 'Expired Product Write-off'}</option>
                  <option value="Water / Moisture Damage">{isBn ? 'পানি / আর্দ্রতায় ক্ষতি' : 'Water / Moisture Damage'}</option>
                  <option value="Lost in Transit / Shrinkage">{isBn ? 'পরিবহনে হারানো / ঘাটতি' : 'Lost in Transit / Shrinkage'}</option>
                  <option value="Quality Inspection Rejection">{isBn ? 'মান যাচাইয়ে বাতিল' : 'Quality Inspection Rejection'}</option>
                </select>
              </div>

              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsDamageModalOpen(false)}
                  className="px-3.5 py-1.5 rounded-xl font-bold text-slate-500"
                >
                  {isBn ? 'বাতিল করুন' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl font-black bg-rose-600 hover:bg-rose-700 text-white shadow-xs"
                >
                  {isBn ? 'বাতিল কনফার্ম করুন' : 'Confirm Write-off'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
