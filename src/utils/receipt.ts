import type { Sale } from '../types';
import QRCode from 'qrcode';

/**
 * Thermal receipt print + invoice image share (2026-12-27).
 * 80mm printer: printable width 72mm. 58mm printer: printable 48mm.
 * Exact mm CSS, @page size = roll width, margin 0 — no cut-off.
 */

export type ThermalWidth = 80 | 58;

/** Escape user-controlled text before interpolating into print-window
 * HTML (stored-XSS guard for print templates; audit Medium 1). */
export const esc = (v: unknown) =>
  String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export interface ReceiptMeta {
  storeName: string;
  storePhone?: string;
  storeAddress?: string;
  formatCurrency: (n: number) => string;
  /** Public online invoice URL for this sale (QR target). */
  invoiceUrl?: string;
}

export const YEARINVO_URL = 'https://yearinvo.store';

/** Public invoice link: scan opens this sale online (total/paid/due/status). */
export function publicInvoiceUrl(sale: Sale): string {
  // Always the canonical custom domain, even if the app was opened via
  // yearinvo.vercel.app, so printed QR codes and shared links stay on-brand.
  return `${YEARINVO_URL}/?invoice=${encodeURIComponent(sale.invoiceNo)}`;
}

export async function invoiceQrDataUrl(sale: Sale, meta: ReceiptMeta, width = 480): Promise<string> {
  return QRCode.toDataURL(meta.invoiceUrl || publicInvoiceUrl(sale), {
    width, margin: 2, errorCorrectionLevel: 'M',
    color: { dark: '#000000', light: '#ffffff' },
  });
}

export function thermalReceiptHtml(sale: Sale, meta: ReceiptMeta, width: ThermalWidth, qrDataUrl?: string): string {
  const printable = width === 80 ? 72 : 48;
  const base = width === 80 ? 12 : 10.5;
  const f = meta.formatCurrency;
  const rows = sale.items.map((i) => `
    <tr><td class="n">${esc(i.productName)}</td><td class="r">${i.quantity}</td><td class="r">${esc(f(i.total))}</td></tr>`).join('');
  return `<!doctype html><html><head><meta charset="utf-8"><title>Invoice ${esc(sale.invoiceNo)}</title>
<style>
@page { size: ${width}mm auto; margin: 0; }
* { margin:0; padding:0; box-sizing:border-box; }
body { width:${printable}mm; margin:0 auto; padding:3mm 2mm 6mm; font-family:Arial,Helvetica,sans-serif; font-size:${base}px; color:#000; }
.c{text-align:center}.r{text-align:right}.b{font-weight:bold}
h1{font-size:${base + 6}px;text-align:center;word-break:break-word}
.small{font-size:${base - 1.5}px}
table{width:100%;border-collapse:collapse;margin:2mm 0}
td{padding:0.7mm 0;vertical-align:top;word-break:break-word}
td.n{width:58%} td.r{white-space:nowrap}
.hr{border-top:1px dashed #000;margin:2mm 0}
.tot{display:flex;justify-content:space-between;padding:0.6mm 0}
.grand{font-size:${base + 3}px;font-weight:bold;border-top:1px solid #000;border-bottom:1px solid #000;padding:1.5mm 0}
</style></head><body>
<h1>${esc(meta.storeName)}</h1>
${meta.storeAddress ? `<p class="c small">${esc(meta.storeAddress)}</p>` : ''}
${meta.storePhone ? `<p class="c small">${esc(meta.storePhone)}</p>` : ''}
<div class="hr"></div>
<p>Invoice: <span class="b">${esc(sale.invoiceNo)}</span></p>
<p>Date: ${esc(new Date(sale.date).toLocaleString())}</p>
<p>Customer: ${esc(sale.customerName || 'Walk-in')}</p>
<div class="hr"></div>
<table><tr class="b"><td>Item</td><td class="r">Qty</td><td class="r">Amount</td></tr>${rows}</table>
<div class="hr"></div>
<div class="tot"><span>Subtotal</span><span>${esc(f(sale.subtotal))}</span></div>
${sale.discount > 0 ? `<div class="tot"><span>Discount</span><span>-${esc(f(sale.discount))}</span></div>` : ''}
${sale.tax > 0 ? `<div class="tot"><span>Tax</span><span>${esc(f(sale.tax))}</span></div>` : ''}
<div class="tot grand"><span>TOTAL</span><span>${esc(f(sale.total))}</span></div>
<div class="tot"><span>Paid (${esc(sale.paymentMethod === 'bKash/Mobile' ? 'Mobile Banking' : sale.paymentMethod)})</span><span>${esc(f(sale.paidAmount))}</span></div>
${sale.dueAmount > 0 ? `<div class="tot b"><span>Due</span><span>${esc(f(sale.dueAmount))}</span></div>` : ''}
${sale.changeAmount > 0 ? `<div class="tot"><span>Change</span><span>${esc(f(sale.changeAmount))}</span></div>` : ''}
<div class="hr"></div>
${qrDataUrl ? `<div class="c" style="margin-top:3mm"><img src="${qrDataUrl}" alt="Invoice QR" style="width:${width === 80 ? 22 : 16}mm;height:${width === 80 ? 22 : 16}mm" /></div>
<p class="c small b">Scan to view invoice online</p>
<p class="c small">অনলাইনে ইনভয়েস দেখুন</p>` : ''}
<p class="c small">Thank you for your business!</p>
<p class="c small">Powered by YearInvo • yearinvo.store</p>
</body></html>`;
}

