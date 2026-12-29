import React, { useState, useEffect, useRef } from 'react';
import { useApp } from '../../context/AppContext';
import { getUserDisplayName } from '../../utils/user';
import { compressImage } from '../../utils/imageCompressor';
import {
  User,
  Mail,
  Phone,
  Store,
  Briefcase,
  Globe,
  MapPin,
  ShieldCheck,
  Save,
  CheckCircle2,
  Crown,
  CreditCard,
  Building2,
  SlidersHorizontal,
  Camera,
  Trash2,
  Upload,
} from 'lucide-react';

export const ProfileView: React.FC = () => {
  const { user, updateUser, uploadProfilePhoto, removeProfilePhoto, t, language, setActiveTab } = useApp();
  const isBn = language === 'bn';
  const tr = (key: string, bn: string, en: string) => {
    const v = t(key);
    return v && v !== key ? v : isBn ? bn : en;
  };
  const planLabel = (plan?: string) =>
    !isBn ? plan || 'Free' : ({ Free: 'ফ্রি', Starter: 'ফ্রি', Pro: 'প্রো', Tier2: 'প্রো', Premium: 'প্রিমিয়াম', Business: 'প্রিমিয়াম', Lifetime: 'আজীবন' } as Record<string, string>)[plan || 'Free'] || plan || 'ফ্রি';

  const [formData, setFormData] = useState({
    ownerName: user?.ownerName || (user as any)?.fullName || '',
    brandName: user?.brandName || '',
    email: user?.email || '',
    mobile: user?.mobile || '',
    businessType: user?.businessType || 'General Retail & Grocery',
    country: user?.country || 'Bangladesh',
    storeAddress: user?.storeAddress || '',
  });

  const [isSaving, setIsSaving] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [isUploadingPhoto, setIsUploadingPhoto] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const currentPhoto = user?.photoUrl || user?.avatarUrl || user?.profilePhotoUrl;

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    // Validate size (accept up to 10MB input file, compress to ~25KB)
    if (file.size > 10 * 1024 * 1024) {
      alert(language === 'bn' ? 'ছবির সাইজ ১০ মেগাবাইটের কম হতে হবে।' : 'Photo must be less than 10MB.');
      return;
    }

    setIsUploadingPhoto(true);
    try {
      // Compress client-side to standard crisp 300x300 avatar (~20KB)
      const compressedDataUrl = await compressImage(file, {
        maxWidth: 320,
        maxHeight: 320,
        quality: 0.82,
        outputFormat: 'image/jpeg',
      });

      if (uploadProfilePhoto) {
        await uploadProfilePhoto(compressedDataUrl);
      } else {
        await updateUser({
          photoUrl: compressedDataUrl,
          profilePhotoUrl: compressedDataUrl,
          avatarUrl: compressedDataUrl,
        });
      }
      setSaveSuccess(true);
      setTimeout(() => setSaveSuccess(false), 2500);
    } catch (err) {
      console.error('Error uploading photo:', err);
      alert(language === 'bn' ? 'ছবি আপলোড করতে সমস্যা হয়েছে। আবার চেষ্টা করুন।' : 'Error uploading photo. Please try again.');
    } finally {
      setIsUploadingPhoto(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const handleRemovePhoto = async () => {
    if (window.confirm(language === 'bn' ? 'আপনি কি প্রোফাইল ছবি মুছে ফেলতে চান?' : 'Are you sure you want to remove your profile photo?')) {
      setIsUploadingPhoto(true);
      try {
        if (removeProfilePhoto) {
          await removeProfilePhoto();
        } else {
          await updateUser({
            photoUrl: '',
            profilePhotoUrl: '',
            avatarUrl: '',
          });
        }
      } catch (err) {
        console.error('Error removing photo:', err);
      } finally {
        setIsUploadingPhoto(false);
      }
    }
  };

  useEffect(() => {
    if (user) {
      setFormData({
        ownerName: user.ownerName || (user as any).fullName || '',
        brandName: user.brandName || '',
        email: user.email || '',
        mobile: user.mobile || '',
        businessType: user.businessType || 'General Retail & Grocery',
        country: user.country || 'Bangladesh',
        storeAddress: user.storeAddress || '',
      });
    }
  }, [user]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    try {
      await updateUser({
        ownerName: formData.ownerName,
        fullName: formData.ownerName,
        name: formData.ownerName,
        brandName: formData.brandName,
        mobile: formData.mobile,
        businessType: formData.businessType,
        country: formData.country,
        storeAddress: formData.storeAddress,
      });
      setSaveSuccess(true);
      setTimeout(() => setSaveSuccess(false), 3000);
    } catch (err) {
      console.error('Error saving profile:', err);
    } finally {
      setIsSaving(false);
    }
  };

  const displayName = getUserDisplayName(user);

  return (
    <div className="max-w-4xl mx-auto space-y-6 pb-16">
      {/* Hidden File Input for Avatar */}
      <input
        type="file"
        ref={fileInputRef}
        accept="image/*"
        onChange={handlePhotoUpload}
        className="hidden"
      />

      {/* Profile Header Card */}
      <div className="p-6 sm:p-8 glass-card rounded-3xl relative overflow-hidden">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-5">
          <div className="flex items-center gap-4">
            {/* Profile Photo Avatar with Edit Overlay */}
            <div className="relative group">
              {currentPhoto ? (
                <img
                  src={currentPhoto}
                  alt={displayName}
                  className="w-20 h-20 rounded-3xl object-cover shadow-lg border-2 border-white/60 dark:border-white/20 shrink-0"
                />
              ) : (
                <div className="w-20 h-20 rounded-3xl bg-gradient-to-tr from-[#ff5c01] to-amber-500 text-white flex items-center justify-center shadow-lg shadow-[#ff5c01]/25 border-2 border-white/40 shrink-0">
                  <User className="w-10 h-10 text-white" />
                </div>
              )}

              {/* Quick Upload Button Badge */}
              <button aria-label={isBn ? 'ছবি পরিবর্তন করুন' : 'Change Photo'}
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={isUploadingPhoto}
                className="absolute -bottom-1 -right-1 p-2 rounded-xl bg-slate-900/90 text-white hover:bg-[#ff5c01] transition-all shadow-md cursor-pointer border border-white/20"
                title={isBn ? 'ছবি পরিবর্তন করুন' : 'Change Photo'}
              >
                <Camera className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <h1 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white">
                  {displayName}
                </h1>
                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-black uppercase tracking-wider bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20">
                  {planLabel(user?.subscriptionPlan)}
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 font-medium">
                {user?.email || ''}
              </p>
              {user?.brandName && (
                <p className="text-[11px] font-bold text-[#ff5c01] uppercase tracking-wide">
                  {isBn ? 'স্টোর:' : 'Store:'} {user.brandName}
                </p>
              )}

              {/* Photo Actions Row */}
              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={isUploadingPhoto}
                  className="text-[11px] font-bold text-[#ff5c01] hover:underline flex items-center gap-1 cursor-pointer"
                >
                  <Upload className="w-3 h-3" />
                  <span>{currentPhoto ? (language === 'bn' ? 'ছবি পরিবর্তন করুন' : 'Change Photo') : (language === 'bn' ? 'ছবি যুক্ত করুন' : 'Upload Photo')}</span>
                </button>
                {currentPhoto && (
                  <>
                    <span className="text-slate-300 dark:text-slate-700">•</span>
                    <button
                      type="button"
                      onClick={handleRemovePhoto}
                      disabled={isUploadingPhoto}
                      className="text-[11px] font-bold text-rose-500 hover:underline flex items-center gap-1 cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                      <span>{language === 'bn' ? 'ছবি মুছুন' : 'Remove'}</span>
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={() => setActiveTab('branding')}
              className="px-4 py-2 rounded-2xl bg-slate-100/80 dark:bg-slate-800/80 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer backdrop-blur-xs"
            >
              <Store className="w-4 h-4 text-[#ff5c01]" />
              <span>{tr('storeBranding', 'স্টোর ব্র্যান্ডিং', 'Store Branding')}</span>
            </button>
            <button
              onClick={() => setActiveTab('customize-dashboard')}
              className="px-4 py-2 rounded-2xl bg-[#ff5c01]/10 hover:bg-[#ff5c01]/20 text-[#ff5c01] text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer"
            >
              <SlidersHorizontal className="w-4 h-4" />
              <span>{tr('customizeDashboard', 'ড্যাশবোর্ড কাস্টমাইজ করুন', 'Customize')}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Profile Form */}
      <form onSubmit={handleSubmit} className="p-6 sm:p-8 glass-card rounded-3xl space-y-6">
        <div className="border-b border-slate-100 dark:border-slate-800 pb-4">
          <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
            {language === 'bn' ? 'ব্যক্তিগত ও ব্যবসায়িক প্রোফাইল' : 'Profile & Account Details'}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {language === 'bn'
              ? 'আপনার অ্যাকাউন্ট ও স্টোরের তথ্য আপডেট করুন'
              : 'Update your personal name, business details, and contact information'}
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
          {/* Owner / Profile Name */}
          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5 flex items-center gap-1.5">
              <User className="w-3.5 h-3.5 text-[#ff5c01]" />
              <span>{tr('ownerName', 'অ্যাকাউন্ট / প্রোফাইলের নাম', 'Account / Profile Name')} *</span>
            </label>
            <input
              type="text"
              required
              value={formData.ownerName}
              onChange={(e) => setFormData({ ...formData, ownerName: e.target.value })}
              placeholder={isBn ? 'যেমন: তানভীর আহমেদ' : 'e.g. Tanvir Ahmed'}
              className="w-full px-4 py-2.5 text-xs font-semibold bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-2xl text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#ff5c01] transition-colors"
            />
            <p className="text-[11px] text-slate-400 mt-1">
              {isBn ? 'এই নামটি হেডার, ইনভয়েস ও সিস্টেমের শুভেচ্ছা বার্তায় দেখা যাবে।' : 'This name will be displayed across the header, invoices, and system greetings.'}
            </p>
          </div>

          {/* Email Address (Auth ID) */}
          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5 flex items-center gap-1.5">
              <Mail className="w-3.5 h-3.5 text-slate-400" />
              <span>{tr('emailAddress', 'অ্যাকাউন্টের ইমেইল', 'Account Email')}{isBn ? ' (সুপাবেস আইডি)' : ' (Supabase ID)'}</span>
            </label>
            <input
              type="email"
              disabled
              value={formData.email}
              className="w-full px-4 py-2.5 text-xs font-semibold bg-slate-100 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-800 rounded-2xl text-slate-500 cursor-not-allowed"
            />
            <p className="text-[11px] text-slate-400 mt-1">
              {isBn ? 'লগইনের ইমেইলটি আপনার সুপাবেস নিরাপত্তা তথ্যের সঙ্গে যুক্ত।' : 'Authentication email is linked to your Supabase security credentials.'}
            </p>
          </div>

          {/* Store / Brand Name */}
          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5 flex items-center gap-1.5">
              <Store className="w-3.5 h-3.5 text-[#ff5c01]" />
              <span>{tr('brandName', 'স্টোর / ব্যবসার নাম', 'Store / Business Name')}</span>
            </label>
            <input
              type="text"
              value={formData.brandName}
              onChange={(e) => setFormData({ ...formData, brandName: e.target.value })}
              placeholder={isBn ? 'যেমন: মেট্রো সুপার স্টোর' : 'e.g. Metro Super Store'}
              className="w-full px-4 py-2.5 text-xs font-semibold bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-2xl text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#ff5c01] transition-colors"
            />
          </div>

          {/* Mobile Phone Number */}
          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5 flex items-center gap-1.5">
              <Phone className="w-3.5 h-3.5 text-[#ff5c01]" />
              <span>{tr('mobileNumber', 'মোবাইল নম্বর', 'Mobile Number')}</span>
            </label>
            <input
              type="text"
              value={formData.mobile}
              onChange={(e) => setFormData({ ...formData, mobile: e.target.value })}
              placeholder={isBn ? 'যেমন: +৮৮০ ১XXX XXXXXX' : 'e.g. +880 1XXX XXXXXX'}
              className="w-full px-4 py-2.5 text-xs font-semibold bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-2xl text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#ff5c01] transition-colors"
            />
          </div>

          {/* Business Type */}
          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5 flex items-center gap-1.5">
              <Briefcase className="w-3.5 h-3.5 text-[#ff5c01]" />
              <span>{isBn ? 'ব্যবসার ধরন' : 'Business Type'}</span>
            </label>
            <select
              value={formData.businessType}
              onChange={(e) => setFormData({ ...formData, businessType: e.target.value })}
              className="w-full px-4 py-2.5 text-xs font-semibold bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-2xl text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#ff5c01]"
            >
              <option value="General Retail & Grocery">{isBn ? 'সাধারণ খুচরা ও মুদি দোকান' : 'General Retail & Grocery'}</option>
              <option value="Supermarket / Departmental">{isBn ? 'সুপারমার্কেট / ডিপার্টমেন্টাল' : 'Supermarket / Departmental'}</option>
              <option value="Clothing, Fashion & Apparel">{isBn ? 'পোশাক ও ফ্যাশন' : 'Clothing, Fashion & Apparel'}</option>
              <option value="Pharmacy & Healthcare">{isBn ? 'ফার্মেসি ও স্বাস্থ্যসেবা' : 'Pharmacy & Healthcare'}</option>
              <option value="Electronics & Mobile">{isBn ? 'ইলেকট্রনিক্স ও মোবাইল' : 'Electronics & Mobile'}</option>
              <option value="Restaurant / Cafe">{isBn ? 'রেস্তোরাঁ / ক্যাফে' : 'Restaurant / Cafe'}</option>
              <option value="Hardware & Sanitary">{isBn ? 'হার্ডওয়্যার ও স্যানিটারি' : 'Hardware & Sanitary'}</option>
              <option value="Wholesale & Distribution">{isBn ? 'পাইকারি ও বিতরণ' : 'Wholesale & Distribution'}</option>
              <option value="Other Business">{isBn ? 'অন্য ব্যবসা' : 'Other Business'}</option>
            </select>
          </div>

          {/* Country */}
          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5 flex items-center gap-1.5">
              <Globe className="w-3.5 h-3.5 text-[#ff5c01]" />
              <span>{isBn ? 'দেশ' : 'Country'}</span>
            </label>
            <input
              type="text"
              value={isBn && formData.country === 'Bangladesh' ? 'বাংলাদেশ' : formData.country}
              onChange={(e) => setFormData({ ...formData, country: e.target.value === 'বাংলাদেশ' ? 'Bangladesh' : e.target.value })}
              className="w-full px-4 py-2.5 text-xs font-semibold bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-2xl text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#ff5c01]"
            />
          </div>

          {/* Store Physical Address */}
          <div className="sm:col-span-2">
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5 flex items-center gap-1.5">
              <MapPin className="w-3.5 h-3.5 text-[#ff5c01]" />
              <span>{isBn ? 'স্টোরের ঠিকানা' : 'Store Address'}</span>
            </label>
            <input
              type="text"
              value={formData.storeAddress}
              onChange={(e) => setFormData({ ...formData, storeAddress: e.target.value })}
              placeholder={isBn ? 'যেমন: বাসা ১২, রোড ৪, ধানমন্ডি, ঢাকা' : 'e.g. House 12, Road 4, Dhanmondi, Dhaka'}
              className="w-full px-4 py-2.5 text-xs font-semibold bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-2xl text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#ff5c01]"
            />
          </div>
        </div>

        {/* Submit Bar */}
        <div className="pt-4 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            {saveSuccess && (
              <span className="text-xs font-bold text-emerald-600 dark:text-emerald-400 flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4" />
                <span>{isBn ? 'প্রোফাইল সফলভাবে হালনাগাদ হয়েছে!' : 'Profile updated successfully!'}</span>
              </span>
            )}
          </div>

          <button
            type="submit"
            disabled={isSaving}
            className="px-6 py-2.5 bg-[#ff5c01] hover:bg-[#e05100] text-white text-xs font-bold rounded-2xl shadow-md shadow-[#ff5c01]/20 transition-all flex items-center gap-2 cursor-pointer active:scale-95 disabled:opacity-50"
          >
            <Save className="w-4 h-4" />
            <span>{isSaving ? tr('saving', 'সংরক্ষণ করা হচ্ছে...', 'Saving...') : tr('saveChanges', 'প্রোফাইল সংরক্ষণ করুন', 'Save Profile')}</span>
          </button>
        </div>
      </form>
    </div>
  );
};
