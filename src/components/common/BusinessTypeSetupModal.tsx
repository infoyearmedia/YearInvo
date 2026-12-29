import React, { useState } from 'react';
import { useApp } from '../../context/AppContext';
import { BusinessType, businessTypeRecommendedModules } from '../../types';
import { getStoreTypesForCountry } from '../../config/languageCurrency';
import {
  Store,
  ShoppingBag,
  Shirt,
  Smartphone,
  Pill,
  Utensils,
  Briefcase,
  Scissors,
  Wrench,
  HelpCircle,
  CheckCircle2,
  ArrowRight,
  Sliders,
  X,
} from 'lucide-react';

interface BusinessTypeSetupModalProps {
  isOpen: boolean;
  onClose: () => void;
}

interface BusinessTypeOption {
  type: BusinessType;
  label: string;
  labelBn: string;
  description: string;
  descriptionBn: string;
  icon: React.ElementType;
}

/** Icon per canonical business type (item 8). */
const BUSINESS_TYPE_ICONS: Record<string, React.ElementType> = {
  'Retail Shop': Store,
  Grocery: ShoppingBag,
  Clothing: Shirt,
  Electronics: Smartphone,
  Pharmacy: Pill,
  'Restaurant / Food': Utensils,
  'Service Business': Briefcase,
  'Beauty / Salon': Scissors,
  Hardware: Wrench,
  Other: HelpCircle,
};

/**
 * Store types shown according to country (item 5): Bangladesh types
 * for BD, general/US types for other countries. With no country on
 * the profile, the detected device country decides.
 */
const getBusinessTypeOptions = (country?: string | null): BusinessTypeOption[] =>
  getStoreTypesForCountry(country).map((opt) => ({
    type: opt.value as BusinessType,
    label: opt.label,
    labelBn: opt.labelBn,
    description: opt.description,
    descriptionBn: opt.descriptionBn,
    icon: BUSINESS_TYPE_ICONS[opt.value] || HelpCircle,
  }));

