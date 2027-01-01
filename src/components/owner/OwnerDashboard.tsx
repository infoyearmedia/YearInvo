import React, { useState, useMemo, useEffect } from 'react';
import { useApp } from '../../context/AppContext';
import { SubscriptionPlan, UserProfile, UserRole, SubscriptionRequest } from '../../types';
import { AccountFeatureControl } from './AccountFeatureControl';
import { LocalPaymentManagement } from './LocalPaymentManagement';
import { broadcastNotificationToAllUsers, getNotificationContent, ownerSectionForNotification } from '../../services/notificationService';
import { isProtectedAccountEmail } from '../../lib/supabase';
import {
  fetchPlatformBrandingSettings,
  savePlatformBrandingSettings,
} from '../../services/platformSettings';
import {
  ShieldCheck,
  Users,
  Search,
  UserX,
  UserCheck,
  Trash2,
  Key,
  Award,
  Clock,
  CheckCircle2,
  CheckCircle,
  XCircle,
  Building,
  Building2,
  Mail,
  Phone,
  BarChart2,
  BarChart3,
  Bell,
  Settings as SettingsIcon,
  Crown,
  DollarSign,
  CreditCard,
  AlertTriangle,
  Save,
  TrendingUp,
  AlertCircle,
  Eye,
  Edit3,
  Filter,
  Download,
  RefreshCw,
  SlidersHorizontal,
  Lock,
  Unlock,
  LayoutGrid,
  List,
  MoreVertical,
  ChevronLeft,
  ChevronRight,
  Calendar,
  Zap,
  Ban,
  X,
  Megaphone,
  Check,
  UserPlus,
  RotateCcw,
  FileText,
  History,
} from 'lucide-react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';

import {
  BkashLogo,
  NagadLogo,
  RocketLogo,
  BankTransferLogo,
  BkashIcon,
  NagadIcon,
  RocketIcon,
  BankTransferIcon,
} from '../common/PaymentLogos';

