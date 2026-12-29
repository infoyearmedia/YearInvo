import React, { useState, useEffect, useRef } from 'react';
import { useApp } from '../../context/AppContext';
import { Product } from '../../types';
import { isSkuUnique, findBarcodeConflict, generateUniqueSku, generateUniqueBarcode } from '../../utils/scanner';
import { compressImage } from '../../utils/imageCompressor';
import {
  X,
  Upload,
  Image as ImageIcon,
  Check,
  Plus,
  FolderTree,
  RefreshCw,
  Trash2,
  Tag,
  Barcode,
  Building2,
  HardDrive,
  Link as LinkIcon,
} from 'lucide-react';

interface ProductModalProps {
  isOpen: boolean;
  onClose: () => void;
  productToEdit?: Product | null;
}

const USER_DRIVE_STORAGE_KEY = 'biz_user_uploaded_images';

// Helper to normalize image links (e.g. Google Drive view URLs, Dropbox, direct web images)
const normalizeImageUrl = (url: string): string => {
  const trimmed = url.trim();
  if (!trimmed) return '';
  const gDriveMatch = trimmed.match(/\/file\/d\/([a-zA-Z0-9_-]+)/) || trimmed.match(/[?&]id=([a-zA-Z0-9_-]+)/);
  if (gDriveMatch && gDriveMatch[1]) {
    return `https://drive.google.com/uc?export=view&id=${gDriveMatch[1]}`;
  }
  if (trimmed.includes('dropbox.com')) {
    return trimmed.replace(/[?&]dl=0/, '?raw=1');
  }
  return trimmed;
};

