import React, { useState, useEffect, useRef, useMemo } from 'react';
import { useApp } from '../../context/AppContext';
import {
  TeamMember,
  TeamRole,
  TeamPermissions,
  roleDefaultPermissions,
} from '../../types';
import {
  buildInvitationLink,
  createInvitation,
  listInvitations,
  listTeamMembers,
  removeTeamMember,
  revokeInvitation,
  sendTeamInviteEmail,
  updateTeamMemberStatus,
  type InvitationListItem,
} from '../../services/teamInvitations';
import * as teamApi from '../../services/teamInvitations';
import { compressImage } from '../../utils/imageCompressor';
import {
  Users,
  UserPlus,
  ShieldCheck,
  UserCheck,
  UserX,
  Mail,
  Phone,
  Calendar,
  Lock,
  Edit2,
  Trash2,
  Search,
  CheckCircle2,
  XCircle,
  Clock,
  Key,
  X,
  Info,
  Send,
  RotateCw,
  Ban,
  AlertCircle,
  Loader2,
  Inbox,
  Check,
  Camera,
  Smartphone,
} from 'lucide-react';

const PERMISSION_GROUPS: {
  name: string;
  bnName: string;
  keys: (keyof TeamPermissions)[];
  descriptions: Record<keyof TeamPermissions, string>;
  descriptionsBn: Partial<Record<keyof TeamPermissions, string>>;
}[] = [
  {
    name: 'Point of Sale & Counter',
    bnName: 'পয়েন্ট অব সেল ও কাউন্টার',
    descriptionsBn: {
      dashboard: 'স্টোরের মূল ড্যাশবোর্ড ও হিসাবের সারসংক্ষেপ দেখুন',
      quickSale: 'তাৎক্ষণিক কুইক সেল কাউন্টারে প্রবেশ করুন',
      pos: 'কাস্টম ছাড় ও একাধিক পেমেন্টসহ পূর্ণ POS কাউন্টার',
      sales: 'বিক্রি কমপ্লিট করুন ও ছাপানো রসিদ দিন',
      salesHistory: 'আগের ইনভয়েস ও রসিদের লেনদেনের সেভ দেখুন',
      refund: 'কমপ্লিট বিক্রিতে ফেরত ও অর্থ ফেরত দিন',
    },
    keys: ['dashboard', 'quickSale', 'pos', 'sales', 'salesHistory', 'refund'],
    descriptions: {
      dashboard: 'View main store dashboard & metrics overview',
      quickSale: 'Access Instant Quick Sale counter register',
      pos: 'Full POS register with custom discounts & multi-payment',
      sales: 'Process sales and issue printed receipts',
      salesHistory: 'View past invoices and receipt transaction archives',
      refund: 'Issue refunds and returns on completed sales',
      products: '',
      createProduct: '',
      editProduct: '',
      deleteProduct: '',
      categories: '',
      inventory: '',
      stockAdjustment: '',
      purchases: '',
      suppliers: '',
      customers: '',
      customerDue: '',
      expenses: '',
      capitalInvestment: '',
      profitLoss: '',
      reports: '',
      notifications: '',
      teamManagement: '',
      payroll: '',
      storeBranding: '',
      settings: '',
      subscription: '',
      paymentSettings: '',
      auditLog: '',
    },
  },
  {
    name: 'Products & Inventory',
    bnName: 'প্রোডাক্ট ও স্টক',
    descriptionsBn: {
      products: 'প্রোডাক্ট লিস্ট, বারকোড ও দাম দেখুন',
      createProduct: 'স্টোরের স্টকে নতুন প্রোডাক্ট যোগ করুন',
      editProduct: 'প্রোডাক্টের দাম, বারকোড ও ডিটেইলস আপডেট করুন',
      deleteProduct: 'প্রোডাক্ট লিস্ট থেকে স্থায়ীভাবে ডিলিট করুন',
      categories: 'প্রোডাক্টের ক্যাটাগরি ও ব্র্যান্ড তৈরি ও ম্যানেজ করুন',
      inventory: 'স্টকের অ্যামাউন্ট যাচাই ও পুনঃপারচেজের অ্যালার্ট',
      stockAdjustment: 'স্টক সংশোধন, যোগ ও ক্ষতির হিসাব বাদ দিন',
      purchases: 'সাপ্লায়ারের পারচেজ আদেশ তৈরি ও স্টক পূরণ করুন',
      suppliers: 'বিক্রেতা লিস্ট ও সাপ্লায়ারের খতিয়ান ম্যানেজ করুন',
    },
    keys: ['products', 'createProduct', 'editProduct', 'deleteProduct', 'categories', 'inventory', 'stockAdjustment', 'purchases', 'suppliers'],
    descriptions: {
      products: 'Browse product catalog, barcodes & pricing',
      createProduct: 'Add new items into store inventory',
      editProduct: 'Update item prices, barcodes and descriptions',
      deleteProduct: 'Permanently remove items from product catalog',
      categories: 'Create and manage item categories & brands',
      inventory: 'Audit inventory stock levels and reorder alerts',
      stockAdjustment: 'Make stock correction, additions and damage write-offs',
      purchases: 'Create supplier purchase orders & restock inventory',
      suppliers: 'Manage vendor directory and supplier ledgers',
      dashboard: '',
      quickSale: '',
      pos: '',
      sales: '',
      refund: '',
      salesHistory: '',
      customers: '',
      customerDue: '',
      expenses: '',
      capitalInvestment: '',
      profitLoss: '',
      reports: '',
      notifications: '',
      teamManagement: '',
      payroll: '',
      storeBranding: '',
      settings: '',
      subscription: '',
      paymentSettings: '',
      auditLog: '',
    },
  },
  {
    name: 'Customers & Financials',
    bnName: 'কাস্টমার ও আর্থিক হিসাব',
    descriptionsBn: {
      customers: 'কাস্টমার লিস্ট ও লেনদেনের ইতিহাস',
      customerDue: 'কাস্টমারের বাকি আদায় করুন ও পরিশোধের স্মরণ পাঠান',
      expenses: 'পরিচালন খরচ লিখুন (ভাড়া, বিদ্যুৎ, ইউটিলিটি)',
      capitalInvestment: 'ব্যবসা মালিকের ক্যাপিটাল ইনভেস্টমেন্ট ও উত্তোলন অনুসরণ করুন',
      profitLoss: 'তাৎক্ষণিক নিট লাভ, বিক্রিত প্রোডাক্টের কেনা দাম ও আয়ের অ্যানালাইসিস দেখুন',
      reports: 'বিস্তারিত বিক্রি ও করের রিপোর্ট তৈরি ও রপ্তানি করুন',
      payroll: 'এমপ্লয়ি বেতন ম্যানেজমেন্ট মডিউলে প্রবেশ করুন',
    },
    keys: ['customers', 'customerDue', 'expenses', 'capitalInvestment', 'profitLoss', 'reports', 'payroll'],
    descriptions: {
      customers: 'Customer directory and transaction histories',
      customerDue: 'Collect customer due balances and send payment reminders',
      expenses: 'Record operational expenses (Rent, Electricity, Utilities)',
      capitalInvestment: 'Track business owner capital investments & withdrawals',
      profitLoss: 'View real-time Net Profit, COGS and revenue analytics',
      reports: 'Generate and export detailed sales & tax reports',
      payroll: 'Access Employee Salary & Payroll management module',
      dashboard: '',
      quickSale: '',
      pos: '',
      products: '',
      createProduct: '',
      editProduct: '',
      deleteProduct: '',
      categories: '',
      inventory: '',
      stockAdjustment: '',
      purchases: '',
      suppliers: '',
      sales: '',
      refund: '',
      salesHistory: '',
      notifications: '',
      teamManagement: '',
      storeBranding: '',
      settings: '',
      subscription: '',
      paymentSettings: '',
      auditLog: '',
    },
  },
  {
    name: 'Store Administration & Security',
    bnName: 'স্টোর প্রশাসন ও নিরাপত্তা',
    descriptionsBn: {
      teamManagement: 'স্টাফদের ইনভাইট জানান, রোল ও কাস্টম পারমিশন দিন',
      storeBranding: 'স্টোরের নাম, ইনভয়েস লোগো, শিরোনাম ও পাদটীকা বদলান',
      settings: 'সার্বিক ব্যবসা সেটিংস, ব্যাকআপ, মুদ্রা ও ভাষা ম্যানেজ করুন',
      subscription: 'স্টোরের প্ল্যান ম্যানেজমেন্ট ও সাবস্ক্রিপশন আপগ্রেড করুন',
      paymentSettings: 'bKash, Nagad, Rocket ও QR পেমেন্ট সেটিংস সাজান',
      auditLog: 'গুরুত্বপূর্ণ কাজের অ্যাক্টিভিটিের ইতিহাস ও অডিট লগ দেখুন',
      notifications: 'কম স্টক, বাকি ও মেয়াদের তাৎক্ষণিক অ্যালার্ট পান',
    },
    keys: ['teamManagement', 'storeBranding', 'settings', 'subscription', 'paymentSettings', 'auditLog', 'notifications'],
    descriptions: {
      teamManagement: 'Invite staff members, assign roles and custom permissions',
      storeBranding: 'Change store name, invoice logo, header and footer',
      settings: 'Manage global business settings, backup, currency & language',
      subscription: 'Manage store plan and upgrade subscriptions',
      paymentSettings: 'Configure bKash, Nagad, Rocket and QR payment settings',
      auditLog: 'View activity history and audit logs of critical actions',
      notifications: 'Receive real-time alerts for low stock, due & expiry',
      dashboard: '',
      quickSale: '',
      pos: '',
      products: '',
      createProduct: '',
      editProduct: '',
      deleteProduct: '',
      categories: '',
      inventory: '',
      stockAdjustment: '',
      purchases: '',
      suppliers: '',
      sales: '',
      refund: '',
      salesHistory: '',
      customers: '',
      customerDue: '',
      expenses: '',
      capitalInvestment: '',
      profitLoss: '',
      reports: '',
      payroll: '',
    },
  },
];

