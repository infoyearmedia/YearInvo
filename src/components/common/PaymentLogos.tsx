import React from 'react';
import { Banknote, CreditCard, Tag, QrCode, Wallet, Landmark, Check } from 'lucide-react';

const isBnLang = () => { try { return localStorage.getItem('biz_language') === 'bn'; } catch { return false; } };

export const YearInvoLogo: React.FC<{ className?: string; size?: number; rounded?: boolean }> = ({ className = 'w-9 h-9', size, rounded = true }) => (
  <img src="/logo.svg" alt="YearInvo" className={`shrink-0 object-cover shadow-xs ${rounded ? 'rounded-xl' : ''} ${className}`} style={size ? { width: size, height: size } : undefined} />
);

export const YearInvoBrandHeader: React.FC<{ className?: string; subtitle?: string; size?: 'sm' | 'md' | 'lg' }> = ({ className = '', subtitle, size = 'md' }) => {
  const logoSize = size === 'sm' ? 28 : size === 'lg' ? 44 : 36;
  const titleSize = size === 'sm' ? 'text-sm' : size === 'lg' ? 'text-xl' : 'text-base';
  return (
    <div className={`flex items-center gap-3 ${className}`}>
      <YearInvoLogo size={logoSize} />
      <div className="flex flex-col leading-tight">
        <span className={`font-black tracking-tight text-white ${titleSize}`}>YearInvo</span>
        {subtitle && <span className="text-[10px] font-bold text-slate-400">{subtitle}</span>}
      </div>
    </div>
  );
};

const PaymentImage: React.FC<{ src: string; alt: string; className?: string }> = ({ src, alt, className = 'h-10 w-24' }) => (
  <span className={`inline-flex shrink-0 items-center justify-center overflow-hidden rounded-xl bg-white px-2 py-1 ${className}`}>
    <img src={src} alt={alt} className="max-h-full max-w-full object-contain" />
  </span>
);

export const BkashIcon: React.FC<{ className?: string }> = ({ className = 'w-10 h-10' }) => <PaymentImage src="/images/payments/bkash.svg" alt="bKash" className={className} />;
export const BkashLogo: React.FC<{ className?: string; showText?: boolean }> = ({ className = 'h-11 w-28' }) => <PaymentImage src="/images/payments/bkash.svg" alt="bKash" className={className} />;

export const NagadIcon: React.FC<{ className?: string }> = ({ className = 'w-10 h-10' }) => <PaymentImage src="/images/payments/nagad.svg" alt="Nagad" className={className} />;
export const NagadLogo: React.FC<{ className?: string; showText?: boolean }> = ({ className = 'h-11 w-20' }) => <PaymentImage src="/images/payments/nagad.svg" alt="Nagad" className={className} />;

export const RocketIcon: React.FC<{ className?: string }> = ({ className = 'w-10 h-10' }) => <PaymentImage src="/images/payments/rocket.svg" alt="Rocket" className={className} />;
export const RocketLogo: React.FC<{ className?: string; showText?: boolean }> = ({ className = 'h-11 w-24' }) => <PaymentImage src="/images/payments/rocket.svg" alt="Rocket" className={className} />;

export const BankPaymentIcon: React.FC<{ className?: string }> = ({ className = 'w-10 h-10' }) => (
  <span className={`inline-flex shrink-0 items-center justify-center rounded-xl bg-blue-700 text-white ${className}`}><Landmark className="h-5 w-5" /></span>
);
export const BankTransferIcon = BankPaymentIcon;
export const BankPaymentLogo: React.FC<{ className?: string; showText?: boolean }> = ({ className = 'h-11', showText = true }) => (
  <span className={`inline-flex shrink-0 items-center gap-2 rounded-xl bg-blue-700 px-3 text-white ${className}`}>
    <Landmark className="h-5 w-5" />
    {showText && <span className="text-xs font-black">{isBnLang() ? 'ব্যাংক স্থানান্তর' : 'Bank Transfer'}</span>}
  </span>
);
export const BankTransferLogo = BankPaymentLogo;

