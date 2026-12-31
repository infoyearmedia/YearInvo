import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { useApp } from '../../context/AppContext';
import { getDisplayBrandName } from '../../utils/brand';
import { buildProductQrPayload } from '../../utils/scanner';
import { clampLabelCopies, defaultLabelCopies, stockLimit } from '../../utils/barcodeProtections';
import JsBarcode from 'jsbarcode';
import QRCode from 'qrcode';
import { jsPDF } from 'jspdf';
import {
  QrCode,
  Printer,
  ChevronDown,
  Tag,
  Sliders,
  Barcode,
  Search,
  Check,
  Download,
  Eye,
  X,
  FileText,
  Layers,
  Settings2,
  Copy,
  CheckCheck,
  ExternalLink,
  RefreshCw,
  Info,
} from 'lucide-react';

export type PrintLayoutType =
  | 'a4'
  | 'thermal-50x30'
  | 'thermal-40x30'
  | 'thermal-30x20'
  | 'thermal-15x30';

// Copies are capped by current stock (stock 25 -> max 25 labels, stock 0 -> none).
const clampCopies = clampLabelCopies;
const escapeHtml = (value: unknown): string =>
  String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
const safeImageSrc = (value: string): string =>
  /^data:image\/(png|jpeg|jpg|gif|webp);base64,[a-z0-9+/=]+$/i.test(value || '')
    ? value
    : '';

/** Product thumbnail with a soft brand-tinted initial placeholder. */
const ProductThumb: React.FC<{
  name?: string;
  imageUrl?: string;
  className?: string;
  textClassName?: string;
}> = ({ name, imageUrl, className = 'w-10 h-10', textClassName = 'text-xs' }) => {
  const [imgError, setImgError] = useState(false);
  useEffect(() => {
    setImgError(false);
  }, [imageUrl]);
  const initial = name?.trim().slice(0, 2).toUpperCase() || 'PR';
  return (
    <span
      className={`${className} shrink-0 overflow-hidden rounded-xl border border-slate-200 dark:border-slate-700 bg-[#ff5c01]/10 flex items-center justify-center`}
      aria-hidden="true"
    >
      {imageUrl && !imgError ? (
        <img
          src={imageUrl}
          alt=""
          loading="lazy"
          className="w-full h-full object-cover"
          onError={() => setImgError(true)}
        />
      ) : (
        <span className={`${textClassName} font-black uppercase tracking-wide text-[#ff5c01]`}>
          {initial}
        </span>
      )}
    </span>
  );
};

/**
 * Print-size segmented selector (A4 sheet / thermal rolls) with one
 * neutral Print button. Selecting a segment only sets the layout;
 * printing happens from the Print button, which carries the copy count.
 */
const PrintSizeSegmented: React.FC<{
  value: PrintLayoutType;
  onSelect: (layout: PrintLayoutType) => void;
  onPrint: (layout: PrintLayoutType) => void;
  copies: number;
  language: string;
  large?: boolean;
}> = ({ value, onSelect, onPrint, copies, language, large = false }) => {
  const options: {
    layout: PrintLayoutType;
    icon: React.FC<{ className?: string }>;
    label: string;
    title: string;
  }[] = [
    {
      layout: 'a4',
      icon: Printer,
      label: language === 'bn' ? 'A4 শিট' : 'A4 Sheet',
      title: language === 'bn' ? 'ছাপার জন্য প্রস্তুত A4 স্টিকার শিট (৩ কলাম × ৮ সারি)' : 'Print ready A4 sticker sheet (3 columns x 8 rows)',
    },
    {
      layout: 'thermal-50x30',
      icon: Tag,
      label: language === 'bn' ? 'থার্মাল 50×30mm' : 'Thermal 50×30mm',
      title: language === 'bn' ? 'সাধারণ 50×30mm থার্মাল রোল স্টিকার লেবেল ছাপুন' : 'Print standard 50x30mm thermal roll sticker labels',
    },
    {
      layout: 'thermal-30x20',
      icon: Tag,
      label: language === 'bn' ? 'থার্মাল 15–30mm' : 'Thermal 15–30mm',
      title: language === 'bn' ? 'ছোট থার্মাল লেবেল ছাপুন (15 থেকে 30mm)' : 'Print mini thermal label 15 to 30 mm',
    },
  ];
  return (
    <div className="flex items-center gap-2 flex-wrap min-w-0">
      <div
        role="group"
        aria-label={language === 'bn' ? 'ছাপার মাপ' : 'Print size'}
        className="flex items-center gap-1 p-1 max-w-full overflow-x-auto rounded-2xl bg-slate-100 dark:bg-slate-800/80 border border-slate-200/80 dark:border-slate-700/70"
      >
        {options.map(({ layout, icon: Icon, label, title }) => {
          const selected = value === layout;
          return (
            <button
              key={layout}
              type="button"
              aria-pressed={selected}
              title={title}
              onClick={() => onSelect(layout)}
              className={`flex shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border text-[11px] transition-all cursor-pointer ${
                large ? 'px-3.5 py-2.5' : 'px-3 py-2'
              } ${
                selected
                  ? 'bg-[#ff5c01]/10 dark:bg-[#ff5c01]/15 border-[#ff5c01]/40 text-[#ff5c01] dark:text-orange-300 font-black shadow-xs'
                  : 'border-transparent text-slate-600 dark:text-slate-300 font-bold hover:bg-white/70 dark:hover:bg-slate-700/60 hover:text-slate-800 dark:hover:text-slate-100'
              }`}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" />
              <span>{label}</span>
              {layout === 'a4' && (
                <span
                  className={`px-1.5 py-0.5 rounded-md text-[10px] font-black leading-none ${
                    selected
                      ? 'bg-[#ff5c01]/15 text-[#ff5c01] dark:text-orange-300'
                      : 'bg-slate-200 dark:bg-slate-700 text-slate-500 dark:text-slate-300'
                  }`}
                >
                  {copies}
                </span>
              )}
            </button>
          );
        })}
      </div>
      <button
        type="button"
        onClick={() => onPrint(value)}
        title={language === 'bn' ? 'সিলেক্ট করা মাপে ছাপুন' : 'Print in the selected size'}
        className={`flex shrink-0 items-center justify-center gap-2 font-black text-xs cursor-pointer transition-all bg-slate-900 hover:bg-slate-800 text-white dark:bg-slate-100 dark:hover:bg-white dark:text-slate-900 shadow-sm ${
          large ? 'px-5 py-3.5 rounded-2xl' : 'px-4 py-2.5 rounded-xl'
        }`}
      >
        <Printer className="w-4 h-4" />
        <span>{language === 'bn' ? 'ছাপুন' : 'Print'}</span>
        <span className="px-1.5 py-0.5 rounded-md bg-[#ff5c01]/15 text-[#ff5c01] dark:text-[#e05100] text-[10px] font-black leading-none">
          {copies}
        </span>
      </button>
    </div>
  );
};

interface GeneratedLabelConfig {
  productId: string;
  productName: string;
  sku: string;
  barcode: string;
  sellingPrice: number;
  copies: number;
  barcodeDataUrl: string;
  qrDataUrl: string;
  codeType: 'barcode' | 'qrcode' | 'both';
  showPrice: boolean;
  showSKU: boolean;
  showBrand: boolean;
  brandName: string;
  generatedAt: number;
}

