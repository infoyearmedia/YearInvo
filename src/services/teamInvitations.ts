import { supabase } from '../lib/supabase';
import type { TeamInvitation, TeamMember, TeamPermissions, TeamRole } from '../types';

/**
 * Supabase-native team invitations.
 *
 * Replaces the dead /api/team/* flow (server.ts is never deployed).
 * Invitation email goes through the Vercel function
 * /api/send-team-invite (Resend); the shareable link
 * (buildInvitationLink) always remains as a fallback.
 *
 * Table: public.team_invitations
 *   id TEXT PK, owner_id TEXT -> users(id), email TEXT, role TEXT,
 *   token TEXT UNIQUE, status TEXT (pending/accepted/revoked/expired),
 *   created_at TIMESTAMPTZ, expires_at TIMESTAMPTZ,
 *   accepted_by TEXT, accepted_at TIMESTAMPTZ
 * (see supabase/migration-2026-11-17-audit-fixes.sql)
 *
 * Invitations carry name/phone/custom permissions (columns added
 * by migration-2026-12-27-security.sql) so the exact role and
 * permissions the owner picked are what the member gets.
 * Lookup/accept go through SECURITY DEFINER RPCs: under strict
 * RLS an invitee cannot read the invitation row by token, and
 * only the invited email may accept. Direct-table fallbacks
 * remain for the pre-migration database.
 */

export const INVITATION_TTL_DAYS = 7;

export interface TeamInvitationRow {
  id: string;
  owner_id: string;
  email: string;
  role: string;
  token: string;
  status: 'pending' | 'accepted' | 'revoked' | 'expired';
  created_at: string;
  expires_at: string | null;
  accepted_by: string | null;
  accepted_at: string | null;
  permissions?: Partial<TeamPermissions> | null;
  name?: string | null;
  phone?: string | null;
}

export interface CreateInvitationOptions {
  permissions?: Partial<TeamPermissions>;
  name?: string;
  phone?: string;
}

export type InvitationListItem = TeamInvitation & { token: string };

export interface InvitationDetails {
  valid: boolean;
  id?: string;
  ownerId?: string;
  status: 'pending' | 'accepted' | 'expired' | 'revoked' | 'not_found';
  storeName?: string;
  invitedEmail?: string;
  /** Display name — derived from the email, the table stores no name. */
  name?: string;
  role?: string;
  permissions?: Partial<TeamPermissions>;
  phone?: string;
  invitedByName?: string;
  expiresAt?: string;
  error?: string;
}

export interface AcceptInvitationOptions {
  name?: string;
  email?: string;
  phone?: string;
  permissions?: Partial<TeamPermissions>;
}

/** Shareable link the owner sends to the invitee. App.tsx routes ?token= to AcceptInvitationView. */
export const buildInvitationLink = (token: string): string => {
  const origin =
    typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : 'https://yearinvo.store';
  return `${origin}/?token=${encodeURIComponent(token)}`;
};

export interface SendInviteEmailResult {
  sent: boolean;
  /** 'email_not_configured' when RESEND_API_KEY is missing on the server. */
  reason?: string;
}

/**
 * Ask the serverless endpoint to email the invitation. Never throws:
 * the caller falls back to sharing the link when sent=false.
 * The emailed link always points at yearinvo.store (the API rejects
 * any other origin), even when the app runs on the desktop/localhost.
 */
export const sendTeamInviteEmail = async (params: {
  to: string;
  storeName: string;
  inviterName: string;
  role: string;
  token: string;
}): Promise<SendInviteEmailResult> => {
  try {
    const { data } = await supabase.auth.getSession();
    const accessToken = data.session?.access_token;
    if (!accessToken) return { sent: false, reason: 'not_signed_in' };
    const res = await fetch('/api/send-team-invite', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({
        to: params.to,
        storeName: params.storeName,
        inviterName: params.inviterName,
        role: params.role,
        inviteLink: `https://yearinvo.store/?token=${encodeURIComponent(params.token)}`,
      }),
    });
    if (res.ok) return { sent: true };
    const body = await res.json().catch(() => ({} as any));
    return { sent: false, reason: body?.error || `http_${res.status}` };
  } catch {
    return { sent: false, reason: 'network_error' };
  }
};