export const ProductModal: React.FC<ProductModalProps> = ({ isOpen, onClose, productToEdit }) => {
  const { addProduct, updateProduct, addCategory, addBrand, categories, brands, settings, t, products, storeOwnerId, isDemoMode, language } = useApp();
  const isBn = language === 'bn';
  const symbol = settings.currency || '৳';

  // Controlled Form State with String Inputs for Numbers to avoid "0100" / "1000" typing bug
  const [name, setName] = useState('');
  const [showSkuBarcode, setShowSkuBarcode] = useState(false);
  const [sku, setSku] = useState('');
  const [barcode, setBarcode] = useState('');
  const [category, setCategory] = useState('');
  const [showBrand, setShowBrand] = useState(false);
  const [brand, setBrand] = useState('');
  const [buyingPriceInput, setBuyingPriceInput] = useState('');
  const [sellingPriceInput, setSellingPriceInput] = useState('');
  const [currentStockInput, setCurrentStockInput] = useState('');
  const [minStockAlertInput, setMinStockAlertInput] = useState('');
  const [unit, setUnit] = useState('Piece');
  const [expiryDate, setExpiryDate] = useState('');
  const [description, setDescription] = useState('');
  const [imageUrl, setImageUrl] = useState('');

  // Image Drive & Custom Link States (NO preset gallery by default)
  const [isDriveModalOpen, setIsDriveModalOpen] = useState(false);
  const [isUrlInputOpen, setIsUrlInputOpen] = useState(false);
  const [customUrlInput, setCustomUrlInput] = useState('');
  const [userDriveImages, setUserDriveImages] = useState<string[]>([]);

  // Modals inside Product Form
  const [isCreateCategoryModalOpen, setIsCreateCategoryModalOpen] = useState(false);
  const [newCategoryInput, setNewCategoryInput] = useState('');
  const [isCreateBrandModalOpen, setIsCreateBrandModalOpen] = useState(false);
  const [newBrandInput, setNewBrandInput] = useState('');
  const [formError, setFormError] = useState('');

  // Load user's personal uploaded drive images
  const loadUserDriveImages = () => {
    if (!storeOwnerId || isDemoMode) {
      setUserDriveImages([]);
      return;
    }
    try {
      const storageKey = `${USER_DRIVE_STORAGE_KEY}_${storeOwnerId}`;
      const raw = localStorage.getItem(storageKey);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) setUserDriveImages(parsed);
      } else {
        setUserDriveImages([]);
      }
    } catch {
      setUserDriveImages([]);
    }
  };

  const saveToUserDrive = (imgData: string) => {
    if (!imgData || !storeOwnerId || isDemoMode) return;
    try {
      const storageKey = `${USER_DRIVE_STORAGE_KEY}_${storeOwnerId}`;
      const raw = localStorage.getItem(storageKey);
      const list: string[] = raw ? JSON.parse(raw) : [];
      if (!list.includes(imgData)) {
        const updated = [imgData, ...list].slice(0, 40); // store up to 40 user uploaded images
        localStorage.setItem(storageKey, JSON.stringify(updated));
        setUserDriveImages(updated);
      }
    } catch (e) {
      console.warn('Failed to save to user image drive:', e);
    }
  };

  const deleteFromUserDrive = (imgData: string) => {
    if (!storeOwnerId || isDemoMode) return;
    try {
      const storageKey = `${USER_DRIVE_STORAGE_KEY}_${storeOwnerId}`;
      const updated = userDriveImages.filter((img) => img !== imgData);
      localStorage.setItem(storageKey, JSON.stringify(updated));
      setUserDriveImages(updated);
      if (imageUrl === imgData) setImageUrl('');
    } catch (e) {
      console.warn('Failed to delete from user image drive:', e);
    }
  };

  useEffect(() => {
    loadUserDriveImages();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storeOwnerId, isDemoMode]);

  const lastResetKeyRef = useRef<string>('');
  useEffect(() => {
    if (!isOpen) {
      lastResetKeyRef.current = '';
      return;
    }
    const resetKey = productToEdit ? `edit:${productToEdit.id}` : 'new';
    if (lastResetKeyRef.current === resetKey) return;
    lastResetKeyRef.current = resetKey;

    // Reset every piece of form/sub-modal state for a clean open.
    setIsDriveModalOpen(false);
    setIsUrlInputOpen(false);
    setCustomUrlInput('');
    setIsCreateCategoryModalOpen(false);
    setNewCategoryInput('');
    setIsCreateBrandModalOpen(false);
    setNewBrandInput('');
    setFormError('');

    if (productToEdit) {
      setName(productToEdit.name || '');
      setSku(productToEdit.sku || '');
      setBarcode(productToEdit.barcode || productToEdit.sku || '');
      setShowSkuBarcode(Boolean(productToEdit.sku || productToEdit.barcode));
      setCategory(productToEdit.category || '');
      const hasBrand = Boolean(productToEdit.brand && productToEdit.brand !== 'Generic' && productToEdit.brand.trim() !== '');
      setShowBrand(hasBrand);
      setBrand(productToEdit.brand || '');
      setBuyingPriceInput(productToEdit.buyingPrice !== undefined ? String(productToEdit.buyingPrice) : '');
      setSellingPriceInput(productToEdit.sellingPrice !== undefined ? String(productToEdit.sellingPrice) : '');
      setCurrentStockInput(productToEdit.currentStock !== undefined ? String(productToEdit.currentStock) : '');
      setMinStockAlertInput(productToEdit.minStockAlert !== undefined ? String(productToEdit.minStockAlert) : '');
      setUnit(productToEdit.unit || 'Piece');
      setExpiryDate(productToEdit.expiryDate || '');
      setDescription(productToEdit.description || '');
      setImageUrl(productToEdit.imageUrl || '');
    } else {
      setName('');
      setSku(generateUniqueSku(products));
      setBarcode(generateUniqueBarcode(products));
      setShowSkuBarcode(false);
      // Neutral defaults: nothing pre-filled that the user did not type
      // (no invented category, prices, or stock quantity).
      setCategory('');
      setShowBrand(false);
      setBrand('');
      setBuyingPriceInput('');
      setSellingPriceInput('');
      setCurrentStockInput('');
      setMinStockAlertInput('');
      setUnit('Piece');
      setExpiryDate('');
      setDescription('');
      setImageUrl('');
    }
    // products/categories intentionally excluded: resetting on their
    // changes wiped in-progress typing. The resetKey guard above makes
    // this run once per open/product.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, productToEdit?.id]);

  if (!isOpen) return null;

  // Realtime calculated values
  const numericBuyingPrice = buyingPriceInput === '' ? 0 : Number(buyingPriceInput) || 0;
  const numericSellingPrice = sellingPriceInput === '' ? 0 : Number(sellingPriceInput) || 0;
  const numericStock = currentStockInput === '' ? 0 : Number(currentStockInput) || 0;
  const totalCost = numericStock * numericBuyingPrice;
  const totalSales = numericStock * numericSellingPrice;
  const expectedProfit = totalSales - totalCost;

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      try {
        const compressed = await compressImage(file, {
          maxWidth: 600,
          maxHeight: 600,
          quality: 0.82,
          outputFormat: 'image/jpeg',
        });
        if (compressed) {
          setImageUrl(compressed);
          saveToUserDrive(compressed);
          setIsDriveModalOpen(false);
        }
      } catch (err) {
        console.warn('Product image upload error:', err);
      }
    }
  };

  const handleApplyCustomUrl = (e: React.FormEvent) => {
    e.preventDefault();
    const normalized = normalizeImageUrl(customUrlInput);
    if (normalized) {
      setImageUrl(normalized);
      saveToUserDrive(normalized);
      setCustomUrlInput('');
      setIsUrlInputOpen(false);
    }
  };

  const handleCreateCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newCategoryInput.trim();
    if (!trimmed) return;
    await addCategory(trimmed);
    setCategory(trimmed);
    setNewCategoryInput('');
    setIsCreateCategoryModalOpen(false);
  };

  const handleCreateBrand = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newBrandInput.trim();
    if (!trimmed) return;
    await addBrand(trimmed);
    setBrand(trimmed);
    setNewBrandInput('');
    setIsCreateBrandModalOpen(false);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = name.trim();
    if (!trimmedName) {
      setFormError(t('productNameRequired') || 'Product name is required.');
      return;
    }

    let finalSku = sku.trim();
    if (!finalSku) {
      finalSku = generateUniqueSku(products);
    }

    if (!isSkuUnique(products, finalSku, productToEdit?.id)) {
      setFormError(isBn ? `SKU "${finalSku}" ইতিমধ্যে অন্য একটি পণ্যে ব্যবহার করা হয়েছে। অনুগ্রহ করে আলাদা SKU ব্যবহার করুন।` : `The SKU "${finalSku}" is already assigned to another product. Please use a unique SKU.`);
      return;
    }

    let finalBarcode = barcode.trim();
    if (!finalBarcode) {
      finalBarcode = finalSku;
    }

    // Manual barcodes must be unique: the scanner resolves a scanned code
    // against barcode and SKU, so a duplicate would sell the wrong product.
    const barcodeConflict = findBarcodeConflict(products, finalBarcode, productToEdit?.id);
    if (barcodeConflict) {
      setFormError(
        isBn
          ? `বারকোড "${finalBarcode}" ইতিমধ্যে "${barcodeConflict.name}" পণ্যে ব্যবহার করা হয়েছে। অনুগ্রহ করে আলাদা বারকোড ব্যবহার করুন।`
          : `The barcode "${finalBarcode}" is already assigned to "${barcodeConflict.name}". Please use a unique barcode.`
      );
      return;
    }

    const numericField = (value: string): number => {
      const parsed = value === '' ? 0 : Number(value);
      return Number.isFinite(parsed) ? Math.max(0, parsed) : 0;
    };
    const finalCategory = category.trim() || (isBn ? 'সাধারণ' : 'General');
    const finalBrand = showBrand ? (brand.trim() || (isBn ? 'জেনেরিক' : 'Generic')) : (isBn ? 'জেনেরিক' : 'Generic');

    const submissionData: Partial<Product> = {
      name: trimmedName,
      sku: finalSku,
      barcode: finalBarcode,
      category: finalCategory,
      brand: finalBrand,
      buyingPrice: numericField(buyingPriceInput),
      sellingPrice: numericField(sellingPriceInput),
      currentStock: numericField(currentStockInput),
      minStockAlert: numericField(minStockAlertInput),
      unit: unit || 'Piece',
      expiryDate: expiryDate || undefined,
      description: description.trim() || undefined,
      imageUrl: imageUrl || undefined,
    };

    try {
      if (finalCategory) {
        await addCategory(finalCategory);
      }
      if (showBrand && finalBrand) {
        await addBrand(finalBrand);
      }

      if (productToEdit) {
        await updateProduct(productToEdit.id, submissionData);
      } else {
        await addProduct(submissionData as any);
      }

      onClose();
    } catch (err: any) {
      console.error('Failed to save product:', err);
      alert(isBn ? `পণ্য সংরক্ষণ করা যায়নি: ${err?.message || 'ডাটাবেজে ত্রুটি হয়েছে।'}` : `Failed to save product: ${err?.message || 'Database error occurred.'}`);
    }
  };

  const barcodeConflictLive = barcode.trim()
    ? findBarcodeConflict(products, barcode.trim(), productToEdit?.id)
    : undefined;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-3 sm:p-4 overflow-y-auto">
      <div className="relative w-full max-w-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl shadow-2xl overflow-hidden my-6 animate-in fade-in zoom-in-95 duration-150">
        
        {/* Header */}
        <div className="flex items-center justify-between px-5 sm:px-6 py-4 border-b border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-[#ff5c01]/10 text-[#ff5c01] flex items-center justify-center">
              <Tag className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm sm:text-base font-extrabold text-slate-800 dark:text-slate-100">
                {productToEdit ? t('editProduct') : t('addProduct')}
              </h3>
              <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400">
                {t('storeBaseCurrencyNote')}: <strong className="text-slate-700 dark:text-slate-200">{symbol}</strong>
              </p>
            </div>
          </div>
          <button
            aria-label={isBn ? 'বন্ধ করুন' : 'Close'}
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="p-5 sm:p-6 space-y-5 max-h-[80vh] overflow-y-auto custom-scrollbar">
          
          {/* Error Banner */}
          {formError && (
            <div className="p-3 bg-rose-500/10 border border-rose-500/30 rounded-2xl text-xs font-bold text-rose-600 dark:text-rose-400">
              {formError}
            </div>
          )}

          {/* 1. Product Image Section (Upload & Personal Image Drive) */}
          <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200/80 dark:border-slate-800 space-y-3">
            <div className="flex items-center justify-between">
              <label className="text-xs font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                <ImageIcon className="w-4 h-4 text-[#ff5c01]" />
                {t('productImage')}
              </label>
              {imageUrl && (
                <button
                  type="button"
                  onClick={() => setImageUrl('')}
                  className="text-[11px] font-semibold text-rose-500 hover:text-rose-600 flex items-center gap-1 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  {t('removeImage')}
                </button>
              )}
            </div>

            <div className="flex flex-col sm:flex-row items-center gap-4">
              {/* Image Preview Box - Square Shaped */}
              <div className="relative w-28 h-28 aspect-square rounded-2xl bg-white dark:bg-slate-900 border-2 border-slate-200 dark:border-slate-700 overflow-hidden flex items-center justify-center shrink-0 shadow-xs">
                {imageUrl ? (
                  <img
                    src={imageUrl}
                    alt={isBn ? 'পণ্যের পূর্বরূপ' : 'Product Preview'}
                    className="w-full h-full aspect-square object-cover"
                    onError={(e) => {
                      (e.target as HTMLElement).style.display = 'none';
                    }}
                  />
                ) : (
                  <div className="flex flex-col items-center justify-center text-slate-400 p-2 text-center">
                    {name ? (
                      <span className="font-black text-xl text-slate-700 dark:text-slate-200 uppercase tracking-wider">
                        {name.trim().slice(0, 2).toUpperCase()}
                      </span>
                    ) : (
                      <>
                        <ImageIcon className="w-8 h-8 mb-1 opacity-40 text-slate-400" />
                        <span className="text-[11px] font-medium">{t('noImageSelected') || 'No image'}</span>
                      </>
                    )}
                  </div>
                )}
              </div>

              {/* Action Buttons: Upload from Device, Drive / Web Link, My Uploaded Files */}
              <div className="flex flex-col sm:flex-row flex-wrap gap-2 w-full">
                {/* 1. Upload from Device */}
                <label className="flex items-center justify-center gap-1.5 px-3.5 py-2.5 bg-[#ff5c01] hover:bg-[#e05100] text-white text-xs font-bold rounded-xl shadow-xs transition-all cursor-pointer">
                  <Upload className="w-4 h-4" />
                  {t('uploadFromDevice')}
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleFileUpload}
                    className="hidden"
                  />
                </label>

                {/* 2. Paste Image / Drive URL */}
                <button
                  type="button"
                  onClick={() => setIsUrlInputOpen(!isUrlInputOpen)}
                  className="flex items-center justify-center gap-1.5 px-3.5 py-2.5 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 text-xs font-bold rounded-xl border border-slate-200 dark:border-slate-700 shadow-xs transition-all cursor-pointer"
                >
                  <LinkIcon className="w-4 h-4 text-indigo-500" />
                  <span>{isBn ? 'ছবি / ড্রাইভ লিংক' : 'Image / Drive Link'}</span>
                </button>

                {/* 3. My Uploaded Images / Drive (if any personal files exist) */}
                <button
                  type="button"
                  onClick={() => {
                    loadUserDriveImages();
                    setIsDriveModalOpen(true);
                  }}
                  className="flex items-center justify-center gap-1.5 px-3.5 py-2.5 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold rounded-xl border border-slate-200 dark:border-slate-700 shadow-xs transition-all cursor-pointer"
                >
                  <HardDrive className="w-4 h-4 text-[#ff5c01]" />
                  <span>{isBn ? 'আমার ছবির ড্রাইভ' : 'My Image Drive'} {userDriveImages.length > 0 ? `(${userDriveImages.length})` : ''}</span>
                </button>
              </div>
            </div>

            {/* Expandable Image / Drive URL input */}
            {isUrlInputOpen && (
              <div className="pt-2 border-t border-slate-200/70 dark:border-slate-700/70 animate-in fade-in duration-150">
                <form onSubmit={handleApplyCustomUrl} className="flex gap-2">
                  <input
                    type="url"
                    value={customUrlInput}
                    onChange={(e) => setCustomUrlInput(e.target.value)}
                    placeholder={isBn ? 'ছবির লিংক বা Google Drive লিংক বসান (যেমন: https://...)' : 'Paste image URL or Google Drive link (e.g. https://...)'}
                    className="flex-1 px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl focus:outline-hidden focus:border-[#ff5c01] text-slate-800 dark:text-slate-100 font-medium"
                  />
                  <button
                    type="submit"
                    className="px-3.5 py-2 bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 text-white text-xs font-bold rounded-xl transition-all cursor-pointer"
                  >
                    {isBn ? 'প্রয়োগ করুন' : 'Apply'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setCustomUrlInput('');
                      setIsUrlInputOpen(false);
                    }}
                    className="px-2.5 py-2 bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-300 text-xs font-bold rounded-xl cursor-pointer"
                  >
                    {isBn ? 'বাতিল করুন' : 'Cancel'}
                  </button>
                </form>
              </div>
            )}
          </div>

          {/* 2. Product Name */}
          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
              {t('productName')} <span className="text-rose-500">*</span>
            </label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                if (formError) setFormError('');
              }}
              placeholder={isBn ? 'যেমন: খাঁটি মধুর জার ৫০০ গ্রাম' : 'e.g. Organic Honey Jar 500g'}
              className="w-full px-4 py-2.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl focus:outline-hidden focus:border-[#ff5c01] text-slate-800 dark:text-slate-100 font-medium placeholder-slate-400"
            />
          </div>

          {/* 3. Category Section (Select Category + Create Category) */}
          <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200/80 dark:border-slate-800 space-y-3">
            <div className="flex items-center justify-between">
              <label className="text-xs font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                <FolderTree className="w-4 h-4 text-[#ff5c01]" />
                {t('category')} <span className="text-rose-500">*</span>
              </label>

              <button
                type="button"
                onClick={() => setIsCreateCategoryModalOpen(true)}
                className="flex items-center gap-1 text-xs font-bold text-[#ff5c01] hover:text-[#e05100] cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                {t('createCategory')}
              </button>
            </div>

            <div>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full px-3.5 py-2.5 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-800 dark:text-slate-100 font-medium focus:outline-hidden focus:border-[#ff5c01]"
              >
                <option value="" disabled>
                  -- {t('selectCategory')} --
                </option>
                {categories.map((c) => (
                  <option key={c.id} value={c.name}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* 4. Manufacturer Brand Section with ON/OFF Toggle */}
          <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200/80 dark:border-slate-800 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Building2 className="w-4 h-4 text-[#ff5c01]" />
                <span className="text-xs font-bold text-slate-800 dark:text-slate-200">
                  {t('manufacturerBrand')}
                </span>
              </div>

              {/* Toggle Switch */}
              <button
                type="button"
                onClick={() => setShowBrand(!showBrand)}
                className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-hidden ${
                  showBrand ? 'bg-[#ff5c01]' : 'bg-slate-300 dark:bg-slate-700'
                }`}
              >
                <span
                  className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-md ring-0 transition duration-200 ease-in-out ${
                    showBrand ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>

            {/* Brand Select / Create (Shown only when toggle is ON) */}
            {showBrand && (
              <div className="pt-2 border-t border-slate-200/80 dark:border-slate-700/80 space-y-2 animate-in fade-in duration-150">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                    {t('selectBrand')}
                  </span>
                  <button
                    type="button"
                    onClick={() => setIsCreateBrandModalOpen(true)}
                    className="flex items-center gap-1 text-xs font-bold text-[#ff5c01] hover:text-[#e05100] cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    {t('createBrand')}
                  </button>
                </div>

                <select
                  value={brand}
                  onChange={(e) => setBrand(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-800 dark:text-slate-100 font-medium focus:outline-hidden focus:border-[#ff5c01]"
                >
                  <option value="">-- {t('selectBrand')} --</option>
                  {brands.map((b) => (
                    <option key={b.id} value={b.name}>
                      {b.name}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {/* 5. Pricing, Stock & Calculation Section */}
          <div className="p-4 rounded-2xl bg-[#ff5c01]/5 border border-[#ff5c01]/20 space-y-4">
            
            {/* Live Financial Metrics Summary */}
            <div className="grid grid-cols-3 gap-2.5 p-3 rounded-xl bg-white/80 dark:bg-slate-900/80 border border-slate-200/60 dark:border-slate-800 text-center">
              <div>
                <span className="text-[11px] sm:text-[11px] text-slate-500 dark:text-slate-400 font-semibold block uppercase">
                  {t('totalCostValue')}
                </span>
                <span className="text-xs sm:text-sm font-black text-slate-800 dark:text-slate-200">
                  {symbol} {totalCost.toLocaleString()}
                </span>
              </div>
              <div>
                <span className="text-[11px] sm:text-[11px] text-slate-500 dark:text-slate-400 font-semibold block uppercase">
                  {t('totalSalesValue')}
                </span>
                <span className="text-xs sm:text-sm font-black text-[#ff5c01]">
                  {symbol} {totalSales.toLocaleString()}
                </span>
              </div>
              <div>
                <span className="text-[11px] sm:text-[11px] text-slate-500 dark:text-slate-400 font-semibold block uppercase">
                  {t('expectedProfit')}
                </span>
                <span className="text-xs sm:text-sm font-black text-emerald-600 dark:text-emerald-400">
                  {symbol} {expectedProfit.toLocaleString()}
                </span>
              </div>
            </div>

            {/* Price and Stock Inputs */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {/* Purchase Price */}
              <div>
                <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                  {t('purchasePrice')} ({symbol})
                </label>
                <input
                  type="text"
                  inputMode="decimal"
                  value={buyingPriceInput}
                  onChange={(e) => {
                    const val = e.target.value;
                    if (val === '' || /^\d*\.?\d*$/.test(val)) {
                      setBuyingPriceInput(val);
                    }
                  }}
                  placeholder="0.00"
                  className="w-full px-3 py-2 text-xs font-black bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-800 dark:text-slate-100 focus:outline-hidden focus:border-[#ff5c01]"
                />
              </div>

              {/* Selling Price */}
              <div>
                <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                  {t('sellingPrice')} ({symbol})
                </label>
                <input
                  type="text"
                  inputMode="decimal"
                  value={sellingPriceInput}
                  onChange={(e) => {
                    const val = e.target.value;
                    if (val === '' || /^\d*\.?\d*$/.test(val)) {
                      setSellingPriceInput(val);
                    }
                  }}
                  placeholder="0.00"
                  className="w-full px-3 py-2 text-xs font-black text-[#ff5c01] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl focus:outline-hidden focus:border-[#ff5c01]"
                />
              </div>

              {/* Current Stock */}
              <div>
                <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                  {t('currentStock')}
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  value={currentStockInput}
                  onChange={(e) => {
                    const val = e.target.value;
                    if (val === '' || /^\d*$/.test(val)) {
                      setCurrentStockInput(val);
                    }
                  }}
                  placeholder="0"
                  className="w-full px-3 py-2 text-xs font-bold bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-800 dark:text-slate-100 focus:outline-hidden focus:border-[#ff5c01]"
                />
              </div>

              {/* Min Stock Alert */}
              <div>
                <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                  {t('minStockAlert')}
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  value={minStockAlertInput}
                  onChange={(e) => {
                    const val = e.target.value;
                    if (val === '' || /^\d*$/.test(val)) {
                      setMinStockAlertInput(val);
                    }
                  }}
                  placeholder="5"
                  className="w-full px-3 py-2 text-xs font-bold bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-800 dark:text-slate-100 focus:outline-hidden focus:border-[#ff5c01]"
                />
              </div>
            </div>
          </div>

          {/* 6. Optional SKU & Barcode Section with ON/OFF Toggle */}
          <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200/80 dark:border-slate-800 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-orange-500/10 text-[#ff5c01] flex items-center justify-center">
                  <Barcode className="w-4 h-4" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold text-slate-800 dark:text-slate-200">
                      {t('skuBarcodeToggle') || 'SKU & Barcode'}
                    </span>
                    <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-slate-200/60 dark:bg-slate-700 text-slate-600 dark:text-slate-300">
                      {isBn ? 'ঐচ্ছিক' : 'Optional'}
                    </span>
                  </div>
                  <span className="text-[11px] text-slate-400 dark:text-slate-500 block font-normal">
                    {showSkuBarcode ? (isBn ? 'নিজস্ব SKU কোড ও বারকোড নম্বর' : 'Custom SKU code and barcode number') : (isBn ? 'বন্ধ থাকলে পেছনে স্বয়ংক্রিয়ভাবে তৈরি হবে' : 'Auto-generated in background if disabled')}
                  </span>
                </div>
              </div>

              {/* Toggle Switch */}
              <button
                type="button"
                onClick={() => setShowSkuBarcode(!showSkuBarcode)}
                className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-hidden ${
                  showSkuBarcode ? 'bg-[#ff5c01]' : 'bg-slate-300 dark:bg-slate-700'
                }`}
              >
                <span
                  className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-md ring-0 transition duration-200 ease-in-out ${
                    showSkuBarcode ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>

            {/* SKU and Barcode Inputs (Shown only when toggle is ON) */}
            {showSkuBarcode && (
              <div className="pt-3 border-t border-slate-200/80 dark:border-slate-700/80 grid grid-cols-1 sm:grid-cols-2 gap-4">
                {/* SKU Code */}
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                      {t('skuCode')}
                    </label>
                    <button
                      type="button"
                      onClick={() => setSku(generateUniqueSku(products))}
                      className="text-[11px] font-bold text-[#ff5c01] hover:underline flex items-center gap-1 cursor-pointer"
                      title={isBn ? 'স্বয়ংক্রিয়ভাবে SKU তৈরি করুন' : 'Auto-generate SKU'} aria-label={isBn ? 'স্বয়ংক্রিয়ভাবে SKU তৈরি করুন' : 'Auto-generate SKU'}
                    >
                      <RefreshCw className="w-3 h-3" /> {t('autoSku')}
                    </button>
                  </div>
                  <input
                    type="text"
                    value={sku}
                    onChange={(e) => setSku(e.target.value)}
                    placeholder="SKU-XXXXXX"
                    className="w-full px-3.5 py-2 text-xs font-mono font-bold bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl focus:outline-hidden focus:border-[#ff5c01] text-slate-800 dark:text-slate-100"
                  />
                </div>

                {/* Barcode Number */}
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                      {t('barcodeCode')}
                    </label>
                    <button
                      type="button"
                      onClick={() => setBarcode(generateUniqueBarcode(products))}
                      className="text-[11px] font-bold text-[#ff5c01] hover:underline flex items-center gap-1 cursor-pointer"
                      title={isBn ? 'স্বয়ংক্রিয়ভাবে বারকোড তৈরি করুন' : 'Auto-generate Barcode'} aria-label={isBn ? 'স্বয়ংক্রিয়ভাবে বারকোড তৈরি করুন' : 'Auto-generate Barcode'}
                    >
                      <RefreshCw className="w-3 h-3" /> {t('autoBarcode')}
                    </button>
                  </div>
                  <input
                    type="text"
                    value={barcode}
                    onChange={(e) => setBarcode(e.target.value)}
                    placeholder="890123456789"
                    aria-invalid={Boolean(barcodeConflictLive)}
                    aria-describedby={barcodeConflictLive ? 'barcode-duplicate-error' : undefined}
                    className="w-full px-3.5 py-2 text-xs font-mono font-bold bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl focus:outline-hidden focus:border-[#ff5c01] text-slate-800 dark:text-slate-100"
                  />
                  {barcodeConflictLive && (
                    <p id="barcode-duplicate-error" role="alert" className="mt-1 text-[11px] font-semibold text-rose-600 dark:text-rose-400">
                      {isBn ? <>ইতিমধ্যে &quot;{barcodeConflictLive.name}&quot; পণ্যে ব্যবহার করা হয়েছে — প্রতিটি বারকোড আলাদা হতে হবে।</> : <>Already used by &quot;{barcodeConflictLive.name}&quot; — barcodes must be unique.</>}
                    </p>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* 7. Unit & Expiry Date */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {/* Unit */}
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                {t('unit')}
              </label>
              <select
                value={unit}
                onChange={(e) => setUnit(e.target.value)}
                className="w-full px-3.5 py-2.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-800 dark:text-slate-100 font-medium"
              >
                <option value="Piece">{isBn ? 'পিস' : t('unitPiece')}</option>
                <option value="KG">{isBn ? 'কেজি' : t('unitKg')}</option>
                <option value="Liter">{isBn ? 'লিটার' : t('unitLiter')}</option>
                <option value="Box">{isBn ? 'বক্স' : t('unitBox')}</option>
                <option value="Packet">{isBn ? 'প্যাকেট' : t('unitPacket')}</option>
                <option value="Jar">{isBn ? 'জার' : t('unitJar')}</option>
                <option value="Bag">{isBn ? 'বস্তা' : t('unitBag')}</option>
              </select>
            </div>

            {/* Expiry Date */}
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                {t('expiryDate')}
              </label>
              <input
                type="date"
                value={expiryDate}
                onChange={(e) => setExpiryDate(e.target.value)}
                className="w-full px-3.5 py-2.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-800 dark:text-slate-100 font-medium"
              />
            </div>
          </div>

          {/* Description */}
          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
              {t('description')}
            </label>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="..."
              className="w-full px-3.5 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-800 dark:text-slate-100 resize-none font-medium"
            />
          </div>

          {/* Footer Action Buttons */}
          <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-100 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl transition-colors cursor-pointer"
            >
              {t('cancel')}
            </button>
            <button
              type="submit"
              className="px-6 py-2.5 bg-[#ff5c01] hover:bg-[#e05100] text-white font-bold text-xs rounded-xl shadow-md shadow-[#ff5c01]/25 transition-all cursor-pointer"
            >
              {t('save')}
            </button>
          </div>
        </form>
      </div>

      {/* Personal User Uploaded Image Drive Modal (Contains ONLY user-uploaded images, zero preset gallery) */}
      {isDriveModalOpen && (
        <div className="fixed inset-0 z-60 flex items-center justify-center bg-slate-950/70 p-4">
          <div className="w-full max-w-lg bg-white dark:bg-slate-900 rounded-3xl p-6 border border-slate-200 dark:border-slate-800 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <HardDrive className="w-5 h-5 text-[#ff5c01]" />
                <div>
                  <h3 className="font-bold text-sm text-slate-800 dark:text-slate-100">
                    {isBn ? 'আমার আপলোড করা ছবির ড্রাইভ' : 'My Uploaded Image Drive'}
                  </h3>
                  <p className="text-[11px] text-slate-400">
                    {isBn ? 'আপনার নিজের আপলোড করা পণ্যের ছবি' : 'Your personal uploaded product images'}
                  </p>
                </div>
              </div>
              <button
                aria-label={isBn ? 'বন্ধ করুন' : 'Close'}
                type="button"
                onClick={() => setIsDriveModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {userDriveImages.length > 0 ? (
              <div className="grid grid-cols-3 sm:grid-cols-4 gap-3 max-h-80 overflow-y-auto custom-scrollbar p-1">
                {userDriveImages.map((img, idx) => {
                  const isSelected = imageUrl === img;
                  return (
                    <div key={idx} className="relative group aspect-square rounded-xl overflow-hidden border-2 border-slate-200 dark:border-slate-800">
                      <button
                        type="button"
                        onClick={() => {
                          setImageUrl(img);
                          setIsDriveModalOpen(false);
                        }}
                        className={`w-full h-full cursor-pointer ${isSelected ? 'ring-2 ring-[#ff5c01]' : ''}`}
                      >
                        <img
                          src={img}
                          alt={isBn ? `আপলোড করা ছবি ${idx + 1}` : `Uploaded ${idx + 1}`}
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                        />
                      </button>
                      {isSelected && (
                        <div className="absolute top-1 left-1 bg-[#ff5c01] text-white rounded-full p-0.5 shadow-sm pointer-events-none">
                          <Check className="w-3 h-3" />
                        </div>
                      )}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          deleteFromUserDrive(img);
                        }}
                        className="absolute top-1 right-1 bg-rose-600/90 text-white rounded-full p-1 opacity-0 group-hover:opacity-100 transition-opacity hover:bg-rose-700 cursor-pointer"
                        title={isBn ? 'ড্রাইভ থেকে মুছুন' : 'Delete from drive'} aria-label={isBn ? 'ড্রাইভ থেকে মুছুন' : 'Delete from drive'}
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="py-8 text-center space-y-2">
                <HardDrive className="w-10 h-10 text-slate-300 dark:text-slate-700 mx-auto" />
                <p className="text-xs font-semibold text-slate-600 dark:text-slate-400">
                  {isBn ? 'আপনার ড্রাইভে এখনো কোনো আপলোড করা ছবি নেই' : 'No uploaded images in your drive yet'}
                </p>
                <p className="text-[11px] text-slate-400 max-w-xs mx-auto">
                  {isBn ? 'ডিভাইস থেকে পণ্যের ছবি আপলোড করলে দ্রুত আবার ব্যবহারের জন্য এখানে সংরক্ষণ করা হবে।' : 'When you upload product photos from your device, they will be saved here for quick reuse.'}
                </p>
              </div>
            )}

            <div className="pt-2 flex justify-between items-center border-t border-slate-100 dark:border-slate-800">
              <label className="text-xs font-bold text-[#ff5c01] hover:underline cursor-pointer flex items-center gap-1">
                <Upload className="w-3.5 h-3.5" />
                {t('uploadFromDevice')}
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleFileUpload}
                  className="hidden"
                />
              </label>

              <button
                type="button"
                onClick={() => setIsDriveModalOpen(false)}
                className="px-4 py-1.5 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-xs font-bold rounded-xl cursor-pointer"
              >
                {t('cancel')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Clean Create Category Modal */}
      {isCreateCategoryModalOpen && (
        <div className="fixed inset-0 z-60 flex items-center justify-center bg-slate-950/70 p-4">
          <div className="w-full max-w-md bg-white dark:bg-slate-900 rounded-3xl p-6 border border-slate-200 dark:border-slate-800 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <FolderTree className="w-5 h-5 text-[#ff5c01]" />
                <h3 className="font-bold text-sm text-slate-800 dark:text-slate-100">
                  {t('createCategory')}
                </h3>
              </div>
              <button
                aria-label={isBn ? 'বন্ধ করুন' : 'Close'}
                type="button"
                onClick={() => setIsCreateCategoryModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateCategory} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  {t('newCategoryName')}
                </label>
                <input
                  type="text"
                  required
                  autoFocus
                  value={newCategoryInput}
                  onChange={(e) => setNewCategoryInput(e.target.value)}
                  placeholder={isBn ? 'যেমন: দুধ ও ডিম' : 'e.g. Dairy & Eggs'}
                  className="w-full px-3.5 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl focus:outline-hidden focus:border-[#ff5c01] text-slate-800 dark:text-slate-100 font-medium"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsCreateCategoryModalOpen(false)}
                  className="px-4 py-2 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl cursor-pointer"
                >
                  {t('cancel')}
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-[#ff5c01] hover:bg-[#e05100] text-white text-xs font-bold rounded-xl shadow-xs cursor-pointer"
                >
                  {t('createCategory')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Clean Create Brand Modal */}
      {isCreateBrandModalOpen && (
        <div className="fixed inset-0 z-60 flex items-center justify-center bg-slate-950/70 p-4">
          <div className="w-full max-w-md bg-white dark:bg-slate-900 rounded-3xl p-6 border border-slate-200 dark:border-slate-800 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <Building2 className="w-5 h-5 text-[#ff5c01]" />
                <h3 className="font-bold text-sm text-slate-800 dark:text-slate-100">
                  {t('createBrand')}
                </h3>
              </div>
              <button
                aria-label={isBn ? 'বন্ধ করুন' : 'Close'}
                type="button"
                onClick={() => setIsCreateBrandModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateBrand} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  {t('newBrandName')}
                </label>
                <input
                  type="text"
                  required
                  autoFocus
                  value={newBrandInput}
                  onChange={(e) => setNewBrandInput(e.target.value)}
                  placeholder={isBn ? 'যেমন: প্রাণ, ইউনিলিভার' : 'e.g. Nestlé, Unilever, Pran'}
                  className="w-full px-3.5 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl focus:outline-hidden focus:border-[#ff5c01] text-slate-800 dark:text-slate-100 font-medium"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsCreateBrandModalOpen(false)}
                  className="px-4 py-2 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl cursor-pointer"
                >
                  {t('cancel')}
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-[#ff5c01] hover:bg-[#e05100] text-white text-xs font-bold rounded-xl shadow-xs cursor-pointer"
                >
                  {t('createBrand')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
