import React, { useState } from 'react';
import { useApp } from '../../context/AppContext';
import {
  HelpCircle,
  Mail,
  Phone,
  BookOpen,
  FileText,
  Bug,
  Lightbulb,
  Search,
  ChevronDown,
  ChevronUp,
  Headphones,
  Zap,
  Printer,
  Boxes,
  CreditCard,
  Clock,
} from 'lucide-react';

export const HelpSupportView: React.FC = () => {
  const { language, settings } = useApp();
  const isBn = language === 'bn';
  const catLabel = (c: string) => !isBn ? c : ({ All: 'সব', 'POS & Sales': 'পিওএস ও বিক্রয়', Inventory: 'মজুত', 'Printer & Barcode': 'প্রিন্টার ও বারকোড', 'Subscription & Account': 'সাবস্ক্রিপশন ও অ্যাকাউন্ট', General: 'সাধারণ' } as Record<string,string>)[c] || c;
  const [activeTab, setActiveTab] = useState<'support' | 'faq' | 'guide' | 'feedback'>('support');
  const [faqCategory, setFaqCategory] = useState<string>('All');
  const [faqSearchQuery, setFaqSearchQuery] = useState<string>('');
  const [openFaqIndex, setOpenFaqIndex] = useState<number | null>(0);

  // Bug / Feature Request Form State
  const [feedbackType, setFeedbackType] = useState<'bug' | 'feature'>('bug');
  const [feedbackTitle, setFeedbackTitle] = useState('');
  const [feedbackDesc, setFeedbackDesc] = useState('');
  const [feedbackSeverity, setFeedbackSeverity] = useState('Medium');

  // FAQs List
  const faqs = [
    {
      category: 'POS & Sales',
      question: isBn ? 'ইউএসবি বা ব্লুটুথ বারকোড স্ক্যানার দিয়ে পণ্য কীভাবে স্ক্যান করব?' : 'How do I scan products using a USB or Bluetooth Barcode Scanner?',
      answer: isBn ? 'আপনার ইউএসবি বারকোড স্ক্যানারটি কম্পিউটারে লাগান অথবা ব্লুটুথ দিয়ে যুক্ত করুন। পিওএস বা দ্রুত বিক্রয়ের পাতায় থাকলে কোনো লেখার বাক্সে ক্লিক না করলেও YearInvo নিজে থেকেই যন্ত্রের বারকোড স্ক্যান ধরতে পারে।' : 'Simply plug in your USB barcode scanner into your computer or connect via Bluetooth. YearInvo automatically listens for hardware barcode scans when you are on the POS or Quick Sale page without needing to click any text box.',
    },
    {
      category: 'POS & Sales',
      question: isBn ? 'পুরো টাকা না নিয়ে গ্রাহকের কাছে বাকিতে বিক্রি করা যাবে কি?' : 'Can I issue due/credit sales to customers without receiving full cash?',
      answer: isBn ? 'হ্যাঁ! পেমেন্টের মাধ্যম হিসেবে "বাকি" বেছে নিন অথবা "পরিশোধিত টাকা" ঘরে কম পরিমাণ লিখুন। বাকি টাকার হিসাব ব্যবস্থাটি নিজে করবে এবং বাকির খাতা রাখার জন্য গ্রাহক বেছে নিতে বা নতুন গ্রাহকের রেকর্ড তৈরি করতে বলবে।' : 'Yes! Select "Due/Credit" as payment method or enter a lower amount in "Paid Amount". The system will calculate the remaining balance and prompt you to pick or create a customer record to track their due ledger.',
    },
    {
      category: 'Inventory',
      question: isBn ? 'কোনো পণ্যের মেয়াদ শেষ হলে কী হয়?' : 'What happens when a product reaches its expiry date?',
      answer: isBn ? 'যেসব পণ্যের মেয়াদ শেষ হয়েছে বা পেরিয়ে গেছে, মজুতে সেগুলোতে নিজে থেকেই "মেয়াদ শেষ" চিহ্ন দেখাবে। গ্রাহকের নিরাপত্তার জন্য পিওএস কাউন্টার মেয়াদোত্তীর্ণ পণ্য বিক্রি আটকে দেবে।' : 'Products that reach or pass their expiration date will be automatically flagged with an "EXPIRED" badge in inventory. The POS counter will block sales of expired items to protect customer safety.',
    },
    {
      category: 'Printer & Barcode',
      question: isBn ? '৫৮ মিমি বা ৮০ মিমি থার্মাল রসিদ ও বারকোড স্টিকার কীভাবে ছাপাব?' : 'How do I print 58mm or 80mm thermal receipts and barcode stickers?',
      answer: isBn ? '"রসিদ ছাপুন" বা "বারকোড লেবেল ছাপুন"-এ ক্লিক করুন। ব্রাউজারের ছাপানোর জানালায় আপনার যুক্ত পিওএস প্রিন্টারটি (Xprinter, POS-58, Zebra, TSC) বেছে নিন এবং পাতার চারপাশের ফাঁকা জায়গা "কোনোটিই নয়" করে দিন।' : 'Click "Print Receipt" or "Print Barcode Labels". Select your connected POS printer (Xprinter, POS-58, Zebra, TSC) in the browser print dialog and set layout margins to None.',
    },
    {
      category: 'Subscription & Account',
      question: isBn ? 'Free থেকে Pro বা Premium প্ল্যানে কীভাবে আপগ্রেড করব?' : 'How do I upgrade from Free to Pro or Premium Plan?',
      answer: isBn ? 'পাশের মেনুতে সাবস্ক্রিপশন অংশে যান অথবা "প্ল্যান আপগ্রেড করুন"-এ ক্লিক করুন। পছন্দের প্ল্যান (Pro বা Premium) বেছে নিয়ে bKash, Nagad বা Rocket-এ (সবগুলোই 01915181309 নম্বরে) নিজে পেমেন্ট করুন এবং লেনদেনের আইডি জমা দিন। আমরা পেমেন্ট যাচাই করে অনুমোদনের পর প্ল্যান চালু করি — এটি নিজে থেকে চালু হয় না।' : 'Go to the Subscription menu in the sidebar or click "Upgrade Plan". Select your desired plan (Pro or Premium), pay manually via bKash, Nagad or Rocket (all on 01915181309), and submit your Transaction ID. We verify the payment and activate your plan after approval — activation is not automatic.',
    },
    {
      category: 'General',
      question: isBn ? 'আমার দোকানের বিক্রির তথ্য অফলাইনে নিরাপদে সংরক্ষিত থাকে কি?' : 'Is my store sales data saved safely offline?',
      answer: isBn ? 'হ্যাঁ! YearInvo আপনার পণ্য, গ্রাহকের খাতা ও লেনদেনের রেকর্ড Supabase-এর মাধ্যমে ক্লাউডে সিঙ্ক করে, আর আপনার ডিভাইসে স্থানীয় ক্যাশ থাকে বলে অফলাইনেও বিক্রি চলতে থাকে এবং অনলাইনে ফিরলেই সিঙ্ক হয়ে যায়।' : 'Yes! YearInvo syncs your product items, customer ledgers, and transaction records to the cloud via Supabase, with a local cache on your device so sales keep working offline and sync when you are back online.',
    },
  ];

  const filteredFaqs = faqs.filter((faq) => {
    const matchesCat = faqCategory === 'All' || faq.category === faqCategory;
    const matchesSearch =
      faq.question.toLowerCase().includes(faqSearchQuery.toLowerCase()) ||
      faq.answer.toLowerCase().includes(faqSearchQuery.toLowerCase());
    return matchesCat && matchesSearch;
  });



  return (
    <div className="space-y-6 pb-12 max-w-6xl mx-auto">
      {/* Top Support Center Header */}
      <div className="bg-gradient-to-r from-slate-900 via-slate-900 to-slate-950 border border-slate-800 rounded-3xl p-6 sm:p-8 text-white shadow-xl relative overflow-hidden">
        <div className="absolute top-0 right-0 -mr-16 -mt-16 w-64 h-64 bg-[#ff5c01]/10 rounded-full blur-3xl pointer-events-none" />

        <div className="relative z-10 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="p-3 rounded-2xl bg-[#ff5c01] text-white shadow-lg shadow-[#ff5c01]/20">
                <Headphones className="w-6 h-6" />
              </div>
              <div>
                <span className="text-xs font-bold text-[#ff5c01] uppercase tracking-wider">{isBn ? 'সহায়তা ও সমর্থন কেন্দ্র' : 'Help & Support Hub'}</span>
                <h1 className="text-2xl sm:text-3xl font-black text-white tracking-tight">{isBn ? 'আজ আমরা আপনাকে কীভাবে সাহায্য করতে পারি?' : 'How can we help you today?'}</h1>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-indigo-500/10 text-indigo-400 border border-indigo-500/20 text-xs font-bold">
                <Mail className="w-3 h-3" />
                {isBn ? 'ইমেইল' : 'Email'}: yearinvo@gmail.com
              </span>
            </div>
          </div>

          <p className="text-xs sm:text-sm text-slate-300 max-w-2xl leading-relaxed">
            {isBn ? 'YearInvo সহায়তা কেন্দ্রে স্বাগতম। সাধারণ প্রশ্ন খুঁজুন, নির্দেশিকা পড়ুন, গ্রাহক সহায়তায় যোগাযোগ করুন অথবা নতুন সুবিধার অনুরোধ পাঠান।' : 'Welcome to the YearInvo Support Center. Search FAQs, read documentation, contact customer support, or send a feature request.'}
          </p>

          {/* Navigation Sub-Tabs */}
          <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-800/80">
            {[
              { id: 'support', label: isBn ? 'সহায়তায় যোগাযোগ' : 'Contact Support', icon: Mail },
              { id: 'faq', label: isBn ? 'সাধারণ প্রশ্ন ও উত্তর' : 'FAQs & Answers', icon: HelpCircle },
              { id: 'guide', label: isBn ? 'ব্যবহারের নির্দেশিকা' : 'User Guide & Docs', icon: BookOpen },
              { id: 'feedback', label: isBn ? 'ত্রুটি ও সুবিধার অনুরোধ' : 'Bug & Feature Request', icon: Bug },
            ].map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  onClick={() => setActiveTab(tab.id as any)} aria-pressed={isActive}
                  className={`px-4 py-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-2 ${
                    isActive
                      ? 'bg-[#ff5c01] text-white shadow-md shadow-[#ff5c01]/25'
                      : 'bg-slate-800/80 hover:bg-slate-800 text-slate-300 hover:text-white border border-slate-700/60'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* 1. CONTACT SUPPORT SECTION */}
      {activeTab === 'support' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {/* Email Support */}
            <div className="p-6 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-xs flex flex-col justify-between space-y-4 hover:border-indigo-500 transition-all group">
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <div className="p-3 rounded-2xl bg-indigo-500/10 text-indigo-500 group-hover:scale-110 transition-transform">
                    <Mail className="w-6 h-6" />
                  </div>
                  <span className="px-2.5 py-0.5 rounded-full bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 font-bold text-[11px] uppercase border border-indigo-500/20 flex items-center gap-1">
                    <Clock className="w-3 h-3" /> {isBn ? 'ইমেইলে সহায়তা' : 'Email Support'}
                  </span>
                </div>
                <h3 className="font-extrabold text-base text-slate-900 dark:text-slate-100">{isBn ? 'ইমেইলে সহায়তা' : 'Email Support'}</h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                  {isBn ? 'আপনার প্রশ্ন বা ইনভয়েস সংযুক্তির অনুরোধ ইমেইলে পাঠান। আমরা ইমেইলেই উত্তর দিই — অনুগ্রহ করে দোকানের নাম ও সংক্ষিপ্ত বিবরণ দিন।' : 'Send your questions or invoice attachment requests by email. We reply by email — please include your store name and a short description.'}
                </p>
                <p className="font-mono text-xs font-bold text-indigo-600 dark:text-indigo-400">
                  yearinvo@gmail.com
                </p>
              </div>

              <a
                href="mailto:yearinvo@gmail.com?subject=POS%20Support%20Request"
                className="w-full py-3 bg-indigo-600 hover:bg-indigo-700 text-white font-extrabold text-xs rounded-xl shadow-md shadow-indigo-600/20 transition-all flex items-center justify-center gap-2 cursor-pointer"
              >
                <Mail className="w-4 h-4" />
                <span>{isBn ? 'ইমেইলে অনুরোধ পাঠান' : 'Send Email Ticket'}</span>
              </a>
            </div>

            {/* FAQs — answers first, before emailing */}
            <div className="p-6 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-xs flex flex-col justify-between space-y-4 hover:border-[#ff5c01] transition-all group">
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <div className="p-3 rounded-2xl bg-[#ff5c01]/10 text-[#ff5c01] group-hover:scale-110 transition-transform">
                    <HelpCircle className="w-6 h-6" />
                  </div>
                  <span className="px-2.5 py-0.5 rounded-full bg-[#ff5c01]/10 text-[#ff5c01] font-bold text-[11px] uppercase border border-[#ff5c01]/20">
                    {isBn ? 'নিজে সমাধান' : 'Self-Help'}
                  </span>
                </div>
                <h3 className="font-extrabold text-base text-slate-900 dark:text-slate-100">{isBn ? 'সাধারণ প্রশ্ন ও উত্তর' : 'FAQs & Answers'}</h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                  {isBn ? 'পিওএস, প্রিন্টার, বারকোড ও বাকির খাতা নিয়ে বেশিরভাগ প্রশ্নের উত্তর সাধারণ প্রশ্নের অংশেই দেওয়া আছে।' : 'Most POS, printer, barcode and due-ledger questions are already answered in the FAQ section.'}
                </p>
              </div>

              <button
                onClick={() => setActiveTab('faq')}
                className="w-full py-3 bg-[#ff5c01] hover:bg-[#e05100] text-white font-extrabold text-xs rounded-xl shadow-md shadow-[#ff5c01]/20 transition-all flex items-center justify-center gap-2 cursor-pointer"
              >
                <HelpCircle className="w-4 h-4" />
                <span>{isBn ? 'সাধারণ প্রশ্ন দেখুন' : 'Browse FAQs'}</span>
              </button>
            </div>
          </div>

          {/* Quick SLA & Support Commitment Card */}
          <div className="p-6 rounded-3xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-2xl bg-[#ff5c01]/10 text-[#ff5c01] flex items-center justify-center shrink-0">
                <Zap className="w-5 h-5" />
              </div>
              <div>
                <h4 className="font-extrabold text-slate-900 dark:text-slate-100">{isBn ? 'ইমেইলে সহায়তা' : 'Email Support'}</h4>
                <p className="text-slate-500 dark:text-slate-400 mt-0.5">
                  {isBn ? 'সব প্ল্যানের (Free, Pro ও Premium) জন্য সহায়তা ইমেইলে দেওয়া হয়। yearinvo@gmail.com-এ দোকানের নামসহ লিখুন; অনেক উত্তর সাধারণ প্রশ্নের অংশেও আছে।' : 'Support is by email for all plans (Free, Pro and Premium). Write to yearinvo@gmail.com and include your store name; many answers are also in the FAQs.'}
                </p>
              </div>
            </div>

            <button
              onClick={() => setActiveTab('faq')}
              className="px-4 py-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 font-bold rounded-xl text-xs hover:border-[#ff5c01] transition-colors whitespace-nowrap cursor-pointer shrink-0"
            >
              {isBn ? 'বরং সাধারণ প্রশ্ন দেখুন →' : 'Browse FAQs Instead →'}
            </button>
          </div>
        </div>
      )}

      {/* 2. FREQUENTLY ASKED QUESTIONS (FAQ) */}
      {activeTab === 'faq' && (
        <div className="space-y-5">
          {/* FAQ Search & Category Filter */}
          <div className="bg-white dark:bg-slate-900 p-4 rounded-3xl border border-slate-200/80 dark:border-slate-800 shadow-xs space-y-3">
            <div className="relative">
              <Search className="absolute left-3.5 top-3 w-4 h-4 text-slate-400" />
              <input
                type="text"
                value={faqSearchQuery}
                onChange={(e) => setFaqSearchQuery(e.target.value)}
                placeholder={isBn ? 'সাধারণ প্রশ্ন খুঁজুন (যেমন বারকোড স্ক্যানার, প্রিন্টার, বাকি, মেয়াদ শেষ)...' : 'Search FAQ questions (e.g. barcode scanner, printer, dues, expiry)...'}
                className="w-full pl-10 pr-4 py-2.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-2xl text-slate-800 dark:text-slate-100 font-medium focus:outline-none focus:border-[#ff5c01]"
              />
            </div>

            <div className="flex items-center gap-2 overflow-x-auto pb-1 custom-scrollbar">
              {['All', 'POS & Sales', 'Inventory', 'Printer & Barcode', 'Subscription & Account', 'General'].map((cat) => (
                <button
                  key={cat}
                  onClick={() => setFaqCategory(cat)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition-all cursor-pointer ${
                    faqCategory === cat
                      ? 'bg-[#ff5c01] text-white shadow-xs'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-700'
                  }`}
                >
                  {catLabel(cat)}
                </button>
              ))}
            </div>
          </div>

          {/* FAQ Accordions List */}
          <div className="space-y-3">
            {filteredFaqs.map((faq, idx) => {
              const isOpen = openFaqIndex === idx;
              return (
                <div
                  key={idx}
                  className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl overflow-hidden transition-all shadow-xs"
                >
                  <button
                    onClick={() => setOpenFaqIndex(isOpen ? null : idx)} aria-expanded={isOpen}
                    className="w-full p-4 text-left flex items-center justify-between gap-4 font-bold text-xs sm:text-sm text-slate-900 dark:text-slate-100 hover:text-[#ff5c01] transition-colors cursor-pointer"
                  >
                    <div className="flex items-center gap-3">
                      <span className="px-2 py-0.5 rounded-md bg-[#ff5c01]/10 text-[#ff5c01] text-[11px] font-black uppercase shrink-0">
                        {catLabel(faq.category)}
                      </span>
                      <span>{faq.question}</span>
                    </div>
                    {isOpen ? <ChevronUp className="w-4 h-4 text-[#ff5c01] shrink-0" /> : <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />}
                  </button>

                  {isOpen && (
                    <div className="px-4 pb-4 pt-1 text-xs text-slate-600 dark:text-slate-300 leading-relaxed border-t border-slate-100 dark:border-slate-800/60 bg-slate-50/50 dark:bg-slate-950/20">
                      {faq.answer}
                    </div>
                  )}
                </div>
              );
            })}

            {filteredFaqs.length === 0 && (
              <div className="p-8 text-center bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 text-slate-400 text-xs">
                {isBn ? `"${faqSearchQuery}"-এর জন্য মিলে যাওয়া কোনো সাধারণ প্রশ্ন পাওয়া যায়নি।` : `No matching FAQ found for "${faqSearchQuery}".`}
              </div>
            )}
          </div>
        </div>
      )}

      {/* 3. USER GUIDE & DOCUMENTATION */}
      {activeTab === 'guide' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {/* Guide Item 1: POS & Quick Sale */}
            <div className="p-6 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-xs space-y-3">
              <div className="flex items-center gap-3">
                <div className="p-2.5 rounded-2xl bg-amber-500/10 text-amber-500">
                  <Zap className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-extrabold text-sm text-slate-900 dark:text-slate-100">{isBn ? 'পিওএস কাউন্টার ও দ্রুত বিক্রয়ের নির্দেশিকা' : 'POS Counter & Quick Sale Guide'}</h3>
                  <p className="text-[11px] text-slate-400">{isBn ? 'ক্যাশিয়ার কাউন্টারের ধাপে ধাপে কাজ' : 'Step-by-step cashier counter workflow'}</p>
                </div>
              </div>
              <ul className="space-y-2 text-xs text-slate-600 dark:text-slate-300 list-disc list-inside leading-relaxed pt-1">
                <li>{isBn ? <>ছোট দোকানে দ্রুত বিলের জন্য <strong>দ্রুত বিক্রয়</strong> ব্যবহার করুন।</> : <>Use <strong>Quick Sale</strong> for high-speed small shop checkouts.</>}</li>
                <li>{isBn ? <>সুপারশপের পূর্ণ রসিদ, বারকোড লেবেল স্ক্যান ও গ্রাহকের বাকি ব্যবস্থাপনার জন্য <strong>পিওএস রেজিস্টার</strong> ব্যবহার করুন।</> : <>Use <strong>POS Register</strong> for full supermarket receipts, barcode label scanning, and customer due management.</>}</li>
                <li>{isBn ? <>যেকোনো মানসম্মত ইউএসবি/ব্লুটুথ বারকোড স্ক্যানার যুক্ত করে সরাসরি স্ক্যান করুন।</> : <>Connect any standard USB/Bluetooth barcode scanner and scan directly.</>}</li>
              </ul>
            </div>

            {/* Guide Item 2: Barcode & Label Thermal Printer */}
            <div className="p-6 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-xs space-y-3">
              <div className="flex items-center gap-3">
                <div className="p-2.5 rounded-2xl bg-indigo-500/10 text-indigo-500">
                  <Printer className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-extrabold text-sm text-slate-900 dark:text-slate-100">{isBn ? 'থার্মাল প্রিন্টার ও বারকোড লেবেলের ব্যবস্থা' : 'Thermal Printer & Barcode Label Setup'}</h3>
                  <p className="text-[11px] text-slate-400">{isBn ? '৫৮ মিমি / ৮০ মিমি রসিদ ও স্টিকার ছাপানো' : '58mm / 80mm receipts & sticker printing'}</p>
                </div>
              </div>
              <ul className="space-y-2 text-xs text-slate-600 dark:text-slate-300 list-disc list-inside leading-relaxed pt-1">
                <li>{isBn ? <><strong>বারকোড ও কিউআর কোড</strong> মেনুতে নিজের মতো ১ডি/২ডি বারকোড তৈরি করুন।</> : <>Generate custom 1D/2D barcodes in <strong>Barcode &amp; QR Code</strong> menu.</>}</li>
                <li>{isBn ? <>মানসম্মত থার্মাল প্রিন্টার চলে (Xprinter, POS-58, Zebra, Rongta)।</> : <>Supports standard thermal printers (Xprinter, POS-58, Zebra, Rongta).</>}</li>
                <li>{isBn ? <>ব্রাউজারের ছাপানোর সেটিংসে পাতার মাপ ৫৮ মিমি রোল বা স্টিকার লেবেল অনুযায়ী সাজান।</> : <>Configure page size to 58mm roll or sticker labels in browser print settings.</>}</li>
              </ul>
            </div>

            {/* Guide Item 3: Inventory & Expiry Tracking */}
            <div className="p-6 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-xs space-y-3">
              <div className="flex items-center gap-3">
                <div className="p-2.5 rounded-2xl bg-purple-500/10 text-purple-500">
                  <Boxes className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-extrabold text-sm text-slate-900 dark:text-slate-100">{isBn ? 'মজুত নিরীক্ষা ও মেয়াদ শেষের সতর্কবার্তা' : 'Inventory Audit & Expiry Alert'}</h3>
                  <p className="text-[11px] text-slate-400">{isBn ? 'মজুত নিরীক্ষা, কেনা দামের মূল্য ও মেয়াদ শেষের তারিখ' : 'Stock audit, cost value & expiration dates'}</p>
                </div>
              </div>
              <ul className="space-y-2 text-xs text-slate-600 dark:text-slate-300 list-disc list-inside leading-relaxed pt-1">
                <li>{isBn ? <>নিজে থেকে সতর্কবার্তা পেতে প্রতিটি পণ্যের সর্বনিম্ন মজুতের সীমা বসান।</> : <>Add minimum stock alert threshold per product to trigger automatic warnings.</>}</li>
                <li>{isBn ? <><strong>মেয়াদোত্তীর্ণ পণ্য</strong> অংশে মেয়াদ শেষ হতে যাওয়া পণ্য দেখুন।</> : <>Monitor expiring items under <strong>Expired Products</strong> view.</>}</li>
                <li>{isBn ? <>কেনা দাম ও বিক্রির দামের ভিত্তিতে মোট মজুতের মূল্য হিসাব রাখুন।</> : <>Track total inventory valuation based on purchase cost vs selling price.</>}</li>
              </ul>
            </div>

            {/* Guide Item 4: Customer Due Ledger */}
            <div className="p-6 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-xs space-y-3">
              <div className="flex items-center gap-3">
                <div className="p-2.5 rounded-2xl bg-emerald-500/10 text-emerald-500">
                  <CreditCard className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-extrabold text-sm text-slate-900 dark:text-slate-100">{isBn ? 'গ্রাহকের বাকি ও ধারের খাতা' : 'Customer Due & Credit Ledger'}</h3>
                  <p className="text-[11px] text-slate-400">{isBn ? 'আদায়ের রেকর্ড ও পেমেন্টের রসিদ' : 'Collection records & payment receipts'}</p>
                </div>
              </div>
              <ul className="space-y-2 text-xs text-slate-600 dark:text-slate-300 list-disc list-inside leading-relaxed pt-1">
                <li>{isBn ? <>বাকির হিসাব রাখতে বিক্রি নিবন্ধিত গ্রাহকের প্রোফাইলে যুক্ত করুন।</> : <>Assign sales to registered customer profiles to record due balances.</>}</li>
                <li>{isBn ? <><strong>বাকি ব্যবস্থাপনা</strong> অংশে আংশিক বা পুরো বাকি আদায় করুন।</> : <>Collect partial or full due payments under <strong>Due Management</strong>.</>}</li>
                <li>{isBn ? <>গ্রাহকের জন্য বাকি আদায়ের রসিদ ছাপুন।</> : <>Print due collection receipts for customers.</>}</li>
              </ul>
            </div>
          </div>

          {/* Print / save this guide (browser print, no PDF file) */}
          <div className="p-6 rounded-3xl bg-gradient-to-r from-slate-900 to-slate-950 text-white border border-slate-800 flex flex-col sm:flex-row items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-2xl bg-[#ff5c01] text-white flex items-center justify-center shrink-0 shadow-lg shadow-[#ff5c01]/20">
                <FileText className="w-6 h-6" />
              </div>
              <div>
                <h4 className="font-extrabold text-sm text-white">{isBn ? 'এই নির্দেশিকা ছাপুন বা সংরক্ষণ করুন' : 'Print or Save This Guide'}</h4>
                <p className="text-xs text-slate-300">{isBn ? 'কর্মী ও ক্যাশিয়ারদের জন্য এই পাতা ছাপাতে বা ফাইল হিসেবে সংরক্ষণ করতে ব্রাউজারের ছাপানোর জানালা ব্যবহার করুন। আলাদা পিডিএফ নির্দেশিকা নামানোর ব্যবস্থা নেই।' : 'Use your browser print dialog to print this page or save it as a file for staff & cashiers. There is no separate PDF manual download.'}</p>
              </div>
            </div>

            <button
              onClick={() => window.print()}
              className="px-5 py-2.5 bg-[#ff5c01] hover:bg-[#e05100] text-white font-extrabold text-xs rounded-xl shadow-lg transition-all cursor-pointer whitespace-nowrap"
            >
              {isBn ? 'এই পাতা ছাপুন / সংরক্ষণ করুন' : 'Print / Save This Page'}
            </button>
          </div>
        </div>
      )}

      {/* 4. REPORT A BUG & FEATURE REQUEST */}
      {activeTab === 'feedback' && (
        <div className="bg-white dark:bg-slate-900 p-6 sm:p-8 rounded-3xl border border-slate-200/80 dark:border-slate-800 shadow-xs max-w-2xl mx-auto space-y-6">
          <div className="text-center space-y-1">
            <h3 className="font-black text-xl text-slate-900 dark:text-slate-100">
              {isBn ? 'ত্রুটি জানান বা নতুন সুবিধার অনুরোধ করুন' : 'Report a Bug or Request a Feature'}
            </h3>
            <p className="text-xs text-slate-500">
              {isBn ? 'ব্যবসায়ীদের মতামতের ভিত্তিতে আমরা YearInvo নিয়মিত উন্নত করছি।' : 'We continuously improve YearInvo based on merchant feedback.'}
            </p>
          </div>

            <div className="space-y-4">
              {/* Type Switcher */}
              <div className="grid grid-cols-2 gap-2 p-1 bg-slate-100 dark:bg-slate-800 rounded-2xl">
                <button
                  type="button"
                  onClick={() => setFeedbackType('bug')}
                  className={`py-2 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center justify-center gap-2 ${
                    feedbackType === 'bug' ? 'bg-rose-600 text-white shadow-xs' : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  <Bug className="w-4 h-4" />
                  <span>{isBn ? 'ত্রুটি জানান' : 'Report a Bug'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setFeedbackType('feature')}
                  className={`py-2 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center justify-center gap-2 ${
                    feedbackType === 'feature' ? 'bg-[#ff5c01] text-white shadow-xs' : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  <Lightbulb className="w-4 h-4" />
                  <span>{isBn ? 'সুবিধার অনুরোধ' : 'Feature Request'}</span>
                </button>
              </div>

              {/* Title */}
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  {feedbackType === 'bug' ? (isBn ? 'ত্রুটির সারসংক্ষেপ / সমস্যার শিরোনাম *' : 'Bug Summary / Issue Title *') : (isBn ? 'সুবিধার শিরোনাম *' : 'Feature Title *')}
                </label>
                <input
                  type="text"
                  value={feedbackTitle}
                  onChange={(e) => setFeedbackTitle(e.target.value)}
                  placeholder={feedbackType === 'bug' ? (isBn ? 'যেমন থার্মাল রসিদের কিনারা কেটে যাচ্ছে' : 'e.g. Thermal receipt margin cut off') : (isBn ? 'যেমন নতুন ধরনের প্রতিবেদন যোগ করুন' : 'e.g. Add a new report type')}
                  className="w-full px-3.5 py-2.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl font-medium text-slate-800 dark:text-slate-100 focus:outline-none focus:border-[#ff5c01]"
                />
              </div>

              {/* Severity (for Bug) */}
              {feedbackType === 'bug' && (
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    {isBn ? 'গুরুত্বের মাত্রা' : 'Severity Level'}
                  </label>
                  <select
                    value={feedbackSeverity}
                    onChange={(e) => setFeedbackSeverity(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl font-medium text-slate-800 dark:text-slate-100 focus:outline-none focus:border-[#ff5c01]"
                  >
                    <option value="Low">{isBn ? 'কম - ছোটখাটো দৃশ্যগত বিষয়' : 'Low - Minor visual tweak'}</option>
                    <option value="Medium">{isBn ? 'মাঝারি - গুরুতর নয় এমন সমস্যা' : 'Medium - Feature non-critical issue'}</option>
                    <option value="High">{isBn ? 'বেশি - ক্যাশিয়ার কাউন্টার বন্ধ হয়ে আছে' : 'High - Cashier counter blocked'}</option>
                  </select>
                </div>
              )}

              {/* Description */}
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  {isBn ? 'বিস্তারিত বিবরণ *' : 'Detailed Description *'}
                </label>
                <textarea
                  rows={4}
                  value={feedbackDesc}
                  onChange={(e) => setFeedbackDesc(e.target.value)}
                  placeholder={isBn ? 'বিস্তারিত লিখুন বা সমস্যাটি আবার ঘটানোর ধাপগুলো দিন...' : 'Provide details or steps to reproduce...'}
                  className="w-full px-3.5 py-2.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl font-medium text-slate-800 dark:text-slate-100 focus:outline-none focus:border-[#ff5c01]"
                />
              </div>

              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {isBn ? 'অ্যাপের ভেতরে অনুরোধ পাঠানোর ব্যবস্থা নেই — এতে আপনার মেইল অ্যাপ খুলবে এবং প্রতিবেদনটি yearinvo@gmail.com-এ পাঠানো যাবে।' : 'There is no in-app ticket system — this opens your mail app and sends your report to yearinvo@gmail.com.'}
              </p>

              <a
                href={`mailto:yearinvo@gmail.com?subject=${encodeURIComponent(
                  `[YearInvo ${feedbackType === 'bug' ? (isBn ? 'ত্রুটি' : 'Bug') : (isBn ? 'সুবিধা' : 'Feature')}] ${feedbackTitle || (isBn ? 'শিরোনামহীন' : 'Untitled')}`
                )}&body=${encodeURIComponent(
                  `${feedbackType === 'bug' ? `${isBn ? 'গুরুত্ব' : 'Severity'}: ${isBn ? ({ Low: 'কম', Medium: 'মাঝারি', High: 'বেশি' } as Record<string,string>)[feedbackSeverity] || feedbackSeverity : feedbackSeverity}\n\n` : ''}${feedbackDesc || (isBn ? '(এখনো কোনো বিবরণ দেওয়া হয়নি।)' : '(No description entered yet.)')}`
                )}`}
                className="w-full py-3 bg-[#ff5c01] hover:bg-[#e05100] text-white font-extrabold text-xs rounded-xl shadow-lg shadow-[#ff5c01]/25 transition-all cursor-pointer flex items-center justify-center gap-2"
              >
                <Mail className="w-4 h-4" />
                <span>{isBn ? 'yearinvo@gmail.com-এ ইমেইলে প্রতিবেদন পাঠান' : 'Email Report to yearinvo@gmail.com'}</span>
              </a>
            </div>
        </div>
      )}

    </div>
  );
};