export const BusinessTypeSetupModal: React.FC<BusinessTypeSetupModalProps> = ({ isOpen, onClose }) => {
  const { user, updateProfile, updateDashboardPreferences, t, language, setActiveTab } = useApp();
  const isBn = language === 'bn';
  const [selectedType, setSelectedType] = useState<BusinessType>(
    (user?.businessType as BusinessType) || 'Retail Shop'
  );
  const [isSubmitting, setIsSubmitting] = useState(false);
  const businessTypeOptions = getBusinessTypeOptions(user?.country);

  if (!isOpen) return null;

  const handleApply = async (autoCustomize = false) => {
    setIsSubmitting(true);
    try {
      // 1. Update user profile business type
      await updateProfile({ businessType: selectedType });

      // 2. Recommend & apply module profile
      const recommended = businessTypeRecommendedModules[selectedType] || {};
      await updateDashboardPreferences(recommended);

      setIsSubmitting(false);
      onClose();

      if (autoCustomize) {
        setActiveTab('customize-dashboard');
      }
    } catch (e) {
      console.error(e);
      setIsSubmitting(false);
      onClose();
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-slate-950/80 backdrop-blur-xs overflow-y-auto">
      <div className="bg-[#f7f5ef] dark:bg-slate-900 border border-[#d9d4c7] dark:border-slate-800 rounded-2xl w-full max-w-3xl overflow-hidden shadow-2xl my-auto text-slate-800 dark:text-slate-200">
        {/* Header */}
        <div className="p-6 border-b border-[#d9d4c7] dark:border-slate-800 flex items-center justify-between bg-[#101c36] dark:bg-gradient-to-r dark:from-slate-900 dark:via-slate-900 dark:to-slate-850">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <span className="text-[11px] font-bold uppercase tracking-wider text-[#ff5c01] bg-[#ff5c01]/10 px-2 py-0.5 rounded-full">
                {t('businessTypeSetup') || 'Store Configuration'}
              </span>
            </div>
            <h2 className="text-xl font-bold text-white">
              {t('whatTypeOfBusiness') || 'What type of business do you run?'}
            </h2>
            <p className="text-xs text-slate-300 dark:text-slate-400 mt-1">
              {t('businessTypeDesc') ||
                'Select your business category so YearInvo can recommend the optimal dashboard layout and modules for your daily workflow.'}
            </p>
          </div>
          <button aria-label={isBn ? 'বন্ধ করুন' : 'Close'}
            onClick={onClose}
            className="p-2 text-slate-300 dark:text-slate-400 hover:text-white hover:bg-white/10 dark:hover:bg-slate-800 rounded-xl transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Business Type Grid */}
        <div className="p-6 max-h-[58vh] overflow-y-auto custom-scrollbar">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            {businessTypeOptions.map((opt) => {
              const Icon = opt.icon;
              const isSelected = selectedType === opt.type;

              return (
                <div
                  key={opt.type}
                  onClick={() => setSelectedType(opt.type)}
                  className={`p-4 rounded-xl border transition-all cursor-pointer flex flex-col justify-between relative ${
                    isSelected
                      ? 'bg-[#ff5c01]/10 border-[#ff5c01] ring-1 ring-[#ff5c01]'
                      : 'bg-[#fbf9f4] dark:bg-slate-800/50 border-[#d9d4c7] dark:border-slate-700/60 hover:bg-[#efece4] dark:hover:bg-slate-800 hover:border-[#c4bda9] dark:hover:border-slate-600'
                  }`}
                >
                  <div className="flex items-start gap-3">
                    <div
                      className={`p-2.5 rounded-xl transition-colors ${
                        isSelected
                          ? 'bg-[#ff5c01] text-white'
                          : 'bg-[#e7e3d8] dark:bg-slate-700/60 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      <Icon className="w-5 h-5" />
                    </div>
                    <div className="flex-1 pr-6">
                      <div className="flex items-center gap-1.5">
                        <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                          {language === 'bn' ? opt.labelBn : opt.label}
                        </h4>
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 line-clamp-2">
                        {isBn ? opt.descriptionBn.replace(/\bPOS\b/g, 'পিওএস') : opt.description}
                      </p>
                    </div>
                  </div>

                  {isSelected && (
                    <div className="absolute top-3.5 right-3.5 text-[#ff5c01]">
                      <CheckCircle2 className="w-5 h-5" />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Footer Actions */}
        <div className="p-5 border-t border-[#d9d4c7] dark:border-slate-800 bg-[#efece4] dark:bg-slate-900/90 flex flex-col sm:flex-row items-center justify-between gap-3">
          <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-2">
            <span>{isBn ? 'সেটিংসে যেকোনো সময় যেকোনো মডিউল সাজাতে ও চালু-বন্ধ করতে পারবেন।' : 'You can customize and toggle any module anytime in Settings.'}</span>
          </div>

          <div className="flex items-center gap-2.5 w-full sm:w-auto">
            <button
              type="button"
              disabled={isSubmitting}
              onClick={() => handleApply(true)}
              className="flex-1 sm:flex-none px-4 py-2.5 rounded-xl border border-[#c9c2b0] dark:border-slate-700 bg-[#fbf9f4] dark:bg-slate-800 hover:bg-[#e7e3d8] dark:hover:bg-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Sliders className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
              <span>{isBn ? 'মডিউল সাজান' : 'Customize Modules'}</span>
            </button>

            <button
              type="button"
              disabled={isSubmitting}
              onClick={() => handleApply(false)}
              className="flex-1 sm:flex-none px-5 py-2.5 rounded-xl bg-[#ff5c01] hover:bg-[#e05100] text-xs font-bold text-white shadow-md shadow-[#ff5c01]/20 transition-all flex items-center justify-center gap-2 cursor-pointer"
            >
              <span>{isSubmitting ? (isBn ? 'প্রয়োগ করা হচ্ছে...' : 'Applying...') : (isBn ? 'প্রয়োগ করে এগিয়ে যান' : 'Apply & Continue')}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
