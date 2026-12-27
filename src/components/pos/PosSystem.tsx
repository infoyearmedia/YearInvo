import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useApp } from '../../context/AppContext';
import { Product, Sale } from '../../types';
import { QuickReceiptModal } from '../sales/QuickReceiptModal';
import { ReceiptModal } from './ReceiptModal';
import { QrScannerModal } from './QrScannerModal';
import { CustomerSelector } from '../common/CustomerSelector';
import { DeviceAuthorizationGuard } from '../common/DeviceAuthorizationGuard';
import { findProductWithStoreCheck } from '../../utils/scanner';
import { isDuplicateScan, LastScan } from '../../utils/barcodeProtections';
import { roundMoney } from '../../utils/format';
import { playSuccessSound, playBeepSound } from '../../utils/audio';
import { SyncStatusIndicator } from '../common/SyncStatusIndicator';
import { PaymentMethodIcon } from '../common/PaymentLogos';
import {
  ShoppingCart,
  Search,
  QrCode,
  Plus,
  Minus,
  Trash2,
  UserPlus,
  CreditCard,
  Banknote,
  Smartphone,
  CheckCircle,
  Tag,
  Boxes,
  Camera,
  X,
  User,
  AlertCircle,
  CheckSquare,
  Square,
  Lock,
  FileSpreadsheet,
  Scan,
  Volume2,
  Store,
} from 'lucide-react';