// ==========================================
// 6. International PayPal & Cards
// ==========================================
export const PayPalLogoComponent: React.FC = () => (
  <svg className="h-5 w-auto" viewBox="0 0 124 33" fill="none" xmlns="http://www.w3.org/2000/svg">
    <path d="M46.211 6.749h-6.839a.95.95 0 00-.939.803l-4.225 26.732a.571.571 0 00.564.66h3.407c.471 0 .873-.346.947-.811l1.196-7.58a.95.95 0 01.939-.803h2.383c4.78 0 7.502-2.316 8.232-6.953.33-2.091-.122-3.693-1.303-4.764-1.233-1.121-3.176-1.684-5.562-1.684zm.824 6.726c-.41 2.684-2.476 2.684-4.482 2.684h-1.258l1.002-6.347h1.28c1.328 0 2.531 0 3.125.69.412.48.514 1.256.333 2.973z" fill="#003087"/>
    <path d="M68.512 13.977h-3.41c-.413 0-.77.291-.845.698l-.364 2.052h-.132c-.588-1.229-2.28-2.001-4.271-2.001-4.047 0-7.391 3.064-8.064 7.327-.376 2.384.148 4.618 1.438 6.136 1.206 1.419 2.923 2.062 4.836 2.062 3.447 0 5.344-2.186 5.344-2.186l-.37 2.278a.571.571 0 00.564.66h3.197a.95.95 0 00.939-.803l2.253-14.288a.57.57 0 00-.565-.635zm-5.787 7.078c-.347 2.115-2.039 3.529-4.144 3.529-1.077 0-1.921-.366-2.438-1.058-.512-.686-.68-1.637-.472-2.956.326-2.072 2.023-3.529 4.101-3.529 1.054 0 1.908.371 2.434 1.07.525.698.694 1.666.519 2.944z" fill="#003087"/>
    <path d="M89.262 13.977h-3.441a.95.95 0 00-.939.803l-1.396 8.835-2.39-8.995a.952.952 0 00-.918-.643h-3.493a.57.57 0 00-.547.733l4.673 13.882-3.593 5.064a.571.571 0 00.465.901h3.415a.95.95 0 00.772-.397l11.458-18.991a.571.571 0 00-.566-.192z" fill="#003087"/>
    <path d="M12.871 1.052H4.636a1.593 1.593 0 00-1.575 1.348L.022 21.689a.956.956 0 00.945 1.107h4.31a1.593 1.593 0 001.575-1.348l.945-5.981a1.593 1.593 0 011.575-1.348h2.646c5.234 0 9.256-2.126 10.05-7.181.36-2.285-.09-4.156-1.339-5.385C19.349 2.21 16.637 1.052 12.871 1.052zm.824 6.726c-.41 2.684-2.476 2.684-4.482 2.684H7.955l1.002-6.347h1.28c1.328 0 2.531 0 3.125.69.412.48.514 1.256.333 2.973z" fill="#003087"/>
    <path d="M22.894 8.233c-.36 2.285-.09 4.156-1.339 5.385-1.38 1.343-4.092 2.501-7.858 2.501H11.05a1.593 1.593 0 00-1.575 1.348l-1.93 12.215a.956.956 0 00.945 1.107h3.834a1.593 1.593 0 001.575-1.348l1.09-6.904a1.593 1.593 0 011.575-1.348h1.646c5.234 0 9.256-2.126 10.05-7.181.411-2.612-.036-4.631-1.466-5.775z" fill="#0079C1"/>
    <path d="M21.57 7.781a10.872 10.872 0 00-2.222-1.838c-1.38-1.343-4.092-2.501-7.858-2.501H6.027a1.593 1.593 0 00-1.575 1.348L1.413 23.989a.956.956 0 00.945 1.107h4.31a1.593 1.593 0 001.575-1.348l.945-5.981a1.593 1.593 0 011.575-1.348h2.646c5.234 0 9.256-2.126 10.05-7.181.36-2.285-.09-4.156-1.339-5.385z" fill="#00457C"/>
  </svg>
);

export const CardLogosComponent: React.FC = () => (
  <div className="flex items-center gap-1.5">
    <span className="px-1.5 py-0.5 bg-[#1A1F71] text-white font-extrabold italic text-[10px] rounded tracking-wider shadow-xs">
      VISA
    </span>
    <div className="flex items-center -space-x-1">
      <div className="w-3.5 h-3.5 rounded-full bg-[#EB001B]" />
      <div className="w-3.5 h-3.5 rounded-full bg-[#F79E1B] opacity-90" />
    </div>
  </div>
);

// ==========================================
// 7. Universal Payment Method Icon / Badge
// ==========================================
export const PaymentMethodIcon: React.FC<{
  method?: string;
  className?: string;
}> = ({ method = '', className = 'w-5 h-5' }) => {
  const norm = method.toLowerCase().trim();

  if (norm.includes('bkash') || norm.includes('বিকাশ')) {
    return <BkashIcon className={className} />;
  }
  if (norm.includes('nagad') || norm.includes('নগদ')) {
    return <NagadIcon className={className} />;
  }
  if (norm.includes('rocket') || norm.includes('রকেট')) {
    return <RocketIcon className={className} />;
  }
  if (norm.includes('bank') || norm.includes('ব্যাংক')) {
    return <BankPaymentIcon className={className} />;
  }
  if (norm.includes('card') || norm.includes('কার্ড')) {
    return <CreditCard className={`${className} text-blue-500`} />;
  }
  if (norm.includes('due') || norm.includes('বকেয়া') || norm.includes('বাকী') || norm.includes('credit')) {
    return <Tag className={`${className} text-amber-500`} />;
  }
  if (norm.includes('qr') || norm.includes('mobile')) {
    return (
      <div className={`flex items-center -space-x-1 ${className}`}>
        <BkashIcon className="w-3.5 h-3.5" />
        <NagadIcon className="w-3.5 h-3.5" />
      </div>
    );
  }

  // Default to Cash
  return <Banknote className={`${className} text-emerald-500`} />;
};