const emailLocalPart = (email: string): string => {
  const local = (email || '').split('@')[0] || 'Team Member';
  return local.replace(/[._-]+/g, ' ').trim() || 'Team Member';
};

const toListItem = (row: TeamInvitationRow): InvitationListItem => ({
  id: row.id,
  storeId: row.owner_id,
  storeName: '',
  invitedEmail: row.email,
  name: row.name || emailLocalPart(row.email),
  phone: row.phone || undefined,
  role: dbRoleToTeamRole(row.role),
  customPermissions: (row.permissions || {}) as Partial<TeamPermissions>,
  invitedBy: row.owner_id,
  invitedByName: '',
  token: row.token,
  status: row.status,
  createdAt: row.created_at,
  expiresAt: row.expires_at || '',
  acceptedAt: row.accepted_at || undefined,
  acceptedByUid: row.accepted_by || undefined,
});

export const createInvitation = async (
  ownerId: string,
  email: string,
  role: string,
  options?: CreateInvitationOptions | Partial<TeamPermissions>
): Promise<TeamInvitationRow> => {
  const opts: CreateInvitationOptions =
    options && ('permissions' in options || 'name' in options || 'phone' in options)
      ? (options as CreateInvitationOptions)
      : { permissions: options as Partial<TeamPermissions> | undefined };
  const cleanEmail = (email || '').trim().toLowerCase();
  if (!ownerId || !cleanEmail) {
    throw new Error('Owner and a valid email address are required to create an invitation.');
  }
  const expiresAt = new Date(Date.now() + INVITATION_TTL_DAYS * 24 * 60 * 60 * 1000).toISOString();

  // Token is UNIQUE — retry once with a fresh token on a (near-impossible) collision.
  for (let attempt = 0; attempt < 2; attempt++) {
    const token = crypto.randomUUID();
    const payload: Record<string, any> = {
      owner_id: ownerId,
      email: cleanEmail,
      role: role || 'Cashier',
      token,
      status: 'pending',
      expires_at: expiresAt,
      permissions: opts.permissions || {},
      name: opts.name || null,
      phone: opts.phone || null,
    };
    let { data, error } = await supabase
      .from('team_invitations')
      .insert(payload)
      .select()
      .single();
    if (error && /permissions|name|phone/.test(error.message || '')) {
      // Pre-migration table without the new columns.
      delete payload.permissions;
      delete payload.name;
      delete payload.phone;
      ({ data, error } = await supabase
        .from('team_invitations')
        .insert(payload)
        .select()
        .single());
    }
    if (!error && data) return data as TeamInvitationRow;
    if (error?.code !== '23505') {
      throw new Error(error?.message || 'Could not create the invitation. Please try again.');
    }
  }
  throw new Error('Could not create the invitation — please try again.');
};

export const listInvitations = async (ownerId: string): Promise<InvitationListItem[]> => {
  if (!ownerId) return [];
  const { data, error } = await supabase
    .from('team_invitations')
    .select('*')
    .eq('owner_id', ownerId)
    .order('created_at', { ascending: false });
  if (error) {
    throw new Error(error.message || 'Could not load invitations.');
  }
  return (data || []).map((row) => toListItem(row as TeamInvitationRow));
};

export const revokeInvitation = async (id: string): Promise<void> => {
  const { data, error } = await supabase
    .from('team_invitations')
    .update({ status: 'revoked' })
    .eq('id', id)
    .eq('status', 'pending')
    .select('id');
  if (error) {
    throw new Error(error.message || 'Could not revoke the invitation.');
  }
  if (!data || data.length === 0) {
    throw new Error('This invitation can no longer be revoked (it may already be accepted or expired).');
  }
};

