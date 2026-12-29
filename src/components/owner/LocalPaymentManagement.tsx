import React, { useState, useEffect } from 'react';
import { useApp } from '../../context/AppContext';
import { PLATFORM_BANGLADESH_PAYMENT } from '../../config/paymentProviders';
import {
  fetchPlatformPaymentSettings,
  savePlatformPaymentSettings,
} from '../../services/platformSettings';
import {
  Save,
  CheckCircle2,
  AlertTriangle,
  Building,
  Smartphone,
  ShieldCheck,
  CreditCard,
  Info,
  HelpCircle,
  Eye,
  Sliders,
  Check,
  Lock,
} from 'lucide-react';
import {
  BkashIcon,
  NagadIcon,
  RocketIcon,
  BankTransferIcon,
  BkashLogo,
  NagadLogo,
  RocketLogo,
  BankTransferLogo,
} from '../common/PaymentLogos';

interface LocalPaymentManagementProps {
  onSaved?: () => void;
  className?: string;
}

export const LocalPaymentManagement: React.FC<LocalPaymentManagementProps> = ({
  onSaved,
  className = '',
}) => {
  const { user, language } = useApp();
  const isBn = language === 'bn';

  const isPlatformSuperAdmin =
    user?.email?.toLowerCase().trim() === 'yearinvo@gmail.com' ||
    user?.role === 'PlatformOwner';

  // These are GLOBAL platform payment settings: saving here changes the
  // payment numbers every customer sees at subscription checkout.
  const [localPaymentEnabled, setLocalPaymentEnabled] = useState<boolean>(true);
  const [bkashEnabled, setBkashEnabled] = useState<boolean>(true);
  const [bkashNumber, setBkashNumber] = useState<string>('01915181309');
  const [bkashType, setBkashType] = useState<string>('Personal');
  const [bkashInstructions, setBkashInstructions] = useState<string>(
    isBn
      ? '১. bKash অ্যাপ খুলুন বা *247# ডায়াল করুন\n২. "সেন্ড মানি" বেছে নিন\n৩. নম্বর ও পরিমাণ দিন\n৪. তথ্যসূত্র হিসেবে স্টোরের নাম দিন\n৫. লেনদেন আইডি কপি করে নিচে জমা দিন'
      : '1. Open bKash App or dial *247#\n2. Select "Send Money"\n3. Enter the Number & Amount\n4. Add Store Name as Reference\n5. Copy TrxID and submit below'
  );
  const [nagadEnabled, setNagadEnabled] = useState<boolean>(true);
  const [nagadNumber, setNagadNumber] = useState<string>('01915181309');
  const [nagadType, setNagadType] = useState<string>('Personal');
  const [nagadInstructions, setNagadInstructions] = useState<string>(
    isBn
      ? '১. Nagad অ্যাপ খুলুন বা *167# ডায়াল করুন\n২. "সেন্ড মানি" বেছে নিন\n৩. নম্বর ও পরিমাণ দিন\n৪. তথ্যসূত্র হিসেবে স্টোরের নাম দিন\n৫. লেনদেন আইডি কপি করে নিচে জমা দিন'
      : '1. Open Nagad App or dial *167#\n2. Select "Send Money"\n3. Enter the Number & Amount\n4. Add Store Name as Reference\n5. Copy TrxID and submit below'
  );
  const [rocketEnabled, setRocketEnabled] = useState<boolean>(true);
  const [rocketNumber, setRocketNumber] = useState<string>('01915181309');
  const [rocketType, setRocketType] = useState<string>('Personal');
  const [rocketInstructions, setRocketInstructions] = useState<string>(
    isBn
      ? '১. Rocket অ্যাপ খুলুন বা *322# ডায়াল করুন\n২. "সেন্ড মানি" বেছে নিন\n৩. Rocket অ্যাকাউন্ট ও পরিমাণ দিন\n৪. তথ্যসূত্র হিসেবে স্টোরের নাম দিন\n৫. লেনদেন আইডি কপি করে নিচে জমা দিন'
      : '1. Open Rocket App or dial *322#\n2. Select "Send Money"\n3. Enter the Rocket Account & Amount\n4. Add Store Name as Reference\n5. Copy TrxID and submit below'
  );
  const [bankEnabled, setBankEnabled] = useState<boolean>(false);
  const [bankAccountNumber, setBankAccountNumber] = useState<string>('');
  const [bankName, setBankName] = useState<string>('');
  const [bankBranch, setBankBranch] = useState<string>('');
  const [bankAccountName, setBankAccountName] = useState<string>('');
  const [bankRoutingNumber, setBankRoutingNumber] = useState<string>('');
  const [bankInstructions, setBankInstructions] = useState<string>(
    isBn
      ? '১. উপরের ব্যাংক অ্যাকাউন্টে বিইএফটিএন / এনপিএসবি / ইএফটি দিয়ে টাকা পাঠান\n২. পাঠানোর নোটে আপনার স্টোরের নাম বা ইমেইল লিখুন\n৩. নিচে লেনদেন তথ্যসূত্র / স্লিপ নম্বর দিন'
      : '1. Transfer via BEFTN / NPSB / EFT to the bank account above\n2. Mention your Store Name or Email in the transfer note\n3. Enter the transaction reference / slip number below'
  );
  const [receiverName, setReceiverName] = useState<string>('YearInvo');
  const [storeName, setStoreName] = useState<string>('YearInvo');
  const [transactionIdInstruction, setTransactionIdInstruction] = useState<string>(
    isBn
      ? 'আপনার লেনদেন আইডি বা ব্যাংক তথ্যসূত্র নম্বর কপি করে নিচে দিন। প্ল্যান চালু করার আগে পেমেন্ট হাতে যাচাই করা হয়।'
      : 'Copy your transaction ID (TrxID) or bank reference number and enter it below. Payment is verified manually before your plan is activated.'
  );

  const [activePreviewMethod, setActivePreviewMethod] = useState<'bkash' | 'nagad' | 'rocket' | 'bank'>('bkash');
  const [savedSuccess, setSavedSuccess] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [isLoadingGlobal, setIsLoadingGlobal] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [loadNotice, setLoadNotice] = useState<string | null>(null);

  const isPlaceholderNumber = (value: string) => {
    const digits = value.replace(/\D/g, '');
    return /^01[3-9]0+$/.test(digits) || /0{8,}$/.test(digits);
  };
  const cleanNumber = (value: any) => {
    const v = String(value || '').trim();
    return v && !isPlaceholderNumber(v) ? v : '';
  };

  // Confirmed fallback: bKash, Nagad and Rocket all enabled on
  // 01915181309 (Boss, 2026-12-27).
  const applyFallback = () => {
    const fb: any = PLATFORM_BANGLADESH_PAYMENT as any;
    const applyFb = (m: any, setEnabled: any, setNumber: any, setType: any) => {
      setEnabled(m?.enabled !== false);
      setNumber(cleanNumber(m?.number));
      if (m?.type) setType(m.type);
    };
    applyFb(fb?.bkash, setBkashEnabled, setBkashNumber, setBkashType);
    applyFb(fb?.nagad, setNagadEnabled, setNagadNumber, setNagadType);
    applyFb(fb?.rocket, setRocketEnabled, setRocketNumber, setRocketType);
  };

  // Load the current GLOBAL settings (not this browser's store settings).
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const data: any = await fetchPlatformPaymentSettings();
        if (cancelled) return;
        const root = data?.data ?? data;
        const bd = root?.bangladesh || root?.paymentSettings?.bangladesh;
        const methods = bd?.methods || root?.methods || root;
        const hasGlobal = !!(bd || root?.methods || methods?.bkash || methods?.nagad || methods?.rocket || methods?.bank);
        if (!hasGlobal) {
          // Nothing saved globally yet: start from the confirmed
          // fallback (bKash, Nagad and Rocket on 01915181309).
          applyFallback();
          setLoadNotice(isBn ? 'এখনও কোনো বৈশ্বিক পেমেন্ট সেটিং সংরক্ষিত নেই। bKash, Nagad ও Rocket 01915181309 নম্বরে চালু দেখানো হচ্ছে — সব কাস্টমারের কাছে এই নম্বর প্রকাশ করতে সংরক্ষণ করুন।' : 'No global payment settings saved yet. Showing bKash, Nagad and Rocket enabled on 01915181309 — save to publish these numbers to all customers.');
          return;
        }
        setLocalPaymentEnabled(bd?.enabled ?? root?.localPaymentEnabled ?? true);
        const apply = (m: any, setEnabled: any, setNumber: any, setType?: any, setInstr?: any) => {
          const number = cleanNumber(m?.number || m?.accountNumber);
          setEnabled(!!m && m.enabled !== false && !!number);
          setNumber(number);
          if (setType && m?.type) setType(m.type);
          if (setInstr && m?.instructions) setInstr(m.instructions);
        };
        apply(methods?.bkash, setBkashEnabled, setBkashNumber, setBkashType, setBkashInstructions);
        apply(methods?.nagad, setNagadEnabled, setNagadNumber, setNagadType, setNagadInstructions);
        apply(methods?.rocket, setRocketEnabled, setRocketNumber, setRocketType, setRocketInstructions);
        const bank = methods?.bank || methods?.bank_transfer;
        apply(bank, setBankEnabled, setBankAccountNumber, undefined, setBankInstructions);
        setBankName(bank?.bankName || '');
        setBankBranch(bank?.branchName || '');
        setBankAccountName(bank?.accountName || '');
        setBankRoutingNumber(bank?.routingNumber || '');
        setReceiverName(bd?.receiverName || root?.receiverName || '');
        setStoreName(bd?.storeName || root?.storeName || 'YearInvo');
        if (bd?.transactionIdInstruction || root?.transactionIdInstruction) {
          setTransactionIdInstruction(bd?.transactionIdInstruction || root?.transactionIdInstruction);
        }
      } catch {
        if (cancelled) return;
        applyFallback();
        setLoadNotice(isBn ? 'বৈশ্বিক পেমেন্ট সেটিং লোড করা যায়নি। নিশ্চিত বিকল্প দেখানো হচ্ছে (bKash, Nagad ও Rocket 01915181309 নম্বরে) — সংরক্ষণের আগে সংযোগ যাচাই করুন।' : 'Could not load global payment settings. Showing the confirmed fallback (bKash, Nagad and Rocket on 01915181309) — check your connection before saving.');
      } finally {
        if (!cancelled) setIsLoadingGlobal(false);
      }
    })();
    return () => { cancelled = true; };
  }, []);

  if (!isPlatformSuperAdmin) {
    return (
      <div className="p-6 bg-slate-900 border border-slate-800 rounded-2xl text-center space-y-2">
        <Lock className="w-8 h-8 text-rose-500 mx-auto" />
        <h4 className="font-extrabold text-sm text-white">{isBn ? 'সীমিত প্রবেশ' : 'Restricted Access'}</h4>
        <p className="text-xs text-slate-400">
          {isBn ? 'বৈশ্বিক পেমেন্ট সেটিং শুধু প্ল্যাটফর্ম মালিকের জন্য।' : 'Global payment settings are exclusively available to the platform owner.'}
        </p>
      </div>
    );
  }

  const BD_MOBILE = /^01[3-9]\d{8}$/;
  const BD_ROCKET = /^01[3-9]\d{8}(-\d)?$/;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setValidationError(null);
    setSavedSuccess(false);

    const checkMobile = (label: string, enabled: boolean, value: string, pattern: RegExp, hint: string) => {
      const v = value.trim();
      if (enabled && !v) return isBn ? `${label} চালু থাকলে নম্বর খালি রাখা যাবে না। বন্ধ করুন অথবা আসল নম্বর দিন।` : `${label} number cannot be empty while ${label} is enabled. Disable it or enter a real number.`;
      if (v && isPlaceholderNumber(v)) return isBn ? `${label} নম্বরটি অস্থায়ী নম্বরের মতো দেখাচ্ছে। আসল নম্বর দিন অথবা খালি করে ${label} বন্ধ করুন।` : `${label} number looks like a placeholder. Enter the real number or clear it and disable ${label}.`;
      if (v && !pattern.test(v)) return isBn ? `${label} নম্বরটি বৈধ বাংলাদেশি নম্বর নয় (${hint})।` : `${label} number is not a valid Bangladesh number (${hint}).`;
      return null;
    };

    if (localPaymentEnabled && !bkashEnabled && !nagadEnabled && !rocketEnabled && !bankEnabled) {
      setValidationError(isBn ? 'কমপক্ষে একটি পেমেন্ট মাধ্যম চালু করুন, অথবা স্থানীয় পেমেন্ট বন্ধ করুন। কাস্টমারের পেমেন্টের আসল উপায় থাকতে হবে।' : 'Enable at least one payment method, or turn off local payments. Customers must have a real way to pay.');
      return;
    }
    const errors = [
      checkMobile('bKash', bkashEnabled, bkashNumber, BD_MOBILE, isBn ? '১১ অঙ্ক, যেমন 01XXXXXXXXX' : '11 digits, e.g. 01XXXXXXXXX'),
      checkMobile('Nagad', nagadEnabled, nagadNumber, BD_MOBILE, isBn ? '১১ অঙ্ক, যেমন 01XXXXXXXXX' : '11 digits, e.g. 01XXXXXXXXX'),
      checkMobile('Rocket', rocketEnabled, rocketNumber, BD_ROCKET, isBn ? '১১ অঙ্ক, চাইলে পরে -1' : '11 digits, optionally followed by -1'),
    ].filter(Boolean);
    if (errors.length) { setValidationError(errors[0] as string); return; }

    const bankNumber = bankAccountNumber.trim();
    if (bankEnabled) {
      if (!bankNumber) { setValidationError(isBn ? 'ব্যাংক ট্রান্সফার চালু থাকলে ব্যাংক অ্যাকাউন্ট নম্বর খালি রাখা যাবে না। বন্ধ করুন অথবা আসল অ্যাকাউন্ট নম্বর দিন।' : 'Bank account number cannot be empty while Bank Transfer is enabled. Disable it or enter the real account number.'); return; }
      if (isPlaceholderNumber(bankNumber) || !/^[0-9][0-9-]{5,24}$/.test(bankNumber)) { setValidationError(isBn ? 'ব্যাংক অ্যাকাউন্ট নম্বরটি বৈধ মনে হচ্ছে না। আসল অ্যাকাউন্ট নম্বর দিন (শুধু অঙ্ক ও ড্যাশ)।' : 'Bank account number does not look valid. Enter the real account number (digits and dashes only).'); return; }
      if (!bankName.trim() || !bankAccountName.trim()) { setValidationError(isBn ? 'ব্যাংক ট্রান্সফার চালু থাকলে ব্যাংকের নাম ও অ্যাকাউন্টের নাম প্রয়োজন, যাতে কাস্টমার কোথায় টাকা পাঠাচ্ছেন যাচাই করতে পারেন।' : 'Bank name and account name are required while Bank Transfer is enabled, so customers can verify where they are sending money.'); return; }
      if (bankRoutingNumber.trim() && !/^\d{9}$/.test(bankRoutingNumber.trim())) { setValidationError(isBn ? 'রাউটিং নম্বর ৯ অঙ্কের হতে হবে, অথবা খালি রাখুন।' : 'Routing number must be 9 digits, or leave it empty.'); return; }
    }
    if (!receiverName.trim()) { setValidationError(isBn ? 'গ্রহীতার নাম খালি রাখা যাবে না — কাস্টমার চেকআউটে এটি দেখেন।' : 'Receiver name cannot be empty — customers see it at checkout.'); return; }
    if (!storeName.trim()) { setValidationError(isBn ? 'স্টোর / প্ল্যাটফর্মের নাম খালি রাখা যাবে না।' : 'Store / platform name cannot be empty.'); return; }
    if (!transactionIdInstruction.trim()) { setValidationError(isBn ? 'লেনদেন আইডির নির্দেশনা খালি রাখা যাবে না।' : 'Transaction ID instructions cannot be empty.'); return; }

    // explicitlyDisabled marks a deliberate owner switch-off with
    // a cleared number, so sanitize does not restore the enabled
    // 01915181309 default over the owner's choice.
    const methods = {
      bkash: { enabled: bkashEnabled && !!bkashNumber.trim(), number: bkashNumber.trim(), type: bkashType, instructions: bkashInstructions.trim(), explicitlyDisabled: !bkashEnabled && !bkashNumber.trim() },
      nagad: { enabled: nagadEnabled && !!nagadNumber.trim(), number: nagadNumber.trim(), type: nagadType, instructions: nagadInstructions.trim(), explicitlyDisabled: !nagadEnabled && !nagadNumber.trim() },
      rocket: { enabled: rocketEnabled && !!rocketNumber.trim(), number: rocketNumber.trim(), type: rocketType, instructions: rocketInstructions.trim(), explicitlyDisabled: !rocketEnabled && !rocketNumber.trim() },
      bank: {
        enabled: bankEnabled && !!bankNumber,
        number: bankNumber,
        type: 'Bank Account',
        bankName: bankName.trim(),
        branchName: bankBranch.trim(),
        accountName: bankAccountName.trim(),
        routingNumber: bankRoutingNumber.trim(),
        instructions: bankInstructions.trim(),
      },
    };

    // Master switch off = every method disabled for customers.
    const publishMethods = localPaymentEnabled
      ? methods
      : {
          bkash: { ...methods.bkash, enabled: false },
          nagad: { ...methods.nagad, enabled: false },
          rocket: { ...methods.rocket, enabled: false },
          bank: { ...methods.bank, enabled: false },
        };
    setIsSaving(true);
    try {
      await savePlatformPaymentSettings({
        bkash: publishMethods.bkash,
        nagad: publishMethods.nagad,
        rocket: publishMethods.rocket,
        bank: publishMethods.bank,
        receiverName: receiverName.trim(),
        storeName: storeName.trim(),
        transactionIdInstruction: transactionIdInstruction.trim(),
      });
      setSavedSuccess(true);
      setLoadNotice(null);
      if (onSaved) onSaved();
      setTimeout(() => setSavedSuccess(false), 5000);
    } catch (err: any) {
      setValidationError(isBn ? 'বৈশ্বিক পেমেন্ট সেটিং সংরক্ষণ করা যায়নি। কিছু প্রকাশিত হয়নি — আবার চেষ্টা করুন।' : err?.message || 'Could not save global payment settings. Nothing was published — please try again.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className={`space-y-6 ${className}`}>
      {/* Header Banner */}
      <div className="bg-slate-900 border border-slate-800 rounded-3xl p-5 sm:p-6 shadow-xl space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-800 pb-4">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-2xl bg-[#ff5c01]/10 border border-[#ff5c01]/30 flex items-center justify-center text-[#ff5c01] shadow-inner">
              <Smartphone className="w-6 h-6" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="font-extrabold text-base sm:text-lg text-white">
                  {isBn ? 'বৈশ্বিক পেমেন্ট সেটিং' : 'Global Payment Settings'}
                </h3>
                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-black uppercase tracking-wider bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                  {isBn ? 'মালিকের নিয়ন্ত্রণ' : 'Owner Control'}
                </span>
              </div>
              <p className="text-xs text-slate-400 mt-0.5">
                {isBn ? 'সাবস্ক্রিপশন চেকআউটে প্রতিটি কাস্টমারকে দেখানো বাংলাদেশের পেমেন্ট মাধ্যম (bKash, Nagad, Rocket, ব্যাংক ট্রান্সফার)।' : 'Bangladesh payment methods (bKash, Nagad, Rocket, Bank Transfer) shown to every customer at subscription checkout.'}
              </p>
              <p className="text-[11px] text-amber-400/90 mt-1">
                {isBn ? 'এই সেটিং বৈশ্বিক: এখানে সংরক্ষণ করলে সব ডিভাইসে সব কাস্টমারের পেমেন্ট নম্বর বদলে যাবে। bKash, Nagad ও Rocket মূলত 01915181309 নম্বরে চালু; বন্ধ করা মাধ্যম কাস্টমারকে নম্বর ছাড়া “শীঘ্রই আসছে / সাপোর্টে যোগাযোগ করুন” হিসেবে দেখানো হবে। পেমেন্ট হাতে যাচাই করা হয় — স্বয়ংক্রিয় চালু হয় না।' : 'These settings are GLOBAL: saving here updates the payment numbers for all customers on all devices. bKash, Nagad and Rocket are enabled on 01915181309 by default; a method you disable is shown to customers as “Coming soon / contact support” with no number. Payment is verified manually — there is no automatic activation.'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <label className="flex items-center gap-2.5 px-4 py-2 bg-slate-950 border border-slate-800 rounded-2xl cursor-pointer hover:border-slate-700 transition-all">
              <span className="text-xs font-bold text-slate-300">
                {localPaymentEnabled ? (isBn ? 'স্থানীয় পেমেন্ট সক্রিয়' : 'Local Payments Active') : (isBn ? 'স্থানীয় পেমেন্ট বন্ধ' : 'Local Payments Disabled')}
              </span>
              <input
                type="checkbox"
                checked={localPaymentEnabled}
                onChange={(e) => setLocalPaymentEnabled(e.target.checked)}
                className="w-4 h-4 accent-[#ff5c01] rounded cursor-pointer"
              />
            </label>
          </div>
        </div>

        {isLoadingGlobal && (
          <div className="p-3.5 bg-slate-800/60 border border-slate-700 rounded-2xl text-slate-300 text-xs font-bold" role="status">
            {isBn ? 'বৈশ্বিক পেমেন্ট সেটিং লোড হচ্ছে…' : 'Loading global payment settings…'}
          </div>
        )}
        {loadNotice && !isLoadingGlobal && (
          <div className="p-3.5 bg-amber-500/10 border border-amber-500/30 rounded-2xl text-amber-300 text-xs font-bold flex items-center gap-2" role="status">
            <Info className="w-4 h-4 shrink-0" />
            <span>{loadNotice}</span>
          </div>
        )}
        {savedSuccess && (
          <div className="p-3.5 bg-emerald-500/10 border border-emerald-500/30 rounded-2xl text-emerald-400 text-xs font-bold flex items-center gap-2 animate-in fade-in">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{isBn ? '✓ বৈশ্বিক পেমেন্ট সেটিং সংরক্ষিত হয়েছে। এখন সব কাস্টমার চেকআউটে এই নম্বরগুলো দেখবেন।' : '✓ Global payment settings saved. All customers now see these numbers at checkout.'}</span>
          </div>
        )}

        {validationError && (
          <div className="p-3.5 bg-rose-500/10 border border-rose-500/30 rounded-2xl text-rose-400 text-xs font-bold flex items-center gap-2 animate-in fade-in">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{validationError}</span>
          </div>
        )}

        <form onSubmit={handleSave} className="space-y-6">
          {/* Method Cards Grid */}
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h4 className="font-extrabold text-xs text-slate-300 uppercase tracking-wider flex items-center gap-2">
                <span>🇧🇩</span> {isBn ? 'সাজানো পেমেন্ট মাধ্যম' : 'Configured Payment Methods'}
              </h4>
              <span className="text-[11px] text-slate-400">
                {isBn ? 'অ্যাকাউন্ট নম্বর, নির্দেশনা ও প্রাপ্যতা সাজান' : 'Customize account numbers, instructions & availability'}
              </span>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {/* BKASH CARD */}
              <div className={`p-4 sm:p-5 rounded-2xl border transition-all space-y-3.5 ${
                bkashEnabled ? 'bg-slate-950 border-pink-500/40 shadow-lg shadow-pink-950/20' : 'bg-slate-950/40 border-slate-800/80 opacity-60'
              }`}>
                <div className="flex items-center justify-between border-b border-slate-800/80 pb-2.5">
                  <div className="flex items-center gap-2.5">
                    <BkashIcon className="w-8 h-8 shrink-0" />
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-extrabold text-sm text-pink-400">bKash</span>
                        {isBn && (
                          <span className="text-[11px] px-2 py-0.5 rounded bg-pink-500/10 text-pink-300 border border-pink-500/20 font-bold">
                            বিকাশ
                          </span>
                        )}
                      </div>
                      <span className="text-[11px] text-slate-400">{isBn ? 'সরাসরি মোবাইল ওয়ালেট স্থানান্তর' : 'Direct mobile wallet transfer'}</span>
                    </div>
                  </div>
                  <label className="flex items-center gap-1.5 cursor-pointer text-xs font-bold">
                    <input
                      type="checkbox"
                      checked={bkashEnabled}
                      onChange={(e) => setBkashEnabled(e.target.checked)}
                      className="w-4 h-4 accent-pink-500 rounded cursor-pointer"
                    />
                    <span className={bkashEnabled ? 'text-pink-400' : 'text-slate-500'}>
                      {bkashEnabled ? (isBn ? 'চালু' : 'Enabled') : (isBn ? 'বন্ধ' : 'Disabled')}
                    </span>
                  </label>
                </div>

                {bkashEnabled && (
                  <div className="space-y-3 text-xs">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[11px] font-bold text-slate-300 mb-1">
                          {isBn ? 'bKash অ্যাকাউন্ট নম্বর' : 'bKash Account Number'} <span className="text-rose-400">*</span>
                        </label>
                        <input
                          type="text"
                          value={bkashNumber}
                          onChange={(e) => setBkashNumber(e.target.value)}
                          placeholder="017XXXXXXXX"
                          className="w-full py-2 px-3 bg-slate-900 border border-slate-800 rounded-xl font-mono font-bold text-amber-400 focus:outline-none focus:border-pink-500 text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-slate-300 mb-1">
                          {isBn ? 'অ্যাকাউন্টের ধরন' : 'Account Type'}
                        </label>
                        <select
                          value={bkashType}
                          onChange={(e) => setBkashType(e.target.value)}
                          className="w-full py-2 px-3 bg-slate-900 border border-slate-800 rounded-xl text-slate-200 focus:outline-none focus:border-pink-500 text-xs font-bold"
                        >
                          <option value="Personal">{isBn ? 'ব্যক্তিগত (সেন্ড মানি)' : 'Personal (Send Money)'}</option>
                          <option value="Merchant">{isBn ? 'মার্চেন্ট (পেমেন্ট)' : 'Merchant (Payment)'}</option>
                          <option value="Agent">{isBn ? 'এজেন্ট (ক্যাশ ইন)' : 'Agent (Cash In)'}</option>
                        </select>
                      </div>
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold text-slate-300 mb-1">
                        {isBn ? 'কাস্টমারের পেমেন্ট নির্দেশনা' : 'Customer Payment Instructions'}
                      </label>
                      <textarea
                        rows={3}
                        value={bkashInstructions}
                        onChange={(e) => setBkashInstructions(e.target.value)}
                        placeholder={isBn ? 'চেকআউটের সময় কাস্টমারের জন্য নির্দেশনা...' : 'Instructions for customer during checkout...'}
                        className="w-full py-2 px-3 bg-slate-900 border border-slate-800 rounded-xl text-slate-200 focus:outline-none focus:border-pink-500 text-xs leading-relaxed"
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* NAGAD CARD */}
              <div className={`p-4 sm:p-5 rounded-2xl border transition-all space-y-3.5 ${
                nagadEnabled ? 'bg-slate-950 border-orange-500/40 shadow-lg shadow-orange-950/20' : 'bg-slate-950/40 border-slate-800/80 opacity-60'
              }`}>
                <div className="flex items-center justify-between border-b border-slate-800/80 pb-2.5">
                  <div className="flex items-center gap-2.5">
                    <NagadIcon className="w-8 h-8 shrink-0" />
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-extrabold text-sm text-orange-400">Nagad</span>
                        {isBn && (
                          <span className="text-[11px] px-2 py-0.5 rounded bg-orange-500/10 text-orange-300 border border-orange-500/20 font-bold">
                            নগদ
                          </span>
                        )}
                      </div>
                      <span className="text-[11px] text-slate-400">{isBn ? 'ডাক বিভাগের মোবাইল আর্থিক সেবা' : 'Post Office Mobile Financial Service'}</span>
                    </div>
                  </div>
                  <label className="flex items-center gap-1.5 cursor-pointer text-xs font-bold">
                    <input
                      type="checkbox"
                      checked={nagadEnabled}
                      onChange={(e) => setNagadEnabled(e.target.checked)}
                      className="w-4 h-4 accent-orange-500 rounded cursor-pointer"
                    />
                    <span className={nagadEnabled ? 'text-orange-400' : 'text-slate-500'}>
                      {nagadEnabled ? (isBn ? 'চালু' : 'Enabled') : (isBn ? 'বন্ধ' : 'Disabled')}
                    </span>
                  </label>
                </div>

                {nagadEnabled && (
                  <div className="space-y-3 text-xs">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[11px] font-bold text-slate-300 mb-1">
                          {isBn ? 'Nagad অ্যাকাউন্ট নম্বর' : 'Nagad Account Number'} <span className="text-rose-400">*</span>
                        </label>
                        <input
                          type="text"
                          value={nagadNumber}
                          onChange={(e) => setNagadNumber(e.target.value)}
                          placeholder="018XXXXXXXX"
                          className="w-full py-2 px-3 bg-slate-900 border border-slate-800 rounded-xl font-mono font-bold text-amber-400 focus:outline-none focus:border-orange-500 text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-slate-300 mb-1">
                          {isBn ? 'অ্যাকাউন্টের ধরন' : 'Account Type'}
                        </label>
                        <select
                          value={nagadType}
                          onChange={(e) => setNagadType(e.target.value)}
                          className="w-full py-2 px-3 bg-slate-900 border border-slate-800 rounded-xl text-slate-200 focus:outline-none focus:border-orange-500 text-xs font-bold"
                        >
                          <option value="Personal">{isBn ? 'ব্যক্তিগত (সেন্ড মানি)' : 'Personal (Send Money)'}</option>
                          <option value="Merchant">{isBn ? 'মার্চেন্ট (পেমেন্ট)' : 'Merchant (Payment)'}</option>
                          <option value="Agent">{isBn ? 'এজেন্ট (ক্যাশ ইন)' : 'Agent (Cash In)'}</option>
                        </select>
                      </div>
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold text-slate-300 mb-1">
                        {isBn ? 'কাস্টমারের পেমেন্ট নির্দেশনা' : 'Customer Payment Instructions'}
                      </label>
                      <textarea
                        rows={3}
                        value={nagadInstructions}
                        onChange={(e) => setNagadInstructions(e.target.value)}
                        placeholder={isBn ? 'চেকআউটের সময় কাস্টমারের জন্য নির্দেশনা...' : 'Instructions for customer during checkout...'}
                        className="w-full py-2 px-3 bg-slate-900 border border-slate-800 rounded-xl text-slate-200 focus:outline-none focus:border-orange-500 text-xs leading-relaxed"
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* ROCKET CARD */}
              <div className={`p-4 sm:p-5 rounded-2xl border transition-all space-y-3.5 ${
                rocketEnabled ? 'bg-slate-950 border-purple-500/40 shadow-lg shadow-purple-950/20' : 'bg-slate-950/40 border-slate-800/80 opacity-60'
              }`}>
                <div className="flex items-center justify-between border-b border-slate-800/80 pb-2.5">
                  <div className="flex items-center gap-2.5">
                    <RocketIcon className="w-8 h-8 shrink-0" />
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-extrabold text-sm text-purple-400">{isBn ? 'Rocket (ডিবিবিএল)' : 'Rocket (DBBL)'}</span>
                        {isBn && (
                          <span className="text-[11px] px-2 py-0.5 rounded bg-purple-500/10 text-purple-300 border border-purple-500/20 font-bold">
                            রকেট
                          </span>
                        )}
                      </div>
                      <span className="text-[11px] text-slate-400">{isBn ? 'ডাচ-বাংলা ব্যাংক মোবাইল ব্যাংকিং' : 'Dutch-Bangla Bank Mobile Banking'}</span>
                    </div>
                  </div>
                  <label className="flex items-center gap-1.5 cursor-pointer text-xs font-bold">
                    <input
                      type="checkbox"
                      checked={rocketEnabled}
                      onChange={(e) => setRocketEnabled(e.target.checked)}
                      className="w-4 h-4 accent-purple-500 rounded cursor-pointer"
                    />
                    <span className={rocketEnabled ? 'text-purple-400' : 'text-slate-500'}>
                      {rocketEnabled ? (isBn ? 'চালু' : 'Enabled') : (isBn ? 'বন্ধ' : 'Disabled')}
                    </span>
                  </label>
                </div>

                {rocketEnabled && (
                  <div className="space-y-3 text-xs">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[11px] font-bold text-slate-300 mb-1">
                          {isBn ? 'Rocket নম্বর (যাচাই অঙ্কসহ)' : 'Rocket Number (with Check Digit)'} <span className="text-rose-400">*</span>
                        </label>
                        <input
                          type="text"
                          value={rocketNumber}
                          onChange={(e) => setRocketNumber(e.target.value)}
                          placeholder="019XXXXXXXX-X"
                          className="w-full py-2 px-3 bg-slate-900 border border-slate-800 rounded-xl font-mono font-bold text-amber-400 focus:outline-none focus:border-purple-500 text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-slate-300 mb-1">
                          {isBn ? 'অ্যাকাউন্টের ধরন' : 'Account Type'}
                        </label>
                        <select
                          value={rocketType}
                          onChange={(e) => setRocketType(e.target.value)}
                          className="w-full py-2 px-3 bg-slate-900 border border-slate-800 rounded-xl text-slate-200 focus:outline-none focus:border-purple-500 text-xs font-bold"
                        >
                          <option value="Personal">{isBn ? 'ব্যক্তিগত (সেন্ড মানি)' : 'Personal (Send Money)'}</option>
                          <option value="Merchant">{isBn ? 'মার্চেন্ট (পেমেন্ট)' : 'Merchant (Payment)'}</option>
                          <option value="Agent">{isBn ? 'এজেন্ট (ক্যাশ ইন)' : 'Agent (Cash In)'}</option>
                        </select>
                      </div>
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold text-slate-300 mb-1">
                        {isBn ? 'কাস্টমারের পেমেন্ট নির্দেশনা' : 'Customer Payment Instructions'}
                      </label>
                      <textarea
                        rows={3}
                        value={rocketInstructions}
                        onChange={(e) => setRocketInstructions(e.target.value)}
                        placeholder={isBn ? 'চেকআউটের সময় কাস্টমারের জন্য নির্দেশনা...' : 'Instructions for customer during checkout...'}
                        className="w-full py-2 px-3 bg-slate-900 border border-slate-800 rounded-xl text-slate-200 focus:outline-none focus:border-purple-500 text-xs leading-relaxed"
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* BANK WIRE TRANSFER CARD */}
              <div className={`p-4 sm:p-5 rounded-2xl border transition-all space-y-3.5 ${
                bankEnabled ? 'bg-slate-950 border-blue-500/40 shadow-lg shadow-blue-950/20' : 'bg-slate-950/40 border-slate-800/80 opacity-60'
              }`}>
                <div className="flex items-center justify-between border-b border-slate-800/80 pb-2.5">
                  <div className="flex items-center gap-2.5">
                    <BankTransferIcon className="w-8 h-8 shrink-0" />
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-extrabold text-sm text-blue-400">{isBn ? 'ব্যাংক পেমেন্ট' : 'Bank Payment'}</span>
                        {isBn && (
                          <span className="text-[11px] px-2 py-0.5 rounded bg-blue-500/10 text-blue-300 border border-blue-500/20 font-bold">
                            ব্যাংক ট্রান্সফার
                          </span>
                        )}
                      </div>
                      <span className="text-[11px] text-slate-400">{isBn ? 'ইএফটি / এনপিএসবি / বিইএফটিএন সরাসরি ব্যাংক স্থানান্তর' : 'EFT / NPSB / BEFTN Direct Bank Wire'}</span>
                    </div>
                  </div>
                  <label className="flex items-center gap-1.5 cursor-pointer text-xs font-bold">
                    <input
                      type="checkbox"
                      checked={bankEnabled}
                      onChange={(e) => setBankEnabled(e.target.checked)}
                      className="w-4 h-4 accent-blue-500 rounded cursor-pointer"
                    />
                    <span className={bankEnabled ? 'text-blue-400' : 'text-slate-500'}>
                      {bankEnabled ? (isBn ? 'চালু' : 'Enabled') : (isBn ? 'বন্ধ' : 'Disabled')}
                    </span>
                  </label>
                </div>

                {bankEnabled && (
                  <div className="space-y-3 text-xs">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[11px] font-bold text-slate-300 mb-1">
                          {isBn ? 'ব্যাংকের নাম' : 'Bank Name'} <span className="text-rose-400">*</span>
                        </label>
                        <input
                          type="text"
                          value={bankName}
                          onChange={(e) => setBankName(e.target.value)}
                          placeholder={isBn ? 'ব্যাংকের নাম' : 'Bank name'}
                          className="w-full py-2 px-3 bg-slate-900 border border-slate-800 rounded-xl font-bold text-white focus:outline-none focus:border-blue-500 text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-slate-300 mb-1">
                          {isBn ? 'শাখার নাম' : 'Branch Name'}
                        </label>
                        <input
                          type="text"
                          value={bankBranch}
                          onChange={(e) => setBankBranch(e.target.value)}
                          placeholder={isBn ? 'শাখার নাম' : 'Branch name'}
                          className="w-full py-2 px-3 bg-slate-900 border border-slate-800 rounded-xl font-bold text-white focus:outline-none focus:border-blue-500 text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-slate-300 mb-1">
                          {isBn ? 'অ্যাকাউন্টের নাম (সুবিধাভোগী)' : 'Account Name (Beneficiary)'}
                        </label>
                        <input
                          type="text"
                          value={bankAccountName}
                          onChange={(e) => setBankAccountName(e.target.value)}
                          placeholder={isBn ? 'অ্যাকাউন্টধারীর নাম' : 'Account holder name'}
                          className="w-full py-2 px-3 bg-slate-900 border border-slate-800 rounded-xl font-bold text-white focus:outline-none focus:border-blue-500 text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-slate-300 mb-1">
                          {isBn ? 'ব্যাংক অ্যাকাউন্ট নম্বর' : 'Bank Account Number'} <span className="text-rose-400">*</span>
                        </label>
                        <input
                          type="text"
                          value={bankAccountNumber}
                          onChange={(e) => setBankAccountNumber(e.target.value)}
                          placeholder={isBn ? 'আসল ব্যাংক অ্যাকাউন্ট নম্বর' : 'Real bank account number'}
                          className="w-full py-2 px-3 bg-slate-900 border border-slate-800 rounded-xl font-mono font-bold text-amber-400 focus:outline-none focus:border-blue-500 text-xs"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold text-slate-300 mb-1">
                        {isBn ? 'রাউটিং নম্বর' : 'Routing Number'}
                      </label>
                      <input
                        type="text"
                        value={bankRoutingNumber}
                        onChange={(e) => setBankRoutingNumber(e.target.value)}
                        placeholder={isBn ? '৯ অঙ্কের রাউটিং নম্বর (ঐচ্ছিক)' : '9-digit routing number (optional)'}
                        className="w-full py-2 px-3 bg-slate-900 border border-slate-800 rounded-xl font-mono text-slate-200 focus:outline-none focus:border-blue-500 text-xs"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold text-slate-300 mb-1">
                        {isBn ? 'ব্যাংক ট্রান্সফার নির্দেশনা' : 'Bank Transfer Instructions'}
                      </label>
                      <textarea
                        rows={2}
                        value={bankInstructions}
                        onChange={(e) => setBankInstructions(e.target.value)}
                        placeholder={isBn ? 'চেকআউটের সময় কাস্টমারের জন্য নির্দেশনা...' : 'Instructions for customer during checkout...'}
                        className="w-full py-2 px-3 bg-slate-900 border border-slate-800 rounded-xl text-slate-200 focus:outline-none focus:border-blue-500 text-xs leading-relaxed"
                      />
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Global Store & Verification Instructions */}
          <div className="p-5 bg-slate-950 border border-slate-800 rounded-2xl space-y-4">
            <h4 className="font-extrabold text-xs text-slate-300 uppercase tracking-wider flex items-center gap-2">
              <span>🏷️</span> {isBn ? 'স্টোর ও যাচাইয়ের তথ্য' : 'Store & Verification Parameters'}
            </h4>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <div>
                <label className="block font-bold text-slate-300 mb-1">
                  {isBn ? 'গ্রহীতা / অ্যাকাউন্টধারীর নাম' : 'Receiver / Account Holder Name'} <span className="text-rose-400">*</span>
                </label>
                <input
                  type="text"
                  value={receiverName}
                  onChange={(e) => setReceiverName(e.target.value)}
                  placeholder={isBn ? 'অ্যাকাউন্টধারীর নাম' : 'Account holder name'}
                  className="w-full py-2.5 px-3.5 bg-slate-900 border border-slate-800 rounded-xl text-slate-200 focus:outline-none focus:border-[#ff5c01] text-xs font-bold"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-300 mb-1">
                  {isBn ? 'স্টোর / ব্র্যান্ডের প্রদর্শিত নাম' : 'Store / Brand Display Name'} <span className="text-rose-400">*</span>
                </label>
                <input
                  type="text"
                  value={storeName}
                  onChange={(e) => setStoreName(e.target.value)}
                  placeholder={isBn ? 'যেমন: YearInvo' : 'e.g. YearInvo'}
                  className="w-full py-2.5 px-3.5 bg-slate-900 border border-slate-800 rounded-xl text-slate-200 focus:outline-none focus:border-[#ff5c01] text-xs font-bold"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block font-bold text-slate-300 mb-1">
                  {isBn ? 'লেনদেন আইডির নির্দেশনা (চেকআউটে লেনদেন আইডি ঘরের উপরে দেখানো হয়)' : 'Transaction ID Instruction (Shown above TrxID input during Checkout)'} <span className="text-rose-400">*</span>
                </label>
                <textarea
                  rows={2}
                  value={transactionIdInstruction}
                  onChange={(e) => setTransactionIdInstruction(e.target.value)}
                  placeholder={isBn ? 'যেমন: আপনার লেনদেন আইডি বা ব্যাংক তথ্যসূত্র নম্বর কপি করে নিচে দিন।' : 'e.g. Copy your transaction ID (TrxID) or Bank Reference Number and enter it below.'}
                  className="w-full py-2.5 px-3.5 bg-slate-900 border border-slate-800 rounded-xl text-slate-200 focus:outline-none focus:border-[#ff5c01] text-xs leading-relaxed"
                />
              </div>
            </div>
          </div>

          {/* Customer Checkout Preview (after saving) Card */}
          <div className="p-5 bg-gradient-to-br from-slate-950 via-slate-900 to-slate-950 border border-slate-800 rounded-2xl space-y-3">
            <div className="flex items-center justify-between">
              <span className="font-extrabold text-xs text-amber-400 uppercase tracking-wider flex items-center gap-2">
                <Eye className="w-4 h-4" /> {isBn ? 'কাস্টমার চেকআউটের পূর্বরূপ (সংরক্ষণের পর)' : 'Customer Checkout Preview (after saving)'}
              </span>
              <div className="flex items-center gap-1 bg-slate-900 p-1 rounded-xl border border-slate-800">
                {bkashEnabled && (
                  <button
                    type="button"
                    onClick={() => setActivePreviewMethod('bkash')} aria-pressed={activePreviewMethod === 'bkash'} aria-label={isBn ? 'bKash চেকআউটের পূর্বরূপ' : 'Preview bkash checkout'}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer ${
                      activePreviewMethod === 'bkash' ? 'bg-pink-600 text-white' : 'text-slate-400'
                    }`}
                  >
                    bKash
                  </button>
                )}
                {nagadEnabled && (
                  <button
                    type="button"
                    onClick={() => setActivePreviewMethod('nagad')} aria-pressed={activePreviewMethod === 'nagad'} aria-label={isBn ? 'Nagad চেকআউটের পূর্বরূপ' : 'Preview nagad checkout'}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer ${
                      activePreviewMethod === 'nagad' ? 'bg-orange-600 text-white' : 'text-slate-400'
                    }`}
                  >
                    Nagad
                  </button>
                )}
                {rocketEnabled && (
                  <button
                    type="button"
                    onClick={() => setActivePreviewMethod('rocket')} aria-pressed={activePreviewMethod === 'rocket'} aria-label={isBn ? 'Rocket চেকআউটের পূর্বরূপ' : 'Preview rocket checkout'}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer ${
                      activePreviewMethod === 'rocket' ? 'bg-purple-600 text-white' : 'text-slate-400'
                    }`}
                  >
                    Rocket
                  </button>
                )}
                {bankEnabled && (
                  <button
                    type="button"
                    onClick={() => setActivePreviewMethod('bank')} aria-pressed={activePreviewMethod === 'bank'} aria-label={isBn ? 'ব্যাংক চেকআউটের পূর্বরূপ' : 'Preview bank checkout'}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer ${
                      activePreviewMethod === 'bank' ? 'bg-blue-600 text-white' : 'text-slate-400'
                    }`}
                  >
                    {isBn ? 'ব্যাংক' : 'Bank'}
                  </button>
                )}
              </div>
            </div>

            <div className="p-4 bg-slate-950/80 rounded-xl border border-slate-800 space-y-3 text-xs">
              <div className="flex items-center justify-between border-b border-slate-800 pb-2">
                <div className="flex items-center gap-2">
                  {activePreviewMethod === 'bkash' && <BkashLogo />}
                  {activePreviewMethod === 'nagad' && <NagadLogo />}
                  {activePreviewMethod === 'rocket' && <RocketLogo />}
                  {activePreviewMethod === 'bank' && <BankTransferLogo />}
                  <span className="font-bold text-white">
                    {activePreviewMethod === 'bkash'
                      ? (isBn ? 'bKash মোবাইল ওয়ালেট' : 'bKash Mobile Wallet')
                      : activePreviewMethod === 'nagad'
                      ? (isBn ? 'Nagad মোবাইল ব্যাংকিং' : 'Nagad Mobile Banking')
                      : activePreviewMethod === 'rocket'
                      ? (isBn ? 'ডিবিবিএল Rocket' : 'DBBL Rocket')
                      : (isBn ? 'ব্যাংক স্থানান্তর' : 'Bank Wire Transfer')}
                  </span>
                </div>
                <span className="px-2 py-0.5 rounded bg-slate-900 text-[11px] text-amber-400 font-bold border border-slate-800">
                  {storeName || 'YearInvo'}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px] bg-slate-900/60 p-3 rounded-lg border border-slate-800/60">
                <div>
                  <span className="text-slate-500 block text-[11px]">{isBn ? 'পেমেন্ট নম্বর' : 'Payment Number'}</span>
                  <span className="font-mono font-extrabold text-amber-400">
                    {activePreviewMethod === 'bkash'
                      ? bkashNumber || '—'
                      : activePreviewMethod === 'nagad'
                      ? nagadNumber || '—'
                      : activePreviewMethod === 'rocket'
                      ? rocketNumber || '—'
                      : bankAccountNumber || '—'}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block text-[11px]">{isBn ? 'গ্রহীতার নাম' : 'Receiver Name'}</span>
                  <span className="font-bold text-slate-200">
                    {activePreviewMethod === 'bank' ? bankAccountName || receiverName : receiverName}
                  </span>
                </div>
                {activePreviewMethod === 'bank' && (
                  <>
                    <div>
                      <span className="text-slate-500 block text-[11px]">{isBn ? 'ব্যাংক ও শাখা' : 'Bank & Branch'}</span>
                      <span className="font-bold text-slate-200">
                        {bankName} ({bankBranch})
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-500 block text-[11px]">{isBn ? 'রাউটিং নম্বর' : 'Routing Number'}</span>
                      <span className="font-mono font-bold text-slate-200">
                        {bankRoutingNumber}
                      </span>
                    </div>
                  </>
                )}
              </div>

              <div className="bg-slate-900/40 p-2.5 rounded-lg border border-slate-800/40 text-[11px] space-y-1">
                <span className="text-[11px] font-bold uppercase text-slate-400 block">
                  {isBn ? 'নির্দেশনা:' : 'Instructions:'}
                </span>
                <p className="text-slate-300 whitespace-pre-line leading-relaxed">
                  {activePreviewMethod === 'bkash'
                    ? bkashInstructions
                    : activePreviewMethod === 'nagad'
                    ? nagadInstructions
                    : activePreviewMethod === 'rocket'
                    ? rocketInstructions
                    : bankInstructions}
                </p>
              </div>

              <div className="text-[11px] text-slate-400 italic">
                {transactionIdInstruction}
              </div>
            </div>
          </div>

          {/* Action Buttons */}
          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="submit"
              disabled={isSaving || isLoadingGlobal}
              className="px-6 py-3 bg-[#ff5c01] hover:bg-[#e05100] disabled:opacity-50 text-white font-extrabold text-xs rounded-xl shadow-lg shadow-[#ff5c01]/25 transition-all flex items-center gap-2 cursor-pointer"
            >
              <Save className="w-4 h-4" />
              <span>{isSaving ? (isBn ? 'বৈশ্বিকভাবে সংরক্ষণ হচ্ছে…' : 'Saving globally…') : (isBn ? 'বৈশ্বিক পেমেন্ট সেটিং সংরক্ষণ করুন' : 'Save Global Payment Settings')}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