// ==========================================
// 8. Bangladesh Payment Methods Banner Bar
// ==========================================
export const BangladeshPaymentMethodsBar: React.FC<{ compact?: boolean }> = ({ compact = false }) => (
  <div className={`grid grid-cols-2 sm:grid-cols-4 gap-2.5 ${compact ? 'p-2' : 'p-3 bg-slate-100 dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800 rounded-2xl'}`}>
    <BkashLogo />
    <NagadLogo />
    <RocketLogo />
    <BankPaymentLogo />
  </div>
);

// ==========================================
// 9. Premium Payment/Checkout UI Section
// ==========================================
export interface PaymentMethodOption {
  id: string;
  name: string;
  subtitle?: string;
  icon: React.ReactNode;
}

export const PaymentCheckoutSection: React.FC<{
  selectedMethod?: string;
  onSelectMethod?: (methodId: string) => void;
  className?: string;
}> = ({
  selectedMethod = 'bkash',
  onSelectMethod,
  className = '',
}) => {
  const isBn = isBnLang();
  const methods: PaymentMethodOption[] = [
    {
      id: 'bkash',
      name: 'bKash',
      subtitle: isBn ? 'তাৎক্ষণিক মোবাইল ওয়ালেট' : 'Instant Mobile Wallet',
      icon: <BkashIcon className="w-8 h-8" />,
    },
    {
      id: 'nagad',
      name: 'Nagad',
      subtitle: isBn ? 'ডাক বিভাগের ডিজিটাল সেবা' : 'Postal Digital Service',
      icon: <NagadIcon className="w-8 h-8" />,
    },
    {
      id: 'rocket',
      name: 'Rocket',
      subtitle: isBn ? 'DBBL মোবাইল ব্যাংকিং' : 'DBBL Mobile Banking',
      icon: <RocketIcon className="w-8 h-8" />,
    },
    {
      id: 'bank',
      name: isBn ? 'ব্যাংক পেমেন্ট' : 'Bank Payment',
      subtitle: isBn ? 'বিইএফটিএন / এনপিএসবি / ওয়্যার' : 'BEFTN / NPSB / Wire',
      icon: <BankPaymentIcon className="w-8 h-8" />,
    },
  ];

  return (
    <div className={`w-full bg-slate-950 border border-slate-800 rounded-3xl p-6 shadow-2xl space-y-6 ${className}`}>
      {/* Top: Uploaded YearInvo Brand Section */}
      <div className="flex flex-col sm:flex-row items-center justify-between border-b border-slate-800 pb-5 gap-3">
        <div className="flex items-center gap-3.5">
          <YearInvoLogo size={42} />
          <div>
            <h3 className="font-black text-xl text-white tracking-tight leading-none">
              YearInvo
            </h3>
            <p className="text-xs text-slate-400 font-medium mt-1">
              {isBn ? 'নিরাপদ বিল পরিশোধ ও পেমেন্ট গেটওয়ে' : 'Secure Checkout & Payment Gateway'}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-[11px] font-bold">
          <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
          <span>{isBn ? 'আনুষ্ঠানিক যাচাইকৃত পেমেন্ট' : 'Official Verified Payment'}</span>
        </div>
      </div>

      {/* Payment Methods Grid */}
      <div className="space-y-2.5">
        <label className="block text-xs font-extrabold uppercase tracking-wider text-slate-300">
          {isBn ? 'পেমেন্টের মাধ্যম বেছে নিন' : 'Select Payment Method'}
        </label>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {methods.map((method) => {
            const isSelected = selectedMethod === method.id;
            return (
              <button
                key={method.id}
                type="button"
                onClick={() => onSelectMethod && onSelectMethod(method.id)}
                className={`p-4 rounded-2xl border text-left transition-all duration-200 cursor-pointer relative flex items-center justify-between gap-3.5 ${
                  isSelected
                    ? 'bg-slate-900 border-blue-500 ring-2 ring-blue-500/30 shadow-lg shadow-blue-500/10'
                    : 'bg-slate-900/60 border-slate-800 hover:border-slate-700 hover:bg-slate-900'
                }`}
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <div className="shrink-0 flex items-center justify-center">
                    {method.icon}
                  </div>
                  <div className="min-w-0">
                    <span className="font-extrabold text-sm text-white block truncate">
                      {method.name}
                    </span>
                    {method.subtitle && (
                      <span className="text-[11px] text-slate-400 block truncate">
                        {method.subtitle}
                      </span>
                    )}
                  </div>
                </div>

                <div className="shrink-0">
                  {isSelected ? (
                    <div className="w-5 h-5 rounded-full bg-blue-500 text-white flex items-center justify-center text-[10px] font-black shadow-xs">
                      <Check className="w-3.5 h-3.5" />
                    </div>
                  ) : (
                    <div className="w-5 h-5 rounded-full border border-slate-700 bg-slate-800" />
                  )}
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};