export const getInvitationByToken = async (token: string): Promise<InvitationDetails> => {
  if (!token) {
    return { valid: false, status: 'not_found', error: 'Invitation token is missing from the link.' };
  }
  // Strict-RLS path: SECURITY DEFINER RPC keyed by the secret token.
  try {
    const { data, error } = await supabase.rpc('get_team_invitation', { p_token: token });
    if (!error && data) {
      const inv = data as any;
      const expired = inv.expiresAt && new Date(inv.expiresAt).getTime() < Date.now();
      const status = expired && inv.status === 'pending' ? 'expired' : inv.status;
      return {
        valid: status === 'pending',
        id: inv.id,
        ownerId: inv.ownerId,
        status,
        storeName: inv.storeName || undefined,
        invitedEmail: inv.email,
        name: inv.name || emailLocalPart(inv.email || ''),
        phone: inv.phone || undefined,
        role: inv.role,
        permissions: (inv.permissions || {}) as Partial<TeamPermissions>,
        invitedByName: inv.invitedByName || undefined,
        expiresAt: inv.expiresAt || undefined,
      };
    }
    if (!error && !data) {
      return { valid: false, status: 'not_found', error: 'Invitation not found. The link may be wrong or the invitation was deleted.' };
    }
    // RPC missing (migration not applied): fall through to direct read.
  } catch {
    /* fall through */
  }
  const { data, error } = await supabase
    .from('team_invitations')
    .select('*')
    .eq('token', token)
    .maybeSingle();
  if (error) {
    return { valid: false, status: 'not_found', error: error.message || 'Could not load this invitation.' };
  }
  const row = data as TeamInvitationRow | null;
  if (!row) {
    return { valid: false, status: 'not_found', error: 'Invitation not found. The link may be wrong or the invitation was deleted.' };
  }
  const base: InvitationDetails = {
    valid: false,
    id: row.id,
    ownerId: row.owner_id,
    status: row.status,
    invitedEmail: row.email,
    name: row.name || emailLocalPart(row.email),
    phone: row.phone || undefined,
    role: row.role,
    permissions: (row.permissions || {}) as Partial<TeamPermissions>,
    expiresAt: row.expires_at || undefined,
  };
  if (row.status !== 'pending') return base;
  if (row.expires_at && new Date(row.expires_at).getTime() < Date.now()) {
    return { ...base, status: 'expired' };
  }
  let storeName: string | undefined;
  let invitedByName: string | undefined;
  try {
    const { data: owner } = await supabase
      .from('users')
      .select('full_name, brand_name')
      .eq('id', row.owner_id)
      .maybeSingle();
    storeName = owner?.brand_name || owner?.full_name || undefined;
    invitedByName = owner?.full_name || undefined;
  } catch {
    // Owner lookup is display-only; the invitation itself is still valid.
  }
  return { ...base, valid: true, storeName, invitedByName };
};

export const acceptInvitation = async (
  token: string,
  userId: string,
  opts: AcceptInvitationOptions = {}
): Promise<{ invitationId: string; ownerId: string }> => {
  if (!token || !userId) {
    throw new Error('Invitation token and user are required to accept an invitation.');
  }
  const details = await getInvitationByToken(token);
  if (!details.valid || !details.id || !details.ownerId || !details.invitedEmail) {
    if (details.status === 'expired') {
      throw new Error('Invitation expired. Please ask the store owner to send a new invitation.');
    }
    if (details.status === 'accepted') {
      throw new Error('This invitation has already been used.');
    }
    if (details.status === 'revoked') {
      throw new Error('This invitation is no longer valid.');
    }
    throw new Error(details.error || 'Invitation not found. The link may be wrong or the invitation was deleted.');
  }
  if (
    opts.email &&
    opts.email.trim().toLowerCase() !== details.invitedEmail.trim().toLowerCase()
  ) {
    throw new Error('This invitation was sent to a different email address. Sign in with the invited email to accept it.');
  }

  // Strict-RLS path: the RPC verifies the JWT email matches the
  // invitation, creates the membership with the invited role +
  // permissions, and marks the invitation accepted atomically.
  const { data: rpcData, error: rpcError } = await supabase.rpc('accept_team_invitation', {
    p_token: token,
  });
  if (!rpcError && rpcData) {
    const result = rpcData as any;
    return { invitationId: result.invitationId || details.id, ownerId: result.ownerId || details.ownerId };
  }
  const rpcMissing =
    rpcError &&
    (rpcError.code === 'PGRST202' ||
      /could not find the function|does not exist/i.test(rpcError.message || ''));
  if (rpcError && !rpcMissing) {
    throw new Error(rpcError.message || 'Could not accept the invitation. Please try again.');
  }

  // Pre-migration fallback (permissive RLS): direct writes.
  const memberName = (opts.name || details.name || '').trim() || emailLocalPart(details.invitedEmail);
  const memberEmail = details.invitedEmail.trim().toLowerCase();
  const { error: memberError } = await supabase.from('team_members').insert({
    owner_id: details.ownerId,
    name: memberName,
    email: memberEmail,
    phone: opts.phone || details.phone || null,
    role: (details.role || 'cashier').toLowerCase(),
    permissions: opts.permissions || details.permissions || {},
    status: 'active',
    member_user_id: userId,
  });
  if (memberError) {
    throw new Error(memberError.message || 'Could not join the team. Please try again.');
  }
  const { data: updated, error: updateError } = await supabase
    .from('team_invitations')
    .update({ status: 'accepted', accepted_by: userId, accepted_at: new Date().toISOString() })
    .eq('id', details.id)
    .eq('status', 'pending')
    .select('id');
  if (updateError) {
    throw new Error(updateError.message || 'Could not accept the invitation. Please try again.');
  }
  if (!updated || updated.length === 0) {
    throw new Error('This invitation has already been used.');
  }
  return { invitationId: details.id, ownerId: details.ownerId };
};