export const PosSystem: React.FC = () => {
  const appContext = useApp();
  // Defensive: core may expose syncStatus/pendingSync on the context; both are
  // optional so this view works before/without that change.
  const syncStatus: unknown = (appContext as any).syncStatus;
  const pendingSync: unknown = (appContext as any).pendingSync;
  const {
    user,
    storeOwnerId,
    setActiveTab,
    products,
    categories,
    customers,
    cart,
    addToCart,
    removeFromCart,
    updateCartQuantity,
    clearCart,
    checkoutPOS,
    addCustomer,
    settings,
    language,
    t,
    formatCurrency,
    convertMoney,
    storeBaseCurrency,
    displayCurrencySymbol,
  } = appContext;

  const plan = user?.subscriptionPlan || 'Free';
  const planExpiryRaw = (user as any)?.planExpiresAt || (user as any)?.expiryDate || (user as any)?.subscriptionExpiresAt;
  const planNotExpired = plan === 'Lifetime' || !planExpiryRaw || new Date(planExpiryRaw).getTime() > Date.now();
  const isPremiumPlan = (plan === 'Premium' || plan === 'Business' || plan === 'Lifetime') && planNotExpired && user?.subscriptionStatus !== 'expired' && user?.subscriptionStatus !== 'cancelled';

  const symbol = displayCurrencySymbol;

  // Quick-cash tender denominations, in the store's BASE currency (the paid-amount
  // input they feed is in base currency). A USD store gets $1/$5/$10/$20, a BDT
  // store keeps 100/500/1000; other currencies convert the BDT bases and round
  // to a sensible denomination. Labels go through formatCurrency (base -> display).
  const quickCashDenominations = useMemo(() => {
    const base = (storeBaseCurrency || 'BDT').toUpperCase();
    if (['USD', 'EUR', 'GBP', 'AUD', 'CAD', 'SGD', 'AED', 'SAR'].includes(base)) return [1, 5, 10, 20];
    if (['BDT', 'INR', 'PKR', 'MYR'].includes(base)) return [100, 500, 1000];
    return [100, 500, 1000].map((b) => {
      const converted = convertMoney(b, 'BDT', base);
      if (converted >= 100) return Math.round(converted / 10) * 10;
      if (converted >= 10) return Math.round(converted / 5) * 5;
      return Math.max(1, Math.round(converted));
    });
  }, [storeBaseCurrency, convertMoney]);

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [selectedCustomerId, setSelectedCustomerId] = useState<string>('');
  const [discountType, setDiscountType] = useState<'fixed' | 'percent'>('fixed');
  const [discountValue, setDiscountValue] = useState<number>(0);
  const [taxPercent, setTaxPercent] = useState<number>(settings.taxRatePercent || 0);
  const [paymentMethod, setPaymentMethod] = useState<'Cash' | 'Card' | 'bKash/Mobile' | 'Due/Credit' | 'Split'>('Cash');
  // Split payment components (base currency). Their sum is the amount paid and
  // the breakdown is recorded on the sale note at checkout.
  const [splitCash, setSplitCash] = useState<string>('');
  const [splitMobile, setSplitMobile] = useState<string>('');
  const [splitCard, setSplitCard] = useState<string>('');
  const [paidAmountInput, setPaidAmountInput] = useState<string>('');
  const [isScannerOpen, setIsScannerOpen] = useState(false);
  const [lastScannedProductId, setLastScannedProductId] = useState<string | null>(null);
  const [lastScannedProduct, setLastScannedProduct] = useState<Product | null>(null);
  const [scanNotice, setScanNotice] = useState<string | null>(null);
  const lastScanRef = useRef<LastScan | null>(null);
  const scanNoticeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cartRef = useRef(cart);
  cartRef.current = cart;

  // Accidental double-scan protection: same product scanned again within
  // 2 seconds (camera, gun or manual Enter) does not add a second
  // quantity. After 2s an intentional second piece adds qty+1, capped
  // at stock (addToCart also caps).
  const addScannedProduct = (prod: Product): boolean => {
    const showNotice = (msg: string) => {
      setScanNotice(msg);
      if (scanNoticeTimerRef.current) clearTimeout(scanNoticeTimerRef.current);
      scanNoticeTimerRef.current = setTimeout(() => setScanNotice(null), 3000);
    };
    if (isDuplicateScan(lastScanRef.current, prod.id)) {
      showNotice(language === 'bn'
        ? `⚠️ "${prod.name}" ইতিমধ্যে স্ক্যান হয়েছে — পরিমাণ (quantity) চেক করুন। ভুলে দুইবার স্ক্যান হলে দ্বিতীয়টি যোগ হয়নি।`
        : `⚠️ "${prod.name}" already scanned — please check quantity. The accidental second scan was not added.`);
      return false;
    }
    const inCart = cartRef.current.find((i) => i.product.id === prod.id)?.quantity || 0;
    if (inCart >= prod.currentStock) {
      showNotice(language === 'bn'
        ? `⚠️ "${prod.name}" স্টকের বেশি যোগ করা যাবে না (স্টক ${prod.currentStock}টি)।`
        : `⚠️ Cannot add more than stock for "${prod.name}" (stock ${prod.currentStock}).`);
      return false;
    }
    lastScanRef.current = { productId: prod.id, at: Date.now() };
    addToCart(prod);
    setLastScannedProductId(prod.id);
    setLastScannedProduct(prod);
    return true;
  };
  const addScannedRef = useRef(addScannedProduct);
  addScannedRef.current = addScannedProduct;
  const [completedSale, setCompletedSale] = useState<Sale | null>(null);
  const [isReceiptOpen, setIsReceiptOpen] = useState(false);
  const [isQrPaymentModalOpen, setIsQrPaymentModalOpen] = useState(false);

  // Multi-Select Products State
  const [selectedProductIds, setSelectedProductIds] = useState<string[]>([]);
  const [isMultiSelectMode, setIsMultiSelectMode] = useState<boolean>(false);

  // Quick Customer Add Modal State
  const [isAddCustModalOpen, setIsAddCustModalOpen] = useState(false);
  const [newCustName, setNewCustName] = useState('');
  const [newCustPhone, setNewCustPhone] = useState('');

  // Hardware Barcode Scanner Keyboard Listener
  useEffect(() => {
    let barcodeBuffer = '';
    let lastKeyTime = Date.now();

    const handleKeyDown = (e: KeyboardEvent) => {
      // Ignore if typing inside text input or textarea (unless Enter pressed in search)
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes((e.target as HTMLElement)?.tagName)) {
        return;
      }

      const currentTime = Date.now();
      if (currentTime - lastKeyTime > 120) {
        barcodeBuffer = '';
      }
      lastKeyTime = currentTime;

      if (e.key === 'Enter') {
        if (barcodeBuffer.trim()) {
          const code = barcodeBuffer.trim();
          const currentStoreId = storeOwnerId || user?.brandName || '';
          const result = findProductWithStoreCheck(products, code, currentStoreId);

          if (result.error === 'different_store') {
            alert('Product not found in this store.');
          } else if (result.product) {
            const matchedProd = result.product;
            const todayStr = new Date().toISOString().split('T')[0];
            if (matchedProd.expiryDate && matchedProd.expiryDate <= todayStr) {
              alert(`Product "${matchedProd.name}" has expired and cannot be sold.`);
            } else if (matchedProd.currentStock <= 0 || matchedProd.status === 'out_of_stock') {
              alert(`Product "${matchedProd.name}" is out of stock!`);
            } else if (addScannedRef.current(matchedProd)) {
              playBeepSound();
            }
          } else {
            alert(`Product not found for code: "${code}"`);
          }
          barcodeBuffer = '';
        }
      } else if (e.key.length === 1) {
        barcodeBuffer += e.key;
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [products, addToCart, user]);

  // Filter and sort Products (Valid products first, expired products last)
  const todayStr = new Date().toISOString().split('T')[0];
  const filteredProducts = products
    .filter((p) => {
      const matchesSearch =
        p.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        p.sku.toLowerCase().includes(searchQuery.toLowerCase()) ||
        p.barcode.includes(searchQuery);

      const matchesCategory = selectedCategory === 'All' || p.category === selectedCategory;
      return matchesSearch && matchesCategory;
    })
    .sort((a, b) => {
      // Rank 1: Valid products with expiry date (expiryDate > todayStr)
      // Rank 2: Products with no expiry date
      // Rank 3: Expired products (expiryDate <= todayStr) - ALWAYS at bottom
      const getRank = (p: Product) => {
        if (!p.expiryDate) return 2;
        if (p.expiryDate <= todayStr) return 3;
        return 1;
      };

      const rankA = getRank(a);
      const rankB = getRank(b);

      if (rankA !== rankB) {
        return rankA - rankB;
      }

      if (rankA === 1 && a.expiryDate && b.expiryDate) {
        return a.expiryDate.localeCompare(b.expiryDate);
      }

      if (rankA === 3 && a.expiryDate && b.expiryDate) {
        return a.expiryDate.localeCompare(b.expiryDate);
      }

      return 0;
    });

  const toggleSelectProduct = (id: string, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    setSelectedProductIds((prev) =>
      prev.includes(id) ? prev.filter((p) => p !== id) : [...prev, id]
    );
  };

  const handleAddSelectedToCart = () => {
    if (selectedProductIds.length === 0) return;
    const todayStr = new Date().toISOString().split('T')[0];
    selectedProductIds.forEach((id) => {
      const prod = products.find((p) => p.id === id);
      if (prod) {
        if (prod.expiryDate && prod.expiryDate <= todayStr) {
          alert(`Product "${prod.name}" has expired and cannot be sold.`);
        } else {
          addToCart(prod);
        }
      }
    });
    setSelectedProductIds([]);
  };

  const toggleSelectAllFiltered = () => {
    if (selectedProductIds.length === filteredProducts.length) {
      setSelectedProductIds([]);
    } else {
      setSelectedProductIds(filteredProducts.map((p) => p.id));
    }
  };

  // Cart Calculations
  const subtotal = roundMoney(cart.reduce((acc, item) => acc + item.product.sellingPrice * item.quantity, 0));
  const calculatedDiscount = discountType === 'percent'
    ? Math.round((subtotal * discountValue) / 100)
    : Math.min(subtotal, discountValue);
  const taxAmount = Math.round((subtotal * taxPercent) / 100);
  const grandTotal = roundMoney(Math.max(0, subtotal - calculatedDiscount + taxAmount));

  const splitParts = [
    { label: 'Cash', amount: Math.max(0, Number(splitCash) || 0) },
    { label: 'bKash/Mobile', amount: Math.max(0, Number(splitMobile) || 0) },
    { label: 'Card', amount: Math.max(0, Number(splitCard) || 0) },
  ];
  const splitTotal = roundMoney(splitParts.reduce((acc, part) => acc + part.amount, 0));

  // Calculate actual paid amount based on user input or payment method
  const numericPaid = paymentMethod === 'Split'
    ? splitTotal
    : paidAmountInput === '' ? (paymentMethod === 'Due/Credit' ? 0 : grandTotal) : Math.max(0, Number(paidAmountInput));
  const remainingDue = roundMoney(Math.max(0, grandTotal - numericPaid));
  const changeReturn = roundMoney(Math.max(0, numericPaid - grandTotal));

  const selectedCustomerObj = customers.find((c) => c.id === selectedCustomerId);

  // Sync default paid amount when grandTotal or paymentMethod changes
  useEffect(() => {
    if (paymentMethod === 'Due/Credit') {
      setPaidAmountInput('0');
    } else if (paymentMethod !== 'Split') {
      setPaidAmountInput(grandTotal.toString());
    }
  }, [grandTotal, paymentMethod]);

  const [isProcessing, setIsProcessing] = useState(false);

  // Normalize whatever shape sync state arrives in (string status, count,
  // boolean, or array of pending ops) into a checkout banner state.
  const syncStateText = typeof syncStatus === 'string' ? syncStatus.toLowerCase() : '';
  const pendingSyncCount = Array.isArray(pendingSync)
    ? pendingSync.length
    : typeof pendingSync === 'number'
      ? pendingSync
      : pendingSync === true
        ? 1
        : 0;
  const completedSalePending = Boolean(
    completedSale && ((completedSale as any).syncStatus === 'PENDING_SYNC' || (completedSale as any).syncStatus === 'pending')
  );
  const syncFailed = /fail|error/.test(syncStateText);
  const syncPending = !syncFailed && (
    /pending|syncing|queued|offline/.test(syncStateText) || pendingSyncCount > 0 || completedSalePending
  );

  const handleCheckout = async () => {
    if (isProcessing) return;
    if (cart.length === 0) {
      alert('Cart is empty! Add products to proceed.');
      return;
    }

    const todayStr = new Date().toISOString().split('T')[0];
    const expiredItem = cart.find(
      (item) => item.product.expiryDate && item.product.expiryDate <= todayStr
    );
    if (expiredItem) {
      alert(`"${expiredItem.product.name}" has expired and cannot be sold. Please remove it from the cart.`);
      return;
    }

    if (paymentMethod === 'Split' && splitParts.filter((part) => part.amount > 0).length < 2) {
      alert('Split payment needs amounts in at least two methods (Cash, bKash/Mobile, Card).');
      return;
    }

    if (remainingDue > 0 && !selectedCustomerId) {
      alert('A remaining due balance of ' + formatCurrency(remainingDue || 0) + ' requires choosing a registered customer! Please select or add a customer.');
      return;
    }

    try {
      setIsProcessing(true);
      const sale = await checkoutPOS({
        customerId: selectedCustomerId || undefined,
        customerName: selectedCustomerObj ? selectedCustomerObj.name : 'Walk-in Customer',
        customerPhone: selectedCustomerObj ? selectedCustomerObj.phone : undefined,
        discount: calculatedDiscount,
        tax: taxPercent,
        paymentMethod,
        cashReceived: numericPaid,
        note: paymentMethod === 'Split'
          ? 'Split payment: ' + splitParts.filter((part) => part.amount > 0).map((part) => `${part.label} ${part.amount}`).join(', ')
          : undefined,
      });

      setCompletedSale(sale);
      setIsReceiptOpen(true);
      setDiscountValue(0);
      setPaidAmountInput('');
      setSplitCash('');
      setSplitMobile('');
      setSplitCard('');
      try {
        playSuccessSound();
      } catch (soundErr) {
        console.warn('Audio playback error (ignored):', soundErr);
      }
    } catch (err: any) {
      console.error('POS Checkout failed:', err);
      alert(`Checkout failed: ${err?.message || 'Database error occurred. Transaction was not saved.'}`);
    } finally {
      setIsProcessing(false);
    }
  };

  const handleAddQuickCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCustName.trim()) return;
    try {
      const created = await addCustomer({ name: newCustName.trim(), phone: newCustPhone.trim() });
      if (created && created.id) {
        setSelectedCustomerId(created.id);
      }
      setNewCustName('');
      setNewCustPhone('');
      setIsAddCustModalOpen(false);
    } catch (err: any) {
      console.error('Failed to add customer:', err);
      alert(`Failed to add customer: ${err?.message || 'Database error occurred'}`);
    }
  };

  return (
    <DeviceAuthorizationGuard moduleName="POS Billing Terminal">
      {scanNotice && (
        <div role="alert" className="mb-3 px-4 py-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-300 dark:border-amber-700 text-amber-800 dark:text-amber-200 text-xs font-bold">
          {scanNotice}
        </div>
      )}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 min-h-[calc(100vh-6rem)]">
        {/* Left Column: Product Search & Grid (7 cols) */}
        <div className="lg:col-span-7 flex flex-col h-full bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 rounded-2xl p-4 shadow-sm relative">
          {/* Top Search, Barcode & Scanner Mode Trigger */}
        <div className="flex flex-wrap items-center gap-2 mb-3">
          <div className="relative flex-1 min-w-[160px]">
            <Search className="absolute left-3.5 top-2.5 w-4 h-4 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => {
                const val = e.target.value;
                setSearchQuery(val);
                // Instant code match check
                if (val.trim()) {
                  const currentStoreId = storeOwnerId || user?.brandName || '';
                  const result = findProductWithStoreCheck(products, val, currentStoreId);
                  if (result.product) {
                    const matched = result.product;
                    const todayStr = new Date().toISOString().split('T')[0];
                    if (
                      (!matched.expiryDate || matched.expiryDate > todayStr) &&
                      matched.currentStock > 0 &&
                      matched.status !== 'out_of_stock'
                    ) {
                      if (addScannedProduct(matched)) playBeepSound();
                      setSearchQuery('');
                    }
                  }
                }
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && searchQuery.trim()) {
                  const currentStoreId = storeOwnerId || user?.brandName || '';
                  const result = findProductWithStoreCheck(products, searchQuery, currentStoreId);
                  if (result.error === 'different_store') {
                    alert('Product not found in this store.');
                  } else if (result.product) {
                    const matched = result.product;
                    const todayStr = new Date().toISOString().split('T')[0];
                    if (matched.expiryDate && matched.expiryDate <= todayStr) {
                      alert(`Product "${matched.name}" has expired and cannot be sold.`);
                    } else if (matched.currentStock <= 0 || matched.status === 'out_of_stock') {
                      alert(`Product "${matched.name}" is out of stock!`);
                    } else {
                      if (addScannedProduct(matched)) playBeepSound();
                      setSearchQuery('');
                    }
                  } else {
                    alert(`Product not found for code: "${searchQuery.trim()}"`);
                  }
                }
              }}
              placeholder={t('searchPosPlaceholder') + " (or scan Barcode / QR)"}
              className="w-full pl-10 pr-4 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl focus:outline-hidden focus:border-[#ff5c01] text-slate-800 dark:text-slate-100 font-medium"
            />
          </div>

          <button
            onClick={() => {
              setIsMultiSelectMode(!isMultiSelectMode);
              if (isMultiSelectMode) setSelectedProductIds([]);
            }}
            className={`flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer border ${
              isMultiSelectMode || selectedProductIds.length > 0
                ? 'bg-[#ff5c01]/10 text-[#ff5c01] border-[#ff5c01]/40'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-200'
            }`}
            title="Toggle Multi-Select Mode"
          >
            <CheckSquare className="w-4 h-4" />
            <span className="hidden sm:inline">Multi-Select</span>
            {selectedProductIds.length > 0 && (
              <span className="ml-1 px-1.5 py-0.2 bg-[#ff5c01] text-white rounded-full text-[11px] font-black">
                {selectedProductIds.length}
              </span>
            )}
          </button>

          <button
            onClick={() => {
              if (!isPremiumPlan) {
                alert('Camera Barcode & QR Scanner is a Premium Plan feature. Please upgrade your subscription.');
                return;
              }
              setIsScannerOpen(true);
            }}
            className={`flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
              isPremiumPlan
                ? lastScannedProduct
                  ? 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-md shadow-emerald-600/20 ring-2 ring-emerald-500/30'
                  : 'bg-[#ff5c01] text-white hover:bg-[#e05100] shadow-md shadow-[#ff5c01]/20'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-500 border border-slate-200 dark:border-slate-700'
            }`}
            title={isPremiumPlan ? (lastScannedProduct ? 'Scan another product (One scan per session)' : 'Scan Barcode / QR Code') : 'Barcode & QR Scanner (Premium Feature)'}
          >
            {isPremiumPlan ? <Camera className="w-4 h-4" /> : <Lock className="w-4 h-4 text-amber-500" />}
            <span className="hidden sm:inline">
              {lastScannedProduct
                ? (language === 'bn' ? 'আরেকটি স্ক্যান করুন (Scan Again)' : 'Scan Again')
                : (t('scanBarcode') || 'Scan Barcode / QR')}
            </span>
          </button>

        </div>

        {/* Hardware Scanner Active Status Badge & Offline Sync Indicator */}
        <div className="flex items-center justify-between px-3 py-1.5 mb-2 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-[11px] text-slate-500 font-medium flex-wrap gap-2">
          <div className="flex items-center gap-1.5">
            <Scan className="w-3.5 h-3.5 text-emerald-500 animate-pulse" />
            <span>Scanner Ready (Barcode & QR / USB / Bluetooth)</span>
          </div>
          <div className="flex items-center gap-2">
            <SyncStatusIndicator variant="pill" />
            <div className="flex items-center gap-1 text-[11px] text-emerald-500 font-bold">
              <Volume2 className="w-3 h-3" />
              <span>Audio Beep On</span>
            </div>
          </div>
        </div>

        {/* Multi-Select Action Sub-Bar */}
        {(isMultiSelectMode || selectedProductIds.length > 0) && (
          <div className="p-2.5 mb-3 bg-[#ff5c01]/10 dark:bg-[#ff5c01]/15 border border-[#ff5c01]/30 rounded-xl flex items-center justify-between gap-2 text-xs">
            <button
              onClick={toggleSelectAllFiltered}
              className="font-bold text-slate-800 dark:text-slate-200 hover:text-[#ff5c01] flex items-center gap-1 cursor-pointer"
            >
              {selectedProductIds.length === filteredProducts.length ? (
                <CheckSquare className="w-4 h-4 text-[#ff5c01]" />
              ) : (
                <Square className="w-4 h-4 text-slate-400" />
              )}
              <span>Select All ({filteredProducts.length})</span>
            </button>

            <button
              onClick={handleAddSelectedToCart}
              disabled={selectedProductIds.length === 0}
              className="px-3 py-1.5 bg-[#ff5c01] hover:bg-[#e05100] disabled:bg-slate-300 dark:disabled:bg-slate-800 text-white font-bold rounded-lg shadow-sm text-xs transition-all cursor-pointer flex items-center gap-1.5"
            >
              <Plus className="w-4 h-4" />
              <span>Add Selected ({selectedProductIds.length}) to Cart</span>
            </button>
          </div>
        )}

        {/* Category Pills Slider */}
        <div className="flex items-center gap-2 overflow-x-auto pb-2 mb-3 custom-scrollbar">
          <button
            onClick={() => setSelectedCategory('All')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition-all cursor-pointer ${
              selectedCategory === 'All'
                ? 'bg-[#ff5c01] text-white shadow-xs'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-700'
            }`}
          >
            All Items
          </button>
          {categories.map((cat) => (
            <button
              key={cat.id}
              onClick={() => setSelectedCategory(cat.name)}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap transition-all cursor-pointer ${
                selectedCategory === cat.name
                  ? 'bg-[#ff5c01] text-white shadow-xs'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-700'
              }`}
            >
              {cat.name}
            </button>
          ))}
        </div>

        {/* High-Density Supermarket Product Grid */}
        <div className="flex-1 overflow-y-auto grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-4 xl:grid-cols-5 gap-2.5 content-start items-start pr-1 custom-scrollbar min-h-80">
          {filteredProducts.map((prod) => {
            const isSelected = selectedProductIds.includes(prod.id);
            const isLastScanned = prod.id === lastScannedProductId;
            const cartItem = cart.find((item) => item.product.id === prod.id);
            const todayStr = new Date().toISOString().split('T')[0];
            const isExpired = Boolean(prod.expiryDate && prod.expiryDate <= todayStr);

            return (
              <div
                key={prod.id}
                onClick={(e) => {
                  if (isExpired) {
                    alert('This product has expired and cannot be sold.');
                    return;
                  }
                  if (isMultiSelectMode) {
                    toggleSelectProduct(prod.id, e);
                  } else {
                    addToCart(prod);
                    playBeepSound();
                  }
                }}
                className={`group relative p-2.5 rounded-xl border transition-all flex flex-col justify-start hover:shadow-md h-auto ${
                  isExpired
                    ? 'bg-rose-50/80 dark:bg-rose-950/30 border-rose-300 dark:border-rose-800 cursor-not-allowed opacity-90'
                    : isLastScanned
                    ? 'border-emerald-500 bg-emerald-50/40 dark:bg-emerald-950/20 ring-2 ring-emerald-500/40 cursor-pointer shadow-md'
                    : isSelected
                    ? 'border-[#ff5c01] bg-[#ff5c01]/5 ring-2 ring-[#ff5c01]/20 cursor-pointer'
                    : 'bg-slate-50/70 dark:bg-slate-800/60 border-slate-200/70 dark:border-slate-700/60 hover:border-[#ff5c01]/60 cursor-pointer'
                }`}
              >
                {/* Multi-Select Checkbox Badge */}
                <div
                  onClick={(e) => {
                    if (isExpired) {
                      e.stopPropagation();
                      alert('This product has expired and cannot be sold.');
                      return;
                    }
                    toggleSelectProduct(prod.id, e);
                  }}
                  className="absolute top-2 left-2 z-10 cursor-pointer"
                >
                  {isSelected ? (
                    <div className="w-5 h-5 rounded-md bg-[#ff5c01] text-white flex items-center justify-center shadow-sm">
                      <CheckSquare className="w-3.5 h-3.5" />
                    </div>
                  ) : isMultiSelectMode && !isExpired ? (
                    <div className="w-5 h-5 rounded-md bg-white/90 dark:bg-slate-800 border border-slate-300 dark:border-slate-600 flex items-center justify-center shadow-xs">
                      <Square className="w-3.5 h-3.5 text-slate-400" />
                    </div>
                  ) : null}
                </div>

                {/* Status Badges: Expired vs Last Scanned vs In Cart */}
                {isExpired ? (
                  <div className="absolute top-2 right-2 z-10 px-2 py-0.5 rounded-full bg-rose-600 text-white font-black text-[11px] uppercase shadow-sm tracking-wide">
                    EXPIRED
                  </div>
                ) : isLastScanned ? (
                  <div className="absolute top-2 right-2 z-10 px-2 py-0.5 rounded-full bg-emerald-600 text-white font-black text-[11px] uppercase shadow-sm tracking-wide flex items-center gap-1">
                    <CheckCircle className="w-2.5 h-2.5" />
                    SCANNED
                  </div>
                ) : cartItem ? (
                  <div className="absolute top-2 right-2 z-10 px-2 py-0.5 rounded-full bg-emerald-500 text-white font-black text-[11px] shadow-sm">
                    x{cartItem.quantity}
                  </div>
                ) : null}

                {/* Compact Product Image - Square Shaped */}
                <div className="aspect-square w-full rounded-xl overflow-hidden bg-slate-100 dark:bg-slate-900 border border-slate-200/80 dark:border-slate-700/80 mb-2.5 relative flex items-center justify-center shadow-2xs">
                  {prod.imageUrl ? (
                    <img
                      src={prod.imageUrl}
                      alt={prod.name}
                      className="w-full h-full aspect-square object-cover group-hover:scale-105 transition-transform duration-200"
                      onError={(e) => {
                        (e.target as HTMLElement).style.display = 'none';
                      }}
                    />
                  ) : (
                    <div className="w-full h-full flex flex-col items-center justify-center bg-gradient-to-br from-slate-100 to-slate-200 dark:from-slate-800 dark:to-slate-850 text-slate-700 dark:text-slate-200 p-2 text-center">
                      <span className="font-black text-sm uppercase tracking-wider">
                        {prod.name ? prod.name.trim().slice(0, 2).toUpperCase() : 'PR'}
                      </span>
                    </div>
                  )}
                </div>

                <div>
                  <h4 className="font-bold text-xs text-slate-800 dark:text-slate-100 line-clamp-2 leading-tight min-h-[2rem]">
                    {prod.name}
                  </h4>
                  <p className="text-[11px] text-slate-400 font-mono mt-0.5">#{prod.barcode || prod.sku}</p>

                  <div className="flex items-center justify-between mt-1.5 pt-1.5 border-t border-slate-200/40 dark:border-slate-700/40">
                    <span className={`font-black text-xs ${isExpired ? 'text-rose-600 dark:text-rose-400' : 'text-[#ff5c01]'}`}>
                      {formatCurrency(prod.sellingPrice)}
                    </span>
                    {!isExpired && (
                      <button aria-label="Add to Cart"
                        onClick={(e) => {
                          e.stopPropagation();
                          addToCart(prod);
                          playBeepSound();
                        }}
                        className="p-1 rounded-md bg-[#ff5c01]/10 hover:bg-[#ff5c01] text-[#ff5c01] hover:text-white transition-colors"
                        title="Add to Cart"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Right Column: POS Cart & Checkout Panel (5 cols) */}
      <div className="lg:col-span-5 flex flex-col h-full bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-4 shadow-xs space-y-3">
        {/* Customer Selector & Quick Add */}
        <div className="mb-1 pb-2 border-b border-slate-100 dark:border-slate-800">
          <CustomerSelector
            selectedCustomerId={selectedCustomerId}
            onSelectCustomer={setSelectedCustomerId}
            onQuickAdd={() => setIsAddCustModalOpen(true)}
          />
        </div>

        {/* Cart Items List */}
        <div className="flex-1 overflow-y-auto pr-1 custom-scrollbar max-h-48 space-y-1">
          {cart.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-full text-slate-400 text-center py-8">
              <ShoppingCart className="w-9 h-9 mb-2 stroke-1 opacity-40" />
              <p className="text-xs font-semibold">{t('emptyCart')}</p>
            </div>
          ) : (
            cart.map((item) => {
              const todayStr = new Date().toISOString().split('T')[0];
              const isItemExpired = Boolean(item.product.expiryDate && item.product.expiryDate <= todayStr);
              const isScannedItem = item.product.id === lastScannedProductId;

              return (
                <div
                  key={item.product.id}
                  className={`py-2 px-2.5 flex items-center justify-between gap-3 text-xs rounded-xl transition-all ${
                    isItemExpired
                      ? 'bg-rose-50/80 dark:bg-rose-950/40 border border-rose-300 dark:border-rose-800'
                      : isScannedItem
                      ? 'bg-emerald-50/90 dark:bg-emerald-950/40 border-2 border-emerald-500 shadow-xs ring-2 ring-emerald-500/20'
                      : 'bg-slate-50/60 dark:bg-slate-800/40 border border-slate-200/60 dark:border-slate-800'
                  }`}
                >
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-1.5">
                      <h5 className="font-bold text-xs text-slate-800 dark:text-slate-200 truncate">
                        {item.product.name}
                      </h5>
                      {isScannedItem && (
                        <span className="px-1.5 py-0.2 rounded text-[11px] font-black bg-emerald-600 text-white uppercase tracking-wider flex items-center gap-0.5">
                          <CheckCircle className="w-2.5 h-2.5" />
                          Selected
                        </span>
                      )}
                    </div>
                    <span className="text-[11px] text-slate-400">
                      {formatCurrency(item.product.sellingPrice)} × {item.quantity} ={' '}
                      <strong className="text-slate-700 dark:text-slate-300">
                        {formatCurrency(item.product.sellingPrice * item.quantity)}
                      </strong>
                    </span>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button aria-label="Decrease quantity"
                      onClick={() => updateCartQuantity(item.product.id, item.quantity - 1)}
                      className="p-1 rounded-lg bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 hover:bg-slate-100 dark:hover:bg-slate-600 cursor-pointer"
                    >
                      <Minus className="w-3 h-3" />
                    </button>
                    <span className="w-5 text-center text-xs font-bold text-slate-800 dark:text-slate-100">
                      {item.quantity}
                    </span>
                    <button aria-label="Increase quantity"
                      onClick={() => {
                        if (isItemExpired) {
                          alert('This product has expired and cannot be sold.');
                          return;
                        }
                        updateCartQuantity(item.product.id, item.quantity + 1);
                      }}
                      disabled={isItemExpired}
                      className="p-1 rounded-lg bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 hover:bg-slate-100 dark:hover:bg-slate-600 disabled:opacity-40 cursor-pointer"
                    >
                      <Plus className="w-3 h-3" />
                    </button>
                  </div>

                  <button aria-label="Delete"
                    onClick={() => removeFromCart(item.product.id)}
                    className="p-1 text-slate-400 hover:text-rose-600 transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              );
            })
          )}
        </div>

        {/* Checkout Summary & Payment Options */}
        <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-2">
          {/* Quick Cash Tender Hotkeys */}
          {cart.length > 0 && (
            <div>
              <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider block mb-1">
                Quick Cash Tender
              </span>
              <div className="grid grid-cols-4 gap-1.5">
                {[
                  { label: 'Exact', amount: grandTotal },
                  ...quickCashDenominations.map((amount) => ({ label: formatCurrency(amount), amount })),
                ].map((tender, i) => (
                  <button
                    key={i}
                    type="button"
                    onClick={() => {
                      setPaymentMethod('Cash');
                      setPaidAmountInput(tender.amount.toString());
                    }}
                    className="py-1 px-1 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-[#ff5c01] hover:text-white text-slate-700 dark:text-slate-300 text-[11px] font-extrabold border border-slate-200 dark:border-slate-700 transition-colors cursor-pointer"
                  >
                    {tender.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Discount & Tax Row */}
          <div className="space-y-2">
            <div className="grid grid-cols-2 gap-2 text-xs">
              <div>
                <div className="flex items-center justify-between mb-1">
                  <span className="text-slate-600 dark:text-slate-400 font-semibold text-[11px]">{t('discount')}</span>
                  <div className="flex items-center rounded-md bg-slate-100 dark:bg-slate-800 p-0.5 border border-slate-200 dark:border-slate-700">
                    <button
                      type="button"
                      onClick={() => setDiscountType('fixed')}
                      className={`px-1.5 py-0.2 rounded text-[11px] font-extrabold cursor-pointer transition-colors ${
                        discountType === 'fixed'
                          ? 'bg-[#ff5c01] text-white shadow-2xs'
                          : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {symbol}
                    </button>
                    <button
                      type="button"
                      onClick={() => setDiscountType('percent')}
                      className={`px-1.5 py-0.2 rounded text-[11px] font-extrabold cursor-pointer transition-colors ${
                        discountType === 'percent'
                          ? 'bg-[#ff5c01] text-white shadow-2xs'
                          : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      %
                    </button>
                  </div>
                </div>
                <div className="relative">
                  <input
                    type="number"
                    min="0"
                    value={discountValue || ''}
                    onChange={(e) => setDiscountValue(Number(e.target.value))}
                    placeholder="0"
                    className="w-full px-2.5 py-1 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-800 dark:text-slate-100 font-bold focus:outline-hidden focus:border-[#ff5c01]"
                  />
                  {discountType === 'percent' && discountValue > 0 && (
                    <span className="absolute right-2 top-1 text-[11px] font-bold text-emerald-600 dark:text-emerald-400">
                      (-{formatCurrency(calculatedDiscount)})
                    </span>
                  )}
                </div>
              </div>

              <div>
                <span className="text-slate-600 dark:text-slate-400 font-semibold text-[11px] block mb-1">{t('tax')} (%)</span>
                <input
                  type="number"
                  min="0"
                  value={taxPercent || ''}
                  onChange={(e) => setTaxPercent(Number(e.target.value))}
                  placeholder="0"
                  className="w-full px-2.5 py-1 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-800 dark:text-slate-100 font-bold focus:outline-hidden focus:border-[#ff5c01]"
                />
              </div>
            </div>
          </div>

          {/* Due / Credit & Paid Amount Section (Placed ABOVE Payment Method) */}
          <div className="p-3 bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-xl space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-700 dark:text-slate-200">
                Amount Paid ({symbol}):
              </span>
              <input
                type="number"
                min="0"
                value={paymentMethod === 'Split' ? splitTotal.toString() : paidAmountInput}
                disabled={paymentMethod === 'Split'}
                aria-label="Amount paid"
                onChange={(e) => setPaidAmountInput(e.target.value)}
                placeholder={grandTotal.toString()}
                className="w-28 px-2.5 py-1 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-600 rounded-lg text-right font-black text-xs text-slate-900 dark:text-slate-100 focus:outline-hidden focus:border-[#ff5c01]"
              />
            </div>

            <div className="flex items-center justify-between text-xs pt-1.5 border-t border-slate-200/60 dark:border-slate-700/60">
              <span className="font-semibold text-slate-600 dark:text-slate-400">Remaining Due (Credit):</span>
              <span className={`font-black text-xs ${remainingDue > 0 ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-600 dark:text-emerald-400'}`}>
                {formatCurrency((remainingDue || 0))}
              </span>
            </div>

            <div className="flex items-center justify-between text-[11px] pt-1">
              <span className="text-slate-500">Invoice Status:</span>
              <span className={`px-2 py-0.2 rounded-full font-black text-[11px] ${
                remainingDue > 0
                  ? 'bg-amber-500/10 text-amber-600 border border-amber-500/20'
                  : 'bg-emerald-500/10 text-emerald-600 border border-emerald-500/20'
              }`}>
                {remainingDue > 0 ? 'PARTIALLY PAID / DUE' : 'PAID IN FULL'}
              </span>
            </div>

            {changeReturn > 0 && (
              <div className="flex items-center justify-between text-xs pt-1 border-t border-slate-200/60 dark:border-slate-700/60">
                <span className="font-medium text-slate-500">Change Return:</span>
                <span className="font-black text-amber-500">{formatCurrency((changeReturn || 0))}</span>
              </div>
            )}
          </div>

          {/* Payment Method Radio Pills */}
          <div>
            <span className="text-[11px] font-bold text-slate-700 dark:text-slate-300 block mb-1">{t('paymentMethod')}</span>
            <div className="grid grid-cols-5 gap-1.5">
              {[
                { id: 'Cash', label: 'Cash', icon: Banknote },
                { id: 'bKash/Mobile', label: 'bKash / MFS', icon: Smartphone },
                { id: 'Card', label: 'Card', icon: CreditCard },
                { id: 'Due/Credit', label: 'Due / Credit', icon: Tag },
                { id: 'Split', label: 'Split', icon: Tag },
              ].map((pm) => {
                const isSelected = paymentMethod === pm.id;
                return (
                  <button
                    key={pm.id}
                    type="button"
                    onClick={() => {
                      setPaymentMethod(pm.id as any);
                      if (pm.id === 'bKash/Mobile') {
                        setIsQrPaymentModalOpen(true);
                      }
                    }}
                    className={`py-2 px-1 rounded-xl text-[11px] font-bold flex flex-col items-center justify-center gap-1 border transition-all cursor-pointer relative ${
                      isSelected
                        ? 'bg-[#ff5c01] text-white border-[#ff5c01] shadow-xs'
                        : 'bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-700 hover:border-slate-300'
                    }`}
                  >
                    <PaymentMethodIcon method={pm.id} className="w-4 h-4 shrink-0" />
                    <span>{pm.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {paymentMethod === 'Split' && (
            <div className="p-3 bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-xl space-y-2">
              <span className="text-xs font-bold text-slate-700 dark:text-slate-200 block">Split payment amounts ({symbol})</span>
              {[
                { label: 'Cash', value: splitCash, setValue: setSplitCash },
                { label: 'bKash / Mobile', value: splitMobile, setValue: setSplitMobile },
                { label: 'Card', value: splitCard, setValue: setSplitCard },
              ].map((part) => (
                <label key={part.label} className="flex items-center justify-between gap-2 text-xs font-semibold text-slate-600 dark:text-slate-300">
                  <span>{part.label}</span>
                  <input
                    type="number"
                    min="0"
                    value={part.value}
                    onChange={(e) => part.setValue(e.target.value)}
                    placeholder="0"
                    aria-label={`Split payment ${part.label} amount`}
                    className="w-28 px-2.5 py-1 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-600 rounded-lg text-right font-black text-xs text-slate-900 dark:text-slate-100 focus:outline-hidden focus:border-[#ff5c01]"
                  />
                </label>
              ))}
              <div className="flex items-center justify-between text-xs pt-1.5 border-t border-slate-200/60 dark:border-slate-700/60">
                <span className="font-semibold text-slate-600 dark:text-slate-400">Split total paid:</span>
                <span className="font-black text-emerald-600 dark:text-emerald-400">{formatCurrency(splitTotal)}</span>
              </div>
              <p className="text-[11px] text-slate-500">Any amount still unpaid stays as due on the selected customer. The breakdown is saved on the sale.</p>
            </div>
          )}

          {(syncPending || syncFailed) && (
            <div
              role="status"
              className={`p-3 rounded-xl border text-xs font-semibold flex items-start gap-2 ${
                syncFailed
                  ? 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300'
                  : 'bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800 text-amber-700 dark:text-amber-300'
              }`}
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>
                {syncFailed
                  ? 'Sync failed for a recent sale. It is saved on this device — reconnect and check sync before relying on it on another device.'
                  : `Sale saved on this device${pendingSyncCount > 0 ? ` (${pendingSyncCount} pending)` : ''} — cloud sync is still pending, so it may not appear on other devices yet.`}
              </span>
            </div>
          )}

          {/* Grand Total Bar */}
          <div className="p-3 rounded-xl bg-slate-950 text-white flex items-center justify-between">
            <div>
              <span className="text-[11px] uppercase text-slate-400 font-bold block">{t('grandTotal')}</span>
              <span className="text-xl font-black text-[#ff5c01]">
                {formatCurrency((grandTotal || 0))}
              </span>
            </div>
            <div className="text-right">
              <span className="text-[11px] text-slate-400 block font-semibold">Net Received</span>
              <span className="text-xs font-bold text-emerald-400">
                {formatCurrency((numericPaid || 0))}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={handleCheckout}
            disabled={cart.length === 0 || isProcessing}
            className="w-full py-3 bg-[#ff5c01] hover:bg-[#e05100] disabled:bg-slate-300 dark:disabled:bg-slate-800 disabled:text-slate-500 text-white font-black text-xs rounded-xl shadow-lg shadow-[#ff5c01]/25 transition-all flex items-center justify-center gap-2 cursor-pointer"
          >
            <CheckCircle className="w-4 h-4" />
            <span>{isProcessing ? 'Processing Transaction...' : (t('checkout') || 'Complete POS Sale')}</span>
          </button>
        </div>
      </div>

      {/* Camera Barcode / QR Code Scanner Modal */}
      <QrScannerModal
        isOpen={isScannerOpen}
        onClose={() => setIsScannerOpen(false)}
        products={products}
        language={language}
        onProductScanned={(scannedProduct) => {
          addScannedProduct(scannedProduct);
        }}
      />

      {/* QR Code Payment Modal */}
      {isQrPaymentModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 animate-in fade-in">
          <div className="w-full max-w-sm bg-slate-900 border border-slate-800 rounded-3xl p-6 text-center space-y-4 shadow-2xl relative">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h3 className="font-bold text-sm text-white flex items-center gap-2">
                <PaymentMethodIcon method={settings.paymentSettings?.qrProvider || 'bKash'} className="w-5 h-5" />
                <span>{settings.paymentSettings?.qrProvider || 'QR'} Payment</span>
              </h3>
              <button aria-label="Close"
                type="button"
                onClick={() => setIsQrPaymentModalOpen(false)}
                className="text-slate-400 hover:text-white p-1 rounded-lg hover:bg-slate-800 transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {settings.paymentSettings?.qrEnabled && settings.paymentSettings?.qrImageUrl ? (
              <>
                <div className="bg-white p-4 rounded-2xl inline-block shadow-inner mx-auto">
                  <img
                    src={settings.paymentSettings.qrImageUrl}
                    alt="Store QR Payment"
                    className="w-48 h-48 object-contain mx-auto"
                  />
                </div>

                <div className="space-y-1 text-xs">
                  <p className="font-bold text-white">
                    Scan to pay: <span className="text-[#ff5c01] text-base font-black">{formatCurrency((grandTotal || 0))}</span>
                  </p>
                  <p className="text-xs text-slate-300 font-semibold">
                    Provider: <span className="text-[#ff5c01]">{settings.paymentSettings?.qrProvider || 'bKash'}</span>
                  </p>
                  {settings.paymentSettings?.accountName && (
                    <p className="text-[11px] text-slate-300">Account: <strong>{settings.paymentSettings.accountName}</strong></p>
                  )}
                  {settings.paymentSettings?.accountNumber && (
                    <p className="text-[11px] font-mono text-slate-400">A/C No: {settings.paymentSettings.accountNumber}</p>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => setIsQrPaymentModalOpen(false)}
                  className="w-full py-2.5 bg-[#ff5c01] hover:bg-[#e05100] text-white font-bold text-xs rounded-xl shadow-lg shadow-[#ff5c01]/20 transition-all cursor-pointer"
                >
                  Confirm QR Payment Received
                </button>
              </>
            ) : (
              <div className="py-6 space-y-4 text-center">
                <div className="w-12 h-12 rounded-2xl bg-amber-500/10 text-amber-500 flex items-center justify-center mx-auto">
                  <QrCode className="w-6 h-6" />
                </div>
                <div>
                  <h4 className="font-bold text-sm text-white">QR payment is not configured yet.</h4>
                  <p className="text-xs text-slate-400 mt-1">
                    Upload your store's QR code in Store Branding to accept QR payments.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setIsQrPaymentModalOpen(false);
                    setActiveTab('branding');
                  }}
                  className="w-full py-2.5 bg-[#ff5c01] hover:bg-[#e05100] text-white font-bold text-xs rounded-xl shadow-lg shadow-[#ff5c01]/20 transition-all flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Store className="w-4 h-4" />
                  <span>Configure QR Payment</span>
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Quick Add Customer Modal */}
      {isAddCustModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <div className="w-full max-w-sm bg-white dark:bg-slate-900 rounded-3xl p-6 border border-slate-200 dark:border-slate-800 space-y-4 shadow-2xl">
            <h3 className="font-bold text-sm text-slate-800 dark:text-slate-100">Add Quick Customer</h3>
            <form onSubmit={handleAddQuickCustomer} className="space-y-3">
              <input
                type="text"
                required
                placeholder="Customer Name *"
                value={newCustName}
                onChange={(e) => setNewCustName(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-800 dark:text-slate-100 placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none focus:border-[#ff5c01]"
              />
              <input
                type="text"
                placeholder="Mobile Number"
                value={newCustPhone}
                onChange={(e) => setNewCustPhone(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-800 dark:text-slate-100 placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none focus:border-[#ff5c01]"
              />
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsAddCustModalOpen(false)}
                  className="px-3 py-1.5 text-xs font-semibold text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 bg-[#ff5c01] hover:bg-[#e05100] text-white font-bold text-xs rounded-xl transition-colors cursor-pointer"
                >
                  Save
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Order Successful Popup Modal */}
      <QuickReceiptModal
        sale={completedSale}
        isOpen={isReceiptOpen}
        mode="pos"
        onClose={() => {
          setIsReceiptOpen(false);
          setCompletedSale(null);
          setSelectedCustomerId('');
          setSearchQuery('');
          setDiscountValue(0);
          setPaidAmountInput('');
        }}
      />
    </div>
    </DeviceAuthorizationGuard>
  );
};
