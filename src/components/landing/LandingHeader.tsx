import React, { useState } from 'react';
import { useApp } from '../../context/AppContext';
import { MainWebsiteLogo } from '../common/MainWebsiteLogo';
import { usePlatformBranding } from './usePlatformBranding';
import { LanguageSelector } from '../common/LanguageSelector';
import {
  Moon,
  Sun,
  Globe,
  DollarSign,
  Menu,
  X,
  LogIn,
  ChevronDown,
  PhoneCall,
  ShieldCheck,
  CheckCircle2,
} from 'lucide-react';

interface LandingHeaderProps {
  activeSection: string;
  onNavigateSection: (sectionId: string) => void;
  onOpenLogin: () => void;
  onOpenSignup: () => void;
}

export const LandingHeader: React.FC<LandingHeaderProps> = ({
  activeSection,
  onNavigateSection,
  onOpenLogin,
  onOpenSignup,
}) => {
  const { settings, updateSettings, theme, toggleTheme, t, language } = useApp();
  const isBn = language === 'bn';
  const { siteBrandName, siteSubBrandName, siteLogoUrl } = usePlatformBranding();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const navItems = [
    { id: 'home', label: t('navHome') || 'Home' },
    { id: 'features', label: t('landing.features') || 'Features' },
    { id: 'pricing', label: t('landing.pricing') || 'Pricing' },
    { id: 'about', label: t('navAbout') || 'About' },
    { id: 'support', label: t('navHelp') || 'Support' },
    { id: 'contact', label: t('landing.contact') || 'Contact' },
  ];

  const handleNavClick = (id: string) => {
    onNavigateSection(id);
    setMobileMenuOpen(false);
  };

  return (
    <header className="sticky top-0 z-40 w-full backdrop-blur-md bg-[#101c36]/95 dark:bg-[#09090b]/90 border-b border-white/10 dark:border-slate-800/80 transition-colors shadow-2xs">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-3">
        
        {/* Brand Logo & Name */}
        <div
          className="flex items-center gap-2.5 cursor-pointer group shrink-0"
          onClick={() => handleNavClick('home')}
        >
          <MainWebsiteLogo
            size={34}
            customUrl={siteLogoUrl}
            siteName={siteBrandName}
            subName={siteSubBrandName}
          />
          <div className="flex flex-col">
            <div className="flex items-center gap-1.5">
              <span className="font-black text-base sm:text-lg text-white tracking-tight leading-tight group-hover:text-indigo-300 transition-colors">
                {siteBrandName}
              </span>
              <span className="text-[11px] sm:text-[11px] bg-indigo-500/20 border border-indigo-400/40 text-indigo-200 font-extrabold uppercase px-1.5 py-0.5 rounded-md">
                {siteSubBrandName}
              </span>
            </div>
          </div>
        </div>

        {/* Desktop Navigation Links */}
        <nav className="hidden lg:flex items-center gap-1 xl:gap-2">
          {navItems.map((item) => {
            const isActive = activeSection === item.id;
            return (
              <button
                key={item.id}
                onClick={() => handleNavClick(item.id)}
                className={`px-3 py-1.5 text-xs font-bold rounded-xl transition-all cursor-pointer whitespace-nowrap ${
                  isActive
                    ? 'bg-white/10 text-white border border-white/15'
                    : 'text-slate-300 hover:text-white hover:bg-white/10'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        {/* Right Action Bar Controls */}
        <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
          
          {/* Currency Selector */}
          <div className="relative">
            <select
              value={settings.currency || '৳'}
              onChange={(e) => updateSettings({ currency: e.target.value })}
              className="bg-white/10 text-slate-100 text-[11px] sm:text-xs font-extrabold py-1.5 px-2 rounded-xl border border-white/15 focus:outline-none focus:border-indigo-400 cursor-pointer shadow-2xs [&>option]:text-slate-900"
              title={isBn ? 'দোকানের মুদ্রা বেছে নিন' : 'Select Store Currency'} aria-label={isBn ? 'দোকানের মুদ্রা বেছে নিন' : 'Select Store Currency'}
            >
              <option value="৳">৳ BDT</option>
              <option value="$">$ USD</option>
              <option value="€">€ EUR</option>
              <option value="د.إ">د.إ AED</option>
              <option value="₹">₹ INR</option>
              <option value="Rs">Rs PKR</option>
              <option value="¥">¥ JPY/CNY</option>
              <option value="£">£ GBP</option>
              <option value="﷼">﷼ SAR</option>
            </select>
          </div>

          {/* Language Selector */}
          <LanguageSelector variant="dropdown" />

          {/* Light / Dark Mode Toggle */}
          <button
            onClick={toggleTheme}
            className="p-1.5 sm:p-2 text-slate-200 hover:text-white transition-colors rounded-xl bg-white/10 border border-white/15 cursor-pointer"
            title={theme === 'light' ? t('darkMode') : t('lightMode')}
          >
            {theme === 'light' ? (
              <Moon className="w-4 h-4 text-slate-200" />
            ) : (
              <Sun className="w-4 h-4 text-amber-400" />
            )}
          </button>

          {/* Auth Action Buttons (Desktop & Tablet) */}
          <div className="hidden sm:flex items-center gap-2 ml-1">
            <button
              onClick={onOpenLogin}
              className="px-3.5 py-1.5 text-xs font-bold text-slate-200 hover:text-white transition-all cursor-pointer"
            >
              {isBn ? 'লগইন' : 'Login'}
            </button>

            <button
              onClick={onOpenSignup}
              className="px-4 py-1.5 text-xs font-black text-white bg-indigo-600 hover:bg-indigo-700 rounded-xl shadow-md shadow-indigo-600/25 transition-all cursor-pointer"
            >
              {isBn ? 'ফ্রি শুরু করুন' : 'Start Free'}
            </button>
          </div>

          {/* Mobile Hamburger Toggle Button */}
          <button
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
            className="p-1.5 rounded-xl text-slate-200 hover:bg-white/10 lg:hidden cursor-pointer"
            title={isBn ? 'মেনু খুলুন বা বন্ধ করুন' : 'Toggle Menu'} aria-label={isBn ? 'মেনু খুলুন বা বন্ধ করুন' : 'Toggle Menu'}
          >
            {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5 text-indigo-300" />}
          </button>
        </div>
      </div>

      {/* Mobile Drawer Navigation Menu */}
      {mobileMenuOpen && (
        <div className="lg:hidden border-t border-white/10 bg-[#101c36] dark:bg-[#09090b] px-4 py-4 space-y-3 animate-in slide-in-from-top-2">
          <nav className="flex flex-col space-y-1">
            {navItems.map((item) => (
              <button
                key={item.id}
                onClick={() => handleNavClick(item.id)}
                className={`text-left px-3 py-2 text-xs font-bold rounded-xl transition-all cursor-pointer whitespace-nowrap ${
                  activeSection === item.id
                    ? 'bg-white/10 text-white font-extrabold'
                    : 'text-slate-200 hover:bg-white/10'
                }`}
              >
                {item.label}
              </button>
            ))}
          </nav>

          <div className="pt-2 border-t border-white/10 flex items-center gap-2">
            <button
              onClick={() => {
                onOpenLogin();
                setMobileMenuOpen(false);
              }}
              className="flex-1 py-2 text-xs font-bold text-white bg-white/10 border border-white/15 rounded-xl text-center"
            >
              {isBn ? 'লগইন' : 'Login'}
            </button>
            <button
              onClick={() => {
                onOpenSignup();
                setMobileMenuOpen(false);
              }}
              className="flex-1 py-2 text-xs font-black text-white bg-indigo-600 rounded-xl text-center shadow-md shadow-indigo-600/20"
            >
              {isBn ? 'ফ্রি শুরু করুন' : 'Start Free'}
            </button>
          </div>
        </div>
      )}
    </header>
  );
};