/**
 * Accepted team members for one store owner, read from public.team_members.
 *
 * acceptInvitation() inserts one row per accepted invitation (owner_id =
 * inviting store owner, role lowercased, status 'active'). The owner's
 * TeamManagementView list is localStorage-backed, so it merges
 * these rows into that list by email — see TeamManagementView.
 *
 * Rows are returned as TeamMember objects with a stable `team-supabase-<id>`
 * id, so the view can target the same row again for delete/disable.
 * RLS (migration-2026-12-27-security.sql): the store owner
 * manages these rows; a member reads only their own membership.
 */
export interface TeamMemberRow {
  id: string;
  owner_id: string;
  name: string;
  email: string;
  phone: string | null;
  role: string;
  permissions: Record<string, unknown> | null;
  status: string;
  created_at: string;
  member_user_id?: string | null;
}

/** acceptInvitation() stores roles lowercased ('inventory manager', ...). */
const dbRoleToTeamRole = (dbRole: string): TeamRole => {
  switch ((dbRole || '').trim().toLowerCase()) {
    case 'owner':
      return 'Owner';
    case 'manager':
      return 'Manager';
    case 'cashier':
      return 'Cashier';
    case 'inventory manager':
    case 'inventory_manager':
      return 'Inventory Manager';
    case 'accountant':
      return 'Accountant';
    default:
      return 'Custom Role';
  }
};

export const listTeamMembers = async (
  ownerId: string,
  options?: { includeDisabled?: boolean }
): Promise<TeamMember[]> => {
  if (!ownerId) return [];
  let query = supabase
    .from('team_members')
    .select('*')
    .eq('owner_id', ownerId)
    .order('created_at', { ascending: true });
  if (!options?.includeDisabled) query = query.eq('status', 'active');
  const { data, error } = await query;
  if (error) {
    throw new Error(error.message || 'Could not load team members.');
  }
  return (data || []).map((row) => {
    const r = row as TeamMemberRow;
    return {
      id: `team-supabase-${r.id}`,
      name: r.name,
      email: (r.email || '').toLowerCase(),
      phone: r.phone || undefined,
      role: dbRoleToTeamRole(r.role),
      status: (r.status || 'active').toLowerCase() === 'active' ? 'Active' : 'Disabled',
      joinedDate: (r.created_at || '').split('T')[0] || new Date().toISOString().split('T')[0],
      customPermissions: (r.permissions || {}) as unknown as Partial<TeamPermissions>,
    } as TeamMember;
  });
};

/** Delete one team_members row (owner deleting a member from their list). */
export const removeTeamMember = async (rowId: string): Promise<void> => {
  if (!rowId) return;
  const { error } = await supabase.from('team_members').delete().eq('id', rowId);
  if (error) {
    throw new Error(error.message || 'Could not remove the team member.');
  }
};