export const OwnerDashboard: React.FC = () => {
  const {
    user,
    allUsers,
    updateUserRole,
    sendSupabasePasswordReset,
    suspendUser,
    activateUser,
    blockUser,
    unblockUser,
    deleteUser,
    resetUserPassword,
    updateUserPlan,
    updateUserData,
    refreshUsers,
    subscriptionRequests,
    notifications,
    markNotificationRead,
    markAllNotificationsRead,
    approveSubscriptionRequest,
    rejectSubscriptionRequest,
    cancelSubscriptionRequest,
    cancelUserSubscription,
    settings,
    updateSettings,
    t,
    formatNumber,
    formatCurrency,
    formatDate,
    language,
  } = useApp();
  const isBn = language === 'bn';
  const planLabel = (plan?: string) =>
    isBn
      ? ({ Free: 'ফ্রি', Starter: 'ফ্রি (পুরনো: স্টার্টার)', Pro: 'প্রো', Tier2: 'প্রো', Premium: 'প্রিমিয়াম', Business: 'প্রিমিয়াম (পুরনো: ব্যবসা)', Lifetime: 'প্রিমিয়াম (পুরনো: আজীবন)' } as Record<string, string>)[plan || ''] || plan || ''
      : plan || '';
  const roleLabel = (role?: string) =>
    isBn
      ? ({ Owner: 'মালিক', Manager: 'ব্যবস্থাপক', Staff: 'স্টাফ', Accountant: 'অ্যাকাউন্ট্যান্ট', PlatformOwner: 'প্ল্যাটফর্ম মালিক' } as Record<string, string>)[role || ''] || role || ''
      : role || '';
  const statusLabel = (status?: string) =>
    isBn
      ? ({ active: 'অ্যাক্টিভ', ACTIVE: 'অ্যাক্টিভ', suspended: 'স্থগিত', blocked: 'অবরুদ্ধ', deleted: 'মুছে ফেলা', pending: 'অপেক্ষমাণ', approved: 'অ্যাপ্রুভড', cancelled: 'বাতিল', rejected: 'প্রত্যাখ্যাত', expired: 'মেয়াদ শেষ' } as Record<string, string>)[status || 'active'] || status || 'অ্যাক্টিভ'
      : status || 'active';
  const cycleLabel = (cycle?: string) =>
    isBn
      ? ({ monthly: 'মাসিক', six_months: '৬ মাস', yearly: 'বার্ষিক', five_year: '৫ বছর' } as Record<string, string>)[cycle || ''] || cycle || ''
      : cycle || '';
  const providerLabel = (name?: string) =>
    isBn
      ? ({ 'Bank Transfer': 'ব্যাংক ট্রান্সফার', 'Credit / Debit Card': 'ক্রেডিট / ডেবিট কার্ড', 'Paddle Checkout': 'Paddle চেকআউট', Manual: 'হাতে' } as Record<string, string>)[name || ''] || name || ''
      : name || '';
  const currencyLabel = (code?: string) =>
    isBn ? ({ BDT: 'টাকা', USD: 'ডলার' } as Record<string, string>)[code || ''] || code || '' : code || '';
  const businessTypeLabel = (type?: string) =>
    isBn
      ? ({ 'General Retail': 'সাধারণ খুচরা', Retail: 'খুচরা' } as Record<string, string>)[type || ''] || type || ''
      : type || '';

  // Tab State
  const [activeTab, setActiveTab] = useState<'overview' | 'users' | 'subscriptions' | 'features' | 'notifications' | 'announcements' | 'settings'>('overview');
  const [selectedFeatureUserId, setSelectedFeatureUserId] = useState<string | null>(null);
  // Bell click on a platform alert lands on its owner section
  // (users for a new account, subscriptions for a request).
  useEffect(() => {
    const apply = (section: string | null) => {
      if (section === 'users' || section === 'subscriptions' || section === 'notifications') {
        setActiveTab(section);
        try { sessionStorage.removeItem('yearinvo_owner_section'); } catch {}
      }
    };
    try { apply(sessionStorage.getItem('yearinvo_owner_section')); } catch {}
    const onEvent = (e: Event) => apply((e as CustomEvent).detail);
    window.addEventListener('yearinvo-owner-section', onEvent);
    return () => window.removeEventListener('yearinvo-owner-section', onEvent);
  }, []);
  const ownerAlerts = notifications.filter((n) => n.type === 'platform' || n.id.startsWith('owner_'));
  const unreadOwnerAlerts = ownerAlerts.filter((n) => !n.read).length;

  // Search & Filter States
  const [searchQuery, setSearchQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState<string>('all');
  const [planFilter, setPlanFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [dateFilter, setDateFilter] = useState<'all' | 'today' | 'week' | 'month'>('all');
  const [sortBy, setSortBy] = useState<'newest' | 'oldest' | 'name_asc' | 'store_asc'>('newest');
  const [viewMode, setViewMode] = useState<'table' | 'grid'>('table');

  // Pagination State
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  // Sync / Refreshing State
  const [isRefreshing, setIsRefreshing] = useState(false);

  // Selected Users / Action Modals
  const [detailUser, setDetailUser] = useState<UserProfile | null>(null);
  const [editUserModal, setEditUserModal] = useState<UserProfile | null>(null);
  const [editForm, setEditForm] = useState<{
    ownerName: string;
    brandName: string;
    email: string;
    mobile: string;
    businessType: string;
    role: UserRole;
    subscriptionPlan: SubscriptionPlan;
    status: 'active' | 'suspended' | 'blocked' | 'deleted';
    notes: string;
  }>({
    ownerName: '',
    brandName: '',
    email: '',
    mobile: '',
    businessType: 'General Retail',
    role: 'Manager',
    subscriptionPlan: 'Free',
    status: 'active',
    notes: '',
  });

  // Password Reset Modal
  const [resetModalUser, setResetModalUser] = useState<UserProfile | null>(null);
  const [resetSuccessMsg, setResetSuccessMsg] = useState<string | null>(null);

  // Confirm Action Modal (Suspend, Block, Delete)
  const [confirmActionModal, setConfirmActionModal] = useState<{
    user: UserProfile;
    action: 'suspend' | 'activate' | 'block' | 'unblock' | 'delete';
  } | null>(null);
  // Delete requires typing the target email exactly.
  const [deleteConfirmEmail, setDeleteConfirmEmail] = useState('');

  // Reject Request Modal State
  const [rejectModalReqId, setRejectModalReqId] = useState<string | null>(null);
  const [rejectNote, setRejectNote] = useState('');

  // Announcement State
  const [announcementTitle, setAnnouncementTitle] = useState('');
  const [announcementMsg, setAnnouncementMsg] = useState('');
  const [announcementSuccess, setAnnouncementSuccess] = useState<string | null>(null);
  const [announcementError, setAnnouncementError] = useState<string | null>(null);
  const [isBroadcasting, setIsBroadcasting] = useState(false);

  // Platform Branding State
  const [siteBrandName, setSiteBrandName] = useState(settings.siteBrandName || 'YearInvo');
  const [siteSubBrand, setSiteSubBrand] = useState(settings.siteSubBrandName || 'by Year Media');
  const [siteLogoUrl, setSiteLogoUrl] = useState(settings.siteLogoUrl || '');
  const [settingsSaved, setSettingsSaved] = useState(false);
  const [brandingError, setBrandingError] = useState<string | null>(null);
  const [isSavingBranding, setIsSavingBranding] = useState(false);

  // Load the GLOBAL branding from platform_settings (the local
  // store settings are only a fallback until it loads).
  useEffect(() => {
    let cancelled = false;
    fetchPlatformBrandingSettings().then((branding) => {
      if (cancelled || !branding) return;
      setSiteBrandName(branding.siteBrandName);
      setSiteSubBrand(branding.siteSubBrandName);
      setSiteLogoUrl(branding.siteLogoUrl);
    });
    return () => { cancelled = true; };
  }, []);

  // Settings Sub-tab State
  const [settingsSubTab, setSettingsSubTab] = useState<'payment' | 'branding'>('payment');

  // Global payment settings are edited only in LocalPaymentManagement
  // (saved via savePlatformPaymentSettings, shown to all customers).

  // Strict Security Check: Only Super Admin (yearinvo@gmail.com) / PlatformOwner can view
  const isPlatformSuperAdmin =
    user?.email?.toLowerCase().trim() === 'yearinvo@gmail.com' ||
    user?.role === 'PlatformOwner';

  if (!isPlatformSuperAdmin) {
    return (
      <div className="min-h-[400px] flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-slate-900 border border-rose-500/30 rounded-2xl p-8 text-center space-y-4 shadow-2xl">
          <div className="w-16 h-16 bg-rose-500/10 border border-rose-500/20 rounded-2xl flex items-center justify-center mx-auto text-rose-400">
            <Ban className="w-8 h-8" />
          </div>
          <div className="space-y-1">
            <h3 className="font-extrabold text-xl text-white">{isBn ? 'প্রবেশ সীমিত' : 'Access Restricted'}</h3>
            <p className="text-sm text-slate-400">
              {isBn ? 'মালিক কন্ট্রোল কেন্দ্র শুধু প্ল্যাটফর্মের প্রধান প্রশাসকের (yearinvo@gmail.com) জন্য সীমিত।' : 'The Owner Command Center is strictly restricted to Platform Super Admin (yearinvo@gmail.com).'}
            </p>
          </div>
        </div>
      </div>
    );
  }

  // Handle Manual Data Refresh
  const handleRefresh = async () => {
    setIsRefreshing(true);
    await refreshUsers();
    setTimeout(() => setIsRefreshing(false), 600);
  };

  // Helper date calculations
  const todayStr = new Date().toISOString().split('T')[0];
  const now = new Date();
  const weekAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
  const monthAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);

  // Filtered and Sorted Users
  const filteredUsers = useMemo(() => {
    return allUsers
      .filter((u) => {
        // Search query filter
        const q = searchQuery.toLowerCase().trim();
        const matchesSearch =
          !q ||
          u.ownerName.toLowerCase().includes(q) ||
          u.email.toLowerCase().includes(q) ||
          u.brandName.toLowerCase().includes(q) ||
          u.mobile.includes(q) ||
          u.id.toLowerCase().includes(q);

        // Role filter
        const matchesRole = roleFilter === 'all' || u.role.toLowerCase() === roleFilter.toLowerCase();

        // Plan filter
        const matchesPlan = planFilter === 'all' || u.subscriptionPlan.toLowerCase() === planFilter.toLowerCase();

        // Status filter
        const userStatus = u.status || 'active';
        const matchesStatus = statusFilter === 'all' || userStatus === statusFilter;

        // Date filter
        let matchesDate = true;
        if (dateFilter === 'today') {
          matchesDate = u.createdAt === todayStr;
        } else if (dateFilter === 'week') {
          const uDate = new Date(u.createdAt);
          matchesDate = uDate >= weekAgo;
        } else if (dateFilter === 'month') {
          const uDate = new Date(u.createdAt);
          matchesDate = uDate >= monthAgo;
        }

        return matchesSearch && matchesRole && matchesPlan && matchesStatus && matchesDate;
      })
      .sort((a, b) => {
        if (sortBy === 'newest') return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
        if (sortBy === 'oldest') return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
        if (sortBy === 'name_asc') return a.ownerName.localeCompare(b.ownerName);
        if (sortBy === 'store_asc') return a.brandName.localeCompare(b.brandName);
        return 0;
      });
  }, [allUsers, searchQuery, roleFilter, planFilter, statusFilter, dateFilter, sortBy, todayStr, weekAgo, monthAgo]);

  // Pagination logic
  const totalUsersCount = filteredUsers.length;
  const totalPages = Math.ceil(totalUsersCount / pageSize) || 1;
  const paginatedUsers = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return filteredUsers.slice(start, start + pageSize);
  }, [filteredUsers, currentPage, pageSize]);

  // Calculated Stats (deleted accounts are not counted).
  const countedUsers = allUsers.filter((u) => u.status !== 'deleted');
  const totalUsers = countedUsers.length;
  const activeUsers = countedUsers.filter((u) => !u.status || u.status === 'active').length;
  const blockedUsers = countedUsers.filter((u) => u.status === 'blocked' || u.status === 'suspended').length;
  const todayRegistrations = countedUsers.filter((u) => u.createdAt === todayStr).length;
  // Paid = Pro (incl. legacy Tier2) + Premium (incl. legacy
  // Business) + Lifetime. Premium itself was previously missed.
  const premiumUsers = countedUsers.filter((u) =>
    ['Pro', 'Tier2', 'Premium', 'Business', 'Lifetime'].includes(u.subscriptionPlan)
  ).length;
  const freeUsers = countedUsers.filter((u) => u.subscriptionPlan === 'Free' || u.subscriptionPlan === 'Starter').length;
  // Subscription Management States & Modals
  const [subFilterTab, setSubFilterTab] = useState<'all' | 'pending' | 'approved' | 'cancelled' | 'rejected' | 'expired'>('all');
  const [cancelConfirmModal, setCancelConfirmModal] = useState<{
    req?: SubscriptionRequest;
    userProfile?: UserProfile;
  } | null>(null);
  const [cancelReasonNote, setCancelReasonNote] = useState('');
  const [approveConfirmModal, setApproveConfirmModal] = useState<SubscriptionRequest | null>(null);
  const [selectedDetailRequest, setSelectedDetailRequest] = useState<SubscriptionRequest | null>(null);

  // Subscription Request Categories
  const pendingRequests = useMemo(() => subscriptionRequests.filter((r) => r.status === 'pending'), [subscriptionRequests]);
  const approvedRequests = useMemo(() => subscriptionRequests.filter((r) => r.status === 'approved'), [subscriptionRequests]);
  const cancelledRequests = useMemo(() => subscriptionRequests.filter((r) => r.status === 'cancelled'), [subscriptionRequests]);
  const rejectedRequests = useMemo(() => subscriptionRequests.filter((r) => r.status === 'rejected'), [subscriptionRequests]);
  const expiredRequests = useMemo(() => subscriptionRequests.filter((r) => r.status === 'expired'), [subscriptionRequests]);

  const filteredSubscriptionRequests = useMemo(() => {
    let list = subscriptionRequests;
    if (subFilterTab === 'pending') list = pendingRequests;
    else if (subFilterTab === 'approved') list = approvedRequests;
    else if (subFilterTab === 'cancelled') list = cancelledRequests;
    else if (subFilterTab === 'rejected') list = rejectedRequests;
    else if (subFilterTab === 'expired') list = expiredRequests;

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      list = list.filter(
        (r) =>
          (r.brandName && r.brandName.toLowerCase().includes(q)) ||
          (r.userName && r.userName.toLowerCase().includes(q)) ||
          (r.userEmail && r.userEmail.toLowerCase().includes(q)) ||
          (r.requestedPlan && r.requestedPlan.toLowerCase().includes(q)) ||
          (r.transactionId && r.transactionId.toLowerCase().includes(q))
      );
    }
    return list;
  }, [
    subscriptionRequests,
    subFilterTab,
    pendingRequests,
    approvedRequests,
    cancelledRequests,
    rejectedRequests,
    expiredRequests,
    searchQuery,
  ]);

  // Subscription period helpers (round 2): the request row carries the
  // Supabase start_date / expiry_date columns, mapped to camelCase
  // startDate / expiryDate in supabaseDbService. When the request row
  // has none, fall back to the merchant's live profile dates
  // (subscriptionExpiresAt / expiryDate / startDate).
  const getRequestPeriod = (req: SubscriptionRequest) => {
    const targetUser = allUsers.find((u) => u.id === req.userId || u.email === req.userEmail);
    return {
      startDate: req.startDate || targetUser?.startDate || undefined,
      expiryDate: req.expiryDate || targetUser?.subscriptionExpiresAt || targetUser?.expiryDate || undefined,
    };
  };

  // Display-only expiry check: an approved request whose expiry date
  // has passed is shown as Expired. This does not change req.status.
  const isRequestExpired = (req: SubscriptionRequest) => {
    if (req.status !== 'approved') return false;
    const { expiryDate } = getRequestPeriod(req);
    if (!expiryDate) return false;
    const t = new Date(expiryDate).getTime();
    return !isNaN(t) && t < Date.now();
  };

  // Handle Approve Request with Duplicate Active Check
  const handleInitiateApprove = (req: SubscriptionRequest) => {
    const targetUser = allUsers.find((u) => u.id === req.userId || u.email === req.userEmail);
    const hasActivePaidPlan =
      targetUser &&
      (targetUser.subscriptionPlan === 'Pro' ||
        targetUser.subscriptionPlan === 'Business' ||
        targetUser.subscriptionPlan === 'Tier2' ||
        targetUser.subscriptionPlan === 'Lifetime' ||
        targetUser.subscriptionPlan === 'Starter') &&
      targetUser.subscriptionPlan !== req.requestedPlan;

    if (hasActivePaidPlan) {
      setApproveConfirmModal(req);
    } else {
      approveSubscriptionRequest(req.id);
    }
  };

  // Handle Execute Subscription Cancellation
  const handleConfirmCancel = async () => {
    if (cancelConfirmModal?.req) {
      await cancelSubscriptionRequest(cancelConfirmModal.req.id, cancelReasonNote);
    } else if (cancelConfirmModal?.userProfile) {
      await cancelUserSubscription(cancelConfirmModal.userProfile.id, cancelReasonNote);
    }
    setCancelConfirmModal(null);
    setCancelReasonNote('');
  };

  // Handle Confirm Duplicate Plan Replacement Approval
  const handleConfirmDuplicateApprove = async () => {
    if (approveConfirmModal) {
      await approveSubscriptionRequest(approveConfirmModal.id);
      setApproveConfirmModal(null);
    }
  };

  // Platform revenue = approved subscription payments only.
  // (Previously this summed the platform owner's OWN store sales
  // and labelled it platform volume.) BDT requests only, so
  // currencies are never mixed into one number.
  const approvedBdtRequests = approvedRequests.filter(
    (r) => !r.currency || r.currency === 'BDT' || r.currency === '৳'
  );
  const subscriptionRevenueBdt = approvedBdtRequests.reduce(
    (acc, r) => acc + (Number(r.amount) || 0),
    0
  );

  // Chart Data: Registrations trend by month/date
  const registrationChartData = useMemo(() => {
    const dateMap: Record<string, number> = {};
    countedUsers.forEach((u) => {
      const d = u.createdAt || (isBn ? 'রিসেন্ট' : 'Recent');
      dateMap[d] = (dateMap[d] || 0) + 1;
    });
    const keys = Object.keys(dateMap).sort().slice(-7);
    if (keys.length === 0) return [{ date: isBn ? 'আজ' : 'Today', users: 0 }];
    return keys.map((k) => ({ date: k, users: dateMap[k] }));
  }, [countedUsers, isBn]);

  // Chart Data: Subscription Plan Breakdown
  const planDistributionData = useMemo(() => {
    const planCounts: Record<string, number> = { Free: 0, Starter: 0, Pro: 0, Tier2: 0, Premium: 0, Business: 0, Lifetime: 0 };
    countedUsers.forEach((u) => {
      const p = u.subscriptionPlan || 'Free';
      planCounts[p] = (planCounts[p] || 0) + 1;
    });
    // Display names are Free / Pro / Premium; legacy plan values
    // (Starter, Business, Lifetime) are grouped under them.
    return [
      { name: isBn ? 'ফ্রি' : 'Free', value: planCounts.Free + planCounts.Starter, color: '#64748B' },
      { name: isBn ? 'প্রো' : 'Pro', value: planCounts.Pro + planCounts.Tier2, color: '#8B5CF6' },
      { name: isBn ? 'প্রিমিয়াম' : 'Premium', value: (planCounts.Premium || 0) + planCounts.Business + planCounts.Lifetime, color: '#EC4899' },
    ].filter((item) => item.value > 0);
  }, [countedUsers]);

  // Edit User Modal Open Handler
  const handleOpenEditModal = (u: UserProfile) => {
    setEditUserModal(u);
    setEditForm({
      ownerName: u.ownerName || '',
      brandName: u.brandName || '',
      email: u.email || '',
      mobile: u.mobile || '',
      businessType: u.businessType || 'General Retail',
      role: u.role || 'Manager',
      subscriptionPlan: u.subscriptionPlan || 'Free',
      status: u.status || 'active',
      notes: u.notes || '',
    });
  };

  const handleSaveEditUser = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editUserModal) return;
    updateUserData(editUserModal.id, {
      ownerName: editForm.ownerName,
      brandName: editForm.brandName,
      email: editForm.email,
      mobile: editForm.mobile,
      businessType: editForm.businessType,
      role: editForm.role,
      subscriptionPlan: editForm.subscriptionPlan,
      status: editForm.status,
      notes: editForm.notes,
    });
    setEditUserModal(null);
  };

  // Password Reset Handler — sends a Supabase password-reset link.
  // The frontend cannot set a password for another user, so there is
  // no typed-password field: resetUserPassword emails the user a reset
  // link and they choose their own new password from that email.
  const handleDirectPasswordReset = (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetModalUser) return;
    resetUserPassword(resetModalUser.id);
    setResetSuccessMsg(isBn ? `${resetModalUser.email}-এ পাসওয়ার্ড রিসেট লিংক পাঠানো হয়েছে। ইউজার ওই ইমেইল থেকে নতুন পাসওয়ার্ড সাজাবেন।` : `Password reset link sent to ${resetModalUser.email}. The user sets their new password from that email.`);
    setTimeout(() => {
      setResetSuccessMsg(null);
      setResetModalUser(null);
    }, 2000);
  };

  const handleSendEmailResetLink = async () => {
    if (!resetModalUser) return;
    const res = await sendSupabasePasswordReset(resetModalUser.email);
    if (res.success) {
      setResetSuccessMsg(isBn ? 'পাসওয়ার্ড রিসেট ইমেইল সফলভাবে পাঠানো হয়েছে।' : res.message || 'Password reset email sent successfully.');
    } else {
      alert(isBn ? 'পাসওয়ার্ড রিসেট ইমেইল পাঠানো যায়নি।' : res.message || 'Failed to send password reset email.');
    }
  };

  // Confirm Action Handler
  const handleExecuteConfirmAction = () => {
    if (!confirmActionModal) return;
    const { user: targetUser, action } = confirmActionModal;
    if (action === 'suspend') suspendUser(targetUser.id);
    else if (action === 'activate') activateUser(targetUser.id);
    else if (action === 'block') blockUser(targetUser.id);
    else if (action === 'unblock') unblockUser(targetUser.id);
    else if (action === 'delete') deleteUser(targetUser.id, deleteConfirmEmail);

    setConfirmActionModal(null);
    setDeleteConfirmEmail('');
  };

  // Branding Settings Handler — persists GLOBALLY to
  // platform_settings (id='branding'); local store settings are
  // updated only after the global save succeeds.
  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setBrandingError(null);
    setSettingsSaved(false);
    setIsSavingBranding(true);
    try {
      const saved = await savePlatformBrandingSettings({
        siteBrandName,
        siteSubBrandName: siteSubBrand,
        siteLogoUrl,
      });
      setSiteBrandName(saved.siteBrandName);
      setSiteSubBrand(saved.siteSubBrandName);
      setSiteLogoUrl(saved.siteLogoUrl);
      updateSettings({
        siteBrandName: saved.siteBrandName,
        siteSubBrandName: saved.siteSubBrandName,
        siteLogoUrl: saved.siteLogoUrl,
      });
      setSettingsSaved(true);
      setTimeout(() => setSettingsSaved(false), 3000);
    } catch (err: any) {
      setBrandingError(isBn ? 'প্ল্যাটফর্ম ব্র্যান্ডিং সেভ করা যায়নি। কিছু প্রকাশিত হয়নি।' : err?.message || 'Could not save platform branding. Nothing was published.');
    } finally {
      setIsSavingBranding(false);
    }
  };

  // Broadcast Handler — inserts a real notification row for
  // every registered (non-deleted) user; success is shown only
  // after the insert completes.
  const handleBroadcast = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!announcementTitle.trim() || !announcementMsg.trim() || isBroadcasting) return;
    setAnnouncementError(null);
    setAnnouncementSuccess(null);
    setIsBroadcasting(true);
    try {
      const sent = await broadcastNotificationToAllUsers(
        countedUsers.map((u) => u.id),
        { title: announcementTitle, message: announcementMsg }
      );
      setAnnouncementSuccess(
        isBn
          ? `${sent} জন নিবন্ধিত ইউজারর কাছে ঘোষণা পাঠানো হয়েছে। এটি তাদের অ্যাপের নোটিফিকেশনতে দেখা যাবে।`
          : `Announcement sent to ${sent} registered user${sent === 1 ? '' : 's'}. It appears in their in-app notifications.`
      );
      setAnnouncementTitle('');
      setAnnouncementMsg('');
    } catch (err: any) {
      setAnnouncementError(isBn ? 'সম্প্রচার ব্যর্থ হয়েছে। কিছু পাঠানো হয়নি।' : err?.message || 'Broadcast failed. Nothing was sent.');
    } finally {
      setIsBroadcasting(false);
    }
  };

  // Export User CSV
  const handleExportCSV = () => {
    const headers = [isBn ? 'ইউজার আইডি,মালিকের নাম,স্টোরের নাম,ইমেইল,মোবাইল,রোল,প্ল্যান,অবস্থা,তৈরির তারিখ' : 'User ID,Owner Name,Store Name,Email,Mobile,Role,Plan,Status,Created At'];
    const rows = filteredUsers.map(
      (u) =>
        `"${u.id}","${u.ownerName}","${u.brandName}","${u.email}","${u.mobile}","${roleLabel(u.role)}","${planLabel(u.subscriptionPlan)}","${
          statusLabel(u.status)
        }","${u.createdAt}"`
    );
    const csvContent = 'data:text/csv;charset=utf-8,' + [headers, ...rows].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `YearInvo_Users_Export_${todayStr}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div className="space-y-6 pb-12">
      {/* Platform Owner Header Banner */}
      <div className="bg-gradient-to-r from-purple-950 via-slate-900 to-indigo-950 border border-purple-800/40 rounded-2xl p-6 shadow-xl relative overflow-hidden">
        <div className="absolute top-0 right-0 w-96 h-96 bg-purple-500/10 rounded-full blur-3xl pointer-events-none" />
        <div className="flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4 relative z-10">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="px-2.5 py-0.5 rounded-md bg-amber-500/20 border border-amber-500/40 text-amber-300 font-extrabold text-[11px] uppercase flex items-center gap-1 shadow-sm">
                <Crown className="w-3.5 h-3.5 text-amber-400" />
                {isBn ? "প্ল্যাটফর্ম মালিক প্যানেল" : "Platform Owner Panel"}
              </span>
              <span className="text-xs font-bold text-purple-300 flex items-center gap-1">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                {isBn ? "প্রধান প্রশাসনিক অধিকার" : "Master Administrative Rights"}
              </span>
              <span className="px-2 py-0.5 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 text-[11px] font-extrabold flex items-center gap-1">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                {isBn ? "Supabase তথ্য — আপডেট করতে রিফ্রেশ করুন" : "Supabase Data — Refresh to Update"}
              </span>
            </div>
            <h1 className="text-2xl lg:text-3xl font-black text-white tracking-tight flex items-center gap-3">
              <span>{isBn ? "মালিক কন্ট্রোল কেন্দ্র" : "Owner Command Center"}</span>
            </h1>
            <p className="text-xs text-slate-300 max-w-2xl leading-relaxed">
              {isBn ? "সম্পূর্ণ প্ল্যাটফর্ম কন্ট্রোল: নিবন্ধিত ব্যবসায়ীদের দেখুন, পারমিশন ম্যানেজমেন্ট করুন, অ্যাকাউন্ট স্থগিত/অবরুদ্ধ করুন, আপগ্রেড সাবস্ক্রিপশন অ্যাপ্রুভাল করুন এবং ব্যবস্থার সূচক অনুসরণ করুন।" : "Complete platform control: Monitor registered merchants, manage permissions, suspend/block accounts, approve upgrade subscriptions, and track system metrics."}
            </p>
          </div>

          <div className="flex items-center gap-3 flex-wrap">
            <button
              onClick={handleRefresh}
              disabled={isRefreshing}
              className="px-3.5 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 rounded-xl font-bold text-xs flex items-center gap-2 transition-all cursor-pointer shadow"
            >
              <RefreshCw className={`w-3.5 h-3.5 text-purple-400 ${isRefreshing ? 'animate-spin' : ''}`} />
              <span>{isRefreshing ? (isBn ? 'সমলয় হচ্ছে...' : 'Syncing...') : (isBn ? 'ইউজার আপডেট করুন' : 'Refresh Users')}</span>
            </button>

            <button
              onClick={handleExportCSV}
              className="px-3.5 py-2 bg-purple-600 hover:bg-purple-500 text-white rounded-xl font-bold text-xs flex items-center gap-2 transition-all cursor-pointer shadow-lg shadow-purple-600/20"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{isBn ? "ইউজার রপ্তানি (সিএসভি)" : "Export Users (CSV)"}</span>
            </button>

            {pendingRequests.length > 0 && (
              <button
                onClick={() => setActiveTab('subscriptions')}
                className="px-3.5 py-2 bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/40 text-amber-300 rounded-xl font-bold text-xs flex items-center gap-2 shadow-lg transition-all cursor-pointer animate-pulse"
              >
                <Clock className="w-3.5 h-3.5 text-amber-400" />
                <span>{pendingRequests.length} {isBn ? 'অ্যাপ্রুভালের অপেক্ষায়' : 'Pending Approval'}</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Navigation Sub-Tabs */}
      <div className="flex items-center gap-1.5 bg-slate-900/90 p-1.5 rounded-2xl border border-slate-800 overflow-x-auto custom-scrollbar shadow-inner">
        {[
          { id: 'overview', label: isBn ? 'ড্যাশবোর্ড ও অ্যানালাইসিস' : 'Dashboard & Analytics', icon: BarChart3 },
          { id: 'users', label: isBn ? `ইউজার ও স্টোর (${totalUsers})` : `Users & Stores (${totalUsers})`, icon: Users, badge: todayRegistrations > 0 ? (isBn ? `+${todayRegistrations} আজ` : `+${todayRegistrations} today`) : undefined },
          { id: 'subscriptions', label: isBn ? `সাবস্ক্রিপশন (${pendingRequests.length})` : `Subscriptions (${pendingRequests.length})`, icon: Award, badge: pendingRequests.length > 0 ? `${pendingRequests.length}` : undefined },
          { id: 'features', label: isBn ? 'অ্যাকাউন্ট সুবিধা কন্ট্রোল' : 'Account Feature Control', icon: SlidersHorizontal },
          { id: 'notifications', label: isBn ? 'Notifications' : 'Notifications', icon: Bell, badge: unreadOwnerAlerts > 0 ? `${unreadOwnerAlerts}` : undefined },
          { id: 'announcements', label: isBn ? 'সম্প্রচার বার্তা' : 'Broadcast Message', icon: Bell },
          { id: 'settings', label: isBn ? 'প্ল্যাটফর্ম ব্র্যান্ডিং' : 'Platform Branding', icon: SettingsIcon },
        ].map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => {
                setActiveTab(tab.id as any);
                setCurrentPage(1);
              }}
              className={`px-4 py-2.5 rounded-xl text-xs font-bold flex items-center gap-2 transition-all cursor-pointer whitespace-nowrap ${
                isActive
                  ? 'bg-purple-600 text-white shadow-md shadow-purple-600/20'
                  : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{tab.label}</span>
              {tab.badge && (
                <span
                  className={`px-1.5 py-0.2 text-[11px] rounded-full font-black ${
                    isActive ? 'bg-white text-purple-700' : 'bg-purple-500/20 text-purple-300 border border-purple-500/30'
                  }`}
                >
                  {tab.badge}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* TAB 1: OVERVIEW & ANALYTICS */}
      {activeTab === 'overview' && (
        <div className="space-y-6">
          {/* Key Metrics Grid */}
          <div className="grid grid-cols-2 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-3 shadow-md relative overflow-hidden">
              <div className="flex items-center justify-between text-slate-400">
                <span className="text-[11px] font-extrabold uppercase tracking-wider">{t('users') || 'Total Users'}</span>
                <div className="p-2 rounded-xl bg-purple-500/10 text-purple-400 border border-purple-500/20">
                  <Users className="w-5 h-5" />
                </div>
              </div>
              <div>
                <p className="text-3xl font-black text-white tracking-tight">{formatNumber(totalUsers)}</p>
                <p className="text-xs text-slate-400 font-medium mt-1 flex items-center gap-1">
                  <span className="text-emerald-400 font-bold">{formatNumber(activeUsers)} {t('active') || 'Active'}</span>
                  <span>•</span>
                  <span>{formatNumber(blockedUsers)} {t('blocked') || 'Restricted'}</span>
                </p>
              </div>
            </div>

            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-3 shadow-md">
              <div className="flex items-center justify-between text-slate-400">
                <span className="text-[11px] font-extrabold uppercase tracking-wider">{isBn ? "আজকের নিবন্ধন" : "Today Registrations"}</span>
                <div className="p-2 rounded-xl bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                  <UserPlus className="w-5 h-5" />
                </div>
              </div>
              <div>
                <p className="text-3xl font-black text-emerald-400 tracking-tight">+{formatNumber(todayRegistrations)}</p>
                <p className="text-xs text-slate-400 font-medium mt-1">{isBn ? "আজ নতুন স্টোর নিবন্ধন" : "New store signups today"}</p>
              </div>
            </div>

            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-3 shadow-md">
              <div className="flex items-center justify-between text-slate-400">
                <span className="text-[11px] font-extrabold uppercase tracking-wider">{isBn ? "পরিশোধিত ব্যবসায়ী" : "Paid Merchants"}</span>
                <div className="p-2 rounded-xl bg-amber-500/10 text-amber-400 border border-amber-500/20">
                  <Crown className="w-5 h-5" />
                </div>
              </div>
              <div>
                <p className="text-3xl font-black text-amber-400 tracking-tight">{formatNumber(premiumUsers)}</p>
                <p className="text-xs text-slate-400 font-medium mt-1">{isBn ? 'প্রো ও প্রিমিয়াম প্ল্যান' : 'Pro & Premium plans'}</p>
              </div>
            </div>

            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-3 shadow-md">
              <div className="flex items-center justify-between text-slate-400">
                <span className="text-[11px] font-extrabold uppercase tracking-wider">{isBn ? "অবরুদ্ধ / স্থগিত" : "Blocked / Suspended"}</span>
                <div className="p-2 rounded-xl bg-rose-500/10 text-rose-400 border border-rose-500/20">
                  <UserX className="w-5 h-5" />
                </div>
              </div>
              <div>
                <p className="text-3xl font-black text-rose-400 tracking-tight">{formatNumber(blockedUsers)}</p>
                <p className="text-xs text-slate-400 font-medium mt-1">{isBn ? "প্রবেশ সীমিত ইউজার" : "Access restricted users"}</p>
              </div>
            </div>
          </div>

          {/* Revenue & Plan Summary Cards */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-2">
              <div className="flex items-center justify-between text-slate-400">
                <span className="text-xs font-bold uppercase">{isBn ? "অ্যাপ্রুভড সাবস্ক্রিপশন আয় (টাকা)" : "Approved Subscription Revenue (BDT)"}</span>
                <DollarSign className="w-5 h-5 text-emerald-400" />
              </div>
              <p className="text-2xl font-black text-white">{formatCurrency(subscriptionRevenueBdt, { sourceCurrency: 'BDT' })}</p>
              <p className="text-xs text-slate-400">{isBn ? `${approvedBdtRequests.length}টি অ্যাপ্রুভড সাবস্ক্রিপশন পেমেন্ট থেকে (হাতে যাচাই করা)` : `From ${approvedBdtRequests.length} approved subscription payment${approvedBdtRequests.length === 1 ? '' : 's'} (manually verified)`}</p>
            </div>

            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-2">
              <div className="flex items-center justify-between text-slate-400">
                <span className="text-xs font-bold uppercase">{isBn ? "ফ্রি স্তরের অ্যাকাউন্ট" : "Free Tier Accounts"}</span>
                <Users className="w-5 h-5 text-slate-400" />
              </div>
              <p className="text-2xl font-black text-slate-200">{freeUsers}</p>
              <p className="text-xs text-slate-400">{isBn ? "ফ্রি প্ল্যান অ্যাকাউন্ট (৩০ দিনের ট্রায়াল)" : "Free plan accounts (30-day trial)"}</p>
            </div>

            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-2">
              <div className="flex items-center justify-between text-slate-400">
                <span className="text-xs font-bold uppercase">{isBn ? "অপেক্ষমাণ সাবস্ক্রিপশন" : "Pending Subscriptions"}</span>
                <Clock className="w-5 h-5 text-amber-400" />
              </div>
              <p className="text-2xl font-black text-amber-400">{pendingRequests.length}</p>
              <p className="text-xs text-slate-400">{isBn ? "মালিকের যাচাইয়ের অপেক্ষায়" : "Awaiting owner verification"}</p>
            </div>
          </div>

          {/* Charts Section */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* User Registration Trend Chart */}
            <div className="lg:col-span-2 bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="font-extrabold text-sm text-white flex items-center gap-2">
                    <TrendingUp className="w-4 h-4 text-purple-400" />
                    <span>{isBn ? "নিবন্ধন বৃদ্ধির ধারা" : "Registration Growth Trend"}</span>
                  </h3>
                  <p className="text-xs text-slate-400">{isBn ? "রিসেন্ট সময়ে নতুন ব্যবসায়ী নিবন্ধন" : "New merchant signups over recent period"}</p>
                </div>
                <span className="px-2.5 py-1 rounded-lg bg-purple-500/10 border border-purple-500/20 text-purple-300 text-xs font-bold">
                  {isBn ? 'Supabase থেকে লোড হয়েছে' : 'Loaded from Supabase'}
                </span>
              </div>

              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={registrationChartData}>
                    <defs>
                      <linearGradient id="userGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#8B5CF6" stopOpacity={0.4} />
                        <stop offset="95%" stopColor="#8B5CF6" stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" />
                    <XAxis dataKey="date" stroke="#64748B" fontSize={11} />
                    <YAxis stroke="#64748B" fontSize={11} allowDecimals={false} />
                    <Tooltip
                      contentStyle={{ backgroundColor: '#0F172A', borderColor: '#334155', borderRadius: '12px', color: '#FFF' }}
                    />
                    <Area type="monotone" dataKey="users" name={isBn ? 'ইউজার' : 'Users'} stroke="#8B5CF6" strokeWidth={3} fillOpacity={1} fill="url(#userGrad)" />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Subscription Plan Distribution Pie */}
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4">
              <div>
                <h3 className="font-extrabold text-sm text-white flex items-center gap-2">
                  <Award className="w-4 h-4 text-amber-400" />
                  <span>{isBn ? "সাবস্ক্রিপশন বিভাজন" : "Subscription Breakdown"}</span>
                </h3>
                <p className="text-xs text-slate-400">{isBn ? "অ্যাক্টিভ স্তরের বণ্টন" : "Active tier distribution"}</p>
              </div>

              <div className="h-52 w-full flex items-center justify-center">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={planDistributionData}
                      cx="50%"
                      cy="50%"
                      innerRadius={50}
                      outerRadius={75}
                      paddingAngle={5}
                      dataKey="value"
                    >
                      {planDistributionData.map((entry, index) => (
                        <Cell key={`cell-${index}`} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip
                      contentStyle={{ backgroundColor: '#0F172A', borderColor: '#334155', borderRadius: '12px', color: '#FFF' }}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>

              <div className="grid grid-cols-2 gap-2 text-xs">
                {planDistributionData.map((item) => (
                  <div key={item.name} className="flex items-center gap-2 bg-slate-950/50 p-2 rounded-lg border border-slate-800">
                    <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: item.color }} />
                    <span className="text-slate-300 font-semibold">{item.name}:</span>
                    <span className="font-black text-white ml-auto">{item.value}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Recent Registrations Table */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-extrabold text-sm text-white flex items-center gap-2">
                <Building className="w-4 h-4 text-purple-400" />
                <span>{isBn ? "সম্প্রতি নিবন্ধিত ব্যবসায়ী" : "Recently Registered Merchants"}</span>
              </h3>
              <button
                onClick={() => setActiveTab('users')}
                className="text-xs font-bold text-purple-400 hover:text-purple-300 flex items-center gap-1 cursor-pointer"
              >
                <span>{isBn ? "সব ইউজার দেখুন" : "View All Users"}</span>
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            <div className="divide-y divide-slate-800 border border-slate-800 rounded-xl overflow-hidden">
              {allUsers.slice(0, 5).map((u) => (
                <div key={u.id} className="p-4 bg-slate-950/40 hover:bg-slate-800/40 transition-colors flex flex-wrap items-center justify-between gap-4">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-purple-950 border border-purple-800/60 text-purple-300 font-black text-sm flex items-center justify-center shrink-0">
                      {u.avatarUrl ? (
                        <img src={u.avatarUrl} alt={u.ownerName} className="w-full h-full object-cover rounded-xl" />
                      ) : (
                        u.ownerName ? u.ownerName.charAt(0).toUpperCase() : isBn ? 'ব' : 'U'
                      )}
                    </div>
                    <div>
                      <h4 className="font-bold text-sm text-white flex items-center gap-2">
                        <span>{u.brandName}</span>
                        <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-300 text-[11px] font-bold">
                          {roleLabel(u.role)}
                        </span>
                      </h4>
                      <p className="text-xs text-slate-400">{u.ownerName} • {u.email}</p>
                    </div>
                  </div>

                  <div className="flex items-center gap-3 text-xs">
                    <span className="px-2.5 py-1 rounded-lg bg-purple-500/10 border border-purple-500/20 text-purple-300 font-bold">
                      {isBn ? `${planLabel(u.subscriptionPlan)} প্ল্যান` : `${u.subscriptionPlan} Plan`}
                    </span>
                    <span
                      className={`px-2.5 py-1 rounded-full text-[11px] font-black uppercase ${
                        u.status === 'blocked'
                          ? 'bg-rose-500/10 text-rose-400 border border-rose-500/20'
                          : u.status === 'suspended'
                          ? 'bg-amber-500/10 text-amber-400 border border-amber-500/20'
                          : 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20'
                      }`}
                    >
                      {statusLabel(u.status)}
                    </span>
                    <button
                      onClick={() => setDetailUser(u)}
                      className="px-2.5 py-1 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-lg text-xs font-bold transition-all cursor-pointer"
                    >
                      {isBn ? "ডিটেইলস" : "Details"}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: USER MANAGEMENT */}
      {activeTab === 'users' && (
        <div className="space-y-4">
          {/* Filters & Control Bar */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-4 shadow-md">
            {/* Search Input & View Toggle */}
            <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
              <div className="relative flex-1">
                <Search className="absolute left-3.5 top-3 w-4 h-4 text-slate-400" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setCurrentPage(1);
                  }}
                  placeholder={isBn ? "নাম, ইমেইল, স্টোরের নাম, মোবাইল দিয়ে ইউজার খুঁজুন..." : "Search user by name, email, store name, mobile..."}
                  className="w-full pl-10 pr-4 py-2.5 bg-slate-950 border border-slate-800 rounded-xl text-xs text-white placeholder-slate-500 focus:outline-none focus:border-purple-500 transition-colors"
                />
                {searchQuery && (
                  <button
                    onClick={() => setSearchQuery('')}
                    className="absolute right-3 top-3 text-slate-500 hover:text-slate-300"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>

              {/* View Toggle */}
              <div className="flex items-center gap-2">
                <div className="bg-slate-950 p-1 rounded-xl border border-slate-800 flex items-center gap-1">
                  <button
                    onClick={() => setViewMode('table')}
                    className={`p-2 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                      viewMode === 'table' ? 'bg-purple-600 text-white' : 'text-slate-400 hover:text-white'
                    }`}
                    title={isBn ? "লিস্ট দৃশ্য" : "Table View"} aria-label={isBn ? "লিস্ট দৃশ্য" : "Table View"}
                  >
                    <List className="w-4 h-4" />
                  </button>
                  <button
                    onClick={() => setViewMode('grid')}
                    className={`p-2 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                      viewMode === 'grid' ? 'bg-purple-600 text-white' : 'text-slate-400 hover:text-white'
                    }`}
                    title={isBn ? "গ্রিড কার্ড দৃশ্য" : "Grid Card View"} aria-label={isBn ? "গ্রিড কার্ড দৃশ্য" : "Grid Card View"}
                  >
                    <LayoutGrid className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>

            {/* Detailed Filters Row */}
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-2.5 text-xs">
              {/* Role Filter */}
              <div>
                <label className="block text-[11px] font-bold text-slate-400 mb-1">{isBn ? "রোল" : "Role"}</label>
                <select
                  value={roleFilter}
                  onChange={(e) => {
                    setRoleFilter(e.target.value);
                    setCurrentPage(1);
                  }}
                  className="w-full py-2 px-2.5 bg-slate-950 border border-slate-800 rounded-xl text-slate-200 focus:outline-none focus:border-purple-500"
                >
                  <option value="all">{isBn ? "সব রোল" : "All Roles"}</option>
                  <option value="Owner">{isBn ? "মালিক" : "Owner"}</option>
                  <option value="Manager">{isBn ? "ব্যবস্থাপক" : "Manager"}</option>
                  <option value="Staff">{isBn ? "স্টাফ" : "Staff"}</option>
                  <option value="Accountant">{isBn ? "অ্যাকাউন্ট্যান্ট" : "Accountant"}</option>
                </select>
              </div>

              {/* Plan Filter */}
              <div>
                <label className="block text-[11px] font-bold text-slate-400 mb-1">{isBn ? "প্ল্যান" : "Plan"}</label>
                <select
                  value={planFilter}
                  onChange={(e) => {
                    setPlanFilter(e.target.value);
                    setCurrentPage(1);
                  }}
                  className="w-full py-2 px-2.5 bg-slate-950 border border-slate-800 rounded-xl text-slate-200 focus:outline-none focus:border-purple-500"
                >
                  <option value="all">{isBn ? "সব প্ল্যান" : "All Plans"}</option>
                  <option value="Free">{isBn ? "ফ্রি" : "Free"}</option>
                  <option value="Starter">{isBn ? "ফ্রি (পুরনো: স্টার্টার)" : "Free (legacy: Starter)"}</option>
                  <option value="Pro">{isBn ? "প্রো" : "Pro"}</option>
                  <option value="Premium">{isBn ? "প্রিমিয়াম" : "Premium"}</option>
                  <option value="Business">{isBn ? "প্রিমিয়াম (পুরনো: ব্যবসা)" : "Premium (legacy: Business)"}</option>
                  <option value="Lifetime">{isBn ? "প্রিমিয়াম (পুরনো: আজীবন)" : "Premium (legacy: Lifetime)"}</option>
                </select>
              </div>

              {/* Status Filter */}
              <div>
                <label className="block text-[11px] font-bold text-slate-400 mb-1">{isBn ? "অবস্থা" : "Status"}</label>
                <select
                  value={statusFilter}
                  onChange={(e) => {
                    setStatusFilter(e.target.value);
                    setCurrentPage(1);
                  }}
                  className="w-full py-2 px-2.5 bg-slate-950 border border-slate-800 rounded-xl text-slate-200 focus:outline-none focus:border-purple-500"
                >
                  <option value="all">{isBn ? "সব অবস্থা" : "All Statuses"}</option>
                  <option value="active">{isBn ? "অ্যাক্টিভ" : "Active"}</option>
                  <option value="suspended">{isBn ? "স্থগিত" : "Suspended"}</option>
                  <option value="blocked">{isBn ? "অবরুদ্ধ" : "Blocked"}</option>
                  <option value="deleted">{isBn ? "মুছে ফেলা" : "Deleted"}</option>
                </select>
              </div>

              {/* Date Filter */}
              <div>
                <label className="block text-[11px] font-bold text-slate-400 mb-1">{isBn ? "নিবন্ধনের তারিখ" : "Registration Date"}</label>
                <select
                  value={dateFilter}
                  onChange={(e) => {
                    setDateFilter(e.target.value as any);
                    setCurrentPage(1);
                  }}
                  className="w-full py-2 px-2.5 bg-slate-950 border border-slate-800 rounded-xl text-slate-200 focus:outline-none focus:border-purple-500"
                >
                  <option value="all">{isBn ? "সব সময়" : "All Time"}</option>
                  <option value="today">{isBn ? "আজ" : "Today"}</option>
                  <option value="week">{isBn ? "গত ৭ দিন" : "Past 7 Days"}</option>
                  <option value="month">{isBn ? "গত ৩০ দিন" : "Past 30 Days"}</option>
                </select>
              </div>

              {/* Sort By */}
              <div>
                <label className="block text-[11px] font-bold text-slate-400 mb-1">{isBn ? "সাজানোর টাইপ" : "Sort By"}</label>
                <select
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as any)}
                  className="w-full py-2 px-2.5 bg-slate-950 border border-slate-800 rounded-xl text-slate-200 focus:outline-none focus:border-purple-500"
                >
                  <option value="newest">{isBn ? "নতুন আগে" : "Newest First"}</option>
                  <option value="oldest">{isBn ? "পুরনো আগে" : "Oldest First"}</option>
                  <option value="name_asc">{isBn ? "নাম (অ-হ)" : "Name (A-Z)"}</option>
                  <option value="store_asc">{isBn ? "স্টোর (অ-হ)" : "Store (A-Z)"}</option>
                </select>
              </div>
            </div>

            {/* Filter Status Badge / Summary */}
            <div className="flex items-center justify-between text-xs text-slate-400 pt-1 border-t border-slate-800/60">
              <p>
                {isBn ? (
                  <><strong className="text-white">{allUsers.length}</strong> জন ব্যবসায়ীর মধ্যে <strong className="text-white">{filteredUsers.length}</strong> জন দেখানো হচ্ছে</>
                ) : (
                  <>Showing <strong className="text-white">{filteredUsers.length}</strong> of{' '}<strong className="text-white">{allUsers.length}</strong> merchants</>
                )}
              </p>
              {(roleFilter !== 'all' || planFilter !== 'all' || statusFilter !== 'all' || dateFilter !== 'all' || searchQuery) && (
                <button
                  onClick={() => {
                    setRoleFilter('all');
                    setPlanFilter('all');
                    setStatusFilter('all');
                    setDateFilter('all');
                    setSearchQuery('');
                  }}
                  className="text-purple-400 hover:text-purple-300 font-bold underline cursor-pointer"
                >
                  {isBn ? 'সব ছাঁকনি রিসেট করুন' : 'Reset All Filters'}
                </button>
              )}
            </div>
          </div>

          {/* TABLE VIEW */}
          {viewMode === 'table' && (
            <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden shadow-lg">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs text-slate-300">
                  <thead className="bg-slate-950 text-slate-400 font-bold uppercase text-[11px] tracking-wider border-b border-slate-800">
                    <tr>
                      <th className="p-3.5">{isBn ? "ইউজার / ব্যবসায়ী" : "User / Merchant"}</th>
                      <th className="p-3.5">{isBn ? "স্টোর / ব্যবসা" : "Store / Business"}</th>
                      <th className="p-3.5">{isBn ? "যোগাযোগের তথ্য" : "Contact Info"}</th>
                      <th className="p-3.5">{isBn ? "রোল" : "Role"}</th>
                      <th className="p-3.5">{isBn ? "Subscription" : "Subscription"}</th>
                      <th className="p-3.5">{isBn ? "অবস্থা" : "Status"}</th>
                      <th className="p-3.5">{isBn ? "নিবন্ধিত" : "Registered"}</th>
                      <th className="p-3.5 text-right">{isBn ? "কার্যক্রম" : "Actions"}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/80">
                    {paginatedUsers.length === 0 ? (
                      <tr>
                        <td colSpan={8} className="p-8 text-center text-slate-500">
                          <Users className="w-8 h-8 mx-auto mb-2 opacity-40" />
                          <p className="font-bold text-slate-400">{isBn ? "আপনার শর্তের সঙ্গে কোনো ইউজার মেলেনি" : "No users matched your criteria"}</p>
                          <p className="text-xs">{isBn ? "উপরের সার্চ বা ছাঁকনি বদলে দেখুন।" : "Try adjusting your search query or filters above."}</p>
                        </td>
                      </tr>
                    ) : (
                      paginatedUsers.map((u) => {
                        const isUserBlocked = u.status === 'blocked';
                        const isUserSuspended = u.status === 'suspended';
                        const isUserDeleted = u.status === 'deleted';

                        return (
                          <tr key={u.id} className="hover:bg-slate-800/40 transition-colors">
                            {/* User & Avatar */}
                            <td className="p-3.5">
                              <div className="flex items-center gap-3">
                                <div className="w-9 h-9 rounded-xl bg-purple-950 border border-purple-800/60 text-purple-300 font-black text-xs flex items-center justify-center shrink-0">
                                  {u.avatarUrl ? (
                                    <img src={u.avatarUrl} alt={u.ownerName} className="w-full h-full object-cover rounded-xl" />
                                  ) : (
                                    u.ownerName ? u.ownerName.charAt(0).toUpperCase() : isBn ? 'ব' : 'U'
                                  )}
                                </div>
                                <div className="min-w-0">
                                  <h4 className="font-bold text-white truncate max-w-[150px]">{u.ownerName}</h4>
                                  <p className="text-[11px] text-slate-400 truncate max-w-[150px]">{u.email}</p>
                                </div>
                              </div>
                            </td>

                            {/* Store */}
                            <td className="p-3.5">
                              <div>
                                <p className="font-bold text-slate-200">{u.brandName}</p>
                                <p className="text-[11px] text-slate-400">{businessTypeLabel(u.businessType || 'Retail')}</p>
                              </div>
                            </td>

                            {/* Contact */}
                            <td className="p-3.5 font-mono text-[11px] text-slate-300">
                              {u.mobile || <span className="text-slate-500">{isBn ? "নেই" : "N/A"}</span>}
                            </td>

                            {/* Role */}
                            <td className="p-3.5">
                              <span
                                className={`px-2 py-0.5 rounded-md font-extrabold text-[11px] ${
                                  u.role === 'Owner'
                                    ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                                    : u.role === 'Manager'
                                    ? 'bg-purple-500/20 text-purple-300 border border-purple-500/30'
                                    : 'bg-slate-800 text-slate-300 border border-slate-700'
                                }`}
                              >
                                {roleLabel(u.role)}
                              </span>
                            </td>

                            {/* Subscription */}
                            <td className="p-3.5">
                              <span className="px-2.5 py-1 rounded-lg bg-purple-500/10 border border-purple-500/20 text-purple-300 font-bold text-[11px]">
                                {planLabel(u.subscriptionPlan)}
                              </span>
                            </td>

                            {/* Status */}
                            <td className="p-3.5">
                              <span
                                className={`px-2.5 py-1 rounded-full text-[11px] font-black uppercase inline-flex items-center gap-1 ${
                                  isUserBlocked
                                    ? 'bg-rose-500/10 text-rose-400 border border-rose-500/20'
                                    : isUserSuspended
                                    ? 'bg-amber-500/10 text-amber-400 border border-amber-500/20'
                                    : isUserDeleted
                                    ? 'bg-slate-800 text-slate-400 border border-slate-700'
                                    : 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20'
                                }`}
                              >
                                <span
                                  className={`w-1.5 h-1.5 rounded-full ${
                                    isUserBlocked
                                      ? 'bg-rose-400'
                                      : isUserSuspended
                                      ? 'bg-amber-400'
                                      : isUserDeleted
                                      ? 'bg-slate-500'
                                      : 'bg-emerald-400'
                                  }`}
                                />
                                {statusLabel(u.status)}
                              </span>
                            </td>

                            {/* Registered Date */}
                            <td className="p-3.5 text-slate-400 text-[11px] whitespace-nowrap">
                              {u.createdAt}
                            </td>

                            {/* Actions Button Group */}
                            <td className="p-3.5 text-right whitespace-nowrap">
                              <div className="flex items-center justify-end gap-1.5">
                                <button
                                  onClick={() => setDetailUser(u)}
                                  className="p-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-lg text-xs font-bold transition-all cursor-pointer"
                                  title={isBn ? "সম্পূর্ণ প্রোফাইলের ডিটেইলস দেখুন" : "View Full Profile Details"} aria-label={isBn ? "সম্পূর্ণ প্রোফাইলের ডিটেইলস দেখুন" : "View Full Profile Details"}
                                >
                                  <Eye className="w-3.5 h-3.5" />
                                </button>

                                <button
                                  onClick={() => handleOpenEditModal(u)}
                                  className="p-1.5 bg-purple-950 hover:bg-purple-900 text-purple-300 rounded-lg text-xs font-bold transition-all cursor-pointer border border-purple-800/60"
                                  title={isBn ? "ইউজারর প্রোফাইল এডিট" : "Edit User Profile"} aria-label={isBn ? "ইউজারর প্রোফাইল এডিট" : "Edit User Profile"}
                                >
                                  <Edit3 className="w-3.5 h-3.5" />
                                </button>

                                <button
                                  onClick={() => {
                                    setSelectedFeatureUserId(u.id);
                                    setActiveTab('features');
                                  }}
                                  className="p-1.5 bg-purple-900/60 hover:bg-purple-800 text-purple-200 rounded-lg text-xs font-bold transition-all cursor-pointer border border-purple-700/60"
                                  title={isBn ? "অ্যাকাউন্ট সুবিধা কন্ট্রোল ম্যানেজমেন্ট" : "Manage Account Feature Control"} aria-label={isBn ? "অ্যাকাউন্ট সুবিধা কন্ট্রোল ম্যানেজমেন্ট" : "Manage Account Feature Control"}
                                >
                                  <SlidersHorizontal className="w-3.5 h-3.5 text-purple-300" />
                                </button>

                                <button
                                  onClick={() => setResetModalUser(u)}
                                  className="p-1.5 bg-indigo-950 hover:bg-indigo-900 text-indigo-300 rounded-lg text-xs font-bold transition-all cursor-pointer border border-indigo-800/60"
                                  title={isBn ? "পাসওয়ার্ড রিসেট" : "Reset Password"} aria-label={isBn ? "পাসওয়ার্ড রিসেট" : "Reset Password"}
                                >
                                  <Key className="w-3.5 h-3.5" />
                                </button>

                                {u.role !== 'Owner' && (
                                  <>
                                    {isUserSuspended ? (
                                      <button
                                        onClick={() => setConfirmActionModal({ user: u, action: 'activate' })}
                                        className="p-1.5 bg-emerald-950 hover:bg-emerald-900 text-emerald-300 rounded-lg text-xs font-bold transition-all cursor-pointer border border-emerald-800/60"
                                        title={isBn ? "স্থগিত তুলুন / অ্যাকাউন্ট চালু করুন" : "Unsuspend / Activate Account"} aria-label={isBn ? "স্থগিত তুলুন / অ্যাকাউন্ট চালু করুন" : "Unsuspend / Activate Account"}
                                      >
                                        <UserCheck className="w-3.5 h-3.5" />
                                      </button>
                                    ) : (
                                      <button
                                        onClick={() => setConfirmActionModal({ user: u, action: 'suspend' })}
                                        className="p-1.5 bg-amber-950 hover:bg-amber-900 text-amber-300 rounded-lg text-xs font-bold transition-all cursor-pointer border border-amber-800/60"
                                        title={isBn ? "অ্যাকাউন্ট স্থগিত করুন" : "Suspend Account"} aria-label={isBn ? "অ্যাকাউন্ট স্থগিত করুন" : "Suspend Account"}
                                      >
                                        <UserX className="w-3.5 h-3.5" />
                                      </button>
                                    )}

                                    {isUserBlocked ? (
                                      <button
                                        onClick={() => setConfirmActionModal({ user: u, action: 'unblock' })}
                                        className="p-1.5 bg-emerald-950 hover:bg-emerald-900 text-emerald-300 rounded-lg text-xs font-bold transition-all cursor-pointer border border-emerald-800/60"
                                        title={isBn ? "প্রবেশের অবরোধ তুলুন" : "Unblock Access"} aria-label={isBn ? "প্রবেশের অবরোধ তুলুন" : "Unblock Access"}
                                      >
                                        <Unlock className="w-3.5 h-3.5" />
                                      </button>
                                    ) : (
                                      <button
                                        onClick={() => setConfirmActionModal({ user: u, action: 'block' })}
                                        className="p-1.5 bg-rose-950 hover:bg-rose-900 text-rose-300 rounded-lg text-xs font-bold transition-all cursor-pointer border border-rose-800/60"
                                        title={isBn ? "প্রবেশ সম্পূর্ণ অবরুদ্ধ করুন" : "Block Access completely"} aria-label={isBn ? "প্রবেশ সম্পূর্ণ অবরুদ্ধ করুন" : "Block Access completely"}
                                      >
                                        <Ban className="w-3.5 h-3.5" />
                                      </button>
                                    )}

                                    {!isProtectedAccountEmail(u.email) && u.role !== 'PlatformOwner' && (
                                    <button
                                      onClick={() => { setDeleteConfirmEmail(''); setConfirmActionModal({ user: u, action: 'delete' }); }}
                                      className="p-1.5 bg-rose-950/60 hover:bg-rose-900 text-rose-400 rounded-lg text-xs font-bold transition-all cursor-pointer border border-rose-800/40"
                                      title={isBn ? "অ্যাকাউন্ট ডিলিট করুন" : "Delete Account"} aria-label={isBn ? "অ্যাকাউন্ট ডিলিট করুন" : "Delete Account"}
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                    )}
                                  </>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* GRID CARD VIEW */}
          {viewMode === 'grid' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {paginatedUsers.length === 0 ? (
                <div className="col-span-full bg-slate-900 border border-slate-800 rounded-2xl p-8 text-center text-slate-500">
                  <Users className="w-8 h-8 mx-auto mb-2 opacity-40" />
                  <p className="font-bold text-slate-400">{isBn ? "আপনার শর্তের সঙ্গে কোনো ইউজার মেলেনি" : "No users matched your criteria"}</p>
                </div>
              ) : (
                paginatedUsers.map((u) => {
                  const isUserBlocked = u.status === 'blocked';
                  const isUserSuspended = u.status === 'suspended';
                  const isUserDeleted = u.status === 'deleted';

                  return (
                    <div
                      key={u.id}
                      className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4 shadow-md hover:border-slate-700 transition-all flex flex-col justify-between"
                    >
                      <div className="space-y-3">
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex items-center gap-3">
                            <div className="w-12 h-12 rounded-xl bg-purple-950 border border-purple-800/60 text-purple-300 font-black text-base flex items-center justify-center shrink-0">
                              {u.avatarUrl ? (
                                <img src={u.avatarUrl} alt={u.ownerName} className="w-full h-full object-cover rounded-xl" />
                              ) : (
                                u.ownerName ? u.ownerName.charAt(0).toUpperCase() : isBn ? 'ব' : 'U'
                              )}
                            </div>
                            <div>
                              <h4 className="font-extrabold text-sm text-white">{u.ownerName}</h4>
                              <p className="text-xs text-slate-400">{u.email}</p>
                            </div>
                          </div>

                          <span
                            className={`px-2 py-0.5 rounded text-[11px] font-black uppercase ${
                              isUserBlocked
                                ? 'bg-rose-500/10 text-rose-400 border border-rose-500/20'
                                : isUserSuspended
                                ? 'bg-amber-500/10 text-amber-400 border border-amber-500/20'
                                : isUserDeleted
                                ? 'bg-slate-800 text-slate-400'
                                : 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20'
                            }`}
                          >
                            {statusLabel(u.status)}
                          </span>
                        </div>

                        <div className="bg-slate-950/60 p-3 rounded-xl border border-slate-800/80 space-y-1.5 text-xs">
                          <div className="flex justify-between">
                            <span className="text-slate-400">{isBn ? "স্টোরের নাম:" : "Store Name:"}</span>
                            <span className="font-bold text-slate-200">{u.brandName}</span>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-slate-400">{isBn ? "মোবাইল:" : "Mobile:"}</span>
                            <span className="font-mono text-slate-300">{u.mobile || (isBn ? 'নেই' : 'N/A')}</span>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-slate-400">{isBn ? 'রোল ও প্ল্যান:' : 'Role & Plan:'}</span>
                            <span className="font-bold text-purple-300">
                              {roleLabel(u.role)} • {planLabel(u.subscriptionPlan)}
                            </span>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-slate-400">{isBn ? "নিবন্ধিত:" : "Registered:"}</span>
                            <span className="text-slate-400">{u.createdAt}</span>
                          </div>
                        </div>
                      </div>

                      {/* Card Action Buttons */}
                      <div className="pt-2 border-t border-slate-800 flex items-center justify-between gap-2">
                        <button
                          onClick={() => setDetailUser(u)}
                          className="flex-1 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center justify-center gap-1"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>{isBn ? "ডিটেইলস" : "Details"}</span>
                        </button>

                        <button
                          onClick={() => handleOpenEditModal(u)}
                          className="p-1.5 bg-purple-950 hover:bg-purple-900 text-purple-300 rounded-lg text-xs font-bold transition-all cursor-pointer border border-purple-800/60"
                          title={isBn ? "এডিট" : "Edit"} aria-label={isBn ? "এডিট" : "Edit"}
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>

                        <button
                          onClick={() => {
                            setSelectedFeatureUserId(u.id);
                            setActiveTab('features');
                          }}
                          className="p-1.5 bg-purple-900/60 hover:bg-purple-800 text-purple-200 rounded-lg text-xs font-bold transition-all cursor-pointer border border-purple-700/60"
                          title={isBn ? "সুবিধা প্রবেশ কন্ট্রোল" : "Feature Access Control"} aria-label={isBn ? "সুবিধা প্রবেশ কন্ট্রোল" : "Feature Access Control"}
                        >
                          <SlidersHorizontal className="w-3.5 h-3.5 text-purple-300" />
                        </button>

                        <button
                          onClick={() => setResetModalUser(u)}
                          className="p-1.5 bg-indigo-950 hover:bg-indigo-900 text-indigo-300 rounded-lg text-xs font-bold transition-all cursor-pointer border border-indigo-800/60"
                          title={isBn ? "পাসওয়ার্ড রিসেট" : "Reset Pass"} aria-label={isBn ? "পাসওয়ার্ড রিসেট" : "Reset Pass"}
                        >
                          <Key className="w-3.5 h-3.5" />
                        </button>

                        {u.role !== 'Owner' && (
                          <button
                            onClick={() =>
                              setConfirmActionModal({
                                user: u,
                                action: isUserSuspended ? 'activate' : 'suspend',
                              })
                            }
                            className={`p-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer border ${
                              isUserSuspended
                                ? 'bg-emerald-950 text-emerald-300 border-emerald-800/60'
                                : 'bg-amber-950 text-amber-300 border-amber-800/60'
                            }`}
                          >
                            {isUserSuspended ? <UserCheck className="w-3.5 h-3.5" /> : <UserX className="w-3.5 h-3.5" />}
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}

          {/* Pagination Controls */}
          {totalPages > 1 && (
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-2 text-slate-400">
                <span>{isBn ? "প্রতি পেজয় সারি:" : "Rows per page:"}</span>
                <select
                  value={pageSize}
                  onChange={(e) => {
                    setPageSize(Number(e.target.value));
                    setCurrentPage(1);
                  }}
                  className="bg-slate-950 border border-slate-800 text-slate-200 py-1 px-2 rounded-lg"
                >
                  <option value={10}>10</option>
                  <option value={25}>25</option>
                  <option value={50}>50</option>
                </select>
              </div>

              <div className="flex items-center gap-2">
                <span className="text-slate-400 font-medium">
                  {isBn ? (
                    <><strong className="text-white">{totalPages}</strong> পেজর মধ্যে <strong className="text-white">{currentPage}</strong> নম্বর পেজ</>
                  ) : (
                    <>Page <strong className="text-white">{currentPage}</strong> of <strong className="text-white">{totalPages}</strong></>
                  )}
                </span>

                <div className="flex items-center gap-1 ml-2">
                  <button
                    onClick={() => setCurrentPage((p) => Math.max(p - 1, 1))}
                    disabled={currentPage === 1}
                    className="p-2 bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-slate-200 rounded-xl transition-all cursor-pointer"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <button
                    onClick={() => setCurrentPage((p) => Math.min(p + 1, totalPages))}
                    disabled={currentPage === totalPages}
                    className="p-2 bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-slate-200 rounded-xl transition-all cursor-pointer"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 3: SUBSCRIPTION APPROVALS & MANAGEMENT */}
      {activeTab === 'subscriptions' && (
        <div className="space-y-6">
          {/* Summary Stat Metric Cards */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 shadow-lg flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-purple-500/10 border border-purple-500/20 text-purple-400 flex items-center justify-center shrink-0">
                <Award className="w-5 h-5" />
              </div>
              <div>
                <span className="text-[11px] uppercase font-bold text-slate-400 tracking-wider block">{isBn ? "মোট আবেদন" : "Total Requests"}</span>
                <span className="font-extrabold text-lg text-white">{subscriptionRequests.length}</span>
              </div>
            </div>

            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 shadow-lg flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-amber-500/10 border border-amber-500/20 text-amber-400 flex items-center justify-center shrink-0">
                <Clock className="w-5 h-5" />
              </div>
              <div>
                <span className="text-[11px] uppercase font-bold text-slate-400 tracking-wider block">{isBn ? "পর্যালোচনার অপেক্ষায়" : "Pending Review"}</span>
                <span className="font-extrabold text-lg text-amber-400">{pendingRequests.length}</span>
              </div>
            </div>

            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 shadow-lg flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 flex items-center justify-center shrink-0">
                <CheckCircle2 className="w-5 h-5" />
              </div>
              <div>
                <span className="text-[11px] uppercase font-bold text-slate-400 tracking-wider block">{isBn ? "অ্যাক্টিভ / অ্যাপ্রুভড" : "Active / Approved"}</span>
                <span className="font-extrabold text-lg text-emerald-400">{approvedRequests.length}</span>
              </div>
            </div>

            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 shadow-lg flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-400 flex items-center justify-center shrink-0">
                <XCircle className="w-5 h-5" />
              </div>
              <div>
                <span className="text-[11px] uppercase font-bold text-slate-400 tracking-wider block">{isBn ? "বাতিল / প্রত্যাহার" : "Cancelled / Revoked"}</span>
                <span className="font-extrabold text-lg text-rose-400">{cancelledRequests.length}</span>
              </div>
            </div>
          </div>

          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-6 shadow-lg">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-800 pb-4">
              <div>
                <h3 className="font-extrabold text-base text-white flex items-center gap-2">
                  <Award className="w-5 h-5 text-amber-400" />
                  <span>{isBn ? "ব্যবসায়ী সাবস্ক্রিপশন ম্যানেজমেন্ট ও ইতিহাস" : "Merchant Subscription Management & History"}</span>
                </h3>
                <p className="text-xs text-slate-400">{isBn ? "সম্পূর্ণ অডিট ইতিহাসসহ ব্যবসায়ীর সাবস্ক্রিপশন প্ল্যান পর্যালোচনা, অ্যাপ্রুভাল, বাতিল বা প্রত্যাহার করুন" : "Review, approve, cancel, or revoke merchant subscription plans with complete audit history"}</p>
              </div>

              {/* Status Filter Pills */}
              <div className="flex items-center gap-1.5 p-1 bg-slate-950 border border-slate-800 rounded-xl overflow-x-auto text-xs">
                <button
                  onClick={() => setSubFilterTab('all')}
                  className={`px-3 py-1.5 rounded-lg font-bold transition-all cursor-pointer whitespace-nowrap ${
                    subFilterTab === 'all' ? 'bg-purple-600 text-white shadow' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {isBn ? 'সব' : 'All'} ({subscriptionRequests.length})
                </button>
                <button
                  onClick={() => setSubFilterTab('pending')}
                  className={`px-3 py-1.5 rounded-lg font-bold transition-all cursor-pointer whitespace-nowrap ${
                    subFilterTab === 'pending' ? 'bg-amber-600 text-white shadow' : 'text-slate-400 hover:text-amber-400'
                  }`}
                >
                  {isBn ? 'অপেক্ষমাণ' : 'Pending'} ({pendingRequests.length})
                </button>
                <button
                  onClick={() => setSubFilterTab('approved')}
                  className={`px-3 py-1.5 rounded-lg font-bold transition-all cursor-pointer whitespace-nowrap ${
                    subFilterTab === 'approved' ? 'bg-emerald-600 text-white shadow' : 'text-slate-400 hover:text-emerald-400'
                  }`}
                >
                  {isBn ? 'অ্যাক্টিভ' : 'Active'} ({approvedRequests.length})
                </button>
                <button
                  onClick={() => setSubFilterTab('cancelled')}
                  className={`px-3 py-1.5 rounded-lg font-bold transition-all cursor-pointer whitespace-nowrap ${
                    subFilterTab === 'cancelled' ? 'bg-rose-600 text-white shadow' : 'text-slate-400 hover:text-rose-400'
                  }`}
                >
                  {isBn ? 'বাতিল' : 'Cancelled'} ({cancelledRequests.length})
                </button>
                <button
                  onClick={() => setSubFilterTab('rejected')}
                  className={`px-3 py-1.5 rounded-lg font-bold transition-all cursor-pointer whitespace-nowrap ${
                    subFilterTab === 'rejected' ? 'bg-slate-700 text-slate-200 shadow' : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {isBn ? 'প্রত্যাখ্যাত' : 'Rejected'} ({rejectedRequests.length})
                </button>
              </div>
            </div>

            {filteredSubscriptionRequests.length === 0 ? (
              <div className="p-8 text-center bg-slate-950/60 rounded-xl border border-slate-800 text-slate-400 space-y-2">
                <CheckCircle2 className="w-8 h-8 text-emerald-400 mx-auto" />
                <p className="font-bold text-sm text-slate-200">{isBn ? "কোনো সাবস্ক্রিপশন রেকর্ড পাওয়া যায়নি" : "No subscription records found"}</p>
                <p className="text-xs text-slate-500">{isBn ? `বাছাই করা অবস্থার ছাঁকনির (${statusLabel(subFilterTab === 'all' ? 'active' : subFilterTab)}) সঙ্গে মেলে এমন কোনো রেকর্ড নেই।` : `There are no records matching the selected status filter (${subFilterTab}).`}</p>
              </div>
            ) : (
              <div className="divide-y divide-slate-800 border border-slate-800 rounded-xl overflow-hidden">
                {filteredSubscriptionRequests.map((req) => {
                  const reqPeriod = getRequestPeriod(req);
                  const reqExpired = isRequestExpired(req);
                  return (
                  <div key={req.id} className="p-5 bg-slate-950/50 hover:bg-slate-800/40 transition-colors space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <h4 className="font-extrabold text-sm text-white">{req.brandName || (isBn ? 'নেই' : 'N/A')}</h4>
                          <span className="px-2 py-0.5 rounded bg-purple-500/20 text-purple-300 font-bold text-[11px] border border-purple-500/30">
                            {isBn ? `${planLabel(req.requestedPlan)} প্ল্যান` : `${req.requestedPlan} Plan`}
                          </span>
                          {req.status === 'pending' && (
                            <span className="px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/30 font-bold text-[11px]">
                              ● {isBn ? 'পর্যালোচনার অপেক্ষায়' : 'Pending Review'}
                            </span>
                          )}
                          {req.status === 'approved' && (
                            <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 font-bold text-[11px]">
                              ● {isBn ? 'অ্যাক্টিভ / অ্যাপ্রুভড' : 'Active / Approved'}
                            </span>
                          )}
                          {req.status === 'approved' && reqExpired && (
                            <span className="px-2 py-0.5 rounded-full bg-amber-900/40 text-amber-300 border border-amber-700/50 font-bold text-[11px]">
                              ⏱ {isBn ? 'মেয়াদ শেষ' : 'Expired'}
                            </span>
                          )}
                          {req.status === 'cancelled' && (
                            <span className="px-2 py-0.5 rounded-full bg-rose-500/20 text-rose-300 border border-rose-500/30 font-bold text-[11px]">
                              ✕ {isBn ? 'বাতিল / প্রত্যাহার' : 'Cancelled / Revoked'}
                            </span>
                          )}
                          {req.status === 'rejected' && (
                            <span className="px-2 py-0.5 rounded-full bg-slate-800 text-slate-300 border border-slate-700 font-bold text-[11px]">
                              ✕ {isBn ? 'প্রত্যাখ্যাত' : 'Rejected'}
                            </span>
                          )}
                          {req.status === 'expired' && (
                            <span className="px-2 py-0.5 rounded-full bg-amber-900/40 text-amber-300 border border-amber-700/50 font-bold text-[11px]">
                              ⏱ {isBn ? 'মেয়াদ শেষ' : 'Expired'}
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-slate-400 mt-1">
                          {isBn ? 'আবেদনকারী:' : 'Applicant:'} <strong className="text-slate-200">{req.userName || (isBn ? 'ব্যবসায়ী' : 'Merchant')}</strong> ({req.userEmail}) • {isBn ? 'ইউজার আইডি:' : 'UID:'} <span className="font-mono text-slate-400">{req.userId || (isBn ? 'নেই' : 'N/A')}</span>
                        </p>
                      </div>

                      {/* Action Buttons */}
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <button
                          onClick={() => setSelectedDetailRequest(req)}
                          className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold rounded-xl transition-all cursor-pointer flex items-center gap-1.5"
                          title={isBn ? "ডিটেইলস ও অডিট লগ দেখুন" : "View Details and Audit Log"} aria-label={isBn ? "ডিটেইলস ও অডিট লগ দেখুন" : "View Details and Audit Log"}
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>{isBn ? "ডিটেইলস" : "Details"}</span>
                        </button>

                        {req.status === 'pending' && (
                          <>
                            <button
                              onClick={() => handleInitiateApprove(req)}
                              className="px-4 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white font-bold rounded-xl shadow-lg transition-all cursor-pointer flex items-center gap-1.5"
                            >
                              <Check className="w-4 h-4" />
                              <span>{isBn ? "আপগ্রেড অ্যাপ্রুভাল করুন" : "Approve Upgrade"}</span>
                            </button>

                            <button
                              onClick={() => setRejectModalReqId(req.id)}
                              className="px-3.5 py-1.5 bg-rose-600/20 hover:bg-rose-600/30 text-rose-300 border border-rose-500/30 font-bold rounded-xl transition-all cursor-pointer flex items-center gap-1.5"
                            >
                              <X className="w-4 h-4" />
                              <span>{isBn ? "প্রত্যাখ্যান করুন" : "Reject"}</span>
                            </button>
                          </>
                        )}

                        {req.status === 'approved' && (
                          <button
                            onClick={() => setCancelConfirmModal({ req })}
                            className="px-3.5 py-1.5 bg-rose-500/20 hover:bg-rose-500/30 text-rose-300 border border-rose-500/30 font-bold rounded-xl transition-all cursor-pointer flex items-center gap-1.5"
                          >
                            <XCircle className="w-4 h-4" />
                            <span>{isBn ? "সাবস্ক্রিপশন বাতিল / প্রত্যাহার করুন" : "Cancel / Revoke Subscription"}</span>
                          </button>
                        )}

                        {(req.status === 'cancelled' || req.status === 'rejected') && (
                          <button
                            onClick={() => handleInitiateApprove(req)}
                            className="px-3.5 py-1.5 bg-indigo-600/20 hover:bg-indigo-600/30 text-indigo-300 border border-indigo-500/30 font-bold rounded-xl transition-all cursor-pointer flex items-center gap-1.5"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            <span>{isBn ? "প্ল্যান আবার চালু করুন" : "Reactivate Plan"}</span>
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-7 gap-2 bg-slate-900/80 p-3 rounded-xl border border-slate-800 text-xs">
                      <div>
                        <span className="text-slate-500 block text-[11px]">{isBn ? "প্ল্যান ও মেয়াদ" : "Plan & Cycle"}</span>
                        <span className="font-bold text-amber-400">{planLabel(req.requestedPlan)} ({cycleLabel(req.billingCycle)})</span>
                      </div>
                      <div>
                        <span className="text-slate-500 block text-[11px]">{isBn ? "পেমেন্ট অঞ্চল" : "Payment Region"}</span>
                        <span className="font-bold text-slate-200 capitalize">
                          {req.paymentRegion === 'international' ? (isBn ? 'আন্তর্জাতিক' : 'International') : (isBn ? 'বাংলাদেশ' : 'Bangladesh')}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-500 block text-[11px]">{isBn ? "পেমেন্ট মাধ্যম" : "Payment Provider"}</span>
                        <span className="font-bold text-slate-200">{providerLabel(req.paymentProvider || req.paymentMethod)}</span>
                      </div>
                      <div>
                        <span className="text-slate-500 block text-[11px]">{isBn ? "লেনদেন আইডি ও অ্যামাউন্ট" : "Trx ID & Amount"}</span>
                        <span className="font-mono text-purple-300 font-bold">
                          {req.transactionId || (isBn ? 'হাতে' : 'Manual')} • {req.currency === 'USD' || req.currency === '$' ? '$' : '৳'}{req.amount} ({currencyLabel(req.currency || (req.paymentRegion === 'bangladesh' ? 'BDT' : 'USD'))})
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-500 block text-[11px]">
                          {req.status === 'approved' ? (isBn ? 'অ্যাপ্রুভালের তারিখ' : 'Approved Date') : req.status === 'cancelled' ? (isBn ? 'বাতিলের তারিখ' : 'Cancelled Date') : (isBn ? 'জমার তারিখ' : 'Submitted Date')}
                        </span>
                        <span className="font-bold text-slate-300">
                          {req.status === 'approved' && req.reviewedDate
                            ? formatDate(req.reviewedDate)
                            : req.status === 'cancelled' && req.cancelledAt
                            ? formatDate(req.cancelledAt)
                            : formatDate(req.requestDate)}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-500 block text-[11px]">{isBn ? "শুরুর তারিখ" : "Start Date"}</span>
                        <span className="font-bold text-slate-300">
                          {reqPeriod.startDate ? formatDate(reqPeriod.startDate) : '—'}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-500 block text-[11px]">{isBn ? "মেয়াদ শেষের তারিখ" : "Expiry Date"}</span>
                        <span className={`font-bold ${reqExpired ? 'text-rose-400' : 'text-slate-300'}`}>
                          {reqPeriod.expiryDate ? formatDate(reqPeriod.expiryDate) : '—'}
                          {reqExpired ? (isBn ? ' (মেয়াদ শেষ)' : ' (Expired)') : ''}
                        </span>
                      </div>
                    </div>
                  </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 4: BROADCAST ANNOUNCEMENT */}
      {activeTab === 'notifications' && (
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4">
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <h3 className="font-extrabold text-white flex items-center gap-2">
              <Bell className="w-5 h-5 text-purple-400" />
              {isBn ? 'ওনার নোটিফিকেশন' : 'Owner Notifications'}
              {unreadOwnerAlerts > 0 && (
                <span className="px-2 py-0.5 text-[11px] rounded-full bg-rose-500 text-white font-black">{unreadOwnerAlerts}</span>
              )}
            </h3>
            {unreadOwnerAlerts > 0 && (
              <button onClick={markAllNotificationsRead} className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 rounded-xl font-bold text-xs cursor-pointer">
                {isBn ? 'সব পঠিত করুন' : 'Mark all read'}
              </button>
            )}
          </div>
          <p className="text-xs text-slate-400">
            {isBn
              ? 'নতুন অ্যাকাউন্ট/স্টোর খুললে এবং সাবস্ক্রিপশন বা পেমেন্ট রিকোয়েস্ট এলে এখানে ও বেল আইকনে নোটিফিকেশন আসবে। ফোনে নোটিফিকেশন চালু থাকলে ফোনেও জানানো হবে।'
              : 'New accounts/stores and subscription or payment requests appear here and in the bell. With phone notifications on, they also buzz your phone.'}
          </p>
          {ownerAlerts.length === 0 ? (
            <p className="text-sm text-slate-400 py-8 text-center">{isBn ? 'এখনো কোনো নোটিফিকেশন নেই।' : 'No notifications yet.'}</p>
          ) : (
            <div className="divide-y divide-slate-800">
              {ownerAlerts.map((n) => {
                const content = getNotificationContent(n, language, (amt) => formatCurrency(amt));
                const section = ownerSectionForNotification(n);
                return (
                  <button
                    key={n.id}
                    onClick={() => {
                      markNotificationRead(n.id);
                      if (section && section !== 'notifications') setActiveTab(section);
                    }}
                    className={`w-full text-left py-3.5 px-2 flex items-start gap-3 cursor-pointer hover:bg-slate-800/50 rounded-xl ${!n.read ? 'bg-purple-500/5' : 'opacity-80'}`}
                  >
                    <span className={`mt-1.5 w-2 h-2 rounded-full shrink-0 ${!n.read ? 'bg-rose-500' : 'bg-slate-600'}`} />
                    <span className="flex-1 min-w-0">
                      <span className="block text-sm font-bold text-white">{content.title}</span>
                      <span className="block text-xs text-slate-300 mt-0.5 leading-relaxed">{content.message}</span>
                      <span className="block text-[11px] text-slate-500 mt-1">{n.date}</span>
                    </span>
                    <ChevronRight className="w-4 h-4 text-slate-500 shrink-0 mt-1" />
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {activeTab === 'announcements' && (
        <div className="max-w-3xl space-y-6">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-4 shadow-lg">
            <div className="flex items-center gap-3">
              <div className="p-3 bg-purple-500/10 border border-purple-500/20 rounded-2xl text-purple-400">
                <Bell className="w-6 h-6" />
              </div>
              <div>
                <h3 className="font-extrabold text-base text-white">{isBn ? "ঘোষণা সম্প্রচার" : "Broadcast Announcement"}</h3>
                <p className="text-xs text-slate-400">{isBn ? `সব ${totalUsers} জন নিবন্ধিত ইউজারর কাছে অ্যাপের ভিতরে নোটিফিকেশন পাঠান। পরের বার অ্যাপ খুললে এটি তাদের নোটিফিকেশন লিস্টয় দেখা যাবে — এটি ইমেইল নয়।` : `Send an in-app notification to all ${totalUsers} registered users. It appears in their notification list when they next load the app — it is not an email.`}</p>
              </div>
            </div>

            {announcementSuccess && (
              <div className="p-3 bg-emerald-500/10 border border-emerald-500/30 rounded-xl text-emerald-400 text-xs font-bold flex items-center gap-2" role="status">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{announcementSuccess}</span>
              </div>
            )}
            {announcementError && (
              <div className="p-3 bg-rose-500/10 border border-rose-500/30 rounded-xl text-rose-400 text-xs font-bold flex items-center gap-2" role="alert">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{announcementError}</span>
              </div>
            )}

            <form onSubmit={handleBroadcast} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-300 mb-1">{isBn ? "ঘোষণার শিরোনাম" : "Announcement Title"}</label>
                <input
                  type="text"
                  required
                  value={announcementTitle}
                  onChange={(e) => setAnnouncementTitle(e.target.value)}
                  placeholder={isBn ? "যেমন: রবিবার রাত ২টায় নির্ধারিত ব্যবস্থা মেইনটেন্যান্স" : "e.g. Scheduled System Maintenance on Sunday 2:00 AM"}
                  className="w-full py-2.5 px-3.5 bg-slate-950 border border-slate-800 rounded-xl text-xs text-white placeholder-slate-500 focus:outline-none focus:border-purple-500"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-300 mb-1">{isBn ? "বার্তার বিষয়বস্তু" : "Message Content"}</label>
                <textarea
                  rows={4}
                  required
                  value={announcementMsg}
                  onChange={(e) => setAnnouncementMsg(e.target.value)}
                  placeholder={isBn ? "আপডেট বা ঘোষণার সম্পূর্ণ ডিটেইলস দিন..." : "Provide full description of update or announcement..."}
                  className="w-full py-2.5 px-3.5 bg-slate-950 border border-slate-800 rounded-xl text-xs text-white placeholder-slate-500 focus:outline-none focus:border-purple-500"
                />
              </div>

              <button
                type="submit"
                disabled={isBroadcasting || !announcementTitle.trim() || !announcementMsg.trim()}
                className="px-6 py-2.5 bg-purple-600 hover:bg-purple-500 disabled:opacity-50 text-white font-bold text-xs rounded-xl shadow-lg transition-all cursor-pointer flex items-center gap-2"
              >
                <Megaphone className="w-4 h-4" />
                <span>{isBroadcasting ? (isBn ? 'পাঠানো হচ্ছে…' : 'Sending…') : (isBn ? `${totalUsers} জন ইউজারর কাছে সম্প্রচার করুন` : `Broadcast to ${totalUsers} Users`)}</span>
              </button>
            </form>
          </div>
        </div>
      )}

      {/* TAB 5: PLATFORM BRANDING & PAYMENT SETTINGS */}
      {activeTab === 'settings' && (
        <div className="max-w-3xl space-y-6">
          {/* Sub-tab Navigation */}
          <div className="flex items-center gap-2 p-1.5 bg-slate-900 border border-slate-800 rounded-2xl shadow-sm">
            <button
              type="button"
              onClick={() => setSettingsSubTab('payment')}
              className={`flex-1 py-2.5 px-4 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-2 cursor-pointer ${
                settingsSubTab === 'payment'
                  ? 'bg-purple-600 text-white shadow-md shadow-purple-600/20'
                  : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60'
              }`}
            >
              <CreditCard className="w-4 h-4" />
              <span>{isBn ? "পেমেন্ট সেটিং" : "Payment Settings"}</span>
            </button>
            <button
              type="button"
              onClick={() => setSettingsSubTab('branding')}
              className={`flex-1 py-2.5 px-4 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-2 cursor-pointer ${
                settingsSubTab === 'branding'
                  ? 'bg-purple-600 text-white shadow-md shadow-purple-600/20'
                  : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60'
              }`}
            >
              <SettingsIcon className="w-4 h-4" />
              <span>{isBn ? "প্ল্যাটফর্ম ব্র্যান্ডিং" : "Platform Branding"}</span>
            </button>
          </div>

          {settingsSubTab === 'payment' ? (
            <LocalPaymentManagement />
          ) : (
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-4 shadow-lg">
              <div className="flex items-center gap-3">
                <div className="p-3 bg-purple-500/10 border border-purple-500/20 rounded-2xl text-purple-400">
                  <SettingsIcon className="w-6 h-6" />
                </div>
                <div>
                  <h3 className="font-extrabold text-base text-white">{isBn ? "প্ল্যাটফর্ম ব্যবস্থার ব্র্যান্ডিং" : "Platform System Branding"}</h3>
                  <p className="text-xs text-slate-400">{isBn ? "বৈশ্বিক সাইট ব্র্যান্ডিং, পুরো প্ল্যাটফর্মের জন্য সংরক্ষিত (শুধু এই স্টোরের জন্য নয়)" : "Global site branding, saved to platform_settings for the whole platform (not just this store)"}</p>
                </div>
              </div>

              {settingsSaved && (
                <div className="p-3 bg-emerald-500/10 border border-emerald-500/30 rounded-xl text-emerald-400 text-xs font-bold flex items-center gap-2" role="status">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>{isBn ? "ব্র্যান্ডিং প্ল্যাটফর্ম সেটিংয়ে সংরক্ষিত হয়েছে।" : "Branding saved to platform settings."}</span>
                </div>
              )}
              {brandingError && (
                <div className="p-3 bg-rose-500/10 border border-rose-500/30 rounded-xl text-rose-400 text-xs font-bold flex items-center gap-2" role="alert">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{brandingError}</span>
                </div>
              )}

              <form onSubmit={handleSaveSettings} className="space-y-4">
                <div>
                  <label className="block text-xs font-bold text-slate-300 mb-1">{isBn ? "মূল সাইট ব্র্যান্ডের নাম" : "Primary Site Brand Name"}</label>
                  <input
                    type="text"
                    required
                    value={siteBrandName}
                    onChange={(e) => setSiteBrandName(e.target.value)}
                    className="w-full py-2.5 px-3.5 bg-slate-950 border border-slate-800 rounded-xl text-xs text-white focus:outline-none focus:border-purple-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-300 mb-1">{isBn ? "উপ-ব্র্যান্ডের স্লোগান" : "Sub-Brand Tagline"}</label>
                  <input
                    type="text"
                    value={siteSubBrand}
                    onChange={(e) => setSiteSubBrand(e.target.value)}
                    className="w-full py-2.5 px-3.5 bg-slate-950 border border-slate-800 rounded-xl text-xs text-white focus:outline-none focus:border-purple-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-300 mb-1">{isBn ? "প্ল্যাটফর্ম লোগোর ছবির ঠিকানা" : "Platform Logo Image URL"}</label>
                  <input
                    type="text"
                    value={siteLogoUrl}
                    onChange={(e) => setSiteLogoUrl(e.target.value)}
                    placeholder="https://example.com/logo.png"
                    className="w-full py-2.5 px-3.5 bg-slate-950 border border-slate-800 rounded-xl text-xs text-white focus:outline-none focus:border-purple-500"
                  />
                </div>

                <button
                  type="submit"
                  disabled={isSavingBranding}
                  className="px-6 py-2.5 bg-purple-600 hover:bg-purple-500 disabled:opacity-50 text-white font-bold text-xs rounded-xl shadow-lg transition-all cursor-pointer"
                >
                  {isSavingBranding ? (isBn ? 'সেভ হচ্ছে…' : 'Saving…') : (isBn ? 'ব্র্যান্ডিং সেটিং সেভ করুন' : 'Save Branding Settings')}
                </button>
              </form>
            </div>
          )}
        </div>
      )}

      {/* TAB 4: ACCOUNT FEATURE CONTROL */}
      {activeTab === 'features' && (
        <AccountFeatureControl
          selectedUserFromParent={
            selectedFeatureUserId ? allUsers.find((u) => u.id === selectedFeatureUserId) || null : null
          }
          onSelectUserFromParent={(u) => setSelectedFeatureUserId(u ? u.id : null)}
        />
      )}

      {/* MODAL 1: VIEW FULL USER DETAILS */}
      {detailUser && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="max-w-2xl w-full bg-slate-900 border border-slate-800 rounded-2xl shadow-2xl p-6 space-y-5 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-800 pb-4">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-xl bg-purple-950 border border-purple-800/60 text-purple-300 font-black text-lg flex items-center justify-center">
                  {detailUser.avatarUrl ? (
                    <img src={detailUser.avatarUrl} alt={detailUser.ownerName} className="w-full h-full object-cover rounded-xl" />
                  ) : (
                    detailUser.ownerName ? detailUser.ownerName.charAt(0).toUpperCase() : isBn ? 'ব' : 'U'
                  )}
                </div>
                <div>
                  <h3 className="font-extrabold text-lg text-white">{detailUser.ownerName}</h3>
                  <p className="text-xs text-purple-300 font-medium">{detailUser.email}</p>
                </div>
              </div>
              <button
                onClick={() => setDetailUser(null)}
                className="p-2 text-slate-400 hover:text-white rounded-xl bg-slate-800 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <div className="bg-slate-950 p-4 rounded-xl border border-slate-800 space-y-2">
                <h4 className="font-extrabold text-purple-400 uppercase text-[11px]">{isBn ? "ব্যবসায়ীর প্রোফাইল" : "Merchant Profile"}</h4>
                <div className="space-y-1 text-slate-300">
                  <p><strong>{isBn ? "স্টোরের নাম:" : "Store Name:"}</strong> {detailUser.brandName}</p>
                  <p><strong>{isBn ? "ব্যবসার টাইপ:" : "Business Type:"}</strong> {businessTypeLabel(detailUser.businessType)}</p>
                  <p><strong>{isBn ? "মোবাইল:" : "Mobile:"}</strong> {detailUser.mobile || (isBn ? 'নেই' : 'N/A')}</p>
                  <p><strong>{isBn ? "দেশ:" : "Country:"}</strong> {isBn && (!detailUser.country || detailUser.country === 'Bangladesh') ? 'বাংলাদেশ' : detailUser.country || 'Bangladesh'}</p>
                  <p><strong>{isBn ? "ঠিকানা:" : "Address:"}</strong> {detailUser.storeAddress || (isBn ? 'নেই' : 'N/A')}</p>
                </div>
              </div>

              <div className="bg-slate-950 p-4 rounded-xl border border-slate-800 space-y-2">
                <h4 className="font-extrabold text-amber-400 uppercase text-[11px]">{isBn ? 'অ্যাকাউন্ট ও নিরাপত্তা' : 'Account & Security'}</h4>
                <div className="space-y-1 text-slate-300">
                  <p><strong>{isBn ? "ইউজার আইডি:" : "User ID:"}</strong> <span className="font-mono text-[11px] text-purple-300">{detailUser.id}</span></p>
                  <p><strong>{isBn ? "রোল:" : "Role:"}</strong> {roleLabel(detailUser.role)}</p>
                  <p><strong>{isBn ? "প্ল্যান:" : "Plan:"}</strong> {planLabel(detailUser.subscriptionPlan)}</p>
                  <p><strong>{isBn ? "অবস্থা:" : "Status:"}</strong> <span className="uppercase font-bold">{statusLabel(detailUser.status)}</span></p>
                  <p><strong>{isBn ? "নিবন্ধনের তারিখ:" : "Registered Date:"}</strong> {detailUser.createdAt}</p>
                  {detailUser.lastLogin && <p><strong>{isBn ? "শেষ লগইন:" : "Last Login:"}</strong> {detailUser.lastLogin}</p>}
                </div>
              </div>
            </div>

            {detailUser.notes && (
              <div className="bg-slate-950 p-4 rounded-xl border border-slate-800 text-xs">
                <h4 className="font-extrabold text-slate-400 uppercase text-[11px] mb-1">{isBn ? "প্রশাসনিক নোট" : "Administrative Notes"}</h4>
                <p className="text-slate-300">{detailUser.notes}</p>
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-800">
              <button
                onClick={() => {
                  const u = detailUser;
                  setDetailUser(null);
                  setSelectedFeatureUserId(u.id);
                  setActiveTab('features');
                }}
                className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-xs rounded-xl cursor-pointer flex items-center gap-1.5"
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                <span>{isBn ? "সুবিধা ম্যানেজমেন্ট" : "Manage Features"}</span>
              </button>
              <button
                onClick={() => {
                  const u = detailUser;
                  setDetailUser(null);
                  handleOpenEditModal(u);
                }}
                className="px-4 py-2 bg-purple-600 hover:bg-purple-500 text-white font-bold text-xs rounded-xl cursor-pointer"
              >
                {isBn ? 'ইউজারর তথ্য এডিট' : 'Edit User Data'}
              </button>
              <button
                onClick={() => setDetailUser(null)}
                className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold text-xs rounded-xl cursor-pointer"
              >
                {isBn ? "বন্ধ করুন" : "Close"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 2: EDIT USER DATA */}
      {editUserModal && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="max-w-xl w-full bg-slate-900 border border-slate-800 rounded-2xl shadow-2xl p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h3 className="font-extrabold text-base text-white flex items-center gap-2">
                <Edit3 className="w-5 h-5 text-purple-400" />
                <span>{isBn ? "ইউজারর প্রোফাইলের ডিটেইলস এডিট" : "Edit User Profile Details"}</span>
              </h3>
              <button
                onClick={() => setEditUserModal(null)}
                className="p-1.5 text-slate-400 hover:text-white rounded-lg bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveEditUser} className="space-y-3 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-300 mb-1">{isBn ? "মালিকের পুরো নাম" : "Full Owner Name"}</label>
                  <input
                    type="text"
                    required
                    value={editForm.ownerName}
                    onChange={(e) => setEditForm({ ...editForm, ownerName: e.target.value })}
                    className="w-full py-2 px-3 bg-slate-950 border border-slate-800 rounded-xl text-white focus:outline-none focus:border-purple-500"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-300 mb-1">{isBn ? "স্টোর / ব্র্যান্ডের নাম" : "Store / Brand Name"}</label>
                  <input
                    type="text"
                    required
                    value={editForm.brandName}
                    onChange={(e) => setEditForm({ ...editForm, brandName: e.target.value })}
                    className="w-full py-2 px-3 bg-slate-950 border border-slate-800 rounded-xl text-white focus:outline-none focus:border-purple-500"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-300 mb-1">{isBn ? "ইমেইল ঠিকানা" : "Email Address"}</label>
                  <input
                    type="email"
                    required
                    value={editForm.email}
                    onChange={(e) => setEditForm({ ...editForm, email: e.target.value })}
                    className="w-full py-2 px-3 bg-slate-950 border border-slate-800 rounded-xl text-white focus:outline-none focus:border-purple-500"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-300 mb-1">{isBn ? "মোবাইল / ফোন" : "Mobile / Phone"}</label>
                  <input
                    type="text"
                    value={editForm.mobile}
                    onChange={(e) => setEditForm({ ...editForm, mobile: e.target.value })}
                    className="w-full py-2 px-3 bg-slate-950 border border-slate-800 rounded-xl text-white focus:outline-none focus:border-purple-500"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-300 mb-1">{isBn ? "ইউজারর রোল" : "User Role"}</label>
                  <select
                    value={editForm.role}
                    onChange={(e) => setEditForm({ ...editForm, role: e.target.value as UserRole })}
                    className="w-full py-2 px-3 bg-slate-950 border border-slate-800 rounded-xl text-white focus:outline-none focus:border-purple-500"
                  >
                    <option value="Manager">{isBn ? "ব্যবস্থাপক" : "Manager"}</option>
                    <option value="Staff">{isBn ? "স্টাফ" : "Staff"}</option>
                    <option value="Accountant">{isBn ? "অ্যাকাউন্ট্যান্ট" : "Accountant"}</option>
                    <option value="Owner">{isBn ? "প্ল্যাটফর্ম মালিক" : "Platform Owner"}</option>
                  </select>
                </div>

                <div>
                  <label className="block font-bold text-slate-300 mb-1">{isBn ? "Subscription Plan" : "Subscription Plan"}</label>
                  <select
                    value={editForm.subscriptionPlan}
                    onChange={(e) => setEditForm({ ...editForm, subscriptionPlan: e.target.value as SubscriptionPlan })}
                    className="w-full py-2 px-3 bg-slate-950 border border-slate-800 rounded-xl text-white focus:outline-none focus:border-purple-500"
                  >
                    <option value="Free">{isBn ? "ফ্রি" : "Free"}</option>
                    <option value="Starter">{isBn ? "ফ্রি (পুরনো: স্টার্টার)" : "Free (legacy: Starter)"}</option>
                    <option value="Pro">{isBn ? "প্রো" : "Pro"}</option>
                    <option value="Premium">{isBn ? "প্রিমিয়াম" : "Premium"}</option>
                    <option value="Business">{isBn ? "প্রিমিয়াম (পুরনো: ব্যবসা)" : "Premium (legacy: Business)"}</option>
                    <option value="Lifetime">{isBn ? "প্রিমিয়াম (পুরনো: আজীবন)" : "Premium (legacy: Lifetime)"}</option>
                  </select>
                </div>

                <div>
                  <label className="block font-bold text-slate-300 mb-1">{isBn ? "অ্যাকাউন্টের অবস্থা" : "Account Status"}</label>
                  <select
                    value={editForm.status}
                    onChange={(e) => setEditForm({ ...editForm, status: e.target.value as any })}
                    className="w-full py-2 px-3 bg-slate-950 border border-slate-800 rounded-xl text-white focus:outline-none focus:border-purple-500"
                  >
                    <option value="active">{isBn ? "অ্যাক্টিভ" : "Active"}</option>
                    <option value="suspended">{isBn ? "স্থগিত" : "Suspended"}</option>
                    <option value="blocked">{isBn ? "অবরুদ্ধ" : "Blocked"}</option>
                    <option value="deleted">{isBn ? "মুছে ফেলা" : "Deleted"}</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-300 mb-1">{isBn ? "প্রশাসকের নোট" : "Admin Notes"}</label>
                <textarea
                  rows={2}
                  value={editForm.notes}
                  onChange={(e) => setEditForm({ ...editForm, notes: e.target.value })}
                  placeholder={isBn ? "এই ইউজার অ্যাকাউন্ট সম্পর্কে ঐচ্ছিক নোট..." : "Optional notes regarding this user account..."}
                  className="w-full py-2 px-3 bg-slate-950 border border-slate-800 rounded-xl text-white focus:outline-none focus:border-purple-500"
                />
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setEditUserModal(null)}
                  className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold rounded-xl cursor-pointer"
                >
                  {isBn ? "বাতিল" : "Cancel"}
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-purple-600 hover:bg-purple-500 text-white font-bold rounded-xl shadow-lg cursor-pointer"
                >
                  {isBn ? "পরিবর্তন সেভ করুন" : "Save Changes"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 3: RESET PASSWORD */}
      {resetModalUser && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="max-w-md w-full bg-slate-900 border border-slate-800 rounded-2xl shadow-2xl p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h3 className="font-extrabold text-base text-white flex items-center gap-2">
                <Key className="w-5 h-5 text-indigo-400" />
                <span>{isBn ? "পাসওয়ার্ড রিসেট লিংক পাঠান" : "Send Password Reset Link"}</span>
              </h3>
              <button
                onClick={() => setResetModalUser(null)}
                className="p-1.5 text-slate-400 hover:text-white rounded-lg bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-slate-300">
              {isBn ? 'পাসওয়ার্ড রিসেট করা হচ্ছে:' : 'Resetting password for:'} <strong className="text-white">{resetModalUser.ownerName}</strong> ({resetModalUser.email})
            </p>

            {resetSuccessMsg && (
              <div className="p-3 bg-emerald-500/10 border border-emerald-500/30 rounded-xl text-emerald-400 text-xs font-bold flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4" />
                <span>{resetSuccessMsg}</span>
              </div>
            )}

            <form onSubmit={handleDirectPasswordReset} className="space-y-4">
              <div className="p-3.5 bg-indigo-500/10 border border-indigo-500/20 rounded-xl text-xs text-indigo-200 leading-relaxed">
                {isBn ? (
                  <><strong className="text-white">{resetModalUser.email}</strong>-এ পাসওয়ার্ড রিসেট লিংক ইমেইল করা হবে। ইউজার লিংক খুলে নিজের নতুন পাসওয়ার্ড বেছে নেবেন — মালিক সরাসরি তাদের পাসওয়ার্ড সাজাতে পারেন না।</>
                ) : (
                  <>A password-reset link will be emailed to <strong className="text-white">{resetModalUser.email}</strong>. The user opens the link and chooses their own new password — the owner cannot set a password for them directly.</>
                )}
              </div>

              <div className="flex flex-col gap-2">
                <button
                  type="submit"
                  className="w-full py-2.5 bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-xs rounded-xl shadow-lg cursor-pointer"
                >
                  {isBn ? 'রিসেট লিংক পাঠান' : 'Send Reset Link'}
                </button>

                <button
                  type="button"
                  onClick={handleSendEmailResetLink}
                  className="w-full py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 font-bold text-xs rounded-xl cursor-pointer"
                >
                  {isBn ? 'পাসওয়ার্ড রিসেট ইমেইল পাঠান' : 'Send Password Reset Email'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 4: CONFIRM ACTION MODAL */}
      {confirmActionModal && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="max-w-md w-full bg-slate-900 border border-slate-800 rounded-2xl shadow-2xl p-6 space-y-4 text-center">
            <div
              className={`w-14 h-14 rounded-2xl mx-auto flex items-center justify-center border ${
                confirmActionModal.action === 'suspend' || confirmActionModal.action === 'block' || confirmActionModal.action === 'delete'
                  ? 'bg-rose-500/10 border-rose-500/20 text-rose-400'
                  : 'bg-emerald-500/10 border-emerald-500/20 text-emerald-400'
              }`}
            >
              <AlertCircle className="w-7 h-7" />
            </div>

            <div className="space-y-1">
              <h3 className="font-extrabold text-lg text-white capitalize">
                {isBn
                  ? `অ্যাকাউন্ট ${{ suspend: 'স্থগিত', activate: 'চালু', block: 'অবরুদ্ধ', unblock: 'অবরোধ তোলা', delete: 'মুছে ফেলা' }[confirmActionModal.action]} কনফার্ম করুন`
                  : `Confirm ${confirmActionModal.action} Account`}
              </h3>
              <p className="text-xs text-slate-300">
                {isBn ? (
                  <>আপনি কি নিশ্চিত <strong className="text-white">{confirmActionModal.user.ownerName}</strong> ({confirmActionModal.user.email})-এর অ্যাকাউন্টে এই কাজটি করতে চান?</>
                ) : (
                  <>Are you sure you want to {confirmActionModal.action}{' '}<strong className="text-white">{confirmActionModal.user.ownerName}</strong> ({confirmActionModal.user.email})?</>
                )}
              </p>
            </div>

            {confirmActionModal.action === 'delete' && (
              <div className="text-left space-y-1">
                <p className="text-xs text-rose-300">{isBn ? 'অ্যাকাউন্ট ও দোকানের সব ডাটা স্থায়ীভাবে মুছে যাবে, ফেরত আনা যাবে না। নিশ্চিত করতে ইউজারের email হুবহু টাইপ করুন:' : 'Account and all store data will be permanently deleted. Type the user email exactly to confirm:'}</p>
                <input value={deleteConfirmEmail} onChange={(e) => setDeleteConfirmEmail(e.target.value)} placeholder={confirmActionModal.user.email} className="w-full py-2 px-3 bg-slate-950 border border-slate-800 rounded-xl text-xs text-white focus:outline-none focus:border-rose-500" />
              </div>
            )}

            <div className="flex justify-center gap-3 pt-2">
              <button
                onClick={() => { setConfirmActionModal(null); setDeleteConfirmEmail(''); }}
                className="px-5 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold text-xs rounded-xl cursor-pointer"
              >
                {isBn ? "বাতিল" : "Cancel"}
              </button>

              <button
                onClick={handleExecuteConfirmAction}
                disabled={confirmActionModal.action === 'delete' && deleteConfirmEmail.trim().toLowerCase() !== confirmActionModal.user.email.trim().toLowerCase()}
                className={`px-5 py-2.5 text-white font-bold text-xs rounded-xl shadow-lg cursor-pointer capitalize disabled:opacity-40 disabled:cursor-not-allowed ${
                  confirmActionModal.action === 'suspend' || confirmActionModal.action === 'block' || confirmActionModal.action === 'delete'
                    ? 'bg-rose-600 hover:bg-rose-500'
                    : 'bg-emerald-600 hover:bg-emerald-500'
                }`}
              >
                {isBn ? 'হ্যাঁ, কনফার্ম করুন' : `Yes, ${confirmActionModal.action} User`}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 5: REJECT SUBSCRIPTION REQUEST */}
      {rejectModalReqId && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="max-w-md w-full bg-slate-900 border border-slate-800 rounded-2xl shadow-2xl p-6 space-y-4">
            <h3 className="font-extrabold text-base text-white">{isBn ? "সাবস্ক্রিপশন আপগ্রেড প্রত্যাখ্যান করুন" : "Reject Subscription Upgrade"}</h3>

            <div>
              <label className="block text-xs font-bold text-slate-300 mb-1">{isBn ? "কারণ / প্রত্যাখ্যানের নোট" : "Reason / Rejection Note"}</label>
              <textarea
                rows={3}
                value={rejectNote}
                onChange={(e) => setRejectNote(e.target.value)}
                placeholder={isBn ? "যেমন: অবৈধ পেমেন্ট লেনদেন আইডি..." : "e.g. Invalid payment transaction ID..."}
                className="w-full py-2 px-3 bg-slate-950 border border-slate-800 rounded-xl text-xs text-white focus:outline-none focus:border-rose-500"
              />
            </div>

            <div className="flex justify-end gap-2">
              <button
                onClick={() => setRejectModalReqId(null)}
                className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold text-xs rounded-xl cursor-pointer"
              >
                {isBn ? "বাতিল" : "Cancel"}
              </button>
              <button
                onClick={() => {
                  rejectSubscriptionRequest(rejectModalReqId, rejectNote);
                  setRejectModalReqId(null);
                  setRejectNote('');
                }}
                className="px-4 py-2 bg-rose-600 hover:bg-rose-500 text-white font-bold text-xs rounded-xl cursor-pointer"
              >
                {isBn ? 'আবেদন প্রত্যাখ্যান করুন' : 'Reject Request'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 6: CANCEL / REVOKE SUBSCRIPTION CONFIRMATION */}
      {cancelConfirmModal && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="max-w-lg w-full bg-slate-900 border border-slate-800 rounded-2xl shadow-2xl p-6 space-y-5">
            <div className="flex items-start gap-4">
              <div className="w-12 h-12 rounded-2xl bg-rose-500/10 border border-rose-500/20 text-rose-400 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-6 h-6" />
              </div>
              <div className="space-y-1 min-w-0">
                <h3 className="font-extrabold text-lg text-white">
                  {isBn ? 'সাবস্ক্রিপশন বাতিল কনফার্ম করুন' : 'Confirm Subscription Cancellation'}
                </h3>
                <p className="text-xs text-slate-300">
                  {isBn ? 'আপনি কি নিশ্চিত এই অ্যাক্টিভ সাবস্ক্রিপশন প্ল্যান বাতিল / প্রত্যাহার করতে চান?' : 'Are you sure you want to cancel / revoke this active subscription plan?'}
                </p>
              </div>
            </div>

            {/* Business Data Preservation Guarantee Note */}
            <div className="p-3.5 bg-amber-500/10 border border-amber-500/20 rounded-xl text-xs text-amber-300 space-y-1">
              <p className="font-bold flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-amber-400" />
                <span>{isBn ? "নিরাপদ প্রত্যাহারের নিশ্চয়তা" : "Safe Revocation Guarantee"}</span>
              </p>
              <p className="text-[11px] text-amber-200/80 leading-relaxed">
                {isBn ? (
                  <>এই সাবস্ক্রিপশন বাতিল করলে ব্যবসায়ীর স্টোর প্ল্যান <strong>ফ্রি প্ল্যানে</strong> ফিরে যাবে। ব্যবসায়ীর ইউজার অ্যাকাউন্ট, স্টোরের প্রোডাক্ট, সেলস হিস্ট্রি, কাস্টমার তথ্য ও স্টক রেকর্ড <strong>মুছে ফেলা বা বদলানো হবে না</strong>।</>
                ) : (
                  <>Cancelling this subscription will revert the merchant's store plan to the <strong>Free Plan</strong>. The merchant's user account, store products, sales history, customer databases, and inventory records will <strong>NOT be deleted or altered</strong>.</>
                )}
              </p>
            </div>

            {/* Target Subscription Info Card */}
            <div className="p-4 bg-slate-950 border border-slate-800 rounded-xl space-y-2 text-xs">
              <div className="flex justify-between items-center border-b border-slate-800/80 pb-2">
                <span className="text-slate-400">{isBn ? "স্টোর / ব্যবসায়ী:" : "Store / Merchant:"}</span>
                <span className="font-extrabold text-white">
                  {cancelConfirmModal.req?.brandName || cancelConfirmModal.userProfile?.brandName || (isBn ? 'স্টোর' : 'Store')}
                </span>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-slate-400">{isBn ? "মালিকের ইমেইল:" : "Owner Email:"}</span>
                <span className="font-mono text-purple-300">
                  {cancelConfirmModal.req?.userEmail || cancelConfirmModal.userProfile?.email}
                </span>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-slate-400">{isBn ? "বর্তমান প্ল্যান:" : "Current Plan:"}</span>
                <span className="font-bold text-amber-400">
                  {planLabel(cancelConfirmModal.req?.requestedPlan || cancelConfirmModal.userProfile?.subscriptionPlan)}
                </span>
              </div>
            </div>

            {/* Reason Input */}
            <div>
              <label className="block text-xs font-bold text-slate-300 mb-1">
                {isBn ? 'কারণ / অভ্যন্তরীণ অডিট নোট (ঐচ্ছিক)' : 'Reason / Internal Audit Note (Optional)'}
              </label>
              <textarea
                rows={2}
                value={cancelReasonNote}
                onChange={(e) => setCancelReasonNote(e.target.value)}
                placeholder={isBn ? "যেমন: ব্যবসায়ীর আবেদন / পেমেন্ট ফেরত দেওয়া হয়েছে / নীতি লঙ্ঘন..." : "e.g. Requested by merchant / Payment refund issued / Policy violation..."}
                className="w-full py-2 px-3 bg-slate-950 border border-slate-800 rounded-xl text-xs text-white focus:outline-none focus:border-rose-500"
              />
            </div>

            {/* Action Buttons */}
            <div className="flex justify-end gap-3 pt-2">
              <button
                onClick={() => {
                  setCancelConfirmModal(null);
                  setCancelReasonNote('');
                }}
                className="px-4 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold text-xs rounded-xl cursor-pointer"
              >
                {isBn ? 'অ্যাক্টিভ রাখুন' : 'Keep Active'}
              </button>

              <button
                onClick={handleConfirmCancel}
                className="px-5 py-2.5 bg-rose-600 hover:bg-rose-500 text-white font-bold text-xs rounded-xl shadow-lg cursor-pointer flex items-center gap-2"
              >
                <XCircle className="w-4 h-4" />
                <span>{isBn ? "বাতিল কনফার্ম করুন" : "Confirm Cancellation"}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 7: DUPLICATE PLAN REPLACEMENT CONFIRMATION */}
      {approveConfirmModal && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="max-w-md w-full bg-slate-900 border border-slate-800 rounded-2xl shadow-2xl p-6 space-y-4">
            <div className="flex items-center gap-3 border-b border-slate-800 pb-3">
              <div className="w-10 h-10 rounded-xl bg-amber-500/10 border border-amber-500/20 text-amber-400 flex items-center justify-center shrink-0">
                <Crown className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-extrabold text-base text-white">{isBn ? "বিদ্যমান অ্যাক্টিভ সাবস্ক্রিপশন পাওয়া গেছে" : "Existing Active Subscription Found"}</h3>
                <p className="text-xs text-slate-400">{isBn ? "প্ল্যান আপগ্রেড বদল কনফার্ম করুন" : "Confirm plan upgrade replacement"}</p>
              </div>
            </div>

            <p className="text-xs text-slate-300 leading-relaxed">
              {isBn ? (
                <>ব্যবসায়ী <strong className="text-white">{approveConfirmModal.brandName}</strong> ({approveConfirmModal.userEmail})-এর এখন একটি অ্যাক্টিভ সাবস্ক্রিপশন আছে।</>
              ) : (
                <>Merchant <strong className="text-white">{approveConfirmModal.brandName}</strong> ({approveConfirmModal.userEmail}) currently has an active subscription.</>
              )}
            </p>

            <div className="p-3.5 bg-purple-950/40 border border-purple-800/60 rounded-xl text-xs space-y-1">
              <p className="text-purple-300">
                {isBn ? (
                  <>এই আবেদন অ্যাপ্রুভাল করলে তাদের বর্তমান প্ল্যান <strong>{planLabel(approveConfirmModal.requestedPlan)} প্ল্যান</strong> ({cycleLabel(approveConfirmModal.billingCycle)}) দিয়ে বদলে যাবে।</>
                ) : (
                  <>Approving this request will replace their current plan with the <strong>{approveConfirmModal.requestedPlan} Plan</strong> ({approveConfirmModal.billingCycle}).</>
                )}
              </p>
              <p className="text-slate-400 text-[11px]">
                {isBn ? 'আগের আবেদনের ইতিহাস সম্পূর্ণ অডিট লগসহ সংরক্ষিত থাকবে।' : 'The previous request history will be preserved with full audit logs.'}
              </p>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                onClick={() => setApproveConfirmModal(null)}
                className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold text-xs rounded-xl cursor-pointer"
              >
                {isBn ? "বাতিল" : "Cancel"}
              </button>
              <button
                onClick={handleConfirmDuplicateApprove}
                className="px-5 py-2 bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs rounded-xl shadow-lg cursor-pointer flex items-center gap-1.5"
              >
                <Check className="w-4 h-4" />
                <span>{isBn ? "অ্যাপ্রুভাল করে বদলে দিন" : "Approve & Supersede"}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 8: SUBSCRIPTION REQUEST AUDIT & DETAILS */}
      {selectedDetailRequest && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="max-w-lg w-full bg-slate-900 border border-slate-800 rounded-2xl shadow-2xl p-6 space-y-5 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div className="flex items-center gap-2">
                <FileText className="w-5 h-5 text-purple-400" />
                <h3 className="font-extrabold text-base text-white">{isBn ? "সাবস্ক্রিপশন অডিটের ডিটেইলস" : "Subscription Audit Details"}</h3>
              </div>
              <button
                onClick={() => setSelectedDetailRequest(null)}
                className="p-1.5 text-slate-400 hover:text-white rounded-lg bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Merchant Overview */}
            <div className="space-y-3">
              <h4 className="text-xs font-bold uppercase text-slate-400 tracking-wider flex items-center gap-1.5">
                <Building className="w-3.5 h-3.5 text-purple-400" />
                <span>{isBn ? "ব্যবসায়ীর তথ্য" : "Merchant Information"}</span>
              </h4>
              <div className="grid grid-cols-2 gap-3 bg-slate-950 p-3.5 rounded-xl border border-slate-800 text-xs">
                <div>
                  <span className="text-slate-500 block text-[11px]">{isBn ? "ব্র্যান্ডের নাম" : "Brand Name"}</span>
                  <span className="font-extrabold text-white">{selectedDetailRequest.brandName || (isBn ? 'নেই' : 'N/A')}</span>
                </div>
                <div>
                  <span className="text-slate-500 block text-[11px]">{isBn ? "আবেদনকারীর নাম" : "Applicant Name"}</span>
                  <span className="font-bold text-slate-200">{selectedDetailRequest.userName || (isBn ? 'ব্যবসায়ী' : 'Merchant')}</span>
                </div>
                <div>
                  <span className="text-slate-500 block text-[11px]">{isBn ? "ইমেইল ঠিকানা" : "Email Address"}</span>
                  <span className="font-mono text-purple-300 text-[11px]">{selectedDetailRequest.userEmail}</span>
                </div>
                <div>
                  <span className="text-slate-500 block text-[11px]">{isBn ? "ইউজার আইডি" : "User ID (UID)"}</span>
                  <span className="font-mono text-slate-400 text-[11px] truncate block">{selectedDetailRequest.userId || (isBn ? 'নেই' : 'N/A')}</span>
                </div>
              </div>
            </div>

            {/* Plan & Payment Info */}
            <div className="space-y-3">
              <h4 className="text-xs font-bold uppercase text-slate-400 tracking-wider flex items-center gap-1.5">
                <DollarSign className="w-3.5 h-3.5 text-emerald-400" />
                <span>{isBn ? "প্ল্যান ও পেমেন্টের ডিটেইলস" : "Plan & Payment Details"}</span>
              </h4>
              <div className="grid grid-cols-2 gap-3 bg-slate-950 p-3.5 rounded-xl border border-slate-800 text-xs">
                <div>
                  <span className="text-slate-500 block text-[11px]">{isBn ? "আবেদন করা প্ল্যান" : "Requested Plan"}</span>
                  <span className="font-bold text-amber-400">{planLabel(selectedDetailRequest.requestedPlan)}</span>
                </div>
                <div>
                  <span className="text-slate-500 block text-[11px]">{isBn ? "বিলের মেয়াদ" : "Billing Cycle"}</span>
                  <span className="font-bold text-slate-200 capitalize">{cycleLabel(selectedDetailRequest.billingCycle)}</span>
                </div>
                <div>
                  <span className="text-slate-500 block text-[11px]">{isBn ? "পেমেন্ট অঞ্চল" : "Payment Region"}</span>
                  <span className="font-bold text-slate-200">
                    {selectedDetailRequest.paymentRegion === 'international' ? (isBn ? 'আন্তর্জাতিক পেমেন্ট (ডলার)' : 'International Payment (USD)') : (isBn ? 'বাংলাদেশ পেমেন্ট (টাকা)' : 'Bangladesh Payment (BDT)')}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block text-[11px]">{isBn ? "পেমেন্ট মাধ্যম" : "Payment Provider"}</span>
                  <span className="font-bold text-slate-200">
                    {providerLabel(selectedDetailRequest.paymentProvider || selectedDetailRequest.paymentMethod)}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block text-[11px]">{isBn ? "লেনদেন আইডি" : "Transaction ID"}</span>
                  <span className="font-mono text-purple-300 font-bold">
                    {selectedDetailRequest.transactionId || (isBn ? 'হাতে / নেই' : 'Manual / None')}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block text-[11px]">{isBn ? "পেমেন্টের অ্যামাউন্ট" : "Payment Amount"}</span>
                  <span className="font-extrabold text-emerald-400">
                    {selectedDetailRequest.currency === 'USD' || selectedDetailRequest.currency === '$' ? '$' : '৳'}{selectedDetailRequest.amount} ({currencyLabel(selectedDetailRequest.currency || (selectedDetailRequest.paymentRegion === 'bangladesh' ? 'BDT' : 'USD'))})
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block text-[11px]">{isBn ? "সাবস্ক্রিপশনের অবস্থা" : "Subscription Status"}</span>
                  <span className="font-bold uppercase text-emerald-400">{statusLabel(selectedDetailRequest.status)}</span>
                  {isRequestExpired(selectedDetailRequest) && (
                    <span className="ml-2 px-2 py-0.5 rounded-full bg-amber-900/40 text-amber-300 border border-amber-700/50 font-bold text-[11px] normal-case">
                      ⏱ {isBn ? 'মেয়াদ শেষ' : 'Expired'}
                    </span>
                  )}
                </div>
                <div>
                  <span className="text-slate-500 block text-[11px]">{isBn ? "সাবস্ক্রিপশন শুরু" : "Subscription Start"}</span>
                  <span className="font-bold text-slate-300">
                    {getRequestPeriod(selectedDetailRequest).startDate
                      ? formatDate(getRequestPeriod(selectedDetailRequest).startDate)
                      : '—'}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block text-[11px]">{isBn ? "সাবস্ক্রিপশনের মেয়াদ শেষ" : "Subscription Expiry"}</span>
                  <span className={`font-bold ${isRequestExpired(selectedDetailRequest) ? 'text-rose-400' : 'text-slate-300'}`}>
                    {getRequestPeriod(selectedDetailRequest).expiryDate
                      ? formatDate(getRequestPeriod(selectedDetailRequest).expiryDate)
                      : '—'}
                    {isRequestExpired(selectedDetailRequest) ? (isBn ? ' (মেয়াদ শেষ)' : ' (Expired)') : ''}
                  </span>
                </div>
                {selectedDetailRequest.currentPeriodStart && (
                  <div>
                    <span className="text-slate-500 block text-[11px]">{isBn ? "শুরুর তারিখ" : "Start Date"}</span>
                    <span className="font-bold text-slate-300">{formatDate(selectedDetailRequest.currentPeriodStart)}</span>
                  </div>
                )}
                {selectedDetailRequest.currentPeriodEnd && (
                  <div>
                    <span className="text-slate-500 block text-[11px]">{isBn ? "পরের বিলের তারিখ" : "Next Billing Date"}</span>
                    <span className="font-bold text-purple-300">{formatDate(selectedDetailRequest.currentPeriodEnd)}</span>
                  </div>
                )}
                {selectedDetailRequest.paddleSubscriptionId && (
                  <div>
                    <span className="text-slate-500 block text-[11px]">{isBn ? "Paddle সাবস্ক্রিপশন আইডি" : "Paddle Subscription ID"}</span>
                    <span className="font-mono text-indigo-300 font-bold">{selectedDetailRequest.paddleSubscriptionId}</span>
                  </div>
                )}
                {selectedDetailRequest.paddlePriceId && (
                  <div>
                    <span className="text-slate-500 block text-[11px]">{isBn ? "Paddle দাম আইডি" : "Paddle Price ID"}</span>
                    <span className="font-mono text-indigo-300 font-bold">{selectedDetailRequest.paddlePriceId}</span>
                  </div>
                )}
              </div>
            </div>

            {/* Audit Trail Timeline */}
            <div className="space-y-3">
              <h4 className="text-xs font-bold uppercase text-slate-400 tracking-wider flex items-center gap-1.5">
                <History className="w-3.5 h-3.5 text-amber-400" />
                <span>{isBn ? "অডিট লগের সময়রেখা" : "Audit Log Timeline"}</span>
              </h4>
              <div className="p-3.5 bg-slate-950 rounded-xl border border-slate-800 text-xs space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-slate-400 flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5 text-slate-500" />
                    <span>{isBn ? "আবেদন জমা:" : "Request Submitted:"}</span>
                  </span>
                  <span className="font-bold text-slate-200">{formatDate(selectedDetailRequest.requestDate)}</span>
                </div>

                {selectedDetailRequest.reviewedDate && (
                  <div className="flex items-center justify-between border-t border-slate-800/80 pt-2">
                    <span className="text-slate-400 flex items-center gap-1.5">
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                      <span>{isBn ? "অ্যাপ্রুভালের তারিখ:" : "Approved On:"}</span>
                    </span>
                    <span className="font-bold text-emerald-400">
                      {formatDate(selectedDetailRequest.reviewedDate)} {selectedDetailRequest.approvedBy ? (isBn ? `(${selectedDetailRequest.approvedBy} দ্বারা)` : `(by ${selectedDetailRequest.approvedBy})`) : ''}
                    </span>
                  </div>
                )}

                {selectedDetailRequest.cancelledAt && (
                  <div className="flex items-center justify-between border-t border-slate-800/80 pt-2">
                    <span className="text-slate-400 flex items-center gap-1.5">
                      <XCircle className="w-3.5 h-3.5 text-rose-400" />
                      <span>{isBn ? "বাতিলের তারিখ:" : "Cancelled On:"}</span>
                    </span>
                    <span className="font-bold text-rose-400">
                      {formatDate(selectedDetailRequest.cancelledAt)} {selectedDetailRequest.cancelledBy ? (isBn ? `(${selectedDetailRequest.cancelledBy} দ্বারা)` : `(by ${selectedDetailRequest.cancelledBy})`) : ''}
                    </span>
                  </div>
                )}

                {selectedDetailRequest.notes && (
                  <div className="border-t border-slate-800/80 pt-2">
                    <span className="text-slate-400 block text-[11px]">{isBn ? "নোট / মন্তব্য:" : "Notes / Comments:"}</span>
                    <p className="text-slate-200 text-xs bg-slate-900 p-2 rounded-lg mt-1 italic border border-slate-800">
                      "{selectedDetailRequest.notes}"
                    </p>
                  </div>
                )}
              </div>
            </div>

            {/* Modal Actions */}
            <div className="flex justify-end gap-2 pt-3 border-t border-slate-800">
              {selectedDetailRequest.status === 'approved' && (
                <button
                  onClick={() => {
                    const req = selectedDetailRequest;
                    setSelectedDetailRequest(null);
                    setCancelConfirmModal({ req });
                  }}
                  className="px-4 py-2 bg-rose-600 hover:bg-rose-500 text-white font-bold text-xs rounded-xl cursor-pointer flex items-center gap-1.5"
                >
                  <XCircle className="w-4 h-4" />
                  <span>{isBn ? "সাবস্ক্রিপশন বাতিল করুন" : "Cancel Subscription"}</span>
                </button>
              )}

              <button
                onClick={() => setSelectedDetailRequest(null)}
                className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold text-xs rounded-xl cursor-pointer"
              >
                {isBn ? "বন্ধ করুন" : "Close"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
