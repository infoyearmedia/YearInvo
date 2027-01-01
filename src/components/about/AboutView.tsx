import React, { useState } from 'react';
import { useApp } from '../../context/AppContext';
import { getDisplayBrandName } from '../../utils/brand';
import {
  Info,
  Shield,
  FileText,
  Building2,
  Code2,
  Globe,
  Mail,
  MapPin,
  CheckCircle2,
  ExternalLink,
  Layers,
  Lightbulb,
  Zap,
  Lock,
  ChevronRight,
  X,
  Award,
  Heart,
} from 'lucide-react';

export const AboutView: React.FC = () => {
  const { settings, user, language } = useApp();
  const isBn = language === 'bn';
  const [activeModal, setActiveModal] = useState<'privacy' | 'terms' | null>(null);

  const brandName = getDisplayBrandName(settings.brandName || user?.brandName);
  const appVersion = 'v1.0.0';

  const features = [
    {
      title: isBn ? 'স্মার্ট POS ও দ্রুত বিল' : 'Smart POS & Quick Checkout',
      desc: isBn ? 'থার্মাল বারকোড স্ক্যান, দ্রুত টাকা নেওয়া ও রসিদ ছাপানোসহ বিক্রিকেন্দ্র।' : 'Point of sale with thermal barcode scanning, quick tender, and receipt printing.',
      icon: Zap,
      color: 'text-amber-500 bg-amber-500/10',
    },
    {
      title: isBn ? 'স্টক নিরীক্ষা ও অ্যালার্ট' : 'Inventory Audit & Alerts',
      desc: isBn ? 'স্টকের হিসাব রাখা, অ্যাপের ভেতরে কম স্টকের অ্যালার্ট ও মেয়াদ শেষের তারিখ ম্যানেজমেন্ট।' : 'Stock tracking, in-app low-stock warnings, and expiry date management.',
      icon: Layers,
      color: 'text-indigo-500 bg-indigo-500/10',
    },
    {
      title: isBn ? 'কাস্টমারের বাকির খাতা' : 'Customer Due Ledger',
      desc: isBn ? 'কাস্টমারের বাকির হিসাব ও আংশিক পেমেন্টের ইতিহাসের রেকর্ড রাখুন।' : 'Track record of customer credit accounts and partial payment history.',
      icon: Shield,
      color: 'text-emerald-500 bg-emerald-500/10',
    },
    {
      title: isBn ? 'AI ব্যবসা পরামর্শক (শীঘ্রই আসছে)' : 'AI Business Advisor (Coming Soon)',
      desc: isBn ? 'পরিকল্পিত: বিক্রির ধারা সম্পর্কে ধারণা ও স্টক পূরণের নির্দেশনা। এই সুবিধা এখনো চালু হয়নি।' : 'Planned: sales trend insights and restock guidance. This feature is not available yet.',
      icon: Lightbulb,
      color: 'text-purple-500 bg-purple-500/10',
    },
  ];

  return (
    <div className="space-y-6 pb-12 max-w-5xl mx-auto">
      {/* Hero Header Banner */}
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-r from-slate-900 via-slate-900 to-slate-950 border border-slate-800 p-8 shadow-xl text-white">
        <div className="absolute top-0 right-0 -mr-16 -mt-16 w-64 h-64 bg-[#ff5c01]/15 rounded-full blur-3xl pointer-events-none" />
        <div className="relative z-10 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
          <div className="space-y-3">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#ff5c01]/20 border border-[#ff5c01]/30 text-[#ff5c01] text-xs font-bold">
              <Award className="w-3.5 h-3.5" />
              <span>{isBn ? 'আনুষ্ঠানিক প্রকাশ' : 'Official Release'}</span>
            </div>
            <h1 className="text-3xl sm:text-4xl font-black tracking-tight text-white">
              {brandName}
            </h1>
            <p className="text-sm text-slate-300 max-w-xl leading-relaxed">
              {isBn ? 'আধুনিক সুপারশপ ও ব্যবসায়ীদের জন্য সম্পূর্ণ খুচরা ব্যবসা ম্যানেজমেন্ট ও স্টক ম্যানেজমেন্টের সমাধান।' : 'Complete Retail Operating System & Inventory Management Solution for Modern Supermarkets & Merchants.'}
            </p>
            <div className="flex flex-wrap items-center gap-4 text-xs text-slate-400 font-mono pt-1">
              <span className="px-2.5 py-1 rounded-lg bg-slate-800/80 border border-slate-700 text-slate-200 font-bold">
                {isBn ? 'ভার্সন' : 'Version'}: {appVersion}
              </span>
              <span>{isBn ? 'প্ল্যান' : 'Plans'}: Free / Pro / Premium</span>
            </div>
          </div>

          <div className="p-4 rounded-2xl bg-slate-800/60 border border-slate-700/60 text-center space-y-1.5 shrink-0 min-w-[180px]">
            <div className="w-12 h-12 rounded-2xl bg-[#ff5c01] text-white flex items-center justify-center mx-auto shadow-lg shadow-[#ff5c01]/20 font-black text-xl">
              SM
            </div>
            <p className="font-extrabold text-sm text-white">{brandName}</p>
            <p className="text-[11px] text-emerald-400 font-semibold flex items-center justify-center gap-1">
              <CheckCircle2 className="w-3 h-3" /> Free / Pro / Premium
            </p>
          </div>
        </div>
      </div>

      {/* Grid: App Features & Overview */}
      <div className="space-y-4">
        <h2 className="text-lg font-black text-slate-900 dark:text-white flex items-center gap-2">
          <Layers className="w-5 h-5 text-[#ff5c01]" />
          <span>{isBn ? 'মূল সক্ষমতা ও সুবিধার সারসংক্ষেপ' : 'Core Capabilities & Features Overview'}</span>
        </h2>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {features.map((f, i) => {
            const Icon = f.icon;
            return (
              <div
                key={i}
                className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-xs flex items-start gap-4"
              >
                <div className={`p-3 rounded-2xl ${f.color} shrink-0`}>
                  <Icon className="w-6 h-6" />
                </div>
                <div className="space-y-1">
                  <h3 className="font-bold text-sm text-slate-900 dark:text-slate-100">{f.title}</h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">{f.desc}</p>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Company & Developer Info Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Company Info */}
        <div className="p-6 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-xs space-y-4">
          <div className="flex items-center gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
            <div className="p-2.5 rounded-xl bg-blue-500/10 text-blue-600 dark:text-blue-400">
              <Building2 className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-extrabold text-sm text-slate-900 dark:text-slate-100">{isBn ? 'কোম্পানির তথ্য' : 'Company Information'}</h3>
              <p className="text-xs text-slate-400">{isBn ? 'খুচরা ব্যবসার প্রযুক্তি ও ক্লাউড প্ল্যাটফর্ম' : 'Retail Tech & Cloud Platform'}</p>
            </div>
          </div>

          <div className="space-y-3 text-xs text-slate-600 dark:text-slate-300">
            <div>
              <span className="text-slate-400 font-semibold block text-[11px] uppercase tracking-wider">{isBn ? 'আইনি প্রতিষ্ঠান' : 'Legal Entity'}</span>
              <span className="font-bold text-slate-900 dark:text-slate-100 text-sm">YearInvo (Year Media)</span>
            </div>
            <div>
              <span className="text-slate-400 font-semibold block text-[11px] uppercase tracking-wider">{isBn ? 'লক্ষ্য' : 'Mission'}</span>
              <p className="leading-relaxed mt-0.5">
                {isBn ? 'সারা বিশ্বের ব্যবসায় আধুনিক, সহজলভ্য ও অফলাইনে চলার মতো দোকান ম্যানেজমেন্ট ও আর্থিক হিসাবের সুবিধা পৌঁছে দেওয়া।' : 'Providing modern, accessible, offline-ready store management and financial accounting tools to businesses globally.'}
              </p>
            </div>
            <div>
              <span className="text-slate-400 font-semibold block text-[11px] uppercase tracking-wider">{isBn ? 'প্রধান কার্যালয়' : 'Headquarters'}</span>
              <p className="flex items-center gap-1.5 mt-0.5 font-medium">
                <MapPin className="w-3.5 h-3.5 text-[#ff5c01]" />
                {isBn ? 'ঢাকা, বাংলাদেশ' : 'Dhaka, Bangladesh'}
              </p>
            </div>
          </div>
        </div>

        {/* Developer Information */}
        <div className="p-6 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-xs space-y-4">
          <div className="flex items-center gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
            <div className="p-2.5 rounded-xl bg-purple-500/10 text-purple-600 dark:text-purple-400">
              <Code2 className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-extrabold text-sm text-slate-900 dark:text-slate-100">{isBn ? 'নির্মাতার তথ্য' : 'Developer Information'}</h3>
              <p className="text-xs text-slate-400">{isBn ? 'প্রকৌশল ও প্রোডাক্টের কাঠামো' : 'Engineering & Product Architecture'}</p>
            </div>
          </div>

          <div className="space-y-3 text-xs text-slate-600 dark:text-slate-300">
            <div>
              <span className="text-slate-400 font-semibold block text-[11px] uppercase tracking-wider">{isBn ? 'প্রধান নির্মাতা ও দল' : 'Lead Developer & Team'}</span>
              <span className="font-bold text-slate-900 dark:text-slate-100 text-sm">{isBn ? 'YearInvo প্রকৌশল দল' : 'YearInvo Engineering'}</span>
            </div>
            <div>
              <span className="text-slate-400 font-semibold block text-[11px] uppercase tracking-wider">{isBn ? 'ব্যবহৃত প্রযুক্তি' : 'Technology Stack'}</span>
              <p className="font-mono text-[11px] bg-slate-50 dark:bg-slate-800 p-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 mt-1">
                React 19 + Vite • TypeScript • Tailwind CSS • {isBn ? 'ক্লাউড সেভ' : 'Cloud Storage'}
              </p>
            </div>
            <div>
              <span className="text-slate-400 font-semibold block text-[11px] uppercase tracking-wider">{isBn ? 'নিরাপত্তার মান' : 'Security Standards'}</span>
              <p className="flex items-center gap-1.5 mt-0.5 font-medium text-emerald-600 dark:text-emerald-400">
                <Lock className="w-3.5 h-3.5" />
                {isBn ? 'স্থানীয় ক্যাশ ও অ্যাকাউন্টে প্রবেশসহ ক্লাউড সিঙ্ক' : 'Cloud sync with local cache & account sign-in'}
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Website & Contact Info */}
      <div className="p-6 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-xs space-y-4">
        <h3 className="font-extrabold text-sm text-slate-900 dark:text-slate-100 border-b border-slate-100 dark:border-slate-800 pb-3">
          {isBn ? 'যোগাযোগ ও ওয়েব সম্পদ' : 'Contact & Web Resources'}
        </h3>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <a
            href="https://yearinvo.store"
            target="_blank"
            rel="noopener noreferrer"
            className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/80 hover:border-[#ff5c01] transition-all group flex flex-col justify-between"
          >
            <div className="flex items-center justify-between mb-2">
              <Globe className="w-5 h-5 text-[#ff5c01]" />
              <ExternalLink className="w-4 h-4 text-slate-400 group-hover:text-[#ff5c01]" />
            </div>
            <div>
              <p className="text-[11px] text-slate-400 uppercase font-bold">{isBn ? 'আনুষ্ঠানিক ওয়েবসাইট' : 'Official Website'}</p>
              <p className="font-extrabold text-xs text-slate-900 dark:text-slate-100 mt-0.5">https://yearinvo.store</p>
            </div>
          </a>

          <a
            href="mailto:yearinvo@gmail.com"
            className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/80 hover:border-[#ff5c01] transition-all group flex flex-col justify-between"
          >
            <div className="flex items-center justify-between mb-2">
              <Mail className="w-5 h-5 text-indigo-500" />
              <ChevronRight className="w-4 h-4 text-slate-400 group-hover:text-indigo-500" />
            </div>
            <div>
              <p className="text-[11px] text-slate-400 uppercase font-bold">{isBn ? 'সাপোর্টের ইমেইল' : 'Support Email'}</p>
              <p className="font-extrabold text-xs text-slate-900 dark:text-slate-100 mt-0.5">yearinvo@gmail.com</p>
            </div>
          </a>
        </div>
      </div>

      {/* Legal & Copyright Section */}
      <div className="p-6 rounded-3xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800/80 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs">
        <div className="space-y-1 text-center sm:text-left">
          <p className="font-bold text-slate-800 dark:text-slate-200">
            © 2026 {brandName} (YearInvo){isBn ? '। অল রাইটস রিজার্ভড।' : '. All rights reserved.'}
          </p>
          <p className="text-slate-500 text-[11px] flex items-center justify-center sm:justify-start gap-1">
            {isBn ? 'সারা বিশ্বের দোকান মালিক ও ব্যবসায়ীদের জন্য ভালোবাসা দিয়ে তৈরি' : <>Built with <Heart className="w-3 h-3 text-rose-500 fill-rose-500" /> for store owners &amp; merchants worldwide.</>}
          </p>
        </div>

        {/* Legal Action Buttons */}
        <div className="flex items-center gap-3 shrink-0">
          <button
            onClick={() => setActiveModal('privacy')}
            className="px-3.5 py-2 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 font-bold hover:text-[#ff5c01] transition-colors cursor-pointer flex items-center gap-1.5"
          >
            <Shield className="w-3.5 h-3.5 text-[#ff5c01]" />
            <span>{isBn ? 'Privacy Policy' : 'Privacy Policy'}</span>
          </button>

          <button
            onClick={() => setActiveModal('terms')}
            className="px-3.5 py-2 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 font-bold hover:text-[#ff5c01] transition-colors cursor-pointer flex items-center gap-1.5"
          >
            <FileText className="w-3.5 h-3.5 text-[#ff5c01]" />
            <span>{isBn ? 'Terms & Conditions' : 'Terms & Conditions'}</span>
          </button>
        </div>
      </div>

      {/* Privacy Policy Modal */}
      {activeModal === 'privacy' && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-xs p-4 overflow-y-auto">
          <div className="relative w-full max-w-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-6 shadow-2xl space-y-4 my-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <Shield className="w-5 h-5 text-[#ff5c01]" />
                <h3 className="font-extrabold text-base text-slate-900 dark:text-white">{isBn ? 'Privacy Policy' : 'Privacy Policy'}</h3>
              </div>
              <button
                onClick={() => setActiveModal(null)}
                className="p-1 rounded-full text-slate-400 hover:text-slate-800 dark:hover:text-white bg-slate-100 dark:bg-slate-800 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3 text-xs text-slate-600 dark:text-slate-300 leading-relaxed max-h-[60vh] overflow-y-auto pr-2 custom-scrollbar">
              <p className="font-bold text-slate-800 dark:text-slate-100">
                {isBn ? 'কার্যকর তারিখ: ১ আগস্ট, ২০২৬' : 'Effective Date: August 1, 2026'}
              </p>
              <p>
                {isBn ? `${brandName}-এ আপনার ব্যবসার তথ্য ও প্রাইভেসি রক্ষা করা আমাদের প্রধান অগ্রাধিকার। আমাদের POS ও স্টক ব্যবস্থা ব্যবহারের সময় আপনার তথ্য কীভাবে প্রক্রিয়া, সেভ ও সুরক্ষিত করা হয়, এই প্রাইভেসি নীতিতে তা বলা হয়েছে।` : `At ${brandName}, protecting your business data and privacy is our top priority. This Privacy Policy outlines how your information is processed, stored, and protected when using our POS and Inventory system.`}
              </p>

              <h4 className="font-bold text-slate-900 dark:text-slate-100 pt-2">{isBn ? '১. তথ্যের মালিকানা ও স্থানীয় সেভ' : '1. Data Ownership & Local Storage'}</h4>
              <p>
                {isBn ? 'আপনার প্রোডাক্টের লিস্টের ডিটেইলস, কাস্টমারের লিস্ট, বিক্রির রেকর্ড ও আর্থিক লেনদেনের লগ শুধু আপনার সুরক্ষিত ব্রাউজার সেভ ও ক্লাউড ডেটাবেসে থাকে। আমরা আপনার ব্যবসার তথ্য তৃতীয় পক্ষের কাছে বিক্রি বা ভাড়া দিই না।' : 'All your product catalog details, customer directories, sales records, and financial transaction logs are strictly stored in your secured browser storage and cloud database. We do not sell or rent your business data to third parties.'}
              </p>

              <h4 className="font-bold text-slate-900 dark:text-slate-100 pt-2">{isBn ? '২. আমরা যেসব তথ্য সংগ্রহ করি' : '2. Information We Collect'}</h4>
              <p>
                {isBn ? 'আপনার প্রবেশ নিশ্চিত করা ও করের হারের সেটিংস সাজানোর জন্য প্রয়োজনীয় ইউজারর প্রোফাইলের তথ্যই (যেমন অ্যাকাউন্টের ইমেইল, দোকানের ব্র্যান্ডের নাম ও সাবস্ক্রিপশন প্ল্যানের স্তর) আমরা রাখি।' : 'We only maintain essential user profile details (such as account email, store brand name, and subscription plan tier) required to authenticate your login sessions and configure tax rate settings.'}
              </p>

              <h4 className="font-bold text-slate-900 dark:text-slate-100 pt-2">{isBn ? '৩. নিরাপত্তা ব্যবস্থা' : '3. Security Measures'}</h4>
              <p>
                {isBn ? 'তথ্য পাঠানোর ক্ষেত্রে আমরা শিল্পমানের এনক্রিপশন পদ্ধতি (এসএসএল/টিএলএস) ব্যবহার করি। প্রবেশ কন্ট্রোল ও সেশনের টোকেন অননুমোদিত প্রবেশ থেকে আপনার POS ব্যবস্থাকে সুরক্ষিত রাখে।' : 'We use industry-standard encryption protocols (SSL/TLS) for data transmission. Access controls and session tokens ensure your POS system remains secure against unauthorized access.'}
              </p>

              <h4 className="font-bold text-slate-900 dark:text-slate-100 pt-2">{isBn ? '৪. আমাদের সঙ্গে যোগাযোগ' : '4. Contact Us'}</h4>
              <p>
                {isBn ? 'এই প্রাইভেসি নীতি সম্পর্কে কোনো প্রশ্ন থাকলে বা তথ্য রপ্তানির অনুরোধ করতে চাইলে yearinvo@gmail.com-এ যোগাযোগ করুন।' : 'If you have questions regarding this Privacy Policy or wish to request data export, please contact yearinvo@gmail.com.'}
              </p>
            </div>

            <div className="pt-2 text-right">
              <button
                onClick={() => setActiveModal(null)}
                className="px-5 py-2.5 bg-[#ff5c01] text-white font-bold text-xs rounded-xl cursor-pointer"
              >
                {isBn ? 'প্রাইভেসি নীতি বন্ধ করুন' : 'Close Privacy Policy'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Terms & Conditions Modal */}
      {activeModal === 'terms' && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-xs p-4 overflow-y-auto">
          <div className="relative w-full max-w-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-6 shadow-2xl space-y-4 my-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <FileText className="w-5 h-5 text-[#ff5c01]" />
                <h3 className="font-extrabold text-base text-slate-900 dark:text-white">{isBn ? 'Terms & Conditions' : 'Terms & Conditions'}</h3>
              </div>
              <button
                onClick={() => setActiveModal(null)}
                className="p-1 rounded-full text-slate-400 hover:text-slate-800 dark:hover:text-white bg-slate-100 dark:bg-slate-800 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3 text-xs text-slate-600 dark:text-slate-300 leading-relaxed max-h-[60vh] overflow-y-auto pr-2 custom-scrollbar">
              <p className="font-bold text-slate-800 dark:text-slate-100">
                {isBn ? 'কার্যকর তারিখ: ১ আগস্ট, ২০২৬' : 'Effective Date: August 1, 2026'}
              </p>
              <p>
                {isBn ? `${brandName} ব্যবহার করে আপনি নিচের শর্তাবলি মেনে চলতে ও তাতে আবদ্ধ হতে সম্মত হচ্ছেন।` : `By using ${brandName}, you agree to comply with and be bound by the following Terms and Conditions.`}
              </p>

              <h4 className="font-bold text-slate-900 dark:text-slate-100 pt-2">{isBn ? '১. সফটওয়্যারের পারমিশন ও ব্যবহার' : '1. Software License & Usage'}</h4>
              <p>
                {isBn ? `আপনার অ্যাক্টিভ সাবস্ক্রিপশন প্ল্যান অনুযায়ী বাণিজ্যিক বা পার্সোনাল খুচরা ব্যবসা ম্যানেজমেন্টের জন্য এই অ্যাপ ব্যবহারের অ-একচেটিয়া ও হস্তান্তরযোগ্য নয় এমন পারমিশন ${brandName} আপনাকে দিচ্ছে।` : `${brandName} grants you a non-exclusive, non-transferable license to operate this application for commercial or personal retail business management in accordance with your active subscription plan.`}
              </p>

              <h4 className="font-bold text-slate-900 dark:text-slate-100 pt-2">{isBn ? '২. সাবস্ক্রিপশনের স্তর ও সুবিধা' : '2. Subscription Tiers & Features'}</h4>
              <p>
                {isBn ? 'সুপারশপের POS কাউন্টার, বারকোড লেবেলের স্টিকার ছাপানো, ক্যামেরা স্ক্যান ও QR পেমেন্টসহ উন্নত সুবিধাগুলো আপনার সাবস্ক্রিপশন প্ল্যানের স্তরের (Free, Pro বা Premium) ওপর নির্ভর করে।' : 'Advanced features including supermarket POS counters, barcode label sticker printing, camera scanning, and QR payments are subject to your subscription plan tier (Free, Pro, or Premium).'}
              </p>

              <h4 className="font-bold text-slate-900 dark:text-slate-100 pt-2">{isBn ? '৩. ইউজারর দায়িত্ব' : '3. User Responsibility'}</h4>
              <p>
                {isBn ? 'সফটওয়্যারে দেওয়া প্রোডাক্টের দাম, স্টকের সংখ্যা ও বিক্রির তথ্যের সঠিকতা বজায় রাখার দায়িত্ব আপনার।' : 'You are responsible for maintaining the accuracy of product prices, inventory stock counts, and sales entries entered into the software.'}
              </p>

              <h4 className="font-bold text-slate-900 dark:text-slate-100 pt-2">{isBn ? '৪. দায়ের সীমা' : '4. Limitation of Liability'}</h4>
              <p>
                {isBn ? 'ব্যবস্থা ব্যবহার বা যন্ত্রের এরর থেকে হওয়া পরোক্ষ, ফলস্বরূপ বা আনুষঙ্গিক ব্যবসায়িক ক্ষতির জন্য YearInvo দায়ী থাকবে না।' : 'YearInvo shall not be liable for indirect, consequential, or incidental business losses arising out of system usage or hardware malfunction.'}
              </p>
            </div>

            <div className="pt-2 text-right">
              <button
                onClick={() => setActiveModal(null)}
                className="px-5 py-2.5 bg-[#ff5c01] text-white font-bold text-xs rounded-xl cursor-pointer"
              >
                {isBn ? 'সম্মত হয়ে বন্ধ করুন' : 'Accept & Close'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
