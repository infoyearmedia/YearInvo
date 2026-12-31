import React, { useState, useMemo } from 'react';
import { useApp } from '../../context/AppContext';
import { OnlineProduct } from '../../types';
import {
  Package,
  Plus,
  Search,
  Filter,
  Edit2,
  Trash2,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  Tag,
  DollarSign,
  Layers,
  ArrowUpDown,
  Upload,
  X,
} from 'lucide-react';

type DisplayProduct = OnlineProduct & { source: 'pos' | 'online' | 'both'; shopPrice?: number; onlinePrice?: number };

export const OnlineProductsView: React.FC = () => {
  const {
    products,
    onlineProducts,
    categories,
    createOnlineProduct,
    updateOnlineProduct,
    deleteOnlineProduct,
    formatCurrency,
    formatDate,
    t,
    language,
  } = useApp();
  const isBn = language === 'bn';
  const catLabel = (c?: string) => isBn && c === 'General' ? 'সাধারণ' : c;
  const unitLabel = (u?: string) => !isBn ? (u || 'pcs') : ({ Piece: 'টি', piece: 'টি', pcs: 'টি', pc: 'টি', Kg: 'কেজি', kg: 'কেজি', Gram: 'গ্রাম', Liter: 'লিটার', Box: 'বাক্স', Packet: 'প্যাকেট', Dozen: 'ডজন' } as Record<string,string>)[u || 'pcs'] || u;

  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('All');
  const [statusFilter, setStatusFilter] = useState<'All' | 'active' | 'inactive'>('All');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<OnlineProduct | null>(null);
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);
  const [priceEditProduct, setPriceEditProduct] = useState<DisplayProduct | null>(null);
  const [onlinePriceInput, setOnlinePriceInput] = useState<number | ''>('');

  const handleSaveOnlinePrice = async () => {
    if (!priceEditProduct || onlinePriceInput === '' || Number(onlinePriceInput) < 0) return;
    const price = Number(onlinePriceInput);
    if (priceEditProduct.source === 'pos') {
      // Overlay record keyed by the POS product id: stores ONLY the online
      // price; the normal POS price is never touched.
      await createOnlineProduct({
        id: priceEditProduct.id,
        name: priceEditProduct.name,
        sku: priceEditProduct.sku,
        barcode: priceEditProduct.barcode,
        category: priceEditProduct.category,
        buyingPrice: priceEditProduct.buyingPrice,
        sellingPrice: price,
        stock: priceEditProduct.stock,
        minStockAlert: priceEditProduct.minStockAlert,
        unit: priceEditProduct.unit,
        imageUrl: priceEditProduct.imageUrl,
        status: 'active',
      });
    } else {
      await updateOnlineProduct(priceEditProduct.id, { sellingPrice: price });
    }
    setPriceEditProduct(null);
  };

  // Form State
  const [name, setName] = useState('');
  const [sku, setSku] = useState('');
  const [barcode, setBarcode] = useState('');
  const [category, setCategory] = useState('');
  const [buyingPrice, setBuyingPrice] = useState<number | ''>('');
  const [sellingPrice, setSellingPrice] = useState<number | ''>('');
  const [stock, setStock] = useState<number | ''>('');
  const [minStockAlert, setMinStockAlert] = useState<number | ''>('');
  const [unit, setUnit] = useState('Piece');
  const [description, setDescription] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [status, setStatus] = useState<'active' | 'inactive'>('active');

  // Every POS product is available for online orders and visible here;
  // online-only products show too. Merged by id (same as OnlineOrdersView);
  // POS currentStock is the single shared stock truth.
  const allProducts = useMemo<DisplayProduct[]>(() => {
    const map = new Map<string, DisplayProduct>();
    (products || []).forEach((prod) => {
      map.set(prod.id, {
        id: prod.id,
        name: prod.name,
        sku: prod.sku || undefined,
        barcode: prod.barcode || undefined,
        category: prod.category || 'General',
        buyingPrice: Number(prod.buyingPrice) || 0,
        sellingPrice: Number(prod.sellingPrice) || 0,
        stock: Number(prod.currentStock) || 0,
        minStockAlert: prod.minStockAlert,
        unit: prod.unit || 'Piece',
        description: prod.description,
        imageUrl: prod.imageUrl,
        status: prod.status === 'expired' || prod.status === 'damaged' ? 'inactive' : 'active',
        createdAt: prod.createdAt,
        source: 'pos',
        shopPrice: Number(prod.sellingPrice) || 0,
      });
    });
    (onlineProducts || []).forEach((prod) => {
      const existing = map.get(prod.id);
      map.set(prod.id, existing
        ? { ...prod, stock: existing.stock, source: 'both', shopPrice: existing.shopPrice, onlinePrice: Number(prod.sellingPrice) || 0 }
        : { ...prod, source: 'online', onlinePrice: Number(prod.sellingPrice) || 0 });
    });
    return Array.from(map.values());
  }, [products, onlineProducts]);

  const categoryOptions = useMemo(() => {
    const names = new Set<string>();
    (categories || []).forEach((c) => c.name && names.add(c.name));
    allProducts.forEach((prod) => prod.category && names.add(prod.category));
    return Array.from(names);
  }, [categories, allProducts]);

  const filteredProducts = useMemo(() => {
    const list = allProducts;
    return list.filter((prod) => {
      const matchSearch =
        (prod.name || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
        (prod.sku && prod.sku.toLowerCase().includes(searchTerm.toLowerCase())) ||
        (prod.barcode && prod.barcode.toLowerCase().includes(searchTerm.toLowerCase())) ||
        (prod.category && prod.category.toLowerCase().includes(searchTerm.toLowerCase()));

      const matchCategory =
        selectedCategory === 'All' || prod.category === selectedCategory;

      const matchStatus =
        statusFilter === 'All' || prod.status === statusFilter;

      return matchSearch && matchCategory && matchStatus;
    });
  }, [allProducts, searchTerm, selectedCategory, statusFilter]);

  const handleOpenAddModal = () => {
    setEditingProduct(null);
    setName('');
    setSku(`ONL-${Math.floor(1000 + Math.random() * 9000)}`);
    setBarcode('');
    setCategory((categories && categories[0]?.name) || 'General');
    setBuyingPrice('');
    setSellingPrice('');
    setStock(10);
    setMinStockAlert(3);
    setUnit('Piece');
    setDescription('');
    setImageUrl('');
    setStatus('active');
    setIsModalOpen(true);
  };

  const handleOpenEditModal = (prod: OnlineProduct) => {
    setEditingProduct(prod);
    setName(prod.name);
    setSku(prod.sku || '');
    setBarcode(prod.barcode || '');
    setCategory(prod.category || 'General');
    setBuyingPrice(prod.buyingPrice || '');
    setSellingPrice(prod.sellingPrice);
    setStock(prod.stock);
    setMinStockAlert(prod.minStockAlert || 3);
    setUnit(prod.unit || 'Piece');
    setDescription(prod.description || '');
    setImageUrl(prod.imageUrl || '');
    setStatus(prod.status);
    setIsModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || sellingPrice === '') return;

    if (editingProduct) {
      await updateOnlineProduct({
        ...editingProduct,
        name: name.trim(),
        sku: sku.trim() || undefined,
        barcode: barcode.trim() || undefined,
        category: category.trim() || 'General',
        buyingPrice: Number(buyingPrice) || 0,
        sellingPrice: Number(sellingPrice),
        stock: Number(stock) || 0,
        minStockAlert: Number(minStockAlert) || 0,
        unit: unit.trim() || 'Piece',
        description: description.trim() || undefined,
        imageUrl: imageUrl.trim() || undefined,
        status,
        updatedAt: new Date().toISOString(),
      });
    } else {
      await createOnlineProduct({
        name: name.trim(),
        sku: sku.trim() || `ONL-${Math.floor(1000 + Math.random() * 9000)}`,
        barcode: barcode.trim() || undefined,
        category: category.trim() || 'General',
        buyingPrice: Number(buyingPrice) || 0,
        sellingPrice: Number(sellingPrice),
        stock: Number(stock) || 0,
        minStockAlert: Number(minStockAlert) || 0,
        unit: unit.trim() || 'Piece',
        description: description.trim() || undefined,
        imageUrl: imageUrl.trim() || undefined,
        status,
      });
    }

    setIsModalOpen(false);
  };

  const handleImageFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (loadEvt) => {
      if (typeof loadEvt.target?.result === 'string') {
        setImageUrl(loadEvt.target.result);
      }
    };
    reader.readAsDataURL(file);
  };

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
        <div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2.5">
            <Package className="w-6 h-6 text-indigo-600 dark:text-indigo-400" />
            <span>{t('onlineProductCatalog') || 'Online Product Catalog'}</span>
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            {isBn ? 'সব প্রোডাক্ট এখানে দেখা যাবে — দোকানের প্রোডাক্টও অনলাইন অর্ডারে ব্যবহার করা যাবে, স্টক একটাই।' : 'All products show here; shop products can be sold online too, with one shared stock.'}
          </p>
        </div>

        <button
          type="button"
          onClick={handleOpenAddModal}
          className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 rounded-xl shadow transition-colors"
        >
          <Plus className="w-4 h-4" />
          <span>{t('addOnlineProduct') || 'Add Online Product'}</span>
        </button>
      </div>

      {/* Stats Summary Bar */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm flex items-center justify-between">
          <div>
            <div className="text-xs font-semibold text-slate-500 uppercase">{t('onlineProducts') || 'Online Products'}</div>
            <div className="text-xl font-black text-slate-900 dark:text-white mt-1">{isBn ? `${allProducts.length}টি প্রোডাক্ট` : `${allProducts.length} items`}</div>
          </div>
          <div className="p-2.5 rounded-xl bg-indigo-50 dark:bg-indigo-950 text-indigo-600">
            <Package className="w-5 h-5" />
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm flex items-center justify-between">
          <div>
            <div className="text-xs font-semibold text-slate-500 uppercase">{t('stockAvailable') || 'Total Online Stock'}</div>
            <div className="text-xl font-black text-emerald-600 dark:text-emerald-400 mt-1">
              {allProducts.reduce((sum, p) => sum + (p.stock || 0), 0)} {isBn ? 'ইউনিট' : 'units'}
            </div>
          </div>
          <div className="p-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950 text-emerald-600">
            <Layers className="w-5 h-5" />
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm flex items-center justify-between">
          <div>
            <div className="text-xs font-semibold text-slate-500 uppercase">{t('lowStock') || 'Low Stock Alerts'}</div>
            <div className="text-xl font-black text-amber-600 dark:text-amber-400 mt-1">
              {isBn ? `${allProducts.filter((p) => p.stock <= (p.minStockAlert || 3)).length}টি প্রোডাক্ট` : `${allProducts.filter((p) => p.stock <= (p.minStockAlert || 3)).length} items`}
            </div>
          </div>
          <div className="p-2.5 rounded-xl bg-amber-50 dark:bg-amber-950 text-amber-600">
            <AlertTriangle className="w-5 h-5" />
          </div>
        </div>
      </div>

      {/* Filter & Search Bar */}
      <div className="flex flex-col sm:flex-row items-center gap-3 bg-white dark:bg-slate-900 p-3 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm">
        <div className="relative flex-1 w-full">
          <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder={isBn ? 'নাম, SKU বা বিভাগ দিয়ে অনলাইন প্রোডাক্ট খুঁজুন...' : 'Search online products by name, SKU, category...'}
            className="w-full pl-10 pr-4 py-2 text-xs bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto">
          <select
            value={selectedCategory}
            onChange={(e) => setSelectedCategory(e.target.value)}
            className="px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500"
          >
            <option value="All">{isBn ? 'সব বিভাগ' : 'All Categories'}</option>
            {categoryOptions.map((name) => (
              <option key={name} value={name}>{catLabel(name)}</option>
            ))}
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as any)}
            className="px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500"
          >
            <option value="All">{isBn ? 'সব অবস্থা' : 'All Statuses'}</option>
            <option value="active">{isBn ? 'অ্যাক্টিভ' : 'Active'}</option>
            <option value="inactive">{isBn ? 'নিষ্ক্রিয়' : 'Inactive'}</option>
          </select>
        </div>
      </div>

      {/* Products Table */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
        {filteredProducts.length === 0 ? (
          <div className="p-12 text-center space-y-3">
            <Package className="w-12 h-12 text-slate-300 dark:text-slate-600 mx-auto" />
            <h4 className="text-sm font-bold text-slate-700 dark:text-slate-300">
              {isBn ? 'কোনো অনলাইন প্রোডাক্ট পাওয়া যায়নি' : 'No online products found'}
            </h4>
            <p className="text-xs text-slate-400 max-w-sm mx-auto">
              {isBn ? 'দোকানের প্রোডাক্ট যোগ করলেই তা এখানে দেখাবে।' : 'Add products in Products, or add an online-only product here.'}
            </p>
            <button
              onClick={handleOpenAddModal}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-bold text-white bg-indigo-600 rounded-xl hover:bg-indigo-700"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{t('addOnlineProduct') || 'Add Online Product'}</span>
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800/50 text-slate-500 font-semibold border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="px-4 py-3">{isBn ? 'প্রোডাক্ট' : 'Product'}</th>
                  <th className="px-4 py-3">{isBn ? 'বিভাগ' : 'Category'}</th>
                  <th className="px-4 py-3">{isBn ? 'দোকানের দাম / অনলাইন দাম' : 'Shop Price / Online Price'}</th>
                  <th className="px-4 py-3">{isBn ? 'স্টক' : 'Stock'}</th>
                  <th className="px-4 py-3">{isBn ? 'অবস্থা' : 'Status'}</th>
                  <th className="px-4 py-3 text-right">{isBn ? 'কাজ' : 'Actions'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredProducts.map((prod) => (
                  <tr key={prod.id} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/30 transition-colors">
                    <td className="px-4 py-3.5">
                      <div className="flex items-center gap-3">
                        {prod.imageUrl ? (
                          <div className="w-11 h-11 shrink-0 aspect-square rounded-xl overflow-hidden bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shadow-2xs">
                            <img
                              src={prod.imageUrl}
                              alt={prod.name}
                              referrerPolicy="no-referrer"
                              className="w-full h-full aspect-square object-cover"
                              onError={(e) => {
                                (e.target as HTMLElement).style.display = 'none';
                              }}
                            />
                          </div>
                        ) : (
                          <div className="w-11 h-11 shrink-0 aspect-square rounded-xl bg-gradient-to-br from-slate-100 to-slate-200 dark:from-slate-800 dark:to-slate-850 flex items-center justify-center text-slate-700 dark:text-slate-200 font-black text-xs uppercase shadow-2xs border border-slate-200 dark:border-slate-700">
                            {prod.name ? prod.name.trim().slice(0, 2).toUpperCase() : (isBn ? 'প্রোডাক্ট' : 'PR')}
                          </div>
                        )}
                        <div>
                          <div className="font-bold text-slate-900 dark:text-white">{prod.name}</div>
                          <div className="mt-1">
                            <span className={`px-1.5 py-0.5 text-[11px] font-bold rounded ${prod.source === 'online' ? 'bg-violet-100 text-violet-700 dark:bg-violet-950 dark:text-violet-300' : 'bg-indigo-100 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300'}`}>
                              {prod.source === 'online' ? (isBn ? 'শুধু অনলাইন' : 'Online only') : (isBn ? 'দোকান + অনলাইন' : 'Shop + Online')}
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-400 flex items-center gap-2 mt-0.5">
                            {prod.sku && <span>{isBn ? 'SKU' : 'SKU'}: {prod.sku}</span>}
                            {prod.barcode && <span>• {isBn ? 'বারকোড' : 'Barcode'}: {prod.barcode}</span>}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3.5">
                      <span className="px-2 py-0.5 text-[11px] font-semibold rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                        {catLabel(prod.category || 'General')}
                      </span>
                    </td>
                    <td className="px-4 py-3.5">
                      {prod.shopPrice !== undefined && (
                        <div className="text-[11px] text-slate-500">{isBn ? 'দোকানের দাম:' : 'Shop price:'} {formatCurrency(prod.shopPrice)}</div>
                      )}
                      <div className="font-black text-slate-900 dark:text-white">
                        {isBn ? 'অনলাইন দাম:' : 'Online price:'} {formatCurrency(prod.onlinePrice !== undefined ? prod.onlinePrice : prod.sellingPrice)}
                        {prod.source === 'pos' && <span className="ml-1 text-[11px] font-semibold text-slate-400">{isBn ? '(দোকানের দামই চলছে)' : '(using shop price)'}</span>}
                      </div>
                      {prod.buyingPrice > 0 && (
                        <div className="text-[11px] text-slate-400">
                          {isBn ? 'কেনা দাম:' : 'Cost:'} {formatCurrency(prod.buyingPrice)}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3.5">
                      <div className="flex items-center gap-2">
                        <span
                          className={`font-black text-xs ${
                            prod.stock <= (prod.minStockAlert || 3)
                              ? 'text-rose-600 dark:text-rose-400'
                              : 'text-slate-900 dark:text-white'
                          }`}
                        >
                          {prod.stock} {unitLabel(prod.unit)}
                        </span>
                        {prod.stock <= (prod.minStockAlert || 3) && (
                          <span className="px-1.5 py-0.5 text-[11px] font-bold rounded bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300">
                            {isBn ? 'কম' : 'Low'}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3.5">
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-bold rounded-full ${
                          prod.status === 'active'
                            ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/80 dark:text-emerald-300'
                            : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
                        }`}
                      >
                        {prod.status === 'active' ? (isBn ? 'অ্যাক্টিভ' : 'Active') : (isBn ? 'নিষ্ক্রিয়' : 'Inactive')}
                      </span>
                    </td>
                    <td className="px-4 py-3.5 text-right">
                      {prod.source === 'pos' ? (
                        <button type="button" onClick={() => { setPriceEditProduct(prod); setOnlinePriceInput(prod.shopPrice ?? prod.sellingPrice); }}
                          className="px-2.5 py-1.5 text-[11px] font-bold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-950 dark:text-indigo-300 rounded-lg">
                          {isBn ? 'অনলাইন দাম বসান' : 'Set Online Price'}
                        </button>
                      ) : (
                      <div className="inline-flex items-center gap-1.5">
                        <button aria-label={isBn ? 'এডিট করুন' : 'Edit'}
                          type="button"
                          onClick={() => handleOpenEditModal(prod)}
                          className="p-1.5 text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 dark:hover:bg-indigo-950 rounded-lg transition-colors"
                          title={isBn ? 'এডিট করুন' : 'Edit'}
                        >
                          <Edit2 className="w-4 h-4" />
                        </button>
                        <button aria-label={isBn ? 'ডিলিট করুন' : 'Delete'}
                          type="button"
                          onClick={() => setDeleteConfirmId(prod.id)}
                          className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950 rounded-lg transition-colors"
                          title={isBn ? 'ডিলিট করুন' : 'Delete'}
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Add / Edit Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm overflow-y-auto">
          <div className="bg-white dark:bg-slate-900 rounded-3xl max-w-xl w-full max-h-[92dvh] overflow-y-auto p-6 border border-slate-200 dark:border-slate-800 shadow-2xl space-y-5">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
              <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Package className="w-5 h-5 text-indigo-600" />
                <span>{editingProduct ? t('editOnlineProduct') || 'Edit Online Product' : t('addOnlineProduct') || 'Add Online Product'}</span>
              </h3>
              <button aria-label={isBn ? 'বন্ধ করুন' : 'Close'}
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  {isBn ? 'প্রোডাক্টের নাম *' : 'Product Name *'}
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder={isBn ? 'যেমন প্রিমিয়াম সুতি শার্ট' : 'e.g. Premium Cotton Shirt'}
                  className="w-full px-3.5 py-2.5 text-xs bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-xl focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    {isBn ? 'SKU কোড' : 'SKU Code'}
                  </label>
                  <input
                    type="text"
                    value={sku}
                    onChange={(e) => setSku(e.target.value)}
                    placeholder={isBn ? 'যেমন ONL-1001' : 'e.g. ONL-1001'}
                    className="w-full px-3.5 py-2.5 text-xs bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-xl focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    {isBn ? 'বিভাগ' : 'Category'}
                  </label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-xs bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-xl focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                  >
                    {categories.map((c) => (
                      <option key={c.id} value={c.name}>{catLabel(c.name)}</option>
                    ))}
                    <option value="General">{isBn ? 'সাধারণ' : 'General'}</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    {isBn ? 'অনলাইনে বিক্রির দাম *' : 'Online Selling Price *'}
                  </label>
                  <input
                    type="number"
                    required
                    min="0"
                    step="any"
                    value={sellingPrice}
                    onChange={(e) => setSellingPrice(e.target.value === '' ? '' : Number(e.target.value))}
                    placeholder="0.00"
                    className="w-full px-3.5 py-2.5 text-xs bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-xl focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    {isBn ? 'কেনা দাম' : 'Buying / Cost Price'}
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={buyingPrice}
                    onChange={(e) => setBuyingPrice(e.target.value === '' ? '' : Number(e.target.value))}
                    placeholder="0.00"
                    className="w-full px-3.5 py-2.5 text-xs bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-xl focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    {isBn ? 'অনলাইন স্টক *' : 'Online Stock *'}
                  </label>
                  <input
                    type="number"
                    required
                    min="0"
                    value={stock}
                    onChange={(e) => setStock(e.target.value === '' ? '' : Number(e.target.value))}
                    placeholder="10"
                    className="w-full px-3.5 py-2.5 text-xs bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-xl focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    {isBn ? 'মিনিমাম স্টকের অ্যালার্ট' : 'Min Stock Alert'}
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={minStockAlert}
                    onChange={(e) => setMinStockAlert(e.target.value === '' ? '' : Number(e.target.value))}
                    placeholder="3"
                    className="w-full px-3.5 py-2.5 text-xs bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-xl focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    {isBn ? 'ইউনিট' : 'Unit'}
                  </label>
                  <input
                    type="text"
                    value={unit}
                    onChange={(e) => setUnit(e.target.value)}
                    placeholder={isBn ? 'টি' : 'Piece'}
                    className="w-full px-3.5 py-2.5 text-xs bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-xl focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  {isBn ? 'প্রোডাক্টের ছবি' : 'Product Image'}
                </label>
                <div className="flex items-center gap-3">
                  {imageUrl ? (
                    <div className="w-14 h-14 shrink-0 aspect-square rounded-xl overflow-hidden bg-slate-100 dark:bg-slate-800 border-2 border-slate-200 dark:border-slate-700 shadow-2xs">
                      <img
                        src={imageUrl}
                        alt={isBn ? 'আগাম দেখা' : 'Preview'}
                        referrerPolicy="no-referrer"
                        className="w-full h-full aspect-square object-cover"
                      />
                    </div>
                  ) : (
                    <div className="w-14 h-14 shrink-0 aspect-square rounded-xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-400 border border-slate-200 dark:border-slate-700">
                      <Upload className="w-5 h-5" />
                    </div>
                  )}
                  <div className="flex-1 space-y-1.5">
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleImageFileChange}
                      className="block w-full text-[11px] text-slate-500 file:mr-2 file:py-1 file:px-2.5 file:rounded-lg file:border-0 file:text-[11px] file:font-semibold file:bg-indigo-50 file:text-indigo-700 hover:file:bg-indigo-100"
                    />
                    <input
                      type="url"
                      value={imageUrl.startsWith('data:') ? '' : imageUrl}
                      onChange={(e) => setImageUrl(e.target.value)}
                      placeholder={isBn ? 'অথবা ছবির ঠিকানা বসান' : 'Or paste image URL'}
                      className="w-full px-3 py-1.5 text-[11px] bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none"
                    />
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  {isBn ? 'ডিটেইলস / বৈশিষ্ট্য' : 'Description / Features'}
                </label>
                <textarea
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder={isBn ? 'অনলাইন প্রোডাক্টের ডিটেইলস, গ্যারান্টি বা ডেলিভারির নোট...' : 'Online product specifications, warranty, or delivery notes...'}
                  className="w-full px-3.5 py-2 text-xs bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-xl focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                />
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2.5 text-xs font-semibold text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl"
                >
                  {t('cancel') || 'Cancel'}
                </button>
                <button
                  type="submit"
                  className="px-5 py-2.5 text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 rounded-xl shadow"
                >
                  {t('save') || 'Save Product'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Online Price Modal */}
      {priceEditProduct && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm">
          <div className="bg-white dark:bg-slate-900 rounded-3xl max-w-sm w-full max-h-[92dvh] overflow-y-auto p-6 border border-slate-200 dark:border-slate-800 shadow-2xl space-y-4">
            <h3 className="text-base font-bold text-slate-900 dark:text-white">{isBn ? 'অনলাইন দাম বসান' : 'Set Online Price'}</h3>
            <p className="text-xs text-slate-500">
              {isBn ? `${priceEditProduct.name} — দোকানের দাম ${formatCurrency(priceEditProduct.shopPrice ?? priceEditProduct.sellingPrice)} বদলাবে না। অনলাইন অর্ডারে এই দামটাই আসবে।` : `${priceEditProduct.name} — Shop price ${formatCurrency(priceEditProduct.shopPrice ?? priceEditProduct.sellingPrice)} stays unchanged; online orders will use this price.`}
            </p>
            <input type="number" min="0" step="any" value={onlinePriceInput} autoFocus
              onChange={(e) => setOnlinePriceInput(e.target.value === '' ? '' : Number(e.target.value))}
              className="w-full px-3.5 py-2.5 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl focus:ring-2 focus:ring-indigo-500 focus:outline-none" />
            <div className="flex items-center justify-end gap-2.5">
              <button type="button" onClick={() => setPriceEditProduct(null)}
                className="px-4 py-2.5 text-xs font-semibold text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl">{isBn ? 'বাতিল' : 'Cancel'}</button>
              <button type="button" onClick={handleSaveOnlinePrice}
                className="px-5 py-2.5 text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 rounded-xl shadow">{isBn ? 'সেভ করুন' : 'Save'}</button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deleteConfirmId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm">
          <div className="bg-white dark:bg-slate-900 rounded-3xl max-w-sm w-full max-h-[92dvh] overflow-y-auto p-6 border border-slate-200 dark:border-slate-800 shadow-2xl space-y-4 text-center">
            <div className="w-12 h-12 rounded-full bg-rose-50 dark:bg-rose-950 text-rose-600 flex items-center justify-center mx-auto">
              <Trash2 className="w-6 h-6" />
            </div>
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              {t('deleteOnlineProduct') || 'Delete Online Product'}
            </h3>
            <p className="text-xs text-slate-500">
              {isBn ? 'আপনি কি নিশ্চিত যে এই প্রোডাক্টটি অনলাইন লিস্ট থেকে সরাতে চান? আগের অর্ডারে এর প্রভাব পড়বে না।' : 'Are you sure you want to remove this product from your online catalog? Existing orders will not be affected.'}
            </p>
            <div className="flex items-center justify-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => setDeleteConfirmId(null)}
                className="px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-xl"
              >
                {t('cancel') || 'Cancel'}
              </button>
              <button
                type="button"
                onClick={async () => {
                  if (deleteConfirmId) {
                    await deleteOnlineProduct(deleteConfirmId);
                    setDeleteConfirmId(null);
                  }
                }}
                className="px-4 py-2 text-xs font-bold text-white bg-rose-600 hover:bg-rose-700 rounded-xl shadow"
              >
                {t('delete') || 'Delete'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
