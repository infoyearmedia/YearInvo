import React, { useState } from 'react';
import { useApp } from '../../context/AppContext';
import { MainWebsiteLogo } from '../common/MainWebsiteLogo';
import { usePlatformBranding } from './usePlatformBranding';
import {
  ShieldCheck,
  Lock,
  Globe2,
  Mail,
  Heart,
  X,
  CheckCircle2,
} from 'lucide-react';

interface LandingFooterProps {
  onNavigateSection: (sectionId: string) => void;
  onOpenLogin: () => void;
  onOpenSignup: () => void;
}

export const LandingFooter: React.FC<LandingFooterProps> = ({
  onNavigateSection,
  onOpenLogin,
  onOpenSignup,
}) => {
  const { language } = useApp();
  const { siteBrandName, siteSubBrandName, siteLogoUrl } = usePlatformBranding();
  const isBn = language === 'bn';

  const [legalModal, setLegalModal] = useState<'privacy' | 'terms' | null>(null);

  return (
    <footer className="bg-white dark:bg-[#09090b] border-t border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 text-xs transition-colors">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-10">
        
        {/* Top Footer 4 Columns Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-8">
          
          {/* Col 1: Brand & Logo Overview */}
          <div className="space-y-4">
            <div className="flex items-center gap-2.5">
              <MainWebsiteLogo
                size={32}
                customUrl={siteLogoUrl}
                siteName={siteBrandName}
                subName={siteSubBrandName}
              />
              <span className="font-black text-lg text-slate-900 dark:text-white tracking-tight">
                {siteBrandName}
              </span>
            </div>

            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              {isBn
                ? 'স্মার্ট খুচরা POS ও ইনভেন্টরি সফটওয়্যার। সহজ কেনাবেচা, অটো স্টক হিসাব ও থার্মাল বারকোড প্রিন্ট।'
                : 'Empowering local SME merchants with cloud-native POS terminal, barcode printing, and profit management.'}
            </p>

            <div className="flex items-center gap-2 text-[11px] font-extrabold text-slate-400">
              <ShieldCheck className="w-4 h-4 text-emerald-400" />
              <span>{isBn ? 'সুপাবেস ক্লাউডে সুরক্ষিত' : 'Supabase Cloud Encrypted'}</span>
            </div>
          </div>

          {/* Col 2: Navigation Links */}
          <div className="space-y-3">
            <h4 className="text-xs font-black text-slate-900 dark:text-white uppercase tracking-wider">
              {isBn ? 'নেভিগেশন' : 'Navigation'}
            </h4>
            <ul className="space-y-2">
              <li>
                <a
                  href="#home"
                  onClick={(e) => { e.preventDefault(); onNavigateSection('home'); }}
                  className="hover:text-indigo-600 dark:hover:text-indigo-400 transition-colors cursor-pointer"
                >
                  {isBn ? 'হোম পেজ' : 'Home'}
                </a>
              </li>
              <li>
                <a
                  href="#features"
                  onClick={(e) => { e.preventDefault(); onNavigateSection('features'); }}
                  className="hover:text-indigo-600 dark:hover:text-indigo-400 transition-colors cursor-pointer"
                >
                  {isBn ? 'ফিচারসমূহ' : 'Features'}
                </a>
              </li>
              <li>
                <a
                  href="#pricing"
                  onClick={(e) => { e.preventDefault(); onNavigateSection('pricing'); }}
                  className="hover:text-indigo-600 dark:hover:text-indigo-400 transition-colors cursor-pointer"
                >
                  {isBn ? 'প্রাইসিং ও প্ল্যান' : 'Pricing Plans'}
                </a>
              </li>
              <li>
                <a
                  href="#about"
                  onClick={(e) => { e.preventDefault(); onNavigateSection('about'); }}
                  className="hover:text-indigo-600 dark:hover:text-indigo-400 transition-colors cursor-pointer"
                >
                  {isBn ? 'আমাদের কথা' : 'About Us'}
                </a>
              </li>
              <li>
                <a
                  href="#support"
                  onClick={(e) => { e.preventDefault(); onNavigateSection('support'); }}
                  className="hover:text-indigo-600 dark:hover:text-indigo-400 transition-colors cursor-pointer"
                >
                  {isBn ? 'হেল্প সেন্টারে যোগাযোগ' : 'Support & Help Center'}
                </a>
              </li>
            </ul>
          </div>

          {/* Col 3: Legal & Account Links */}
          <div className="space-y-3">
            <h4 className="text-xs font-black text-slate-900 dark:text-white uppercase tracking-wider">
              {isBn ? 'শর্তাবলী ও অ্যাকাউন্ট' : 'Legal & Account'}
            </h4>
            <ul className="space-y-2">
              <li>
                <a
                  href="/privacy.html"
                  className="hover:text-indigo-600 dark:hover:text-indigo-400 transition-colors cursor-pointer"
                >
                  {isBn ? 'প্রাইভেসি পলিসি' : 'Privacy Policy'}
                </a>
              </li>
              <li>
                <a
                  href="/terms.html"
                  className="hover:text-indigo-600 dark:hover:text-indigo-400 transition-colors cursor-pointer"
                >
                  {isBn ? 'ব্যবহারের শর্তাবলী' : 'Terms & Conditions'}
                </a>
              </li>
              <li>
                <button
                  onClick={onOpenLogin}
                  className="hover:text-indigo-600 dark:hover:text-indigo-400 transition-colors cursor-pointer"
                >
                  {isBn ? 'লগইন' : 'Login'}
                </button>
              </li>
              <li>
                <button
                  onClick={onOpenSignup}
                  className="text-indigo-600 hover:text-indigo-700 dark:text-indigo-400 dark:hover:text-indigo-300 font-bold transition-colors cursor-pointer"
                >
                  {isBn ? 'ফ্রি শুরু করুন' : 'Start Free'}
                </button>
              </li>
            </ul>
          </div>

          {/* Col 4: Contact & Socials */}
          <div className="space-y-3">
            <h4 className="text-xs font-black text-slate-900 dark:text-white uppercase tracking-wider">
              {isBn ? 'যোগাযোগ ও সোশ্যাল' : 'Contact Us'}
            </h4>
            <div className="space-y-2 text-xs">
              <p className="flex items-center gap-2">
                <Mail className="w-3.5 h-3.5 text-indigo-500" />
                <a href="mailto:yearinvo@gmail.com" className="hover:text-indigo-600 dark:hover:text-indigo-400 transition-colors">
                  yearinvo@gmail.com
                </a>
              </p>
              <p className="text-slate-500 pt-1">
                {isBn ? 'ঢাকা, বাংলাদেশ' : 'Dhaka, Bangladesh'} • <a href="https://yearmedia.xyz" className="hover:text-indigo-600 dark:hover:text-indigo-400 transition-colors">Year Media</a>
              </p>
            </div>
          </div>

        </div>

        {/* Bottom Copyright Notice */}
        <div className="pt-6 border-t border-slate-200 dark:border-slate-800/80 flex flex-col sm:flex-row items-center justify-between gap-4 text-[11px] text-slate-500 dark:text-slate-400">
          <p>
            © {new Date().getFullYear()} {siteBrandName} {siteSubBrandName}. {isBn ? 'সর্বস্বত্ব সংরক্ষিত।' : 'All rights reserved.'}
          </p>

          <p className="flex items-center gap-1">
            <span>{isBn ? 'যত্নে তৈরি' : 'Crafted with'}</span>
            <Heart className="w-3.5 h-3.5 text-rose-500 fill-rose-500" />
            <span>{isBn ? 'খুচরা ব্যবসার জন্য' : 'for Retail Businesses'}</span>
          </p>
        </div>

      </div>

      {/* Legal Modal Overlay (Privacy / Terms) */}
      {legalModal && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-6 sm:p-8 max-w-xl w-full max-h-[85vh] overflow-y-auto relative space-y-4 text-slate-600 dark:text-slate-300">
            <button
              onClick={() => setLegalModal(null)}
              className="absolute top-5 right-5 p-2 rounded-full bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>

            <h3 className="text-xl font-black text-slate-900 dark:text-white">
              {legalModal === 'privacy' ? (isBn ? 'প্রাইভেসি পলিসি' : 'Privacy Policy') : (isBn ? 'ব্যবহারের শর্তাবলী' : 'Terms & Conditions')}
            </h3>

            {legalModal === 'privacy' ? (
              <div className="space-y-3 text-xs leading-relaxed font-normal">
                {isBn ? (
                  <>
                    <p>Year Media-এর YearInvo-তে আমরা আপনার গোপনীয়তাকে সম্মান করি এবং আপনার ব্যবসার তথ্য, প্রোডাক্টের স্টক ও বিক্রির হিসাব সুরক্ষিত রাখতে প্রতিশ্রুতিবদ্ধ।</p>
                    <p><strong>১. তথ্য সংগ্রহ:</strong> শুধু সফটওয়্যারের সেবা দেওয়ার জন্য আমরা ব্যবসার প্রোফাইলের তথ্য, ব্যবহারকারীর অ্যাকাউন্টের তথ্য, প্রোডাক্টের তালিকা ও বিক্রির লেনদেনের রেকর্ড সংগ্রহ করি।</p>
                    <p><strong>২. নিরাপত্তা:</strong> আপনার তথ্য সুপাবেস ক্লাউড ডাটাবেসের নিয়ম ও সুরক্ষিত সংযোগের মাধ্যমে নিরাপদে সংরক্ষিত থাকে।</p>
                    <p><strong>৩. তথ্যের মালিকানা:</strong> YearInvo-তে দেওয়া সব গ্রাহকের তথ্য, স্টকের তালিকা ও বিক্রির রেকর্ডের সম্পূর্ণ মালিকানা আপনারই থাকে।</p>
                  </>
                ) : (
                  <>
                    <p>At YearInvo by Year Media, we respect your privacy and are committed to protecting your business data, product inventories, and sales ledger.</p>
                    <p><strong>1. Data Collection:</strong> We collect business profile information, user account credentials, product listings, and sales transaction logs solely to provide software functionality.</p>
                    <p><strong>2. Security:</strong> Your data is stored securely using Supabase cloud database rules and encrypted connections.</p>
                    <p><strong>3. Data Ownership:</strong> You retain complete ownership of all customer data, inventory listings, and sales records entered into YearInvo.</p>
                  </>
                )}
              </div>
            ) : (
              <div className="space-y-3 text-xs leading-relaxed font-normal">
                {isBn ? (
                  <>
                    <p>Year Media-এর YearInvo-তে স্বাগতম। আমাদের ক্লাউড POS ও ইনভেন্টরি প্ল্যাটফর্ম ব্যবহার করলে আপনি এই শর্তাবলীতে সম্মত হচ্ছেন:</p>
                    <p><strong>১. ন্যায্য ব্যবহার:</strong> ফ্রি প্ল্যানে ক্যাটালগের সীমাসহ ৩০ দিনের ট্রায়াল থাকে। Pro ও Premium সাবস্ক্রিপশনে বাড়তি ক্যাটালগ সুবিধা ও ইমেইল সাপোর্ট পাওয়া যায়।</p>
                    <p><strong>২. সেবার প্রাপ্যতা:</strong> আপনার দৈনন্দিন ব্যবসার জন্য সেবাটি চালু রাখতে আমরা চেষ্টা করি, তবে সফটওয়্যার হালনাগাদ ও ক্লাউড রক্ষণাবেক্ষণের কারণে মাঝে মাঝে সেবা বন্ধ থাকতে পারে।</p>
                    <p><strong>৩. নিয়ম মেনে চলা:</strong> ইনভয়েসের নিয়ম মেনে চলা ও প্রোডাক্টের সঠিক দাম দেওয়ার দায়িত্ব ব্যবসায়ীর নিজের।</p>
                  </>
                ) : (
                  <>
                    <p>Welcome to YearInvo by Year Media. By using our SaaS POS &amp; Inventory platform, you agree to these terms:</p>
                    <p><strong>1. Fair Usage:</strong> The Free plan includes a 30-day trial with catalog limits. Pro and Premium subscriptions grant extended catalog limits and email support.</p>
                    <p><strong>2. Service Availability:</strong> We aim to keep the service available for your daily business, but software updates and cloud maintenance may cause occasional downtime.</p>
                    <p><strong>3. Compliance:</strong> Merchants are responsible for ensuring invoice compliance and accurate product pricing.</p>
                  </>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </footer>
  );
};