/** Flip one team_members row between 'active' and 'disabled'. */
export const updateTeamMemberStatus = async (
  rowId: string,
  status: 'active' | 'disabled'
): Promise<void> => {
  if (!rowId) return;
  const { error } = await supabase.from('team_members').update({ status }).eq('id', rowId);
  if (error) {
    throw new Error(error.message || 'Could not update the team member.');
  }
};

/** Edit one team_members row (name/phone/role/permissions/status). */
export const updateTeamMember = async (
  rowId: string,
  fields: {
    name?: string;
    phone?: string;
    role?: string;
    permissions?: Partial<TeamPermissions>;
    status?: 'active' | 'disabled';
  }
): Promise<void> => {
  if (!rowId) return;
  const payload: Record<string, any> = { updated_at: new Date().toISOString() };
  if (fields.name !== undefined) payload.name = fields.name;
  if (fields.phone !== undefined) payload.phone = fields.phone || null;
  if (fields.role !== undefined) payload.role = fields.role.toLowerCase();
  if (fields.permissions !== undefined) payload.permissions = fields.permissions;
  if (fields.status !== undefined) payload.status = fields.status;
  const { error } = await supabase.from('team_members').update(payload).eq('id', rowId);
  if (error) {
    throw new Error(error.message || 'Could not update the team member.');
  }
};

/**
 * Create or update the membership row for (owner, email) — used
 * when the owner edits a member in Team Management so the change
 * reaches Supabase, not just localStorage (audit 7). Only call
 * for Active/Disabled members; Invited members must accept first.
 */
export const upsertTeamMemberByEmail = async (
  ownerId: string,
  member: TeamMember
): Promise<void> => {
  const email = (member.email || '').trim().toLowerCase();
  if (!ownerId || !email) return;
  const status = member.status === 'Disabled' ? 'disabled' : 'active';
  const { data: existing, error: findError } = await supabase
    .from('team_members')
    .select('id')
    .eq('owner_id', ownerId)
    .ilike('email', email)
    .maybeSingle();
  if (findError) throw new Error(findError.message || 'Could not load team member.');
  if (existing?.id) {
    await updateTeamMember(existing.id, {
      name: member.name,
      phone: member.phone,
      role: member.role,
      permissions: member.customPermissions || {},
      status,
    });
    return;
  }
  const { error } = await supabase.from('team_members').insert({
    owner_id: ownerId,
    name: member.name,
    email,
    phone: member.phone || null,
    role: (member.role || 'Cashier').toLowerCase(),
    permissions: member.customPermissions || {},
    status,
  });
  if (error) throw new Error(error.message || 'Could not save the team member.');
};

export interface MyTeamMembership {
  ownerId: string;
  role: TeamRole;
  permissions: Partial<TeamPermissions>;
  memberRowId: string;
}

/**
 * The signed-in user's accepted membership in someone else's
 * store, if any (audit 7: staff must land in the inviting
 * store with their exact role/permissions). Also claims the
 * row (member_user_id) for rows created before that column.
 */
export const findMyTeamMembership = async (
  email: string,
  authUserId: string
): Promise<MyTeamMembership | null> => {
  const cleanEmail = (email || '').trim().toLowerCase();
  if (!cleanEmail && !authUserId) return null;
  try {
    await supabase.rpc('claim_team_membership');
  } catch {
    /* pre-migration: email match below still works */
  }
  let query = supabase
    .from('team_members')
    .select('*')
    .eq('status', 'active')
    .neq('owner_id', authUserId);
  query = authUserId
    ? query.or(`member_user_id.eq.${authUserId},email.ilike.${cleanEmail}`)
    : query.ilike('email', cleanEmail);
  const { data, error } = await query.order('created_at', { ascending: true }).limit(1);
  if (error || !data || data.length === 0) return null;
  const row = data[0] as TeamMemberRow;
  return {
    ownerId: row.owner_id,
    role: dbRoleToTeamRole(row.role),
    permissions: (row.permissions || {}) as Partial<TeamPermissions>,
    memberRowId: row.id,
  };
};