export async function printThermalReceipt(sale: Sale, meta: ReceiptMeta, width: ThermalWidth): Promise<void> {
  const w = window.open('', '_blank', 'width=420,height=640');
  if (!w) { window.print(); return; }
  let qr = '';
  try { qr = await invoiceQrDataUrl(sale, meta); } catch { /* receipt still prints without QR */ }
  w.document.write(thermalReceiptHtml(sale, meta, width, qr));
  w.document.close();
  w.focus();
  setTimeout(() => { w.print(); }, 250);
}

/** Professional invoice PNG (canvas, no extra library). */
export async function invoiceImageFile(sale: Sale, meta: ReceiptMeta): Promise<File> {
  const W = 880;
  const rowH = 44;
  const H = 560 + sale.items.length * rowH + 560;
  const canvas = document.createElement('canvas');
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext('2d')!;
  const f = meta.formatCurrency;
  ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#0b0f19'; ctx.fillRect(0, 0, W, 170);
  ctx.fillStyle = '#ff5c01'; ctx.fillRect(0, 170, W, 8);
  ctx.fillStyle = '#ffffff'; ctx.font = 'bold 44px Arial';
  ctx.fillText(meta.storeName.slice(0, 28), 48, 78);
  ctx.font = '26px Arial'; ctx.fillStyle = '#cbd5e1';
  ctx.fillText(`Invoice ${sale.invoiceNo}`, 48, 126);
  ctx.textAlign = 'right';
  ctx.fillText(new Date(sale.date).toLocaleDateString(), W - 48, 126);
  ctx.textAlign = 'left';
  let y = 240;
  ctx.fillStyle = '#334155'; ctx.font = '28px Arial';
  ctx.fillText(`Customer: ${sale.customerName || 'Walk-in'}`, 48, y); y += 56;
  ctx.strokeStyle = '#e2e8f0'; ctx.beginPath(); ctx.moveTo(48, y); ctx.lineTo(W - 48, y); ctx.stroke(); y += 44;
  ctx.font = 'bold 24px Arial'; ctx.fillStyle = '#64748b';
  ctx.fillText('ITEM', 48, y); ctx.textAlign = 'right';
  ctx.fillText('QTY', W - 260, y); ctx.fillText('AMOUNT', W - 48, y);
  ctx.textAlign = 'left'; y += 20;
  ctx.font = '28px Arial'; ctx.fillStyle = '#0f172a';
  for (const item of sale.items) {
    y += rowH;
    ctx.fillText(String(item.productName).slice(0, 30), 48, y);
    ctx.textAlign = 'right';
    ctx.fillText(String(item.quantity), W - 260, y);
    ctx.fillText(f(item.total), W - 48, y);
    ctx.textAlign = 'left';
  }
  y += 36;
  ctx.strokeStyle = '#e2e8f0'; ctx.beginPath(); ctx.moveTo(48, y); ctx.lineTo(W - 48, y); ctx.stroke();
  const line = (label: string, value: string, bold = false, color = '#334155') => {
    y += 46; ctx.font = `${bold ? 'bold ' : ''}30px Arial`; ctx.fillStyle = color;
    ctx.fillText(label, 48, y); ctx.textAlign = 'right'; ctx.fillText(value, W - 48, y); ctx.textAlign = 'left';
  };
  line('Subtotal', f(sale.subtotal));
  if (sale.discount > 0) line('Discount', `-${f(sale.discount)}`);
  if (sale.tax > 0) line('Tax', f(sale.tax));
  line('GRAND TOTAL', f(sale.total), true, '#0f172a');
  line(`Paid (${sale.paymentMethod === 'bKash/Mobile' ? 'Mobile Banking' : sale.paymentMethod})`, f(sale.paidAmount), false, '#059669');
  if (sale.dueAmount > 0) line('Due', f(sale.dueAmount), true, '#e11d48');
  y += 56;
  try {
    const qrUrl = await invoiceQrDataUrl(sale, meta, 440);
    const img = new Image();
    await new Promise<void>((resolve, reject) => { img.onload = () => resolve(); img.onerror = () => reject(new Error('qr')); img.src = qrUrl; });
    const qrSize = 220;
    ctx.drawImage(img, (W - qrSize) / 2, y, qrSize, qrSize);
    y += qrSize + 42;
    ctx.font = 'bold 27px Arial'; ctx.fillStyle = '#0f172a'; ctx.textAlign = 'center';
    ctx.fillText('Scan to view invoice online', W / 2, y);
    ctx.font = '25px Arial'; ctx.fillStyle = '#475569';
    ctx.fillText('অনলাইনে ইনভয়েস দেখুন', W / 2, y + 38);
    y += 92;
  } catch { /* image still valid without QR */ }
  ctx.font = '26px Arial'; ctx.fillStyle = '#64748b'; ctx.textAlign = 'center';
  ctx.fillText('Thank you for your business!', W / 2, y);
  ctx.font = '22px Arial';
  ctx.fillText('Powered by YearInvo • yearinvo.store', W / 2, y + 38);
  const blob = await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('image failed'))), 'image/png'));
  return new File([blob], `invoice-${sale.invoiceNo}.png`, { type: 'image/png' });
}

/** Share invoice as image; returns 'shared' | 'downloaded'. */
export async function shareInvoiceImage(sale: Sale, meta: ReceiptMeta): Promise<'shared' | 'downloaded'> {
  const file = await invoiceImageFile(sale, meta);
  const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
  if (nav.share && nav.canShare && nav.canShare({ files: [file] })) {
    await nav.share({ files: [file], title: `Invoice ${sale.invoiceNo}`, text: `${meta.storeName} — Invoice ${sale.invoiceNo}` });
    return 'shared';
  }
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url; a.download = file.name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
  return 'downloaded';
}