export const TeamManagementView: React.FC = () => {
  const {
    user,
    settings,
    storeOwnerId,
    teamMembers: contextTeamMembers,
    saveTeamMembers: contextSaveTeamMembers,
    devices,
    sales,
    formatCurrency,
    approveDevice,
    revokeDevice,
    deleteDevice,
    refreshDevices,
    language,
  } = useApp();
  const isBn = language === 'bn';
  const roleLabel = (role?: string) =>
    isBn
      ? ({ Owner: 'মালিক', Manager: 'ম্যানেজার', Cashier: 'ক্যাশিয়ার', 'Inventory Manager': 'স্টক ম্যানেজার', Accountant: 'অ্যাকাউন্ট্যান্ট', 'Custom Role': 'কাস্টম রোল', Staff: 'স্টাফ' } as Record<string, string>)[role || ''] || role || ''
      : role || '';
  const statusLabel = (status?: string) =>
    isBn
      ? ({ Active: 'অ্যাক্টিভ', Invited: 'আমন্ত্রিত', Disabled: 'নিষ্ক্রিয়', pending: 'অপেক্ষমাণ', accepted: 'গৃহীত', expired: 'মেয়াদ শেষ', revoked: 'প্রত্যাহার করা', Pending: 'অপেক্ষমাণ', Approved: 'অ্যাপ্রুভড', approved: 'অ্যাপ্রুভড', Rejected: 'প্রত্যাখ্যাত', rejected: 'প্রত্যাখ্যাত' } as Record<string, string>)[status || ''] || status || ''
      : status || '';
  const permLabel = (key: string) =>
    isBn
      ? ({ dashboard: 'Dashboard', quickSale: 'Quick Sale', pos: 'POS', sales: 'বিক্রি', salesHistory: 'Sales History', refund: 'ফেরত', products: 'Products', createProduct: 'প্রোডাক্ট তৈরি', editProduct: 'প্রোডাক্ট এডিট', deleteProduct: 'প্রোডাক্ট ডিলিট', categories: 'Category', inventory: 'স্টক', stockAdjustment: 'স্টক সমন্বয়', purchases: 'Purchase', suppliers: 'Suppliers', customers: 'Customers', customerDue: 'কাস্টমার বাকি', expenses: 'খরচ', capitalInvestment: 'ক্যাপিটাল ইনভেস্টমেন্ট', profitLoss: 'প্রফিট-লস', reports: 'রিপোর্ট', notifications: 'Notifications', teamManagement: 'Team Management', payroll: 'বেতন', storeBranding: 'Store Branding', settings: 'Settings', subscription: 'Subscription', paymentSettings: 'Payment Settings', auditLog: 'Audit Log' } as Record<string, string>)[key] || key
      : key.replace(/([A-Z])/g, ' $1');
  // Server errors arrive in English; never show them raw in bn.
  const friendlyError = (raw: string | undefined, bnFallback: string, enFallback: string) =>
    isBn ? bnFallback : raw || enFallback;
  // The store this team belongs to: for a team member with
  // teamManagement permission that is the inviting owner's store,
  // never their own user id (shadow store).
  const ownerId = storeOwnerId || user?.storeOwnerId || user?.id || null;

  // Synced with Supabase cloud state
  const teamMembers = contextTeamMembers || [];

  const saveTeamMembers = (updated: TeamMember[]) => {
    if (contextSaveTeamMembers) {
      contextSaveTeamMembers(updated);
    }
    try {
      if (ownerId) {
        localStorage.setItem(`biz_team_members_${ownerId}`, JSON.stringify(updated));
      }
    } catch (e) {}
  };

  const [activeTab, setActiveTab] = useState<'members' | 'invitations' | 'devices'>('members');
  const [searchQuery, setSearchQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');

  // Invitations state (Supabase-native; email via /api/send-team-invite, link as fallback)
  const [invitations, setInvitations] = useState<InvitationListItem[]>([]);
  const [inviteTokens, setInviteTokens] = useState<Record<string, string>>({});
  const [lastInviteLink, setLastInviteLink] = useState<{ email: string; link: string } | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);
  const [loadingInvitations, setLoadingInvitations] = useState(false);
  const [resendingId, setResendingId] = useState<string | null>(null);
  const [revokingId, setRevokingId] = useState<string | null>(null);

  // Modals state
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingMember, setEditingMember] = useState<TeamMember | null>(null);

  // Form State
  const [formName, setFormName] = useState('');
  const [formEmail, setFormEmail] = useState('');
  const [formPhone, setFormPhone] = useState('');
  const [formRole, setFormRole] = useState<TeamRole>('Cashier');
  const [formStatus, setFormStatus] = useState<'Active' | 'Invited' | 'Disabled'>('Active');
  const [formPermissions, setFormPermissions] = useState<TeamPermissions>(roleDefaultPermissions.Cashier);
  const [formPhotoUrl, setFormPhotoUrl] = useState('');
  const [photoBusy, setPhotoBusy] = useState(false);

  const handlePhotoPick = async (file: File | undefined) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) { setFormError(isBn ? 'স্টাফর ছবি অবশ্যই ছবির ফাইল হতে হবে।' : 'Staff photo must be an image file.'); return; }
    if (file.size > 8 * 1024 * 1024) { setFormError(isBn ? 'স্টাফর ছবি অনেক বড় (ম্যাক্সিমাম ৮ মেগাবাইট)।' : 'Staff photo is too large (max 8 MB).'); return; }
    setPhotoBusy(true);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const r = new FileReader();
        r.onload = () => resolve(String(r.result || ''));
        r.onerror = () => reject(new Error('read failed'));
        r.readAsDataURL(file);
      });
      const compressed = await compressImage(dataUrl, { maxWidth: 256, maxHeight: 256, quality: 0.8 });
      if (compressed.length > 120000) { setFormError(isBn ? 'সংকোচনের পরও স্টাফর ছবি অনেক বড়। ছোট ছবি চেষ্টা করুন।' : 'Staff photo is still too large after compression. Try a smaller image.'); return; }
      setFormPhotoUrl(compressed);
    } catch {
      setFormError(isBn ? 'ছবিটি পড়া যায়নি। অন্য ছবি চেষ্টা করুন।' : 'Could not read that photo. Try another image.');
    } finally { setPhotoBusy(false); }
  };

  // Invitation Submission status
  const [isSending, setIsSending] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [formSuccess, setFormSuccess] = useState<string | null>(null);
  const [actionNotice, setActionNotice] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  // Load invitations from Supabase (team_invitations). The table stores no
  // invitee name, so display names are enriched from the local member list
  // (same email) and fall back to the email address.
  const fetchInvitations = async () => {
    if (!ownerId) return;
    try {
      setLoadingInvitations(true);
      const rows = await listInvitations(ownerId);
      const tokens: Record<string, string> = {};
      const enriched = rows.map((inv) => {
        tokens[inv.id] = inv.token;
        const member = teamMembers.find((m) => m.email.toLowerCase() === inv.invitedEmail.toLowerCase());
        return member ? { ...inv, name: member.name } : inv;
      });
      setInviteTokens(tokens);
      setInvitations(enriched);
    } catch (e: any) {
      console.warn('[Invitations] Fetch notice:', e?.message || e);
    } finally {
      setLoadingInvitations(false);
    }
  };

  // Merge accepted Supabase team_members rows into the local (
  // localStorage-backed) member list. acceptInvitation() writes the durable
  // membership to public.team_members, but nothing writes it into this
  // list — so without this sync an accepted member never shows up here.
  // Match is by email: the invite flow already created a local 'Invited'
  // placeholder for the same email, which the accept flips to 'Active'.
  // The merged member adopts the Supabase row id (`team-supabase-<id>`) so
  // delete / disable below can target the same row — otherwise a deleted
  // member would be re-added on the next sync. Local state always wins for
  // members already 'Active' or 'Disabled' (never re-activated from here),
  // and the list is only saved when the merge actually changes something.
  const teamMembersRef = useRef(teamMembers);
  teamMembersRef.current = teamMembers;

  const syncAcceptedMembers = async () => {
    if (!ownerId) return;
    try {
      const accepted = await listTeamMembers(ownerId);
      if (accepted.length === 0) return;
      const current = teamMembersRef.current;
      let changed = false;
      const merged = current.map((m) => {
        const row = accepted.find((r) => r.email.toLowerCase() === m.email.toLowerCase());
        if (!row) return m;
        const next = { ...m };
        if (next.id !== row.id) {
          next.id = row.id;
          changed = true;
        }
        if (next.status === 'Invited') {
          next.status = 'Active';
          next.name = row.name;
          next.phone = row.phone || next.phone;
          next.joinedDate = row.joinedDate;
          // The accept flow stores no permissions ({}), so the owner's
          // invite-time customPermissions stay authoritative — only adopt
          // the row's permissions when it actually carries some.
          if (row.customPermissions && Object.keys(row.customPermissions).length > 0) {
            next.customPermissions = row.customPermissions;
          }
          changed = true;
        }
        return next;
      });
      for (const row of accepted) {
        if (!merged.some((m) => m.email.toLowerCase() === row.email.toLowerCase())) {
          merged.push(row);
          changed = true;
        }
      }
      if (changed) saveTeamMembers(merged);
    } catch (e: any) {
      console.warn('[Team] Accepted-member sync notice:', e?.message || e);
    }
  };

  // Supabase team_members row id behind a merged member id, if any.
  const supabaseRowId = (memberId: string): string | null =>
    memberId.startsWith('team-supabase-') ? memberId.slice('team-supabase-'.length) : null;

  useEffect(() => {
    fetchInvitations();
    syncAcceptedMembers();
  }, [ownerId]);

  const openAddModal = () => {
    setEditingMember(null);
    setFormName('');
    setFormEmail('');
    setFormPhone('');
    setFormRole('Cashier');
    setFormStatus('Active');
    setFormPermissions(roleDefaultPermissions.Cashier);
    setFormPhotoUrl('');
    setFormError(null);
    setFormSuccess(null);
    setIsModalOpen(true);
  };

  const openEditModal = (member: TeamMember) => {
    setEditingMember(member);
    setFormName(member.name);
    setFormEmail(member.email);
    setFormPhone(member.phone || '');
    // Owner is never offered as an assignable role. A legacy Owner
    // record is edited as Custom Role keeping its exact permissions.
    setFormRole(member.role === 'Owner' ? 'Custom Role' : member.role);
    setFormStatus(member.status);
    setFormPhotoUrl(member.photoUrl || '');
    setFormError(null);
    setFormSuccess(null);
    const effectivePermissions = {
      ...roleDefaultPermissions[member.role],
      ...(member.customPermissions || {}),
    };
    setFormPermissions(effectivePermissions);
    setIsModalOpen(true);
  };

  const handleRoleChange = (newRole: TeamRole) => {
    if (newRole === 'Owner') return; // Owner role is never assignable here.
    setFormRole(newRole);
    setFormPermissions(roleDefaultPermissions[newRole]);
  };

  const handlePermissionToggle = (key: keyof TeamPermissions) => {
    setFormPermissions((prev) => ({
      ...prev,
      [key]: !prev[key],
    }));
  };

  // Submit Handler: Creates team member and a Supabase invitation link
  const handleSaveMember = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setFormSuccess(null);

    const cleanName = formName.trim();
    const cleanEmail = formEmail.trim().toLowerCase();

    if (!cleanName || !cleanEmail) {
      setFormError(isBn ? 'স্টাফর নাম ও সঠিক ইমেইল ঠিকানা দিন।' : 'Please provide a staff name and a valid email address.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setFormError(isBn ? 'সঠিক ইমেইল ঠিকানা দিন।' : 'Please provide a valid email address.');
      return;
    }
    if (formRole === 'Owner') {
      setFormError(isBn ? 'টিম মেম্বারকে মালিকের রোল দেওয়া যাবে না। অন্য রোল বেছে নিন।' : 'The Owner role cannot be assigned to a team member. Choose another role.');
      return;
    }
    if (!ownerId) {
      setFormError(isBn ? 'টিম মেম্বার ম্যানেজমেন্ট করতে লগইন করতে হবে।' : 'You must be signed in to manage team members.');
      return;
    }
    if (isSending) return;
    // Self / duplicate / existing checks (case-insensitive email identity).
    if (cleanEmail === (user?.email || '').trim().toLowerCase()) {
      setFormError(isBn ? 'নিজেকে ইনভাইট জানানো বা নিজের ইমেইল টিম মেম্বারকে দেওয়া যাবে না।' : 'You cannot invite yourself or assign your own email to a team member.');
      return;
    }
    const duplicateMember = teamMembers.find(
      (m) => m.email.trim().toLowerCase() === cleanEmail && m.id !== editingMember?.id
    );
    if (duplicateMember) {
      setFormError(
        isBn
          ? `${cleanEmail} ইতিমধ্যে টিম মেম্বার (${statusLabel(duplicateMember.status)})। আবার ইনভাইট না জানিয়ে সেই মেম্বারকে এডিট করুন।`
          : `${cleanEmail} is already a team member (${duplicateMember.status}). Edit that member instead of inviting them again.`
      );
      return;
    }
    if (editingMember && cleanEmail !== editingMember.email.trim().toLowerCase()) {
      setFormError(
        isBn
          ? 'টিম মেম্বারের ইমেইল বদলানো যাবে না — এটাই তার লগইন পরিচয়। মেম্বারকে মুছে নতুন ইমেইলে ইনভাইট জানান।'
          : 'A team member\'s email cannot be changed — it is their sign-in identity. Remove the member and invite the new email instead.'
      );
      return;
    }
    if (!editingMember) {
      const existingInvite = invitations.find(
        (inv) =>
          inv.invitedEmail.trim().toLowerCase() === cleanEmail &&
          (inv.status === 'pending' || inv.status === 'accepted')
      );
      if (existingInvite) {
        setFormError(
          existingInvite.status === 'pending'
            ? isBn
              ? `${cleanEmail}-এর ইতিমধ্যে অপেক্ষমাণ ইনভাইট আছে। ইনভাইট ট্যাব থেকে আবার পাঠান বা প্রত্যাহার করুন।`
              : `${cleanEmail} already has a pending invitation. Resend or revoke it from the Invitations tab.`
            : isBn
              ? `${cleanEmail} ইতিমধ্যে এই স্টোরের ইনভাইট গ্রহণ করেছেন।`
              : `${cleanEmail} has already accepted an invitation to this store.`
        );
        return;
      }
    }

    if (editingMember) {
      setIsSending(true);
      // An Invited member becomes Active only by accepting the
      // invitation — editing must never activate them early.
      const effectiveStatus =
        editingMember.status === 'Invited' ? 'Invited' : formStatus;
      // Persist role + customPermissions through the team API when the
      // member is Supabase-backed (audit 7: edit was local-only), then
      // mirror locally. updateTeamMember is used when available; status
      // always goes through updateTeamMemberStatus.
      const rowId = supabaseRowId(editingMember.id);
      if (rowId) {
        try {
          const updateMember = (teamApi as any).updateTeamMember as
            | ((id: string, patch: Record<string, unknown>) => Promise<unknown>)
            | undefined;
          if (updateMember) {
            await updateMember(rowId, {
              name: cleanName,
              phone: formPhone.trim(),
              role: formRole,
              ...(effectiveStatus === 'Active' || effectiveStatus === 'Disabled'
                ? { status: effectiveStatus === 'Active' ? 'active' : 'disabled' }
                : {}),
              permissions: formPermissions,
            });
          }
        } catch (err: any) {
          setFormError(friendlyError(err?.message, 'টিম মেম্বার সেভ করা যায়নি। আবার চেষ্টা করুন।', 'Could not save the team member. Please try again.'));
          setIsSending(false);
          return;
        }
      } else if (ownerId && effectiveStatus !== 'Invited') {
        try {
          await (teamApi as any).upsertTeamMemberByEmail?.(ownerId, {
            ...editingMember,
            name: cleanName,
            email: cleanEmail,
            phone: formPhone.trim(),
            role: formRole,
            status: effectiveStatus,
            customPermissions: formPermissions,
          });
        } catch (err: any) {
          setFormError(friendlyError(err?.message, 'টিম মেম্বার সেভ করা যায়নি। আবার চেষ্টা করুন।', 'Could not save the team member. Please try again.'));
          setIsSending(false);
          return;
        }
      }
      const updated = teamMembers.map((m) =>
        m.id === editingMember.id
          ? {
              ...m,
              name: cleanName,
              email: cleanEmail,
              phone: formPhone.trim(),
              role: formRole,
              status: effectiveStatus,
              photoUrl: formPhotoUrl || undefined,
              customPermissions: formPermissions,
            }
          : m
      );
      saveTeamMembers(updated);
      setIsSending(false);
      setIsModalOpen(false);
      return;
    }

    // New Invitation Flow -> Supabase row + invite email + shareable link fallback.
    setIsSending(true);
    setLastInviteLink(null);

    try {
      const ownerName = user?.name || (isBn ? 'স্টোর মালিক' : 'Store Owner');

      // Fresh server-side duplicate/existing check (local state may be
      // stale). Fail closed: if we cannot verify, do not create a
      // second invitation/membership for the same email.
      const [freshInvitations, freshMembers] = await Promise.all([
        listInvitations(ownerId),
        listTeamMembers(ownerId),
      ]);
      if (freshMembers.some((m) => m.email.trim().toLowerCase() === cleanEmail)) {
        setFormError(isBn ? `${cleanEmail} ইতিমধ্যে এই স্টোরের অ্যাক্টিভ টিম মেম্বার।` : `${cleanEmail} is already an active team member of this store.`);
        setIsSending(false);
        return;
      }
      const freshInvite = freshInvitations.find(
        (inv) =>
          inv.invitedEmail.trim().toLowerCase() === cleanEmail &&
          (inv.status === 'pending' || inv.status === 'accepted')
      );
      if (freshInvite) {
        setFormError(
          freshInvite.status === 'pending'
            ? isBn
              ? `${cleanEmail}-এর ইতিমধ্যে অপেক্ষমাণ ইনভাইট আছে। ইনভাইট ট্যাব থেকে আবার পাঠান বা প্রত্যাহার করুন।`
              : `${cleanEmail} already has a pending invitation. Resend or revoke it from the Invitations tab.`
            : isBn
              ? `${cleanEmail} ইতিমধ্যে এই স্টোরের ইনভাইট গ্রহণ করেছেন।`
              : `${cleanEmail} has already accepted an invitation to this store.`
        );
        setIsSending(false);
        return;
      }

      // Pass invite-time permissions/name/phone through; older API
      // signatures simply ignore the extra argument.
      const invitation = await (createInvitation as any)(ownerId, cleanEmail, formRole, {
        ...formPermissions,
        permissions: formPermissions,
        customPermissions: formPermissions,
        name: cleanName,
        phone: formPhone.trim(),
      });
      const inviteLink = buildInvitationLink(invitation.token);
      setLastInviteLink({ email: cleanEmail, link: inviteLink });

      const emailResult = await sendTeamInviteEmail({
        to: cleanEmail,
        storeName: settings?.brandName || user?.brandName || (isBn ? 'YearInvo স্টোর' : 'YearInvo Store'),
        inviterName: ownerName,
        role: formRole,
        token: invitation.token,
      });
      setFormSuccess(
        emailResult.sent
          ? isBn
            ? `${cleanEmail}-এ ইনভাইটের ইমেইল পাঠানো হয়েছে — চাইলে নিচের লিংকটাও শেয়ার করতে পারেন।`
            : `Invitation email sent to ${cleanEmail}.`
          : emailResult.reason === 'email_not_configured'
            ? isBn
              ? `${cleanEmail}-এর জন্য ইনভাইট তৈরি হয়েছে। ইমেইল পাঠানোর ব্যবস্থা এখনো সাজানো হয়নি, তাই নিচের লিংকটি তাদের সঙ্গে শেয়ার করুন।`
              : `Invitation created for ${cleanEmail}. Email sending is not configured yet, so share the link below with them.`
            : isBn
              ? `${cleanEmail}-এর জন্য ইনভাইট তৈরি হয়েছে, কিন্তু ইমেইল পাঠানো যায়নি। নিচের লিংকটি তাদের সঙ্গে শেয়ার করুন।`
              : `Invitation created for ${cleanEmail}, but the email could not be sent. Share the link below with them.`
      );

      // Refresh invitations list and local team members
      await fetchInvitations();

      const newMember: TeamMember = {
        id: `team-${Date.now()}`,
        name: cleanName,
        email: cleanEmail,
        phone: formPhone.trim(),
        role: formRole,
        status: 'Invited',
        joinedDate: new Date().toISOString().split('T')[0],
        lastActive: 'Invited',
        invitedBy: ownerName,
        invitationId: invitation.id,
        photoUrl: formPhotoUrl || undefined,
        customPermissions: formPermissions,
      };

      const exists = teamMembers.some((m) => m.email.toLowerCase() === cleanEmail);
      if (!exists) {
        saveTeamMembers([...teamMembers, newMember]);
      }

      setTimeout(() => {
        setIsModalOpen(false);
        setIsSending(false);
        setActiveTab('invitations');
      }, 1200);
    } catch (err: any) {
      setFormError(friendlyError(err.message, 'ইনভাইট তৈরি করা যায়নি। আবার চেষ্টা করুন।', 'Could not create the invitation. Please try again.'));
      setIsSending(false);
    }
  };

  // "Resend" = email the invitation again (link shown/copied as fallback).
  const handleResendInvite = async (invitationId: string, email: string, role?: string) => {
    const token = inviteTokens[invitationId];
    if (!token) {
      setActionNotice({ type: 'error', message: isBn ? 'এই ইনভাইটের লিংক পাওয়া যায়নি। বরং নতুন ইনভাইট তৈরি করুন।' : 'No invitation link found for this invitation. Create a new invitation instead.' });
      return;
    }
    setResendingId(invitationId);
    const link = buildInvitationLink(token);
    setLastInviteLink({ email, link });
    try {
      const emailResult = await sendTeamInviteEmail({
        to: email,
        storeName: settings?.brandName || user?.brandName || (isBn ? 'YearInvo স্টোর' : 'YearInvo Store'),
        inviterName: user?.name || (isBn ? 'স্টোর মালিক' : 'Store Owner'),
        role: role || (isBn ? 'টিম মেম্বার' : 'Team Member'),
        token,
      });
      if (emailResult.sent) {
        setActionNotice({ type: 'success', message: isBn ? `${email}-এ ইনভাইটের ইমেইল আবার পাঠানো হয়েছে।` : `Invitation email re-sent to ${email}.` });
      } else {
        let copied = false;
        try { await navigator.clipboard.writeText(link); copied = true; } catch {}
        setActionNotice({
          type: 'success',
          message: emailResult.reason === 'email_not_configured'
            ? isBn
              ? `ইমেইল পাঠানোর ব্যবস্থা এখনো সাজানো হয়নি। ${email}-এর ইনভাইট লিংক ${copied ? 'কপি করা হয়েছে' : 'নিচে দেখানো হয়েছে'} — তাদের সঙ্গে শেয়ার করুন।`
              : `Email sending is not configured yet. Invitation link for ${email} ${copied ? 'copied' : 'is shown below'} — share it with them.`
            : isBn
              ? `ইমেইল পাঠানো যায়নি। ${email}-এর ইনভাইট লিংক ${copied ? 'কপি করা হয়েছে' : 'নিচে দেখানো হয়েছে'} — তাদের সঙ্গে শেয়ার করুন।`
              : `Email could not be sent. Invitation link for ${email} ${copied ? 'copied' : 'is shown below'} — share it with them.`,
        });
      }
    } finally {
      setResendingId(null);
    }
    setActiveTab('invitations');
  };

  // Copy a pending invitation link (used by the per-row Copy Link button).
  const handleCopyInviteLink = async (invitationId: string, email: string) => {
    const token = inviteTokens[invitationId];
    if (!token) return;
    const link = buildInvitationLink(token);
    setLastInviteLink({ email, link });
    try {
      await navigator.clipboard.writeText(link);
      setCopiedLink(true);
      setActionNotice({ type: 'success', message: isBn ? `${email}-এর ইনভাইট লিংক ক্লিপবোর্ডে কপি করা হয়েছে।` : `Invitation link for ${email} copied to clipboard.` });
      setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      setActionNotice({ type: 'success', message: isBn ? `${email}-এর ইনভাইট লিংক নিচে দেখানো হয়েছে — নিজে কপি করুন।` : `Invitation link for ${email} is shown below — copy it manually.` });
    }
  };

  // Revoke invitation action
  const handleRevokeInvite = async (invitationId: string, name: string) => {
    if (!ownerId) return;
    if (!confirm(isBn ? `আপনি কি নিশ্চিত যে "${name}"-এর ইনভাইট প্রত্যাহার করতে চান? তারা আর এটি গ্রহণ করতে পারবেন না।` : `Are you sure you want to revoke the invitation for "${name}"? They will no longer be able to accept it.`)) {
      return;
    }

    setRevokingId(invitationId);
    setActionNotice(null);

    try {
      await revokeInvitation(invitationId);

      setActionNotice({ type: 'success', message: isBn ? `${name}-এর ইনভাইট প্রত্যাহার করা হয়েছে।` : `Invitation for ${name} has been revoked.` });
      await fetchInvitations();
    } catch (err: any) {
      setActionNotice({ type: 'error', message: friendlyError(err.message, 'ইনভাইট প্রত্যাহার করা যায়নি।', 'Failed to revoke invitation.') });
    } finally {
      setRevokingId(null);
    }
  };

  const handleDeleteMember = async (id: string, name: string) => {
    if (!confirm(isBn ? `আপনি কি নিশ্চিত যে টিম মেম্বার "${name}"-কে ডিলিট করতে চান?` : `Are you sure you want to remove team member "${name}"?`)) return;
    // Merged (Supabase-backed) members must be deleted from team_members too,
    // or the next sync would re-add them to this list.
    const rowId = supabaseRowId(id);
    if (rowId) {
      try {
        await removeTeamMember(rowId);
      } catch (err: any) {
        setActionNotice({ type: 'error', message: friendlyError(err.message, 'টিম মেম্বারকে ডিলিট যায়নি। আবার চেষ্টা করুন।', 'Could not remove the team member. Please try again.') });
        return;
      }
    }
    const updated = teamMembers.filter((m) => m.id !== id);
    saveTeamMembers(updated);
  };

  const handleToggleStatus = async (id: string) => {
    const member = teamMembers.find((m) => m.id === id);
    if (!member) return;
    if (member.status === 'Invited') {
      setActionNotice({
        type: 'error',
        message: isBn ? `${member.name} এখনো ইনভাইট গ্রহণ করেননি, তাই তাকে অ্যাক্টিভ করা যাবে না। ইনভাইট লিংক গ্রহণ করলেই তিনি অটোমেটিকভাবে অ্যাক্টিভ হবেন।` : `${member.name} has not accepted the invitation yet, so they cannot be activated. They become Active automatically when they accept the invite link.`,
      });
      return;
    }
    const nextStatus: 'Active' | 'Disabled' = member.status === 'Active' ? 'Disabled' : 'Active';
    // Keep the Supabase row in step so a disabled member is not re-activated
    // by the next sync (listTeamMembers only returns 'active' rows).
    const rowId = supabaseRowId(id);
    if (rowId) {
      try {
        await updateTeamMemberStatus(rowId, nextStatus === 'Active' ? 'active' : 'disabled');
      } catch (err: any) {
        setActionNotice({ type: 'error', message: friendlyError(err.message, 'টিম মেম্বার আপডেট করা যায়নি। আবার চেষ্টা করুন।', 'Could not update the team member. Please try again.') });
        return;
      }
    }
    const updated = teamMembers.map((m) => {
      if (m.id === id) {
        return { ...m, status: nextStatus };
      }
      return m;
    });
    saveTeamMembers(updated);
  };

  const filteredMembers = teamMembers.filter((m) => {
    const matchesSearch =
      m.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      m.email.toLowerCase().includes(searchQuery.toLowerCase()) ||
      (m.phone && m.phone.includes(searchQuery));
    const matchesRole = roleFilter === 'all' || m.role === roleFilter;
    const matchesStatus = statusFilter === 'all' || m.status === statusFilter;
    return matchesSearch && matchesRole && matchesStatus;
  });

  const filteredInvitations = invitations.filter((inv) => {
    const matchesSearch =
      inv.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      inv.invitedEmail.toLowerCase().includes(searchQuery.toLowerCase());
    const matchesRole = roleFilter === 'all' || inv.role === roleFilter;
    const matchesStatus = statusFilter === 'all' || inv.status === statusFilter;
    return matchesSearch && matchesRole && matchesStatus;
  });

  const activeCount = teamMembers.filter((m) => m.status === 'Active').length;
  const pendingInvitesCount = invitations.filter((i) => i.status === 'pending').length;
  const acceptedInvitesCount = invitations.filter((i) => i.status === 'accepted').length;
  const disabledCount = teamMembers.filter((m) => m.status === 'Disabled').length;

  // Per-member sales summary: match sale.cashierName to member name
  // (case-insensitive). Unmatched names (incl. owner/generic) get own rows.
  const memberSales = useMemo(() => {
    const key = (d: Date) => `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
    const now = new Date(); const todayKey = key(now); const monthKey = todayKey.slice(0,7);
    type Row = { label: string; sub: string; todayAmt:number; todayCnt:number; monthAmt:number; monthCnt:number; allAmt:number; allCnt:number };
    const blank = (label:string, sub:string):Row => ({label,sub,todayAmt:0,todayCnt:0,monthAmt:0,monthCnt:0,allAmt:0,allCnt:0});
    const rows: Row[] = teamMembers.map(m => blank(m.name, `${roleLabel(m.role)} • ${m.email}`));
    const byName = new Map<string, number>(teamMembers.map((m,i)=>[m.name.trim().toLowerCase(), i] as [string, number]));
    const extra = new Map<string, Row>();
    for (const sale of sales || []) {
      const amt = Number(sale.total) || 0;
      const d = new Date(sale.date); const dk = isNaN(d.getTime()) ? '' : key(d);
      const cname = (sale.cashierName || '').trim();
      const idx = byName.get(cname.toLowerCase());
      let row: Row;
      if (idx !== undefined) row = rows[idx];
      else {
        const generic = !cname || ['staff','cashier','store owner','admin owner'].includes(cname.toLowerCase());
        const label = generic ? (isBn ? 'মালিক / অন্যান্য' : 'Owner / Other') : cname;
        if (!extra.has(label)) extra.set(label, blank(label, generic ? (isBn ? 'নাম মেলেনি এমন বিক্রি' : 'Sales with no matching name') : isBn ? 'টিম লিস্টয় নেই' : 'Not in team list'));
        row = extra.get(label)!;
      }
      row.allAmt += amt; row.allCnt += 1;
      if (dk === todayKey) { row.todayAmt += amt; row.todayCnt += 1; }
      if (dk.slice(0,7) === monthKey) { row.monthAmt += amt; row.monthCnt += 1; }
    }
    return [...rows, ...extra.values()].sort((a,b)=>b.allAmt-a.allAmt);
  }, [teamMembers, sales, isBn]);

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="glass-card rounded-3xl p-6 sm:p-8 relative overflow-hidden">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 mb-1.5">
              <span className="text-[11px] font-bold uppercase tracking-wider text-[#ff5c01] bg-[#ff5c01]/10 px-2.5 py-0.5 rounded-full border border-[#ff5c01]/20">
                {isBn ? 'স্টাফবাহিনী ও প্রবেশ কন্ট্রোল' : 'Workforce & Access Control'}
              </span>
            </div>
            <h1 className="text-2xl font-black text-slate-900 dark:text-white flex items-center gap-2.5">
              <Users className="w-6 h-6 text-[#ff5c01]" />
              <span>{isBn ? 'Team Management' : 'Team Management'}</span>
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-xl">
              {isBn ? 'ক্যাশিয়ার, ম্যানেজার ও স্টাফদের ইনভাইট জানান — ইনভাইটের ইমেইল অটোমেটিকভাবে পাঠানো হয়, আর একবার ব্যবহারের লিংকটি নিজেও শেয়ার করতে পারেন।' : 'Invite cashiers, managers, and staff — an invitation email is sent automatically, and you can also share the single-use link yourself.'}
            </p>
          </div>

          <button
            onClick={openAddModal}
            className="px-4 py-2.5 bg-gradient-to-r from-[#ff5c01] to-amber-500 hover:from-[#e05100] hover:to-amber-600 text-white text-xs font-bold rounded-xl shadow-md shadow-[#ff5c01]/20 transition-all flex items-center gap-2 cursor-pointer self-start sm:self-auto"
          >
            <UserPlus className="w-4 h-4" />
            <span>{isBn ? 'টিম মেম্বারকে ইনভাইট জানান' : 'Invite Team Member'}</span>
          </button>
        </div>

        {/* Action Notice Alert */}
        {actionNotice && (
          <div
            className={`mt-4 p-3 rounded-xl border flex items-center justify-between text-xs transition-all ${
              actionNotice.type === 'success'
                ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400'
                : 'bg-rose-500/10 border-rose-500/30 text-rose-400'
            }`}
          >
            <div className="flex items-center gap-2">
              {actionNotice.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 shrink-0" />
              ) : (
                <AlertCircle className="w-4 h-4 shrink-0" />
              )}
              <span>{actionNotice.message}</span>
            </div>
            <button
              onClick={() => setActionNotice(null)}
              className="p-1 hover:bg-white/10 rounded-lg"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Invitation Link Banner — shown after creating / re-copying a link */}
        {lastInviteLink && (
          <div className="mt-4 p-3 rounded-xl border bg-sky-500/10 border-sky-500/30 text-sky-300 text-xs">
            <p className="font-bold text-sky-200">{isBn ? `${lastInviteLink.email}-এর ইনভাইট লিংক (৭ দিন বৈধ)` : `Invitation link for ${lastInviteLink.email} (valid 7 days)`}</p>
            <div className="flex items-center gap-2 mt-1.5">
              <span className="flex-1 min-w-0 font-mono break-all">{lastInviteLink.link}</span>
              <button
                type="button"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(lastInviteLink.link);
                    setCopiedLink(true);
                    setTimeout(() => setCopiedLink(false), 2000);
                  } catch {}
                }}
                className="shrink-0 px-2.5 py-1 bg-sky-500/20 hover:bg-sky-500/30 border border-sky-500/40 rounded-lg text-[11px] font-bold cursor-pointer"
              >
                {copiedLink ? (isBn ? 'কপি হয়েছে!' : 'Copied!') : isBn ? 'লিংক কপি করুন' : 'Copy Link'}
              </button>
              <button
                type="button"
                onClick={() => setLastInviteLink(null)}
                className="shrink-0 p-1 hover:bg-white/10 rounded-lg"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <p className="text-[11px] text-sky-300/70 mt-1">{isBn ? 'এই লিংকটি স্টাফর সঙ্গে নিজেও শেয়ার করতে পারেন।' : 'You can also share this link with the staff member yourself.'}</p>
          </div>
        )}

        {/* Quick Metric Badges */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-6 pt-5 border-t border-slate-200/80 dark:border-slate-800/80">
          <div className="glass-panel rounded-2xl p-3.5">
            <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">{isBn ? 'অ্যাক্টিভ স্টাফ' : 'Active Staff'}</p>
            <p className="text-xl font-bold text-slate-900 dark:text-white mt-0.5">{activeCount}</p>
          </div>
          <div className="glass-panel rounded-2xl p-3.5">
            <p className="text-[11px] font-semibold text-amber-600 dark:text-amber-400">{isBn ? 'অপেক্ষমাণ ইনভাইট' : 'Pending Invites'}</p>
            <p className="text-xl font-bold text-amber-600 dark:text-amber-400 mt-0.5">{pendingInvitesCount}</p>
          </div>
          <div className="glass-panel rounded-2xl p-3.5">
            <p className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">{isBn ? 'গৃহীত ইনভাইট' : 'Accepted Invites'}</p>
            <p className="text-xl font-bold text-emerald-600 dark:text-emerald-400 mt-0.5">{acceptedInvitesCount}</p>
          </div>
          <div className="glass-panel rounded-2xl p-3.5">
            <p className="text-[11px] font-semibold text-rose-600 dark:text-rose-400">{isBn ? 'নিষ্ক্রিয় স্টাফ' : 'Disabled Staff'}</p>
            <p className="text-xl font-bold text-rose-600 dark:text-rose-400 mt-0.5">{disabledCount}</p>
          </div>
        </div>
      </div>

      {/* Sales by Team Member */}
      <div className="glass-card rounded-3xl p-5 sm:p-6">
        <h2 className="text-base font-black text-slate-900 dark:text-white">{isBn ? 'কে কত বিক্রি করেছে' : 'Sales by Team Member'}</h2>
        <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">{isBn ? 'প্রতিটি ইনভয়েসে বিক্রেতার নাম অনুযায়ী হিসাব — আজ, এই মাস ও মোট।' : 'Totals by seller name on each invoice — today, this month and all time.'}</p>
        <div className="mt-4 space-y-2">
          {memberSales.length === 0 && <p className="text-xs text-slate-400">{isBn ? 'এখনো কোনো টিম মেম্বার নেই।' : 'No team members yet.'}</p>}
          {memberSales.map((r) => (
            <div key={r.label + r.sub} className="glass-panel rounded-2xl p-3.5 flex flex-col sm:flex-row sm:items-center gap-3">
              <div className="min-w-0 sm:w-56 shrink-0">
                <p className="text-sm font-bold text-slate-900 dark:text-white truncate">{r.label}</p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">{r.sub}</p>
              </div>
              <div className="grid grid-cols-3 gap-2 flex-1 text-center">
                <div><p className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">{isBn ? 'আজ' : 'Today'}</p><p className="text-sm font-black text-emerald-500">{formatCurrency(r.todayAmt)}</p><p className="text-[10px] text-slate-400">{r.todayCnt} {isBn ? 'ইনভয়েস' : 'invoices'}</p></div>
                <div><p className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">{isBn ? 'এই মাস' : 'This Month'}</p><p className="text-sm font-black text-sky-500">{formatCurrency(r.monthAmt)}</p><p className="text-[10px] text-slate-400">{r.monthCnt} {isBn ? 'ইনভয়েস' : 'invoices'}</p></div>
                <div><p className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">{isBn ? 'মোট' : 'All Time'}</p><p className="text-sm font-black text-[#ff5c01]">{formatCurrency(r.allAmt)}</p><p className="text-[10px] text-slate-400">{r.allCnt} {isBn ? 'ইনভয়েস' : 'invoices'}</p></div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Tabs Switcher */}
      <div className="flex items-center gap-2 border-b border-slate-200 dark:border-slate-800 pb-2">
        <button
          onClick={() => {
            setActiveTab('members');
            syncAcceptedMembers();
          }}
          className={`px-4 py-2 text-xs font-bold rounded-xl transition-all cursor-pointer flex items-center gap-2 ${
            activeTab === 'members'
              ? 'bg-[#ff5c01] text-white shadow-sm'
              : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
          }`}
        >
          <Users className="w-4 h-4" />
          <span>{isBn ? 'অ্যাক্টিভ স্টাফ মেম্বার' : 'Active Staff Members'} ({teamMembers.length})</span>
        </button>

        <button
          onClick={() => {
            setActiveTab('invitations');
            fetchInvitations();
          }}
          className={`px-4 py-2 text-xs font-bold rounded-xl transition-all cursor-pointer flex items-center gap-2 ${
            activeTab === 'invitations'
              ? 'bg-[#ff5c01] text-white shadow-sm'
              : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
          }`}
        >
          <Mail className="w-4 h-4" />
          <span>{isBn ? 'ইনভাইট' : 'Invitations'} ({invitations.length})</span>
          {pendingInvitesCount > 0 && (
            <span className="w-2 h-2 rounded-full bg-amber-400 animate-pulse" />
          )}
        </button>

        <button
          onClick={() => { setActiveTab('devices'); void refreshDevices?.(); }}
          className={`px-4 py-2 text-xs font-bold rounded-xl transition-all cursor-pointer flex items-center gap-2 ${
            activeTab === 'devices'
              ? 'bg-[#ff5c01] text-white shadow-sm'
              : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
          }`}
        >
          <Smartphone className="w-4 h-4" />
          <span>{isBn ? 'ডিভাইস অ্যাপ্রুভাল' : 'Device Authorization'} ({devices?.length || 0})</span>
          {(devices || []).some((d: any) => String(d.status).toLowerCase() === 'pending') && (
            <span className="w-2 h-2 rounded-full bg-amber-400 animate-pulse" />
          )}
        </button>
      </div>

      {/* Filter & Search Bar */}
      <div className="glass-card rounded-2xl p-4 flex flex-col sm:flex-row items-center gap-3 justify-between">
        <div className="relative w-full sm:w-80">
          <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={isBn ? 'নাম বা ইমেইল দিয়ে খুঁজুন...' : 'Search by name or email...'}
            className="w-full bg-slate-100/80 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700/80 rounded-xl pl-9 pr-4 py-2 text-xs text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:border-[#ff5c01]"
          />
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto">
          <select
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value)}
            className="bg-slate-100/80 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700/80 text-xs text-slate-800 dark:text-slate-200 rounded-xl px-3 py-2 focus:outline-none focus:border-[#ff5c01] cursor-pointer"
          >
            <option value="all">{isBn ? 'সব রোল' : 'All Roles'}</option>
            <option value="Owner">{roleLabel('Owner')}</option>
            <option value="Manager">{roleLabel('Manager')}</option>
            <option value="Cashier">{roleLabel('Cashier')}</option>
            <option value="Inventory Manager">{roleLabel('Inventory Manager')}</option>
            <option value="Accountant">{roleLabel('Accountant')}</option>
            <option value="Custom Role">{roleLabel('Custom Role')}</option>
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="bg-slate-100/80 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700/80 text-xs text-slate-800 dark:text-slate-200 rounded-xl px-3 py-2 focus:outline-none focus:border-[#ff5c01] cursor-pointer"
          >
            <option value="all">{isBn ? 'সব অবস্থা' : 'All Status'}</option>
            {activeTab === 'members' ? (
              <>
                <option value="Active">{statusLabel('Active')}</option>
                <option value="Invited">{statusLabel('Invited')}</option>
                <option value="Disabled">{statusLabel('Disabled')}</option>
              </>
            ) : (
              <>
                <option value="pending">{statusLabel('pending')}</option>
                <option value="accepted">{statusLabel('accepted')}</option>
                <option value="expired">{statusLabel('expired')}</option>
                <option value="revoked">{statusLabel('revoked')}</option>
              </>
            )}
          </select>
        </div>
      </div>

      {/* TAB 1: Staff Members Grid */}
      {activeTab === 'members' && (
        <>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {filteredMembers.map((member) => {
              const isOwner = member.role === 'Owner';
              return (
                <div
                  key={member.id}
                  className={`glass-card glass-hover rounded-2xl p-5 flex flex-col justify-between transition-all relative ${
                    member.status === 'Disabled'
                      ? 'border-rose-900/40 opacity-70'
                      : ''
                  }`}
                >
                  <div>
                    {/* Card Top Row */}
                    <div className="flex items-start justify-between gap-2 mb-3">
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-[#ff5c01] to-amber-500 flex items-center justify-center font-bold text-white text-base shadow-sm overflow-hidden shrink-0">
                          {member.photoUrl ? (
                            <img src={member.photoUrl} alt={member.name} className="w-full h-full object-cover" />
                          ) : (
                            member.name.charAt(0).toUpperCase()
                          )}
                        </div>
                        <div>
                          <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                            <span>{member.name}</span>
                            {isOwner && <ShieldCheck className="w-4 h-4 text-[#ff5c01]" />}
                          </h3>
                          <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 block mt-0.5">
                            {roleLabel(member.role)}
                          </span>
                        </div>
                      </div>

                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                          member.status === 'Active'
                            ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20'
                            : member.status === 'Invited'
                            ? 'bg-amber-500/10 text-amber-400 border border-amber-500/20'
                            : 'bg-rose-500/10 text-rose-400 border border-rose-500/20'
                        }`}
                      >
                        {statusLabel(member.status)}
                      </span>
                    </div>

                    {/* Contact Details */}
                    <div className="space-y-1.5 py-3 border-y border-slate-800 text-xs text-slate-300">
                      <div className="flex items-center gap-2">
                        <Mail className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                        <span className="truncate">{member.email}</span>
                      </div>
                      {member.phone && (
                        <div className="flex items-center gap-2">
                          <Phone className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                          <span>{member.phone}</span>
                        </div>
                      )}
                      <div className="flex items-center gap-2 text-slate-400 text-[11px]">
                        <Calendar className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                        <span>{isBn ? 'যোগ দিয়েছেন:' : 'Joined:'} {member.joinedDate}</span>
                      </div>
                    </div>

                    {/* Permissions Summary Pills */}
                    <div className="mt-3">
                      <p className="text-[10px] font-bold uppercase text-slate-400 mb-1.5">
                        {isBn ? 'প্রবেশের পরিধি' : 'Access Scope'}
                      </p>
                      <div className="flex flex-wrap gap-1">
                        {isOwner ? (
                          <span className="text-[10px] px-2 py-0.5 rounded-md bg-[#ff5c01]/15 text-[#ff5c01] font-bold">
                            {isBn ? 'পূর্ণ প্রশাসক প্রবেশ' : 'Full Administrator Access'}
                          </span>
                        ) : (
                          <>
                            <span className="text-[10px] px-2 py-0.5 rounded-md bg-slate-800 text-slate-300">
                              {roleLabel(member.role)} {isBn ? 'প্রিসেট' : 'Preset'}
                            </span>
                            {member.customPermissions?.payroll && (
                              <span className="text-[10px] px-2 py-0.5 rounded-md bg-purple-500/15 text-purple-300 font-semibold">
                                {isBn ? 'বেতন' : 'Payroll'}
                              </span>
                            )}
                            {member.customPermissions?.pos && (
                              <span className="text-[10px] px-2 py-0.5 rounded-md bg-blue-500/15 text-blue-300 font-semibold">
                                {isBn ? 'POS কাউন্টার' : 'POS Counter'}
                              </span>
                            )}
                            {member.customPermissions?.expenses && (
                              <span className="text-[10px] px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-300 font-semibold">
                                {isBn ? 'খরচ' : 'Expenses'}
                              </span>
                            )}
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Action Buttons */}
                  {!isOwner && (
                    <div className="mt-4 pt-3 border-t border-slate-800 flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => handleToggleStatus(member.id)}
                        className={`text-xs font-semibold px-2.5 py-1.5 rounded-xl border transition-colors flex items-center gap-1.5 cursor-pointer ${
                          member.status === 'Active'
                            ? 'border-amber-700/50 bg-amber-950/20 text-amber-300 hover:bg-amber-900/30'
                            : 'border-emerald-700/50 bg-emerald-950/20 text-emerald-300 hover:bg-emerald-900/30'
                        }`}
                      >
                        {member.status === 'Active' ? (
                          <>
                            <UserX className="w-3.5 h-3.5" />
                            <span>{isBn ? 'নিষ্ক্রিয় করুন' : 'Disable'}</span>
                          </>
                        ) : member.status === 'Invited' ? (
                          <>
                            <Clock className="w-3.5 h-3.5" />
                            <span>{isBn ? 'গ্রহণের অপেক্ষায়' : 'Awaiting Acceptance'}</span>
                          </>
                        ) : (
                          <>
                            <UserCheck className="w-3.5 h-3.5" />
                            <span>{isBn ? 'অ্যাক্টিভ করুন' : 'Activate'}</span>
                          </>
                        )}
                      </button>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openEditModal(member)}
                          className="p-1.5 text-slate-300 hover:text-white hover:bg-slate-800 rounded-xl transition-colors cursor-pointer"
                          aria-label={isBn ? 'পারমিশন এডিট করুন' : 'Edit Permissions'} title={isBn ? 'পারমিশন এডিট করুন' : 'Edit Permissions'}
                        >
                          <Edit2 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteMember(member.id, member.name)}
                          className="p-1.5 text-rose-400 hover:text-rose-300 hover:bg-rose-950/30 rounded-xl transition-colors cursor-pointer"
                          aria-label={isBn ? 'মেম্বার ডিলিট করুন' : 'Delete Member'} title={isBn ? 'মেম্বার ডিলিট করুন' : 'Delete Member'}
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {filteredMembers.length === 0 && (
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-12 text-center">
              <Users className="w-12 h-12 text-slate-600 mx-auto mb-3" />
              <h3 className="text-base font-bold text-white">{isBn ? 'কোনো টিম মেম্বার পাওয়া যায়নি' : 'No Team Members Found'}</h3>
              <p className="text-xs text-slate-400 mt-1 max-w-sm mx-auto">
                {isBn ? 'খোঁজার শর্ত বদলে দেখুন অথবা ইনভাইট লিংক তৈরি করতে "টিম মেম্বারকে ইনভাইট জানান" চাপুন।' : 'Try adjusting your search criteria or click "Invite Team Member" to create an invitation link.'}
              </p>
            </div>
          )}
        </>
      )}

      {/* TAB 3: Device Authorization — owner approves staff POS devices */}
      {activeTab === 'devices' && (
        <div className="space-y-3">
          <div className="glass-card rounded-2xl p-4 flex items-center justify-between gap-3">
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {isBn ? 'ক্যাশিয়ার বা স্টাফ POS ও কুইক সেল ব্যবহার করতে হলে তাদের ডিভাইস এখানে অ্যাপ্রুভাল করতে হবে। স্টাফ অনুরোধ পাঠালে এখানে অপেক্ষমাণ দেখাবে।' : 'Cashier/staff devices must be approved here before they can use POS and Quick Sale. Staff requests appear here as Pending.'}
            </p>
            <button onClick={() => void refreshDevices?.()} className="shrink-0 px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-bold cursor-pointer flex items-center gap-1.5">
              <RotateCw className="w-3.5 h-3.5" /> {isBn ? 'আপডেট করুন' : 'Refresh'}
            </button>
          </div>
          {(!devices || devices.length === 0) ? (
            <div className="glass-card rounded-2xl p-8 text-center text-xs text-slate-400">
              {isBn ? 'এখনো কোনো ডিভাইস অনুরোধ আসেনি। ক্যাশিয়ার POS বা কুইক সেল খুলে ডিভাইস অ্যাপ্রুভালের অনুরোধ চাপলে এখানে আসবে।' : 'No device requests yet. When a cashier opens POS/Quick Sale and taps Request Device Authorization, it will appear here.'}
            </div>
          ) : devices.map((d: any) => {
            const st = String(d.status || 'Pending');
            const isPending = st.toLowerCase() === 'pending';
            const isApproved = st.toLowerCase() === 'approved';
            return (
              <div key={d.id || d.deviceId} className="glass-card rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center gap-3 justify-between">
                <div className="min-w-0">
                  <p className="text-sm font-bold text-slate-900 dark:text-white truncate">{d.deviceName || (isBn ? 'ডিভাইস' : 'Device')} <span className={`ml-1 text-[10px] font-black px-2 py-0.5 rounded-full ${isApproved ? 'bg-emerald-500/10 text-emerald-500' : isPending ? 'bg-amber-500/10 text-amber-500' : 'bg-rose-500/10 text-rose-500'}`}>{statusLabel(st)}</span></p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 truncate">{d.employeeName || d.userName || ''} ({roleLabel(d.employeeRole || d.userRole || 'Staff')}) • {d.employeeEmail || d.userEmail || ''}</p>
                  <p className="text-[11px] text-slate-400 truncate">{d.deviceType || ''} {d.browser || ''} {d.os || ''}{d.notes ? ` • ${d.notes}` : ''}</p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {!isApproved && (
                    <button onClick={() => void approveDevice(d.deviceId || d.id)} className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black cursor-pointer">{isBn ? 'অ্যাপ্রুভাল করুন' : 'Approve'}</button>
                  )}
                  {isApproved && (
                    <button onClick={() => void revokeDevice(d.deviceId || d.id)} className="px-3.5 py-2 rounded-xl bg-rose-600/10 border border-rose-500/30 text-rose-500 text-xs font-black cursor-pointer">{isBn ? 'প্রত্যাহার করুন' : 'Revoke'}</button>
                  )}
                  <button onClick={() => void deleteDevice(d.deviceId || d.id)} className="p-2 rounded-xl text-slate-400 hover:text-rose-500 cursor-pointer" title={isBn ? 'ডিভাইস রেকর্ড ডিলিট করুন' : 'Delete device record'}><Trash2 className="w-4 h-4" /></button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* TAB 2: Invitations List */}
      {activeTab === 'invitations' && (
        <div className="space-y-4">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden shadow-lg">
            <div className="p-4 border-b border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Mail className="w-4 h-4 text-[#ff5c01]" />
                <h3 className="text-sm font-bold text-white">{isBn ? 'ইনভাইট' : 'Invitations'}</h3>
              </div>
              <button
                onClick={fetchInvitations}
                disabled={loadingInvitations}
                className="text-xs font-semibold text-slate-400 hover:text-white flex items-center gap-1.5 py-1 px-2.5 rounded-lg hover:bg-slate-800 transition-colors"
              >
                <RotateCw className={`w-3.5 h-3.5 ${loadingInvitations ? 'animate-spin' : ''}`} />
                <span>{isBn ? 'আপডেট করুন' : 'Refresh'}</span>
              </button>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs text-slate-300">
                <thead className="bg-slate-850 text-slate-400 uppercase text-[10px] font-bold border-b border-slate-800">
                  <tr>
                    <th className="py-3 px-4">{isBn ? 'আমন্ত্রিত মেম্বার' : 'Invited Member'}</th>
                    <th className="py-3 px-4">{isBn ? 'ইমেইল' : 'Email'}</th>
                    <th className="py-3 px-4">{isBn ? 'রোল' : 'Role'}</th>
                    <th className="py-3 px-4">{isBn ? 'অবস্থা' : 'Status'}</th>
                    <th className="py-3 px-4">{isBn ? 'পাঠানোর তারিখ' : 'Sent Date'}</th>
                    <th className="py-3 px-4">{isBn ? 'মেয়াদ শেষ' : 'Expires'}</th>
                    <th className="py-3 px-4 text-right">{isBn ? 'কাজ' : 'Actions'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800">
                  {filteredInvitations.map((inv) => {
                    const isPending = inv.status === 'pending';
                    const isExpired = inv.status === 'expired';
                    const isAccepted = inv.status === 'accepted';
                    const isRevoked = inv.status === 'revoked';

                    return (
                      <tr key={inv.id} className="hover:bg-slate-800/40 transition-colors">
                        <td className="py-3 px-4 font-bold text-white">
                          {inv.name}
                        </td>
                        <td className="py-3 px-4 font-mono text-slate-300">
                          {inv.invitedEmail}
                        </td>
                        <td className="py-3 px-4">
                          <span className="font-semibold text-[#ff5c01] bg-[#ff5c01]/10 px-2 py-0.5 rounded-md border border-[#ff5c01]/20">
                            {roleLabel(inv.role)}
                          </span>
                        </td>
                        <td className="py-3 px-4">
                          {isPending && (
                            <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-full bg-amber-500/10 text-amber-400 border border-amber-500/20">
                              <Clock className="w-3 h-3" />
                              <span>{statusLabel('pending')}</span>
                            </span>
                          )}
                          {isAccepted && (
                            <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                              <Check className="w-3 h-3" />
                              <span>{statusLabel('accepted')}</span>
                            </span>
                          )}
                          {isExpired && (
                            <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-full bg-slate-500/10 text-slate-400 border border-slate-500/20">
                              <Clock className="w-3 h-3" />
                              <span>{statusLabel('expired')}</span>
                            </span>
                          )}
                          {isRevoked && (
                            <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-full bg-rose-500/10 text-rose-400 border border-rose-500/20">
                              <Ban className="w-3 h-3" />
                              <span>{statusLabel('revoked')}</span>
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-slate-400">
                          {new Date(inv.createdAt).toLocaleDateString(isBn ? 'bn-BD' : 'en-US')}
                        </td>
                        <td className="py-3 px-4 text-slate-400">
                          {new Date(inv.expiresAt).toLocaleDateString(isBn ? 'bn-BD' : 'en-US')}
                        </td>
                        <td className="py-3 px-4 text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            {(isPending || isExpired) && (
                              <button
                                onClick={() => handleResendInvite(inv.id, inv.invitedEmail, inv.role)}
                                disabled={resendingId === inv.id}
                                className="px-2.5 py-1 bg-amber-500/10 hover:bg-amber-500/20 text-amber-300 border border-amber-500/30 rounded-lg text-[11px] font-semibold flex items-center gap-1 transition-all cursor-pointer disabled:opacity-50"
                                aria-label={isBn ? 'ইনভাইটের ইমেইল আবার পাঠান' : 'Resend the invitation email'} title={isBn ? 'ইনভাইটের ইমেইল আবার পাঠান' : 'Resend the invitation email'}
                              >
                                {resendingId === inv.id ? (
                                  <Loader2 className="w-3 h-3 animate-spin" />
                                ) : (
                                  <RotateCw className="w-3 h-3" />
                                )}
                                <span>{isBn ? 'আবার পাঠান' : 'Resend'}</span>
                              </button>
                            )}

                            {isPending && (
                              <button
                                onClick={() => handleCopyInviteLink(inv.id, inv.invitedEmail)}
                                className="px-2.5 py-1 bg-sky-500/10 hover:bg-sky-500/20 text-sky-300 border border-sky-500/30 rounded-lg text-[11px] font-semibold flex items-center gap-1 transition-all cursor-pointer"
                                aria-label={isBn ? 'নিজে শেয়ার করতে ইনভাইট লিংক কপি করুন' : 'Copy the invitation link to share it yourself'} title={isBn ? 'নিজে শেয়ার করতে ইনভাইট লিংক কপি করুন' : 'Copy the invitation link to share it yourself'}
                              >
                                <span>{isBn ? 'লিংক কপি করুন' : 'Copy Link'}</span>
                              </button>
                            )}

                            {isPending && (
                              <button
                                onClick={() => handleRevokeInvite(inv.id, inv.name)}
                                disabled={revokingId === inv.id}
                                className="px-2.5 py-1 bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 border border-rose-500/30 rounded-lg text-[11px] font-semibold flex items-center gap-1 transition-all cursor-pointer disabled:opacity-50"
                                aria-label={isBn ? 'ইনভাইট প্রত্যাহার করুন' : 'Revoke invitation'} title={isBn ? 'ইনভাইট প্রত্যাহার করুন' : 'Revoke invitation'}
                              >
                                {revokingId === inv.id ? (
                                  <Loader2 className="w-3 h-3 animate-spin" />
                                ) : (
                                  <Ban className="w-3 h-3" />
                                )}
                                <span>{isBn ? 'প্রত্যাহার করুন' : 'Revoke'}</span>
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {filteredInvitations.length === 0 && (
              <div className="p-10 text-center text-slate-500">
                <Inbox className="w-10 h-10 mx-auto mb-2 text-slate-600" />
                <p className="text-xs font-semibold text-slate-400">{isBn ? 'কোনো ইনভাইট পাওয়া যায়নি।' : 'No invitations found.'}</p>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  {isBn ? 'নতুন স্টাফর জন্য ইনভাইট লিংক তৈরি করতে "টিম মেম্বারকে ইনভাইট জানান" চাপুন।' : 'Click "Invite Team Member" to create an invitation link for a new staff member.'}
                </p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Invite / Edit Member Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-slate-950/80 backdrop-blur-xs overflow-y-auto">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-3xl overflow-hidden shadow-2xl my-auto text-slate-200">
            {/* Modal Header */}
            <div className="p-6 border-b border-slate-800 flex items-center justify-between bg-slate-900">
              <div>
                <h2 className="text-lg font-bold text-white flex items-center gap-2">
                  {editingMember ? (
                    <>
                      <Key className="w-5 h-5 text-[#ff5c01]" />
                      <span>{isBn ? 'স্টাফর পারমিশন এডিট করুন' : 'Edit Staff Permissions'}</span>
                    </>
                  ) : (
                    <>
                      <Send className="w-5 h-5 text-[#ff5c01]" />
                      <span>{isBn ? 'নতুন টিম মেম্বারকে ইনভাইট জানান' : 'Invite New Team Member'}</span>
                    </>
                  )}
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  {editingMember
                    ? isBn
                      ? 'এই স্টাফর কাস্টম পারমিশন আপডেট করুন।'
                      : 'Update custom permission flags for this staff member.'
                    : isBn
                      ? 'ইনভাইটের ইমেইল পাঠানো হবে, আর নিজে শেয়ার করার জন্য একবার ব্যবহারের লিংকও তৈরি হবে।'
                      : 'An invitation email will be sent, and a single-use link will also be created so you can share it yourself.'}
                </p>
              </div>
              <button aria-label={isBn ? 'বন্ধ করুন' : 'Close'}
                onClick={() => setIsModalOpen(false)}
                disabled={isSending}
                className="p-2 text-slate-400 hover:text-white hover:bg-slate-800 rounded-xl transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Error / Success Banners */}
            {formError && (
              <div className="mx-6 mt-4 p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs flex items-start gap-2">
                <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                <span>{formError}</span>
              </div>
            )}

            {formSuccess && (
              <div className="mx-6 mt-4 p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-xs flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                <span>{formSuccess}</span>
              </div>
            )}

            {formSuccess && lastInviteLink && (
              <div className="mx-6 mt-3 p-3 rounded-xl bg-sky-500/10 border border-sky-500/30 text-sky-300 text-xs">
                <p className="font-bold text-sky-200">{isBn ? 'ইনভাইট লিংক (৭ দিন বৈধ) — কপি করে শেয়ার করুন:' : 'Invitation link (valid 7 days) — copy and share it:'}</p>
                <div className="flex items-center gap-2 mt-1.5">
                  <span className="flex-1 min-w-0 font-mono break-all">{lastInviteLink.link}</span>
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(lastInviteLink.link);
                        setCopiedLink(true);
                        setTimeout(() => setCopiedLink(false), 2000);
                      } catch {}
                    }}
                    className="shrink-0 px-2.5 py-1 bg-sky-500/20 hover:bg-sky-500/30 border border-sky-500/40 rounded-lg text-[11px] font-bold cursor-pointer"
                  >
                    {copiedLink ? (isBn ? 'কপি হয়েছে!' : 'Copied!') : isBn ? 'লিংক কপি করুন' : 'Copy Link'}
                  </button>
                </div>
              </div>
            )}

            <form onSubmit={handleSaveMember}>
              <div className="p-6 max-h-[65vh] overflow-y-auto custom-scrollbar space-y-6">
                {/* Basic Info */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1">
                      {isBn ? 'পূর্ণ নাম *' : 'Full Name *'}
                    </label>
                    <input
                      type="text"
                      required
                      value={formName}
                      onChange={(e) => setFormName(e.target.value)}
                      placeholder={isBn ? 'যেমন: তানভীর আহমেদ' : 'e.g. Tanvir Ahmed'}
                      className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-[#ff5c01]"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1">
                      {isBn ? 'ইমেইল ঠিকানা (প্রাপক) *' : 'Email Address (Recipient) *'}
                    </label>
                    <input
                      type="email"
                      required
                      value={formEmail}
                      onChange={(e) => setFormEmail(e.target.value)}
                      disabled={Boolean(editingMember)}
                      title={editingMember ? (isBn ? 'ইমেইল মেম্বারের লগইন পরিচয়, বদলানো যাবে না' : 'Email is the member sign-in identity and cannot be changed') : undefined}
                      placeholder="staff@store.com"
                      className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-[#ff5c01]"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1">
                      {isBn ? 'স্টাফর ছবি (ঐচ্ছিক)' : 'Staff Photo (Optional)'}
                    </label>
                    <div className="flex items-center gap-3">
                      <div className="w-11 h-11 rounded-xl bg-slate-800 border border-slate-700 overflow-hidden flex items-center justify-center text-slate-400 shrink-0">
                        {formPhotoUrl ? <img src={formPhotoUrl} alt={isBn ? 'স্টাফ' : 'Staff'} className="w-full h-full object-cover" /> : <Camera className="w-5 h-5" />}
                      </div>
                      <label className="px-3 py-2 bg-slate-800 border border-slate-700 rounded-xl text-xs font-bold text-white cursor-pointer hover:border-[#ff5c01]">
                        {photoBusy ? (isBn ? 'প্রক্রিয়া হচ্ছে...' : 'Processing...') : formPhotoUrl ? (isBn ? 'ছবি বদলান' : 'Change Photo') : isBn ? 'ছবি আপলোড করুন' : 'Upload Photo'}
                        <input type="file" accept="image/*" className="hidden" disabled={photoBusy}
                          onChange={(e) => { void handlePhotoPick(e.target.files?.[0]); e.target.value = ''; }} />
                      </label>
                      {formPhotoUrl && (
                        <button type="button" onClick={() => setFormPhotoUrl('')} className="text-xs font-bold text-rose-400 cursor-pointer">{isBn ? 'ডিলিট করুন' : 'Remove'}</button>
                      )}
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1">
                      {isBn ? 'ফোন নম্বর (ঐচ্ছিক)' : 'Phone Number (Optional)'}
                    </label>
                    <input
                      type="text"
                      value={formPhone}
                      onChange={(e) => setFormPhone(e.target.value)}
                      placeholder={isBn ? '+৮৮০ ১৭০০ ০০০০০০' : '+880 1700 000000'}
                      className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-[#ff5c01]"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1">
                      {isBn ? 'নির্ধারিত রোল *' : 'Assigned Role *'}
                    </label>
                    <select
                      value={formRole}
                      onChange={(e) => handleRoleChange(e.target.value as TeamRole)}
                      className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-[#ff5c01] cursor-pointer"
                    >
                      <option value="Cashier">{isBn ? 'ক্যাশিয়ার (পয়েন্ট অব সেল, রসিদ ও কুইক সেল)' : 'Cashier (Point of Sale, Receipts & Quick Sale)'}</option>
                      <option value="Manager">{isBn ? 'ম্যানেজার (ম্যানেজমেন্ট, স্টক ও কাস্টমার)' : 'Manager (Operations, Stock & Customers)'}</option>
                      <option value="Inventory Manager">{isBn ? 'স্টক ম্যানেজার (স্টক, প্রোডাক্ট ও সাপ্লায়ার)' : 'Inventory Manager (Stock, Products & Suppliers)'}</option>
                      <option value="Accountant">{isBn ? 'অ্যাকাউন্ট্যান্ট (বিক্রি রিপোর্ট, খরচ ও বেতন)' : 'Accountant (Sales Reports, Expenses & Payroll)'}</option>
                      <option value="Custom Role">{isBn ? 'কাস্টম রোল (সূক্ষ্ম সুইচ)' : 'Custom Role (Fine-grained toggles)'}</option>
                    </select>
                  </div>
                </div>

                {/* Role description info banner */}
                <div className="bg-slate-800/60 border border-slate-700/60 rounded-xl p-3.5 flex items-start gap-2.5 text-xs text-slate-300">
                  <Info className="w-4 h-4 text-[#ff5c01] shrink-0 mt-0.5" />
                  <div>
                    <p className="font-semibold text-white">{isBn ? 'প্রিসেট প্রয়োগ করা হয়েছে:' : 'Preset Applied:'} {roleLabel(formRole)}</p>
                    <p className="text-slate-400 mt-0.5">
                      {isBn ? 'নিচে প্রতিটি পারমিশন আলাদাভাবে সাজাতে পারেন। কাস্টম সুইচ রোলের ডিফল্টকে ছাপিয়ে যাবে।' : 'You can customize individual permission flags below. Custom toggles will override the base role default.'}
                    </p>
                  </div>
                </div>

                {/* Granular Permissions Section */}
                <div className="space-y-4">
                  <h4 className="text-xs font-bold text-white uppercase tracking-wider">
                    {isBn ? 'সূক্ষ্ম প্রবেশ পারমিশন' : 'Granular Access Permissions'}
                  </h4>

                  <div className="space-y-4">
                    {PERMISSION_GROUPS.map((group) => (
                      <div
                        key={group.name}
                        className="bg-slate-850 border border-slate-800 rounded-xl p-4"
                      >
                        <h5 className="text-xs font-bold text-slate-200 mb-3 flex items-center justify-between">
                          <span>{isBn ? group.bnName : group.name}</span>
                        </h5>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          {group.keys.map((permKey) => {
                            const isGranted = Boolean(formPermissions[permKey]);
                            const desc = isBn ? group.descriptionsBn[permKey] : group.descriptions[permKey];

                            return (
                              <label
                                key={permKey}
                                className={`flex items-start gap-2.5 p-2.5 rounded-lg border transition-all cursor-pointer select-none ${
                                  isGranted
                                    ? 'bg-[#ff5c01]/10 border-[#ff5c01]/40 text-white'
                                    : 'bg-slate-800/40 border-slate-700/40 text-slate-400 hover:bg-slate-800'
                                }`}
                              >
                                <input
                                  type="checkbox"
                                  checked={isGranted}
                                  onChange={() => handlePermissionToggle(permKey)}
                                  className="mt-0.5 rounded text-[#ff5c01] focus:ring-[#ff5c01]"
                                />
                                <div className="flex-1">
                                  <p className="text-xs font-semibold capitalize text-slate-100">
                                    {permLabel(permKey)}
                                  </p>
                                  {desc && (
                                    <p className="text-[11px] text-slate-400 mt-0.5 line-clamp-1">
                                      {desc}
                                    </p>
                                  )}
                                </div>
                              </label>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* Modal Footer */}
              <div className="p-5 border-t border-slate-800 bg-slate-900 flex items-center justify-end gap-2.5">
                <button aria-label={isBn ? 'বন্ধ করুন' : 'Close'}
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  disabled={isSending}
                  className="px-4 py-2 rounded-xl border border-slate-700 text-xs font-semibold text-slate-300 hover:bg-slate-800 transition-colors cursor-pointer"
                >
                  {isBn ? 'বাতিল' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  disabled={isSending}
                  className="px-5 py-2 rounded-xl bg-gradient-to-r from-[#ff5c01] to-amber-500 hover:from-[#e05100] hover:to-amber-600 disabled:opacity-50 text-xs font-bold text-white shadow-md shadow-[#ff5c01]/20 transition-all flex items-center gap-2 cursor-pointer"
                >
                  {isSending ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>{editingMember ? (isBn ? 'সেভ করা হচ্ছে...' : 'Saving...') : isBn ? 'ইনভাইট তৈরি করা হচ্ছে...' : 'Creating Invitation...'}</span>
                    </>
                  ) : (
                    <>
                      <Send className="w-3.5 h-3.5" />
                      <span>{editingMember ? (isBn ? 'পারমিশন সেভ করুন' : 'Save Permissions') : isBn ? 'ইনভাইট লিংক তৈরি করুন' : 'Create Invite Link'}</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