export const BarcodeGeneratorView: React.FC = () => {
  const {
    user,
    products,
    settings,
    language,
    generatedProductCodes,
    isCodeGenerated,
    recordGeneratedQRCodes,
    formatCurrency,
  } = useApp();

  const brandName = getDisplayBrandName(settings.brandName) || user?.brandName || (language === 'bn' ? 'দোকান' : 'Store');

  const [selectedProductId, setSelectedProductId] = useState<string>(products[0]?.id || '');
  const [copiesInput, setCopiesInput] = useState<number>(() => defaultLabelCopies(products[0]?.currentStock));
  const [codeType, setCodeType] = useState<'barcode' | 'qrcode' | 'both'>('both');
  const [showPrice, setShowPrice] = useState<boolean>(true);
  const [showSKU, setShowSKU] = useState<boolean>(true);
  const [showBrand, setShowBrand] = useState<boolean>(true);
  const [searchFilter, setSearchFilter] = useState<string>('');

  const [generatedConfig, setGeneratedConfig] = useState<GeneratedLabelConfig | null>(null);
  const [isGenerating, setIsGenerating] = useState<boolean>(false);
  const [activePrintLayout, setActivePrintLayout] = useState<PrintLayoutType>('a4');
  const [showPrintModal, setShowPrintModal] = useState<boolean>(false);
  const [isProductDropdownOpen, setIsProductDropdownOpen] = useState<boolean>(false);
  const productDropdownRef = useRef<HTMLDivElement>(null);
  const [copiedNotification, setCopiedNotification] = useState<string | null>(null);
  const [isDownloadingPdf, setIsDownloadingPdf] = useState<boolean>(false);

  const selectedProduct = useMemo(
    () => products.find((p) => p.id === selectedProductId) || products[0],
    [products, selectedProductId]
  );

  const selectedStock = stockLimit(selectedProduct?.currentStock);
  const maxCopies = selectedStock;

  const totalProductsCount = products.length;
  const usedCodesCount = generatedProductCodes.length;

  const filteredProducts = useMemo(
    () =>
      products.filter(
        (p) =>
          p.name.toLowerCase().includes(searchFilter.toLowerCase()) ||
          (p.sku && p.sku.toLowerCase().includes(searchFilter.toLowerCase())) ||
          (p.barcode && p.barcode.toLowerCase().includes(searchFilter.toLowerCase()))
      ),
    [products, searchFilter]
  );

  // Close the product dropdown on outside click / Escape.
  useEffect(() => {
    if (!isProductDropdownOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (productDropdownRef.current && !productDropdownRef.current.contains(e.target as Node)) {
        setIsProductDropdownOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsProductDropdownOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [isProductDropdownOpen]);

  // Auto-select first product if empty
  useEffect(() => {
    if (!selectedProductId && products.length > 0) {
      setSelectedProductId(products[0].id);
    }
  }, [products, selectedProductId]);

  // On product switch default copies = min(24, stock); if stock drops
  // below the chosen copies, clamp down. Stock 0 -> 0 copies (blocked).
  const prevProductIdRef = useRef<string>('');
  useEffect(() => {
    if (!selectedProduct) return;
    if (prevProductIdRef.current !== selectedProduct.id) {
      prevProductIdRef.current = selectedProduct.id;
      setCopiesInput(defaultLabelCopies(selectedProduct.currentStock));
    } else {
      setCopiesInput((prev) => clampCopies(prev, selectedProduct.currentStock));
    }
  }, [selectedProduct]);

  // Invalidate a generated label whenever anything it was built from
  // changes (product fields, brand, code type, toggles, copies), so a
  // stale label for another product/price can never be printed.
  useEffect(() => {
    if (!generatedConfig) return;
    const prod = selectedProduct;
    const stillCurrent =
      prod &&
      generatedConfig.productId === prod.id &&
      generatedConfig.productName === prod.name &&
      generatedConfig.sku === (prod.sku || prod.id.slice(0, 8)) &&
      generatedConfig.barcode === (prod.barcode || prod.sku || prod.id || '').trim() &&
      generatedConfig.sellingPrice === (prod.sellingPrice || 0) &&
      generatedConfig.copies === clampCopies(copiesInput, prod.currentStock) &&
      generatedConfig.codeType === codeType &&
      generatedConfig.showPrice === showPrice &&
      generatedConfig.showSKU === showSKU &&
      generatedConfig.showBrand === showBrand &&
      generatedConfig.brandName === brandName;
    if (!stillCurrent) setGeneratedConfig(null);
  }, [generatedConfig, selectedProduct, copiesInput, codeType, showPrice, showSKU, showBrand, brandName]);

  // Core generator function: QR encodes the structured product identity
  // ({type:'yearinvo-product',id,sku,barcode}) so the POS scanner resolves
  // the label back to this exact product. Brand name is print text only.
  const generateLabelData = useCallback(
    async (
      prod = selectedProduct,
      numCopies = copiesInput,
      cType = codeType,
      sPrice = showPrice,
      sSKU = showSKU,
      sBrand = showBrand
    ): Promise<GeneratedLabelConfig | null> => {
      if (!prod) return null;
      if (stockLimit(prod.currentStock) <= 0) return null;

      const copies = clampCopies(numCopies, prod.currentStock);
      const barcodeValue = (prod.barcode || prod.sku || prod.id || '').trim();

      let barcodeDataUrl = '';
      if (cType === 'barcode' || cType === 'both') {
        try {
          const canvas = document.createElement('canvas');
          JsBarcode(canvas, barcodeValue, {
            format: 'CODE128',
            width: 3,
            height: 70,
            displayValue: true,
            fontSize: 15,
            margin: 24,
            background: '#ffffff',
            lineColor: '#000000',
          });
          barcodeDataUrl = canvas.toDataURL('image/png');
        } catch (err) {
          // Never fall back to a stripped/invented code: the printed
          // barcode would scan as a different product.
          console.error('Failed to generate barcode image:', err);
        }
      }

      let qrDataUrl = '';
      if (cType === 'qrcode' || cType === 'both') {
        try {
          const qrPayload = buildProductQrPayload(prod);

          qrDataUrl = await QRCode.toDataURL(qrPayload, {
            width: 400,
            margin: 2,
            color: {
              dark: '#000000',
              light: '#ffffff',
            },
            errorCorrectionLevel: 'M',
          });
        } catch (err) {
          console.error('Failed to generate QR code:', err);
        }
      }

      if ((cType === 'barcode' || cType === 'both') && !barcodeDataUrl) return null;
      if ((cType === 'qrcode' || cType === 'both') && !qrDataUrl) return null;

      const config: GeneratedLabelConfig = {
        productId: prod.id,
        productName: prod.name,
        sku: prod.sku || prod.id.slice(0, 8),
        barcode: barcodeValue,
        sellingPrice: prod.sellingPrice || 0,
        copies,
        barcodeDataUrl,
        qrDataUrl,
        codeType: cType,
        showPrice: sPrice,
        showSKU: sSKU,
        showBrand: sBrand,
        brandName,
        generatedAt: Date.now(),
      };

      return config;
    },
    [selectedProduct, copiesInput, codeType, showPrice, showSKU, showBrand, brandName]
  );

  // Manual Generate Action when user clicks "Generate Barcode / QR Code"
  const handleExplicitGenerate = async () => {
    if (!selectedProduct) {
      alert(language === 'bn' ? 'দয়া করে একটি প্রোডাক্ট সিলেক্ট করুন।' : 'Please select a product first.');
      return;
    }
    if (selectedStock <= 0) {
      alert(language === 'bn' ? 'স্টক ০ — স্টক না থাকলে লেবেল তৈরি/প্রিন্ট করা যাবে না। আগে স্টক যোগ করুন।' : 'Stock is 0 — labels cannot be generated or printed without stock. Add stock first.');
      return;
    }
    setIsGenerating(true);
    try {
      // Preview generation only. Copies are recorded once when labels
      // are actually printed/downloaded — recording here AND at print
      // double-counted every label.
      const config = await generateLabelData();
      if (!config) {
        setCopiedNotification(
          language === 'bn'
            ? 'কোড তৈরি করা যায়নি। প্রোডাক্টের SKU/বারকোডে শুধু ইংরেজি অক্ষর ও সংখ্যা ব্যবহার করুন।'
            : 'Could not generate the code. Use only English letters/numbers in the product SKU/barcode.'
        );
        setTimeout(() => setCopiedNotification(null), 4000);
        return;
      }
      if (config) {
        setGeneratedConfig(config);
        setCopiedNotification(
          language === 'bn'
            ? '✓ কোড ও লেবেল সফলভাবে তৈরি হয়েছে!'
            : '✓ Barcode & QR Code generated successfully!'
        );
        setTimeout(() => setCopiedNotification(null), 3000);
      }
    } finally {
      setIsGenerating(false);
    }
  };

  // Build standalone styled HTML for 100% reliable printing across popups, iframes, and new tabs
  const getPrintableHTML = (config: GeneratedLabelConfig, layout: PrintLayoutType) => {
    const isA4 = layout === 'a4';
    const is50x30 = layout === 'thermal-50x30';
    const is40x30 = layout === 'thermal-40x30';
    const is30x20 = layout === 'thermal-30x20';
    const is15x30 = layout === 'thermal-15x30';

    let pageSize = 'A4 portrait';
    let labelW = '63mm';
    let labelH = '33mm';

    if (is50x30) {
      pageSize = '50mm 30mm';
      labelW = '50mm';
      labelH = '30mm';
    } else if (is40x30) {
      pageSize = '40mm 30mm';
      labelW = '40mm';
      labelH = '30mm';
    } else if (is30x20) {
      pageSize = '30mm 20mm';
      labelW = '30mm';
      labelH = '20mm';
    } else if (is15x30) {
      pageSize = '30mm 15mm';
      labelW = '30mm';
      labelH = '15mm';
    }

    // Exact physical code sizes in mm (CSS px were 5-10mm and failed
    // decode at 203dpi thermal in 2026-12-27 testing). Barcode image
    // is stretched to its box (object-fit: fill) like the PDF path;
    // contain shrank it by aspect ratio to ~18mm on a 50mm label.
    const both = config.codeType === 'both';
    const dims = isA4
      ? both ? { barW: 42, barH: 12, qr: 13 } : { barW: 52, barH: 14, qr: 15 }
      : is50x30
        ? both ? { barW: 32, barH: 12, qr: 13 } : { barW: 46, barH: 13, qr: 16 }
        : is40x30
          ? both ? { barW: 24, barH: 11, qr: 11 } : { barW: 36, barH: 13, qr: 15 }
          : is30x20
            ? both ? { barW: 17, barH: 9, qr: 10 } : { barW: 26, barH: 8, qr: 11 }
            : both ? { barW: 17, barH: 7, qr: 8 } : { barW: 26, barH: 7, qr: 9 };
    const cardsHtml = Array.from({ length: clampCopies(config.copies, selectedStock) })
      .map(
        (_, i) => `
      <div class="sticker-card">
        ${
          config.showBrand
            ? `<div class="brand-text">${escapeHtml(config.brandName.toUpperCase())}</div>`
            : ''
        }
        <div class="product-title">${escapeHtml(config.productName)}</div>
        
        <div class="code-zone">
          ${
            (config.codeType === 'barcode' || config.codeType === 'both') && config.barcodeDataUrl
              ? `<img src="${safeImageSrc(config.barcodeDataUrl)}" class="barcode-img" alt="${language === 'bn' ? 'বারকোড' : 'Barcode'}" />`
              : ''
          }
          ${
            (config.codeType === 'qrcode' || config.codeType === 'both') && config.qrDataUrl
              ? `<img src="${safeImageSrc(config.qrDataUrl)}" class="qr-img" alt="${language === 'bn' ? 'QR কোড' : 'QR'}" />`
              : ''
          }
        </div>

        <div class="footer-row">
          ${config.showSKU ? `<span class="sku-text">#${escapeHtml(config.sku)}</span>` : '<span></span>'}
          ${config.showPrice ? `<span class="price-text">${escapeHtml(formatCurrency(config.sellingPrice))}</span>` : ''}
        </div>
      </div>
    `
      )
      .join('');

    return `
      <!DOCTYPE html>
      <html>
      <head>
        <meta charset="utf-8" />
        <title>Print Labels - ${escapeHtml(config.productName)}</title>
        <style>
          @page {
            size: ${pageSize};
            margin: ${isA4 ? '6mm' : '0'};
          }
          * {
            box-sizing: border-box;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }
          body {
            margin: 0;
            padding: 0;
            font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
            background: #ffffff;
            color: #000000;
          }
          ${
            isA4
              ? `
            .container {
              display: grid;
              grid-template-columns: repeat(3, 1fr);
              grid-gap: 3.5mm;
              width: 100%;
            }
            .sticker-card {
              border: 1px dashed #aaaaaa;
              border-radius: 4px;
              padding: 2.5mm;
              height: 32mm;
              display: flex;
              flex-direction: column;
              justify-content: space-between;
              align-items: center;
              text-align: center;
              page-break-inside: avoid;
              break-inside: avoid;
              overflow: hidden;
            }
          `
              : `
            .container {
              display: block;
              width: ${labelW};
              margin: 0;
              padding: 0;
            }
            .sticker-card {
              width: ${labelW};
              height: ${labelH};
              padding: ${is30x20 || is15x30 ? '1mm' : '2mm'};
              display: flex;
              flex-direction: column;
              justify-content: space-between;
              align-items: center;
              text-align: center;
              page-break-after: always;
              break-after: page;
            }
            .sticker-card:last-child {
              page-break-after: auto;
              break-after: auto;
              overflow: hidden;
            }
          `
          }

          .brand-text {
            font-size: ${is30x20 || is15x30 ? '1.9mm' : '2.3mm'};
            font-weight: 800;
            letter-spacing: 0.5px;
            text-transform: uppercase;
            width: 100%;
            border-bottom: 0.5px solid #dddddd;
            padding-bottom: 1px;
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
          }
          .product-title {
            font-size: ${is30x20 || is15x30 ? '2.1mm' : '2.6mm'};
            font-weight: 700;
            line-height: 1.1;
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
            width: 100%;
            margin: 1px 0;
          }
          .code-zone {
            display: flex;
            align-items: center;
            justify-content: center;
            gap: 3px;
            width: 100%;
            flex: 1;
            overflow: hidden;
          }
          .barcode-img {
            width: ${dims.barW}mm;
            height: ${dims.barH}mm;
            object-fit: fill;
          }
          .qr-img {
            width: ${dims.qr}mm;
            height: ${dims.qr}mm;
            object-fit: contain;
          }
          .footer-row {
            display: flex;
            justify-content: space-between;
            align-items: center;
            width: 100%;
            border-top: 0.5px solid #dddddd;
            padding-top: 1px;
            font-size: ${is30x20 || is15x30 ? '2mm' : '2.4mm'};
          }
          .sku-text {
            font-family: monospace;
            font-weight: 700;
            color: #333333;
          }
          .price-text {
            font-weight: 900;
            color: #000000;
            margin-left: auto;
          }
        </style>
      </head>
      <body>
        <div class="container">
          ${cardsHtml}
        </div>
      </body>
      </html>
    `;
  };

  // Resolve a label config built from the CURRENT product/inputs.
  // A previously generated config is reused only when it still matches
  // (the invalidation effect clears it on any change); otherwise a
  // fresh one is generated. Records the copies once for this output
  // job and aborts if recording fails.
  const resolveConfigForOutput = async (): Promise<GeneratedLabelConfig | null> => {
    if (!selectedProduct) return null;
    if (selectedStock <= 0) {
      alert(language === 'bn' ? 'স্টক ০ — স্টক না থাকলে লেবেল প্রিন্ট/ডাউনলোড করা যাবে না। আগে স্টক যোগ করুন।' : 'Stock is 0 — labels cannot be printed or downloaded without stock. Add stock first.');
      return null;
    }
    let config = generatedConfig;
    if (!config || config.productId !== selectedProduct.id) {
      config = await generateLabelData(
        selectedProduct,
        clampCopies(copiesInput, selectedProduct.currentStock),
        codeType,
        showPrice,
        showSKU,
        showBrand
      );
      if (config) setGeneratedConfig(config);
    }
    if (!config) return null;
    const recordResult = recordGeneratedQRCodes(config.productId, clampCopies(config.copies, selectedProduct.currentStock));
    if (!recordResult.success) {
      alert(
        language === 'bn'
          ? `কোড রেকর্ড করা যায়নি: ${recordResult.message || 'আবার চেষ্টা করুন।'}`
          : `Could not record generated codes: ${recordResult.message || 'Please try again.'}`
      );
      return null;
    }
    return config;
  };

  // Robust Print Handler: works in iframes, standalone tabs, and popup windows
  const triggerPrintJob = async (layout: PrintLayoutType = 'a4') => {
    setActivePrintLayout(layout);
    const config = await resolveConfigForOutput();
    if (!config) {
      alert(language === 'bn' ? 'দয়া করে প্রোডাক্ট সিলেক্ট করে কোড জেনারেট করুন।' : 'Please select a product and generate code first.');
      return;
    }

    const html = getPrintableHTML(config, layout);

    try {
      // 1. Dedicated print iframe for 100% reliable printing without parent interference
      let printFrame = document.getElementById('barcode-print-helper-frame') as HTMLIFrameElement | null;
      if (!printFrame) {
        printFrame = document.createElement('iframe');
        printFrame.id = 'barcode-print-helper-frame';
        printFrame.style.position = 'fixed';
        printFrame.style.right = '0';
        printFrame.style.bottom = '0';
        printFrame.style.width = '0';
        printFrame.style.height = '0';
        printFrame.style.border = '0';
        printFrame.style.visibility = 'hidden';
        document.body.appendChild(printFrame);
      }

      const frameDoc = printFrame.contentDocument || printFrame.contentWindow?.document;
      if (frameDoc) {
        frameDoc.open();
        frameDoc.write(html);
        frameDoc.close();

        setTimeout(() => {
          try {
            printFrame?.contentWindow?.focus();
            printFrame?.contentWindow?.print();
          } catch (e) {
            console.warn('Iframe print error, falling back to window.print:', e);
            window.print();
          }
        }, 200);
        return;
      }
    } catch (err) {
      console.warn('Direct iframe print attempt caught error, falling back to window.print:', err);
    }

    // Direct browser print fallback with custom print-standalone-container
    setTimeout(() => {
      window.print();
    }, 150);
  };

  // Download PDF file for sticker paper & thermal printers
  const handleDownloadPDF = async (layout: PrintLayoutType = activePrintLayout) => {
    if (isDownloadingPdf) return;
    const config = await resolveConfigForOutput();
    if (!config) {
      alert(language === 'bn' ? 'লেবেলের পিডিএফ ডাউনলোড করতে অনুগ্রহ করে একটি প্রোডাক্ট বেছে নিন।' : 'Please select a product to download label PDF.');
      return;
    }

    setIsDownloadingPdf(true);

    try {
      if (layout === 'a4') {
        // Standard A4: 210mm x 297mm (3 columns x 8 rows = 24 stickers per sheet)
        const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
        const pageWidth = 210;
        const pageHeight = 297;
        const marginX = 8;
        const marginY = 10;
        const cols = 3;
        const rows = 8;
        const cellWidth = (pageWidth - marginX * 2 - (cols - 1) * 3) / cols; // ~62mm
        const cellHeight = (pageHeight - marginY * 2 - (rows - 1) * 2.5) / rows; // ~32mm

        let currentCopy = 0;
        const totalCopies = clampCopies(config.copies, selectedStock);

        while (currentCopy < totalCopies) {
          if (currentCopy > 0) {
            pdf.addPage();
          }

          for (let r = 0; r < rows; r++) {
            for (let c = 0; c < cols; c++) {
              if (currentCopy >= totalCopies) break;

              const x = marginX + c * (cellWidth + 3);
              const y = marginY + r * (cellHeight + 2.5);

              // Border outline
              pdf.setDrawColor(180, 180, 180);
              pdf.setLineWidth(0.2);
              pdf.roundedRect(x, y, cellWidth, cellHeight, 1.5, 1.5);

              let cursorY = y + 3.5;

              // Store Name
              if (config.showBrand) {
                pdf.setFont('helvetica', 'bold');
                pdf.setFontSize(7.5);
                pdf.setTextColor(40, 40, 40);
                pdf.text(config.brandName.toUpperCase().slice(0, 26), x + cellWidth / 2, cursorY, {
                  align: 'center',
                });
                cursorY += 3.2;
              }

              // Product Name
              pdf.setFont('helvetica', 'bold');
              pdf.setFontSize(8.5);
              pdf.setTextColor(15, 15, 15);
              const cleanName = config.productName.slice(0, 28);
              pdf.text(cleanName, x + cellWidth / 2, cursorY, { align: 'center' });
              cursorY += 1.5;

              // Images
              if (config.codeType === 'barcode' && config.barcodeDataUrl) {
                const imgW = Math.min(cellWidth - 4, 52);
                const imgH = 14;
                pdf.addImage(
                  config.barcodeDataUrl,
                  'PNG',
                  x + (cellWidth - imgW) / 2,
                  cursorY,
                  imgW,
                  imgH
                );
                cursorY += imgH + 1.5;
              } else if (config.codeType === 'qrcode' && config.qrDataUrl) {
                const qrSize = 15;
                pdf.addImage(
                  config.qrDataUrl,
                  'PNG',
                  x + (cellWidth - qrSize) / 2,
                  cursorY,
                  qrSize,
                  qrSize
                );
                cursorY += qrSize + 1.5;
              } else if (config.codeType === 'both') {
                if (config.barcodeDataUrl && !config.qrDataUrl) {
                  const imgW = Math.min(cellWidth - 4, 52);
                  pdf.addImage(config.barcodeDataUrl, 'PNG', x + (cellWidth - imgW) / 2, cursorY, imgW, 14);
                  cursorY += 15.5;
                } else if (config.qrDataUrl && !config.barcodeDataUrl) {
                  pdf.addImage(config.qrDataUrl, 'PNG', x + (cellWidth - 15) / 2, cursorY, 15, 15);
                  cursorY += 16.5;
                } else if (config.barcodeDataUrl && config.qrDataUrl) {
                  const qrSize = 13;
                  const barW = cellWidth - qrSize - 6;
                  const barH = 12;
                  pdf.addImage(config.qrDataUrl, 'PNG', x + 2, cursorY, qrSize, qrSize);
                  pdf.addImage(
                    config.barcodeDataUrl,
                    'PNG',
                    x + qrSize + 3,
                    cursorY + 0.5,
                    barW,
                    barH
                  );
                  cursorY += qrSize + 1.5;
                }
              }

              // Footer row
              cursorY = y + cellHeight - 2.5;
              if (config.showSKU) {
                pdf.setFont('courier', 'bold');
                pdf.setFontSize(7.5);
                pdf.setTextColor(60, 60, 60);
                pdf.text(`#${config.sku.slice(0, 14)}`, x + 3, cursorY);
              }

              if (config.showPrice) {
                pdf.setFont('helvetica', 'bold');
                pdf.setFontSize(9);
                pdf.setTextColor(230, 80, 0);
                pdf.text(
                  `${formatCurrency(config.sellingPrice)}`,
                  x + cellWidth - 3,
                  cursorY,
                  { align: 'right' }
                );
              }

              currentCopy++;
            }
          }
        }

        pdf.save(`Labels_${(config.sku || 'A4').replace(/[^a-zA-Z0-9_-]/g, '_')}_Sheet.pdf`);
      } else {
        // Thermal Roll Label
        let widthMm = 50;
        let heightMm = 30;

        if (layout === 'thermal-40x30') {
          widthMm = 40;
          heightMm = 30;
        } else if (layout === 'thermal-30x20') {
          widthMm = 30;
          heightMm = 20;
        } else if (layout === 'thermal-15x30') {
          widthMm = 30;
          heightMm = 15;
        }

        const pdf = new jsPDF({
          orientation: widthMm >= heightMm ? 'landscape' : 'portrait',
          unit: 'mm',
          format: [heightMm, widthMm],
        });

        for (let i = 0; i < clampCopies(config.copies, selectedStock); i++) {
          if (i > 0) {
            pdf.addPage([heightMm, widthMm], widthMm >= heightMm ? 'landscape' : 'portrait');
          }

          let cursorY = 3;

          // Store Name
          if (config.showBrand && heightMm >= 20) {
            pdf.setFont('helvetica', 'bold');
            pdf.setFontSize(heightMm <= 20 ? 6 : 7.5);
            pdf.text(config.brandName.toUpperCase().slice(0, 22), widthMm / 2, cursorY, {
              align: 'center',
            });
            cursorY += heightMm <= 20 ? 2.5 : 3.2;
          }

          // Product Name
          pdf.setFont('helvetica', 'bold');
          pdf.setFontSize(heightMm <= 20 ? 7 : 8.5);
          pdf.text(config.productName.slice(0, 24), widthMm / 2, cursorY, { align: 'center' });
          cursorY += heightMm <= 20 ? 1.5 : 2;

          // Barcode and/or QR
          if (config.codeType === 'both' && config.barcodeDataUrl && config.qrDataUrl) {
            const qrSize = heightMm <= 20 ? 9 : 13;
            const barW = widthMm - qrSize - 5;
            const barH = heightMm <= 20 ? 8 : 12;
            pdf.addImage(config.qrDataUrl, 'PNG', 2, cursorY, qrSize, qrSize);
            pdf.addImage(config.barcodeDataUrl, 'PNG', qrSize + 3, cursorY, barW, barH);
            cursorY += Math.max(qrSize, barH) + 1;
          } else if (
            (config.codeType === 'barcode' || config.codeType === 'both') &&
            config.barcodeDataUrl
          ) {
            const barW = widthMm - 4;
            const barH = heightMm <= 20 ? 8 : 13;
            pdf.addImage(
              config.barcodeDataUrl,
              'PNG',
              (widthMm - barW) / 2,
              cursorY,
              barW,
              barH
            );
            cursorY += barH + 1;
          } else if (config.qrDataUrl) {
            const qrSize = heightMm <= 20 ? 11 : 16;
            pdf.addImage(
              config.qrDataUrl,
              'PNG',
              (widthMm - qrSize) / 2,
              cursorY,
              qrSize,
              qrSize
            );
            cursorY += qrSize + 1;
          }

          // Footer
          const footerY = heightMm - 1.8;
          if (config.showSKU) {
            pdf.setFont('courier', 'bold');
            pdf.setFontSize(heightMm <= 20 ? 6 : 7);
            pdf.text(`#${config.sku.slice(0, 12)}`, 2, footerY);
          }

          if (config.showPrice) {
            pdf.setFont('helvetica', 'bold');
            pdf.setFontSize(heightMm <= 20 ? 7.5 : 9);
            pdf.text(`${formatCurrency(config.sellingPrice)}`, widthMm - 2, footerY, {
              align: 'right',
            });
          }
        }

        pdf.save(`Thermal_Labels_${widthMm}x${heightMm}mm_${config.sku.replace(/[^a-zA-Z0-9_-]/g, '_')}.pdf`);
      }
    } catch (err) {
      console.error('Error generating PDF labels:', err);
      alert(language === 'bn' ? 'পিডিএফ তৈরি করা যায়নি। অনুগ্রহ করে এর বদলে ব্রাউজার থেকে ছাপুন।' : 'Failed to generate PDF. Please use browser print instead.');
    } finally {
      setIsDownloadingPdf(false);
    }
  };

  const copyImageToClipboard = async (dataUrl: string, label: string) => {
    try {
      const res = await fetch(dataUrl);
      const blob = await res.blob();
      await navigator.clipboard.write([
        new ClipboardItem({
          [blob.type]: blob,
        }),
      ]);
      setCopiedNotification(language === 'bn' ? `${label} ক্লিপবোর্ডে কপি হয়েছে!` : `${label} copied to clipboard!`);
      setTimeout(() => setCopiedNotification(null), 2500);
    } catch (err) {
      console.warn('Clipboard write error:', err);
      setCopiedNotification(language === 'bn' ? 'কপি করতে ছবিতে ডান ক্লিক করুন।' : 'Right click the image to copy.');
      setTimeout(() => setCopiedNotification(null), 2500);
    }
  };

  return (
    <div className="space-y-6 pb-20">
      {/* Dynamic Global Print Styles for fallback window.print() */}
      <style>{`
        @media print {
          @page {
            ${
              activePrintLayout === 'a4'
                ? 'size: A4 portrait; margin: 6mm;'
                : activePrintLayout === 'thermal-50x30'
                ? 'size: 50mm 30mm; margin: 0;'
                : activePrintLayout === 'thermal-40x30'
                ? 'size: 40mm 30mm; margin: 0;'
                : activePrintLayout === 'thermal-30x20'
                ? 'size: 30mm 20mm; margin: 0;'
                : 'size: 30mm 15mm; margin: 0;'
            }
          }

          html, body {
            margin: 0 !important;
            padding: 0 !important;
            background: #ffffff !important;
            color: #000000 !important;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }

          body * {
            visibility: hidden !important;
          }

          #print-standalone-container, #print-standalone-container * {
            visibility: visible !important;
          }

          #print-standalone-container {
            position: absolute !important;
            left: 0 !important;
            top: 0 !important;
            width: 100% !important;
            margin: 0 !important;
            padding: 0 !important;
            background: #ffffff !important;
            color: #000000 !important;
            display: block !important;
          }

          .no-print, .no-print * {
            display: none !important;
          }

          .print-layout-a4 {
            display: grid !important;
            grid-template-columns: repeat(3, 1fr) !important;
            gap: 3.5mm !important;
            padding: 4mm !important;
            width: 100% !important;
          }

          .print-layout-a4 .label-sticker-card {
            border: 1px dashed #888888 !important;
            padding: 2.5mm !important;
            border-radius: 4px !important;
            text-align: center !important;
            background: #ffffff !important;
            color: #000000 !important;
            page-break-inside: avoid !important;
            break-inside: avoid !important;
            min-height: 29mm !important;
            display: flex !important;
            flex-direction: column !important;
            justify-content: space-between !important;
            box-sizing: border-box !important;
          }

          .print-layout-thermal {
            display: block !important;
            width: 100% !important;
            margin: 0 !important;
            padding: 0 !important;
          }

          .print-layout-thermal .label-sticker-card {
            border: none !important;
            border-radius: 0 !important;
            padding: 1.5mm !important;
            text-align: center !important;
            background: #ffffff !important;
            color: #000000 !important;
            page-break-inside: avoid !important;
            break-inside: avoid !important;
            page-break-after: always !important;
            break-after: page !important;
            box-sizing: border-box !important;
            display: flex !important;
            flex-direction: column !important;
            justify-content: space-between !important;
            align-items: center !important;
            overflow: hidden !important;
          }

          .print-layout-thermal.thermal-50x30 .label-sticker-card {
            width: 50mm !important;
            height: 30mm !important;
          }

          .print-layout-thermal.thermal-40x30 .label-sticker-card {
            width: 40mm !important;
            height: 30mm !important;
          }

          .print-layout-thermal.thermal-30x20 .label-sticker-card {
            width: 30mm !important;
            height: 20mm !important;
          }

          .print-layout-thermal.thermal-15x30 .label-sticker-card {
            width: 30mm !important;
            height: 15mm !important;
          }
        }
      `}</style>

      {/* Floating Notification */}
      {copiedNotification && (
        <div className="fixed bottom-6 right-6 z-50 bg-slate-900 text-white px-4 py-2.5 rounded-2xl shadow-xl border border-slate-700 text-xs font-bold flex items-center gap-2 animate-in fade-in slide-in-from-bottom-2">
          <CheckCheck className="w-4 h-4 text-emerald-400" />
          <span>{copiedNotification}</span>
        </div>
      )}

      {/* Header Banner */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-3xl p-5 sm:p-6 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-4 no-print">
        <div>
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-[#ff5c01]/10 text-[#ff5c01] rounded-2xl shadow-xs">
              <QrCode className="w-6 h-6" />
            </div>
            <div>
              <h1 className="text-xl font-black text-slate-900 dark:text-slate-100 tracking-tight">
                {language === 'bn' ? 'বারকোড ও QR কোড তৈরি ও ছাপা' : 'Barcode & QR Code Generator & Printer'}
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {language === 'bn'
                  ? 'প্রোডাক্ট সিলেক্ট করুন, কোডের টাইপ পছন্দ করুন এবং A4 স্টিকার শিট অথবা থার্মাল রোল (15-30mm / 50×30mm) প্রিন্ট করুন।'
                  : 'Select a product, configure code type (Barcode, product QR code, or both), and print instantly.'}
              </p>
            </div>
          </div>
        </div>

        {/* Top Print Actions: size selector + print */}
        <div className="flex items-center gap-2.5 flex-wrap min-w-0">
          <PrintSizeSegmented
            value={activePrintLayout}
            onSelect={setActivePrintLayout}
            onPrint={triggerPrintJob}
            copies={copiesInput}
            language={language}
          />
          <button
            type="button"
            onClick={() => setShowPrintModal(true)}
            className="flex items-center justify-center gap-1.5 px-3.5 py-2.5 text-xs font-bold text-slate-700 dark:text-slate-200 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 border border-slate-200/80 dark:border-slate-700/70 rounded-xl transition-all cursor-pointer"
          >
            <Settings2 className="w-4 h-4 text-slate-500" />
            <span>{language === 'bn' ? 'পূর্বরূপ ও পিডিএফ' : 'Preview & PDF'}</span>
          </button>
        </div>
      </div>

      {/* Main Configuration Card */}
      <div className="p-6 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-xs space-y-6 no-print">
        <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
          <h2 className="text-sm font-extrabold text-slate-800 dark:text-slate-200 flex items-center gap-2">
            <Sliders className="w-4 h-4 text-[#ff5c01]" />
            <span>
              {language === 'bn' ? 'লেবেল তৈরির সেটিংস' : 'Step 1: Configure & Generate Labels'}
            </span>
          </h2>
          <div className="flex items-center gap-2">
            <span className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/50 px-2.5 py-1 rounded-full border border-emerald-200 dark:border-emerald-800">
              ✓ {usedCodesCount} / {totalProductsCount} {language === 'bn' ? 'টি প্রোডাক্ট প্রস্তুত' : 'Products Ready'}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* 1. Product Selector */}
          <div className="lg:col-span-4 space-y-3 min-w-0">
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
              1. {language === 'bn' ? 'প্রোডাক্ট সিলেক্ট করুন' : 'Select Product'}
            </label>

            <div ref={productDropdownRef} className="relative space-y-3">
            <div className="relative">
              <Search className="absolute left-3 top-2.5 w-3.5 h-3.5 text-slate-400" />
              <input
                type="text"
                placeholder={language === 'bn' ? 'প্রোডাক্ট খুঁজুন...' : 'Search product or SKU...'}
                value={searchFilter}
                onChange={(e) => {
                  setSearchFilter(e.target.value);
                  setIsProductDropdownOpen(true);
                }}
                onFocus={() => setIsProductDropdownOpen(true)}
                className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-800 dark:text-slate-100 font-medium focus:outline-none focus:border-[#ff5c01]"
              />
            </div>

            <div className="relative">
              <button
                type="button"
                aria-haspopup="listbox"
                aria-expanded={isProductDropdownOpen}
                disabled={products.length === 0}
                onClick={() => setIsProductDropdownOpen((open) => !open)}
                className="w-full flex items-center gap-2.5 px-2.5 py-2 text-left bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl focus:outline-none focus:border-[#ff5c01] cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {selectedProduct ? (
                  <>
                    <ProductThumb
                      key={selectedProduct.id}
                      name={selectedProduct.name}
                      imageUrl={selectedProduct.imageUrl}
                      className="w-9 h-9"
                      textClassName="text-[11px]"
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-xs font-bold text-slate-800 dark:text-slate-100">
                        {selectedProduct.name}
                      </span>
                      <span className="block truncate text-[11px] font-medium text-slate-500 dark:text-slate-400">
                        SKU: {selectedProduct.sku || selectedProduct.id.slice(0, 6)} · {formatCurrency(selectedProduct.sellingPrice)}
                        {isCodeGenerated(selectedProduct.id) ? (language === 'bn' ? ' · ✓ [তৈরি করা হয়েছে]' : ' · ✓ [Generated]') : ''}
                      </span>
                    </span>
                  </>
                ) : (
                  <span className="flex-1 text-xs font-bold text-slate-500">
                    {language === 'bn' ? 'কোনো প্রোডাক্ট নেই' : 'No products'}
                  </span>
                )}
                <ChevronDown
                  className={`w-4 h-4 shrink-0 text-slate-400 transition-transform ${isProductDropdownOpen ? 'rotate-180' : ''}`}
                />
              </button>

              {isProductDropdownOpen && (
                <div
                  role="listbox"
                  aria-label={language === 'bn' ? 'প্রোডাক্ট সিলেক্ট করুন' : 'Select Product'}
                  className="absolute left-0 right-0 top-full z-30 mt-1.5 max-h-72 overflow-y-auto rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-xl p-1.5 space-y-0.5"
                >
                  {filteredProducts.length === 0 ? (
                    <p className="px-3 py-4 text-center text-xs font-medium text-slate-500 dark:text-slate-400">
                      {language === 'bn' ? 'কোনো প্রোডাক্ট পাওয়া যায়নি' : 'No products found'}
                    </p>
                  ) : (
                    filteredProducts.map((prod) => {
                      const isSelected = prod.id === selectedProductId;
                      const hasCode = isCodeGenerated(prod.id);
                      return (
                        <button
                          key={prod.id}
                          type="button"
                          role="option"
                          aria-selected={isSelected}
                          onClick={() => {
                            setSelectedProductId(prod.id);
                            // Reset generated state so user clicks generate explicitly
                            setGeneratedConfig(null);
                            setIsProductDropdownOpen(false);
                          }}
                          className={`w-full flex items-center gap-2.5 px-2 py-1.5 rounded-xl text-left cursor-pointer transition-colors ${
                            isSelected
                              ? 'bg-[#ff5c01]/10 dark:bg-[#ff5c01]/15'
                              : 'hover:bg-slate-100 dark:hover:bg-slate-800'
                          }`}
                        >
                          <ProductThumb
                            name={prod.name}
                            imageUrl={prod.imageUrl}
                            className="w-9 h-9"
                            textClassName="text-[11px]"
                          />
                          <span className="min-w-0 flex-1">
                            <span className={`block truncate text-xs ${isSelected ? 'font-black text-[#ff5c01] dark:text-orange-300' : 'font-bold text-slate-800 dark:text-slate-100'}`}>
                              {prod.name}
                            </span>
                            <span className="block truncate text-[11px] font-medium text-slate-500 dark:text-slate-400">
                              SKU: {prod.sku || prod.id.slice(0, 6)} · {formatCurrency(prod.sellingPrice)}
                              {hasCode ? (language === 'bn' ? ' · ✓ [তৈরি করা হয়েছে]' : ' · ✓ [Generated]') : ''}
                            </span>
                          </span>
                          {isSelected && <Check className="w-4 h-4 shrink-0 text-[#ff5c01]" />}
                        </button>
                      );
                    })
                  )}
                </div>
              )}
            </div>
            </div>

            {selectedProduct && (
              <div className="p-3 bg-slate-50 dark:bg-slate-800/60 rounded-2xl border border-slate-200/70 dark:border-slate-700/70 text-xs space-y-2">
                <div className="flex items-center gap-3">
                  <ProductThumb
                    key={selectedProduct.id}
                    name={selectedProduct.name}
                    imageUrl={selectedProduct.imageUrl}
                    className="w-14 h-14 rounded-2xl"
                    textClassName="text-base"
                  />
                  <div className="min-w-0 flex-1">
                    <strong className="block truncate text-sm text-slate-800 dark:text-slate-100 font-black">
                      {selectedProduct.name}
                    </strong>
                    <span className="block truncate text-[11px] text-slate-500 dark:text-slate-400">
                      {language === 'bn' ? 'SKU:' : 'SKU / Barcode:'}{' '}
                      <span className="font-mono font-bold text-slate-700 dark:text-slate-300">
                        {selectedProduct.sku || selectedProduct.barcode || selectedProduct.id.slice(0, 8)}
                      </span>
                    </span>
                  </div>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-slate-500">{language === 'bn' ? 'দাম:' : 'Price:'}</span>
                  <strong className="text-[#ff5c01] font-black">
                    {formatCurrency(selectedProduct.sellingPrice)}
                  </strong>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-slate-500">{language === 'bn' ? 'বর্তমান স্টক:' : 'Current Stock:'}</span>
                  <strong className={selectedStock > 0 ? 'text-emerald-600 dark:text-emerald-400 font-black' : 'text-rose-600 dark:text-rose-400 font-black'}>
                    {selectedStock} {language === 'bn' ? 'টি' : 'pcs'}
                  </strong>
                </div>
                <div className="flex justify-between items-center pt-1 border-t border-slate-200/50 dark:border-slate-700/50 text-[11px]">
                  <span className="text-slate-500">{language === 'bn' ? 'দোকানের নাম (লেবেলে ছাপা হবে):' : 'Brand Name (printed on label):'}</span>
                  <span className="font-bold text-[#ff5c01] truncate max-w-[160px]">
                    {brandName}
                  </span>
                </div>
              </div>
            )}
          </div>

          {/* 2. Choose What Code To Generate */}
          <div className="lg:col-span-4 space-y-3 min-w-0">
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
              2. {language === 'bn' ? 'কোডের টাইপ সিলেক্ট করুন' : 'Select Code to Generate'}
            </label>

            <div className="grid grid-cols-3 gap-1.5 bg-slate-100 dark:bg-slate-800/80 p-1.5 rounded-2xl">
              <button
                type="button"
                onClick={() => {
                  setCodeType('barcode');
                  setGeneratedConfig(null);
                }}
                className={`py-2.5 text-xs font-black rounded-xl transition-all cursor-pointer flex flex-col items-center gap-1 ${
                  codeType === 'barcode'
                    ? 'bg-[#ff5c01] text-white shadow-sm'
                    : 'text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                }`}
              >
                <Barcode className="w-4 h-4" />
                <span>{language === 'bn' ? 'শুধু বারকোড' : 'Barcode Only'}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setCodeType('qrcode');
                  setGeneratedConfig(null);
                }}
                className={`py-2.5 text-xs font-black rounded-xl transition-all cursor-pointer flex flex-col items-center gap-1 ${
                  codeType === 'qrcode'
                    ? 'bg-[#ff5c01] text-white shadow-sm'
                    : 'text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                }`}
              >
                <QrCode className="w-4 h-4" />
                <span>{language === 'bn' ? 'শুধু QR কোড' : 'QR Code Only'}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setCodeType('both');
                  setGeneratedConfig(null);
                }}
                className={`py-2.5 text-xs font-black rounded-xl transition-all cursor-pointer flex flex-col items-center gap-1 ${
                  codeType === 'both'
                    ? 'bg-[#ff5c01] text-white shadow-sm'
                    : 'text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                }`}
              >
                <Layers className="w-4 h-4" />
                <span>{language === 'bn' ? 'দুটি কোডই' : 'Both Codes'}</span>
              </button>
            </div>

            <div className="p-3 bg-amber-50 dark:bg-amber-950/40 border border-amber-200/80 dark:border-amber-800 rounded-xl text-[11px] text-amber-800 dark:text-amber-300 flex items-start gap-2">
              <Info className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <span>
                {language === 'bn'
                  ? 'QR কোডে এই প্রোডাক্টের পরিচয় (ID, SKU ও বারকোড) এনকোড হবে, যাতে স্ক্যান করলেই POS-এ প্রোডাক্টটি পাওয়া যায়। ব্র্যান্ড নেম শুধু লেবেলে ছাপা হবে।'
                  : 'The QR code encodes this product identity (ID, SKU and barcode) so scanning it finds the product in POS. The brand name is printed on the label only.'}
              </span>
            </div>

            <div className="flex items-center gap-4 pt-1 flex-wrap">
              <label className="flex items-center gap-1.5 text-xs font-bold text-slate-600 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={showPrice}
                  onChange={(e) => {
                    setShowPrice(e.target.checked);
                    setGeneratedConfig(null);
                  }}
                  className="rounded text-[#ff5c01] focus:ring-[#ff5c01]"
                />
                <span>{language === 'bn' ? 'দাম' : 'Price'}</span>
              </label>

              <label className="flex items-center gap-1.5 text-xs font-bold text-slate-600 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={showSKU}
                  onChange={(e) => {
                    setShowSKU(e.target.checked);
                    setGeneratedConfig(null);
                  }}
                  className="rounded text-[#ff5c01] focus:ring-[#ff5c01]"
                />
                <span>SKU</span>
              </label>

              <label className="flex items-center gap-1.5 text-xs font-bold text-slate-600 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={showBrand}
                  onChange={(e) => {
                    setShowBrand(e.target.checked);
                    setGeneratedConfig(null);
                  }}
                  className="rounded text-[#ff5c01] focus:ring-[#ff5c01]"
                />
                <span>{language === 'bn' ? 'দোকানের নাম' : 'Store Name'}</span>
              </label>
            </div>
          </div>

          {/* 3. Number of Copies */}
          <div className="lg:col-span-4 space-y-3 min-w-0">
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
              3. {language === 'bn' ? 'স্টিকার সংখ্যা (কপি)' : 'Number of Label Copies'}
            </label>

            <div className="relative">
              <input
                type="number"
                inputMode="numeric"
                min={selectedStock > 0 ? '1' : '0'}
                max={maxCopies}
                disabled={selectedStock <= 0}
                value={copiesInput}
                onChange={(e) => {
                  setCopiesInput(clampCopies(e.target.value, selectedStock));
                  setGeneratedConfig(null);
                }}
                className="w-full pl-4 pr-20 py-2.5 text-sm font-black bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#ff5c01] disabled:opacity-50 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
              />
              <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-700/60 text-[11px] font-bold text-slate-500 dark:text-slate-300">
                {language === 'bn' ? 'কপি' : 'Labels'}
              </span>
            </div>

            <div className="grid grid-cols-4 gap-1.5 w-full min-w-0">
              {[6, 12, 24, 48].map((num) => (
                <button
                  key={num}
                  type="button"
                  disabled={selectedStock <= 0 || num > selectedStock}
                  onClick={() => {
                    setCopiesInput(clampCopies(num, selectedStock));
                    setGeneratedConfig(null);
                  }}
                  className={`min-w-0 px-1 py-1.5 text-[11px] sm:text-xs whitespace-nowrap font-black rounded-xl border transition-all cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                    copiesInput === num
                      ? 'bg-[#ff5c01] text-white border-[#ff5c01] shadow-xs'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-200 dark:hover:bg-slate-700'
                  }`}
                >
                  {num} {num === 24 ? (language === 'bn' ? '(১ শিট)' : '(1 Sheet)') : ''}
                </button>
              ))}
            </div>

            <p className="text-[11px] text-slate-400">
              {language === 'bn'
                ? '💡 ১টি A4 পেজে সাধারণত ২৪টি স্টিকার ধরে (৩×৮ গ্রিড)।'
                : '💡 Standard A4 sheet fits 24 labels (3×8 grid).'}
            </p>
            <p className={`text-[11px] font-bold ${selectedStock > 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
              {selectedStock > 0
                ? language === 'bn'
                  ? `স্টক ${selectedStock}টি — ম্যাক্সিমাম ${maxCopies}টি লেবেল তৈরি করা যাবে, স্টকের বেশি নয়।`
                  : `Stock ${selectedStock} pcs — maximum ${maxCopies} labels, never more than stock.`
                : language === 'bn'
                  ? 'স্টক ০ — স্টক না থাকলে লেবেল তৈরি/প্রিন্ট করা যাবে না। আগে স্টক যোগ করুন।'
                  : 'Stock is 0 — labels cannot be generated or printed without stock. Add stock first.'}
            </p>
          </div>
        </div>

        {/* Prominent Action Bar with Clear Generate Button */}
        <div className="pt-4 border-t border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row items-center justify-between gap-3">
          {/* Explicit Generate Button */}
          <button
            type="button"
            onClick={handleExplicitGenerate}
            disabled={isGenerating || !selectedProduct || selectedStock <= 0}
            className="w-full sm:w-auto px-8 py-3.5 font-black text-sm rounded-2xl transition-all flex items-center justify-center gap-2.5 cursor-pointer bg-gradient-to-r from-[#ff5c01] to-[#e05100] hover:from-[#e05100] hover:to-[#c44300] text-white shadow-xl shadow-[#ff5c01]/25 hover:scale-[1.02] disabled:opacity-50"
          >
            {isGenerating ? (
              <RefreshCw className="w-5 h-5 animate-spin text-white" />
            ) : (
              <Barcode className="w-5 h-5" />
            )}
            <span>
              {isGenerating
                ? language === 'bn'
                  ? 'তৈরি হচ্ছে...'
                  : 'Generating Code...'
                : generatedConfig
                ? language === 'bn'
                  ? 'পুনরায় কোড তৈরি করুন'
                  : 'Regenerate Code & Update Labels'
                : language === 'bn'
                ? 'কোড ও লেবেল তৈরি করুন'
                : 'Generate Barcode / QR Code'}
            </span>
          </button>

          {/* Print size selector + print */}
          <PrintSizeSegmented
            value={activePrintLayout}
            onSelect={setActivePrintLayout}
            onPrint={triggerPrintJob}
            copies={copiesInput}
            language={language}
            large
          />
        </div>
      </div>

      {/* Standalone Printable Container — Rendered in DOM for fallback window.print */}
      <div id="print-standalone-container" className="hidden print:block">
        <div
          className={
            activePrintLayout === 'a4'
              ? 'print-layout-a4'
              : `print-layout-thermal ${activePrintLayout}`
          }
        >
          {generatedConfig &&
            Array.from({ length: generatedConfig.copies }).map((_, index) => (
              <div key={index} className="label-sticker-card">
                {generatedConfig.showBrand && (
                  <div
                    style={{
                      fontSize:
                        activePrintLayout === 'thermal-30x20' || activePrintLayout === 'thermal-15x30'
                          ? '7px'
                          : '9px',
                      fontWeight: 800,
                      textTransform: 'uppercase',
                      letterSpacing: '0.4px',
                      marginBottom: '1px',
                      borderBottom: '1px solid #ddd',
                      paddingBottom: '1px',
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                    }}
                  >
                    {brandName}
                  </div>
                )}

                <div
                  style={{
                    fontSize:
                      activePrintLayout === 'thermal-30x20' || activePrintLayout === 'thermal-15x30'
                        ? '8px'
                        : '10px',
                    fontWeight: 700,
                    marginBottom: '1px',
                    lineHeight: 1.1,
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                  }}
                >
                  {generatedConfig.productName}
                </div>

                {/* Barcode Image */}
                {(generatedConfig.codeType === 'barcode' || generatedConfig.codeType === 'both') &&
                  generatedConfig.barcodeDataUrl && (
                    <div style={{ margin: '1px 0', display: 'flex', justifyContent: 'center' }}>
                      <img
                        src={generatedConfig.barcodeDataUrl}
                        alt={language === 'bn' ? 'বারকোড' : 'Barcode'}
                        style={{
                          maxHeight:
                            activePrintLayout === 'thermal-30x20' || activePrintLayout === 'thermal-15x30'
                              ? '20px'
                              : activePrintLayout === 'a4'
                              ? '36px'
                              : '28px',
                          maxWidth: '96%',
                          objectFit: 'contain',
                        }}
                      />
                    </div>
                  )}

                {/* QR Code Image */}
                {(generatedConfig.codeType === 'qrcode' || generatedConfig.codeType === 'both') &&
                  generatedConfig.qrDataUrl && (
                    <div style={{ margin: '1px 0', display: 'flex', justifyContent: 'center' }}>
                      <img
                        src={generatedConfig.qrDataUrl}
                        alt={language === 'bn' ? 'QR কোড' : 'QR Code'}
                        style={{
                          width:
                            activePrintLayout === 'thermal-30x20' || activePrintLayout === 'thermal-15x30'
                              ? '26px'
                              : activePrintLayout === 'a4'
                              ? '40px'
                              : '32px',
                          height:
                            activePrintLayout === 'thermal-30x20' || activePrintLayout === 'thermal-15x30'
                              ? '26px'
                              : activePrintLayout === 'a4'
                              ? '40px'
                              : '32px',
                          objectFit: 'contain',
                        }}
                      />
                    </div>
                  )}

                {/* Footer details */}
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    borderTop: '1px solid #ddd',
                    paddingTop: '1px',
                    marginTop: '1px',
                    fontSize:
                      activePrintLayout === 'thermal-30x20' || activePrintLayout === 'thermal-15x30'
                        ? '7.5px'
                        : '9px',
                  }}
                >
                  {generatedConfig.showSKU && (
                    <span style={{ fontFamily: 'monospace', fontWeight: 700, color: '#333' }}>
                      #{generatedConfig.sku}
                    </span>
                  )}
                  {generatedConfig.showPrice && (
                    <span
                      style={{
                        fontWeight: 900,
                        color: '#000',
                        marginLeft: 'auto',
                      }}
                    >
                      {formatCurrency(generatedConfig.sellingPrice)}
                    </span>
                  )}
                </div>
              </div>
            ))}
        </div>
      </div>

      {/* Screen Preview Grid */}
      {generatedConfig ? (
        <div className="space-y-4 no-print">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-1">
            <div className="flex items-center gap-2">
              <Check className="w-5 h-5 text-emerald-500" />
              <div>
                <h3 className="text-xs font-black text-slate-800 dark:text-slate-200 uppercase tracking-wider">
                  {language === 'bn'
                    ? `সরাসরি পূর্বরূপ: ${generatedConfig.copies}টি স্টিকার প্রস্তুত`
                    : `Live Preview: ${generatedConfig.copies} Labels Ready to Print`}
                </h3>
                <p className="text-[11px] text-slate-400">
                  {generatedConfig.codeType === 'both'
                    ? (language === 'bn' ? 'বারকোড + ব্র্যান্ড QR' : 'Barcode + Brand QR')
                    : generatedConfig.codeType === 'qrcode'
                    ? (language === 'bn' ? 'শুধু ব্র্যান্ড QR' : 'Brand QR Only')
                    : (language === 'bn' ? 'শুধু বারকোড' : 'Barcode Only')}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-[11px] font-bold text-slate-400">
                {language === 'bn' ? 'ছাপার টাইপ:' : 'Print Layout:'}
              </span>
              <PrintSizeSegmented
                value={activePrintLayout}
                onSelect={setActivePrintLayout}
                onPrint={triggerPrintJob}
                copies={copiesInput}
                language={language}
              />
              <button
                type="button"
                onClick={() => setShowPrintModal(true)}
                className="px-3.5 py-2 text-xs font-black rounded-xl bg-slate-200 dark:bg-slate-800 text-slate-800 dark:text-slate-200 hover:bg-slate-300 transition-colors cursor-pointer flex items-center gap-1.5"
              >
                <Eye className="w-3.5 h-3.5" />
                <span>{language === 'bn' ? 'বিস্তারিত পূর্বরূপ ও পিডিএফ' : 'Full Preview & PDF'}</span>
              </button>
            </div>
          </div>

          <div className="p-6 rounded-3xl bg-slate-100 dark:bg-slate-950 border border-slate-200/80 dark:border-slate-800 shadow-inner">
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
              {Array.from({ length: Math.min(generatedConfig.copies, 24) }).map((_, index) => (
                <div
                  key={index}
                  className="p-3.5 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-2xl text-center shadow-xs flex flex-col items-center justify-between space-y-1.5 transition-all hover:border-[#ff5c01] group relative"
                >
                  {generatedConfig.showBrand && (
                    <p className="font-extrabold text-[11px] text-slate-800 dark:text-slate-100 uppercase tracking-tight line-clamp-1 border-b border-slate-100 dark:border-slate-800 pb-1 w-full">
                      {brandName}
                    </p>
                  )}

                  <p className="font-bold text-xs text-slate-900 dark:text-slate-100 line-clamp-1">
                    {generatedConfig.productName}
                  </p>

                  {/* Barcode Image */}
                  {(generatedConfig.codeType === 'barcode' || generatedConfig.codeType === 'both') &&
                    generatedConfig.barcodeDataUrl && (
                      <div className="w-full flex justify-center py-1 overflow-hidden">
                        <img
                          src={generatedConfig.barcodeDataUrl}
                          alt={language === 'bn' ? 'বারকোড' : 'Barcode'}
                          className="max-h-12 object-contain"
                        />
                      </div>
                    )}

                  {/* QR Image */}
                  {(generatedConfig.codeType === 'qrcode' || generatedConfig.codeType === 'both') &&
                    generatedConfig.qrDataUrl && (
                      <div className="w-full flex justify-center py-1">
                        <img
                          src={generatedConfig.qrDataUrl}
                          alt={language === 'bn' ? 'QR কোড' : 'QR Code'}
                          className="w-16 h-16 object-contain"
                        />
                      </div>
                    )}

                  {/* Footer */}
                  <div className="flex items-center justify-between w-full pt-1.5 border-t border-slate-100 dark:border-slate-800 text-[11px]">
                    {generatedConfig.showSKU && (
                      <span className="font-mono text-slate-500 font-bold">
                        #{generatedConfig.sku}
                      </span>
                    )}

                    {generatedConfig.showPrice && (
                      <span className="font-black text-xs text-[#ff5c01] ml-auto">
                        {formatCurrency(generatedConfig.sellingPrice)}
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>

            {generatedConfig.copies > 24 && (
              <div className="text-center pt-4 text-xs font-bold text-slate-500">
                + {generatedConfig.copies - 24}{' '}
                {language === 'bn'
                  ? 'টি আরও স্টিকার ছাপার কাজে যুক্ত হবে'
                  : 'more labels will be included in the print job'}
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="p-10 text-center rounded-3xl bg-slate-50 dark:bg-slate-900/40 border-2 border-dashed border-slate-300 dark:border-slate-800 space-y-4 no-print">
          <div className="w-14 h-14 rounded-2xl bg-[#ff5c01]/10 text-[#ff5c01] flex items-center justify-center mx-auto shadow-xs">
            <Barcode className="w-7 h-7" />
          </div>
          <div className="max-w-md mx-auto space-y-1.5">
            <h3 className="font-black text-sm text-slate-800 dark:text-slate-200">
              {language === 'bn'
                ? 'কোড তৈরি করতে উপরের বাটনে চাপ দিন'
                : 'Ready to Generate & Print Labels'}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {language === 'bn'
                ? 'প্রোডাক্ট এবং অপশন ঠিক করে "কোড ও লেবেল তৈরি করুন" বাটনে চাপ দিলে এখানে সরাসরি ছাপার শিট তৈরি হবে।'
                : 'Select your product, code preferences, and click "Generate Barcode / QR Code" to prepare the printable sheets.'}
            </p>
          </div>
          <button
            type="button"
            onClick={handleExplicitGenerate}
            className="px-6 py-2.5 rounded-xl bg-[#ff5c01] hover:bg-[#e05100] text-white text-xs font-black shadow-md shadow-[#ff5c01]/20 cursor-pointer inline-flex items-center gap-2"
          >
            <Barcode className="w-4 h-4" />
            <span>
              {language === 'bn'
                ? 'এখনই কোড তৈরি করুন'
                : 'Generate Code Now'}
            </span>
          </button>
        </div>
      )}

      {/* Advanced Print Preview & PDF Modal */}
      {showPrintModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-xs p-3 sm:p-4 overflow-y-auto no-print">
          <div className="relative w-full max-w-4xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl shadow-2xl overflow-hidden my-auto animate-in fade-in zoom-in-95 max-h-[92vh] flex flex-col">
            {/* Modal Header */}
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-850">
              <div className="flex items-center gap-3">
                <div className="p-2 bg-[#ff5c01]/10 text-[#ff5c01] rounded-xl">
                  <Printer className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-black text-slate-900 dark:text-slate-100 text-base">
                    {language === 'bn' ? 'লেবেল ছাপা ও পিডিএফ কেন্দ্র' : 'Label Print & PDF Studio'}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {selectedProduct?.name} — SKU: {selectedProduct?.sku || selectedProduct?.id.slice(0, 8)} ({copiesInput} {language === 'bn' ? 'কপি' : 'copies'})
                  </p>
                </div>
              </div>
              <button
                aria-label={language === 'bn' ? 'বন্ধ করুন' : 'Close'}
                type="button"
                onClick={() => setShowPrintModal(false)}
                className="p-2 rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-6 overflow-y-auto space-y-6 flex-1">
              {/* Paper Format Selector */}
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-2">
                  {language === 'bn' ? 'প্রিন্টার ও কাগজের মাপ বেছে নিন:' : 'Select Printer Paper Size:'}
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3" role="group" aria-label={language === 'bn' ? 'প্রিন্টার ও পেপার সাইজ' : 'Printer paper size'}>
                  {(
                    [
                      { layout: 'a4', icon: FileText, title: language === 'bn' ? 'A4 স্টিকার শিট' : 'A4 Sticker Sheet', sub: language === 'bn' ? '৩×৮ গ্রিড (প্রতি শিটে ২৪টি)' : '3×8 Grid (24 per sheet)' },
                      { layout: 'thermal-50x30', icon: Tag, title: language === 'bn' ? 'থার্মাল (50×30mm)' : 'Thermal (50×30 mm)', sub: language === 'bn' ? 'সাধারণ খুচরা রোল' : 'Standard Retail Roll' },
                      { layout: 'thermal-40x30', icon: Tag, title: language === 'bn' ? 'থার্মাল (40×30mm)' : 'Thermal (40×30 mm)', sub: language === 'bn' ? 'ছোট খুচরা রোল' : 'Compact Retail Roll' },
                      { layout: 'thermal-30x20', icon: Tag, title: language === 'bn' ? 'ছোট (15–30mm)' : 'Mini (15–30 mm)', sub: language === 'bn' ? 'গয়না / ছোট রোল' : 'Jewelry / Mini Roll' },
                      { layout: 'thermal-15x30', icon: Tag, title: language === 'bn' ? 'থার্মাল (15×30mm)' : 'Thermal (15×30 mm)', sub: language === 'bn' ? 'সরু রোল / ছোট লেবেল' : 'Narrow Roll / Small Labels' },
                    ] as { layout: PrintLayoutType; icon: React.FC<{ className?: string }>; title: string; sub: string }[]
                  ).map(({ layout, icon: Icon, title, sub }) => {
                    const selected = activePrintLayout === layout;
                    return (
                      <button
                        key={layout}
                        type="button"
                        aria-pressed={selected}
                        onClick={() => setActivePrintLayout(layout)}
                        className={`p-3.5 rounded-2xl border text-left transition-all cursor-pointer ${
                          selected
                            ? 'bg-[#ff5c01]/10 dark:bg-[#ff5c01]/15 border-[#ff5c01]/50 text-slate-900 dark:text-slate-100 shadow-xs'
                            : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700/60'
                        }`}
                      >
                        <div className="flex items-center justify-between mb-1">
                          <Icon className={`w-4 h-4 ${selected ? 'text-[#ff5c01]' : 'text-slate-400'}`} />
                          {selected && <Check className="w-4 h-4 text-[#ff5c01]" />}
                        </div>
                        <strong className="text-xs font-black block">{title}</strong>
                        <span className="text-[11px] text-slate-500 dark:text-slate-400 block mt-0.5">
                          {sub}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {(activePrintLayout === 'thermal-30x20' || activePrintLayout === 'thermal-15x30') && codeType === 'both' && (
                <p className="text-xs font-semibold text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 rounded-xl px-3 py-2">
                  {language === 'bn'
                    ? 'অ্যালার্ট: 30mm ছোট লেবেলে বারকোড ও QR কোড দুটো একসাথে 203dpi প্রিন্টারে নির্ভরযোগ্যভাবে স্ক্যান নাও হতে পারে (পরীক্ষায় ব্যর্থ হয়েছে)। এই মাপে শুধু বারকোড অথবা শুধু QR কোড ব্যবহার করুন, দুটো চাইলে 50×30mm নিন।'
                    : 'Warning: barcode+QR together on a 30mm label may not scan reliably on a 203dpi printer (failed in testing). Use barcode-only or QR-only at this size, or 50x30mm for both.'}
                </p>
              )}

              {/* Sample Render Box */}
              <div className="p-5 bg-slate-100 dark:bg-slate-950 rounded-2xl border border-slate-200 dark:border-slate-800 flex flex-col items-center justify-center">
                <span className="text-[11px] font-bold text-slate-500 mb-3">
                  {language === 'bn' ? 'ছাপা একটি স্টিকারের নমুনা:' : 'Single Label Render Preview:'}
                </span>

                <div
                  className="bg-white text-black p-3.5 rounded-xl shadow-md border border-slate-300 flex flex-col items-center justify-between text-center"
                  style={{
                    width:
                      activePrintLayout === 'a4'
                        ? '210px'
                        : activePrintLayout === 'thermal-50x30'
                        ? '200px'
                        : activePrintLayout === 'thermal-40x30'
                        ? '170px'
                        : '140px',
                    minHeight:
                      activePrintLayout === 'thermal-30x20' ? '95px' : '110px',
                  }}
                >
                  {showBrand && (
                    <span className="text-[11px] font-black uppercase tracking-wider text-slate-800 border-b border-slate-200 pb-0.5 w-full">
                      {brandName}
                    </span>
                  )}
                  <span className="text-xs font-black text-slate-900 mt-1 line-clamp-1">
                    {selectedProduct?.name}
                  </span>

                  {/* Codes preview */}
                  {generatedConfig?.barcodeDataUrl && (codeType === 'barcode' || codeType === 'both') && (
                    <img
                      src={generatedConfig.barcodeDataUrl}
                      alt={language === 'bn' ? 'বারকোড' : 'Barcode'}
                      className="max-h-11 my-1 object-contain"
                    />
                  )}

                  {generatedConfig?.qrDataUrl && (codeType === 'qrcode' || codeType === 'both') && (
                    <img
                      src={generatedConfig.qrDataUrl}
                      alt={language === 'bn' ? 'QR কোড' : 'QR'}
                      className="w-14 h-14 my-1 object-contain"
                    />
                  )}

                  {!generatedConfig && (
                    <div className="my-3 text-[11px] text-slate-400 font-bold">
                      {language === 'bn' ? '[তৈরি হলে কোড এখানে দেখা যাবে]' : '[Code will appear here upon generation]'}
                    </div>
                  )}

                  <div className="flex items-center justify-between w-full pt-1 border-t border-slate-200 text-[11px]">
                    {showSKU && (
                      <span className="font-mono font-bold text-slate-600">
                        #{selectedProduct?.sku || selectedProduct?.id.slice(0, 8)}
                      </span>
                    )}
                    {showPrice && (
                      <span className="font-black text-xs text-[#ff5c01] ml-auto">
                        {formatCurrency(selectedProduct?.sellingPrice)}
                      </span>
                    )}
                  </div>
                </div>
              </div>

              {/* Quick Image Copy Row */}
              {generatedConfig && (
                <div className="flex items-center justify-between gap-3 p-3 bg-slate-50 dark:bg-slate-800/50 rounded-xl border border-slate-200/60 dark:border-slate-700/60 text-xs">
                  <span className="text-slate-600 dark:text-slate-300 font-medium">
                    {language === 'bn' ? 'ছবি আলাদাভাবে সেভ করুন:' : 'Copy Raw Code Images:'}
                  </span>
                  <div className="flex gap-2">
                    {generatedConfig.barcodeDataUrl && (
                      <button
                        type="button"
                        onClick={() =>
                          copyImageToClipboard(generatedConfig.barcodeDataUrl, language === 'bn' ? 'বারকোডের ছবি' : 'Barcode Image')
                        }
                        className="px-2.5 py-1 text-[11px] font-bold rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 flex items-center gap-1 cursor-pointer"
                      >
                        <Copy className="w-3 h-3" />
                        <span>{language === 'bn' ? 'বারকোড' : 'Barcode'}</span>
                      </button>
                    )}
                    {generatedConfig.qrDataUrl && (
                      <button
                        type="button"
                        onClick={() =>
                          copyImageToClipboard(generatedConfig.qrDataUrl, language === 'bn' ? 'QR কোডের ছবি' : 'QR Code Image')
                        }
                        className="px-2.5 py-1 text-[11px] font-bold rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 flex items-center gap-1 cursor-pointer"
                      >
                        <Copy className="w-3 h-3" />
                        <span>{language === 'bn' ? 'QR কোড' : 'QR Code'}</span>
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Modal Footer */}
            <div className="flex items-center justify-between px-6 py-4 border-t border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-850 gap-3">
              <button
                type="button"
                onClick={() => setShowPrintModal(false)}
                className="px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              >
                {language === 'bn' ? 'বন্ধ করুন' : 'Close'}
              </button>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleDownloadPDF(activePrintLayout)}
                  disabled={isDownloadingPdf}
                  className="px-4 py-2.5 rounded-xl bg-slate-200 hover:bg-slate-300 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 text-xs font-black transition-all flex items-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  <Download className="w-4 h-4 text-slate-500 dark:text-slate-400" />
                  <span>
                    {isDownloadingPdf
                      ? language === 'bn'
                        ? 'ডাউনলোড হচ্ছে...'
                        : 'Generating PDF...'
                      : language === 'bn'
                      ? 'পিডিএফ ডাউনলোড'
                      : 'Download PDF'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setShowPrintModal(false);
                    triggerPrintJob(activePrintLayout);
                  }}
                  className="px-6 py-2.5 rounded-xl bg-[#ff5c01] hover:bg-[#e05100] text-white text-xs font-black transition-all shadow-lg shadow-[#ff5c01]/20 flex items-center gap-2 cursor-pointer hover:scale-[1.02]"
                >
                  <Printer className="w-4 h-4" />
                  <span>{language === 'bn' ? 'এখনই ছাপুন' : 'Print Now'}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
