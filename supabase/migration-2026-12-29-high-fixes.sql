-- ========================================================
-- YearInvo high fixes — 2026-12-29
-- IDEMPOTENT: safe to run multiple times.
-- Apply manually in the Supabase SQL editor (project
-- khntourzpzwyshnlpvak) AFTER, in order:
--   migration-2026-12-27-security.sql
--   migration-2026-12-27b-reaudit.sql
--   migration-2026-12-27c-devices.sql
-- The app never executes this file. Nothing here has been
-- applied to the live DB by writing this file.
--
-- REQUIRED COMPANION STEP (H2, dashboard, not SQL):
--   Supabase Dashboard -> Authentication -> Providers ->
--   Email -> turn ON "Confirm email".
--   Until that is on, GoTrue auto-confirms every signup, so
--   an attacker who pre-registers a staff member's email is
--   "confirmed" and this migration cannot tell them apart.
--   Existing accounts created while confirmation was off are
--   already auto-confirmed in auth.users, so legit staff keep
--   working. After the toggle, NEW signups must click the
--   confirmation link before any team/invite email matching
--   below will recognise them.
--
-- What this fixes (audit 2026-12-29):
--   H1  store_settings JSONB entitlement hole: ownedPlans /
--       activePlan / paymentSettings can no longer be forged
--       through the API (guard trigger, section 3).
--   H2  Team/invite email matching requires a CONFIRMED
--       email (section 1-2, 6). member_user_id matching is
--       unchanged: that identity was linked either by the
--       owner or through the now-confirmed claim/invite path.
--   H3  Server subscription gate: store-data WRITES require
--       an active trial or an unexpired paid plan and a
--       non-blocked account (store_write_allowed, section
--       1 + write policies in section 4 + stock RPCs in
--       section 5). Reads stay open. FREE after trial is
--       read-only. The owner can still read everything,
--       update their own profile/settings (users table is
--       not write-gated) and create/read their own
--       subscription requests, i.e. everything needed to
--       renew. Platform owner (yearinvo@gmail.com) and
--       service-role/SQL-editor writes are exempt.
--   M4  Cashier-tier limits (section 5): cannot rewrite a
--       sale's amounts/items, cannot move paid/due except a
--       matched due collection, cannot change buy_price or
--       stock directly, and stock-out through the RPC must
--       match a saved sale carrying the same op id.
--   M5  Subscription requests: only the store owner creates
--       and reads their own (section 4). Staff-created
--       requests for the owner will now be rejected; the
--       owner must submit the request themselves.
--   M7  Public invoice/due links expire (section 0 + 7):
--       public_link_expires_at, default created_at + 90
--       days, checked in both public RPCs. Existing rows
--       are backfilled to created_at + 90 days, so links
--       older than 90 days stop working on apply — the
--       owner can extend a link by setting a later
--       public_link_expires_at, or revoke immediately by
--       setting it in the past (never NULL: NULL means
--       "no expiry recorded" and a re-run backfills it).
--
-- Entitlement source of truth (H3): public.users.plan +
-- plan_expires_at/subscription_expires_at + status +
-- subscription_status + trial_started_at. store_settings
-- .ownedPlans/activePlan are DISPLAY/switching state only
-- and are deliberately ignored here, so a forged ownedPlans
-- grants no writes even before the cleanup queries at the
-- end of this file are run. Trial length mirrors the app:
-- PLAN_LIMITS.Free.trialDays = 30 (src/config/pricing.ts),
-- plus a 2-day server grace so sales queued offline just
-- before trial end can still sync instead of being lost.
-- Remove the grace by changing INTERVAL '32 days' to
-- INTERVAL '30 days' in store_write_allowed().
--
-- Deliberate behaviour changes to be aware of:
--   * Plan switching (activePlan) is store-owner/platform
--     only, and only to Free or the plan in users.plan.
--     A team member with the subscription permission can no
--     longer switch the store plan.
--   * Payment numbers (paymentSettings) are store-owner/
--     platform only. A team member with settings,
--     storeBranding or even paymentSettings permission can
--     no longer change them; their other settings saves
--     still work (the payment sub-object is restored, or
--     the save is rejected if real numbers were changed).
--   * Expired/blocked stores are read-only INCLUDING
--     deletes and team/invite management. Notifications
--     (mark-read, owner->staff notices) and subscription
--     requests stay writable so renewal can happen.
--   * A paid plan with NO expiry date is treated as active
--     (legacy/manual grants; the app does the same). A
--     Free account with no trial/created date is treated
--     as in-trial rather than locked out.
-- ========================================================

-- --------------------------------------------------------
-- 0. Prerequisites + public-link expiry columns (M7)
-- --------------------------------------------------------
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS store_settings JSONB DEFAULT '{}'::jsonb;
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS status TEXT DEFAULT 'active';
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS subscription_expires_at TIMESTAMPTZ;
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS plan_expires_at TIMESTAMPTZ;
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS trial_started_at TIMESTAMPTZ;
ALTER TABLE public.team_members ADD COLUMN IF NOT EXISTS member_user_id TEXT;
ALTER TABLE public.team_members ADD COLUMN IF NOT EXISTS permissions JSONB DEFAULT '{}'::jsonb;
ALTER TABLE public.sales ADD COLUMN IF NOT EXISTS metadata JSONB DEFAULT '{}'::jsonb;

ALTER TABLE public.sales
  ADD COLUMN IF NOT EXISTS public_link_expires_at TIMESTAMPTZ;
ALTER TABLE public.customers
  ADD COLUMN IF NOT EXISTS public_link_expires_at TIMESTAMPTZ;
-- New rows: link lives 90 days from creation. Client upserts
-- never send this column, so re-saving a sale/customer does
-- not extend its link.
ALTER TABLE public.sales
  ALTER COLUMN public_link_expires_at SET DEFAULT (NOW() + INTERVAL '90 days');
ALTER TABLE public.customers
  ALTER COLUMN public_link_expires_at SET DEFAULT (NOW() + INTERVAL '90 days');
-- Existing links: expiry = created_at + 90 days (rows with no
-- created_at get 90 days from apply instead of dying at once).
UPDATE public.sales
   SET public_link_expires_at = coalesce(created_at, NOW()) + INTERVAL '90 days'
 WHERE public_link_expires_at IS NULL;
UPDATE public.customers
   SET public_link_expires_at = coalesce(created_at, NOW()) + INTERVAL '90 days'
 WHERE public_link_expires_at IS NULL;

-- --------------------------------------------------------
-- 1. Helpers
-- --------------------------------------------------------
-- H2: is the caller's email confirmed? Authoritative source
-- is auth.users.email_confirmed_at (SECURITY DEFINER, so the
-- function owner can read it); the JWT user_metadata
-- email_verified flag is accepted as a fast path. Google
-- OAuth accounts have email_confirmed_at set by GoTrue.
CREATE OR REPLACE FUNCTION public.email_is_confirmed()
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT auth.uid() IS NOT NULL AND (
    coalesce(auth.jwt() -> 'user_metadata' ->> 'email_verified', '') = 'true'
    OR EXISTS (
      SELECT 1 FROM auth.users au
      WHERE au.id = auth.uid()
        AND au.email_confirmed_at IS NOT NULL
    )
  );
$$;

-- The caller's email, but ONLY when confirmed; '' otherwise.
-- Every email-based team/invite match below uses this instead
-- of current_jwt_email(), so an unconfirmed signup with a
-- staff member's email matches nothing. Platform-owner
-- detection (is_platform_owner) is intentionally unchanged.
CREATE OR REPLACE FUNCTION public.confirmed_jwt_email()
RETURNS TEXT LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT CASE WHEN public.email_is_confirmed()
              THEN public.current_jwt_email() ELSE '' END;
$$;

-- H3: may this store's data be written right now?
-- Platform owner and service-role/SQL-editor (auth.uid() IS
-- NULL; RLS policies are TO authenticated and the stock RPCs
-- are not granted to anon, so NULL here is a trusted caller)
-- always may. Otherwise the STORE OWNER's entitlement
-- decides, whoever on the team is writing.
CREATE OR REPLACE FUNCTION public.store_write_allowed(p_owner_id TEXT)
RETURNS BOOLEAN LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_plan TEXT;
  v_status TEXT;
  v_sub_status TEXT;
  v_expiry TIMESTAMPTZ;
  v_trial_start TIMESTAMPTZ;
BEGIN
  IF p_owner_id IS NULL THEN RETURN FALSE; END IF;
  IF auth.uid() IS NULL OR public.is_platform_owner() THEN
    RETURN TRUE;
  END IF;
  SELECT lower(trim(coalesce(u.plan, 'free'))),
         lower(trim(coalesce(u.status, 'active'))),
         lower(trim(coalesce(u.subscription_status, 'active'))),
         coalesce(u.plan_expires_at, u.subscription_expires_at),
         coalesce(u.trial_started_at, u.created_at)
    INTO v_plan, v_status, v_sub_status, v_expiry, v_trial_start
    FROM public.users u
   WHERE u.id = p_owner_id;
  IF NOT FOUND THEN RETURN FALSE; END IF;
  -- Blocked/suspended accounts are read-only on every plan.
  IF v_status IN ('blocked', 'suspended', 'deleted', 'inactive')
     OR v_sub_status IN ('blocked', 'suspended', 'deleted') THEN
    RETURN FALSE;
  END IF;
  IF v_plan = 'lifetime' THEN
    RETURN v_sub_status NOT IN ('cancelled', 'canceled', 'expired');
  END IF;
  IF v_plan IN ('pro', 'premium', 'business', 'tier2') THEN
    -- Paid: unexpired (or legacy no-expiry) and not
    -- cancelled/expired by the platform. 'pending' is
    -- allowed while the previous paid period still runs
    -- (renewal request in flight). No trial fallback: an
    -- expired paid plan is read-only until renewed.
    RETURN v_sub_status NOT IN ('cancelled', 'canceled', 'expired')
       AND (v_expiry IS NULL OR v_expiry > NOW());
  END IF;
  -- Free / starter / unknown plan: 30-day trial from
  -- trial_started_at (fallback created_at) + 2-day sync
  -- grace. No start date recorded -> do not lock out.
  IF v_trial_start IS NULL THEN RETURN TRUE; END IF;
  RETURN NOW() <= v_trial_start + INTERVAL '32 days';
END;
$$;

-- M4: is the caller a cashier-tier team member of this store?
-- Mirrors store_can_delete's tier (cashier/staff/custom role).
-- A cashier deliberately granted the refund permission is
-- trusted with sale amounts and is NOT cashier-tier here.
-- Store owner and platform owner are never cashier-tier.
CREATE OR REPLACE FUNCTION public.is_cashier_tier(p_owner_id TEXT)
RETURNS BOOLEAN LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE v_role TEXT;
BEGIN
  IF p_owner_id IS NULL OR auth.uid() IS NULL THEN RETURN FALSE; END IF;
  IF public.is_platform_owner() OR auth.uid()::text = p_owner_id THEN
    RETURN FALSE;
  END IF;
  SELECT replace(lower(trim(coalesce(tm.role, ''))), '_', ' ')
    INTO v_role
    FROM public.team_members tm
   WHERE tm.owner_id = p_owner_id
     AND lower(coalesce(tm.status, '')) IN ('active', 'accepted')
     AND (tm.member_user_id = auth.uid()::text
          OR (public.confirmed_jwt_email() <> ''
              AND lower(tm.email) = public.confirmed_jwt_email()))
   ORDER BY (tm.member_user_id = auth.uid()::text) DESC
   LIMIT 1;
  IF NOT FOUND THEN RETURN FALSE; END IF;
  IF v_role NOT IN ('cashier', 'staff', 'custom role') THEN
    RETURN FALSE;
  END IF;
  RETURN NOT public.store_permission(p_owner_id, 'refund');
END;
$$;

-- H1: the fraud-relevant identity fields inside
-- store_settings paymentSettings, at both locations the app
-- has used (top level and settings.paymentSettings). Used to
-- tell "staff changed the payment numbers" (reject) apart
-- from "the app re-serialised defaults into the JSON"
-- (restore silently, see guard trigger).
CREATE OR REPLACE FUNCTION public.payment_identity(p_store_settings JSONB)
RETURNS JSONB LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  SELECT jsonb_build_array(
    coalesce(p_store_settings -> 'paymentSettings' ->> 'paymentNumber', ''),
    coalesce(p_store_settings -> 'paymentSettings' ->> 'accountNumber', ''),
    coalesce(p_store_settings -> 'paymentSettings' ->> 'accountName', ''),
    coalesce(p_store_settings -> 'paymentSettings' ->> 'receiverName', ''),
    coalesce(p_store_settings -> 'paymentSettings' ->> 'qrImageUrl', ''),
    coalesce(p_store_settings -> 'paymentSettings' -> 'bangladesh' ->> 'receiverName', ''),
    coalesce(p_store_settings -> 'paymentSettings' -> 'bangladesh' -> 'methods' -> 'bkash' ->> 'number', ''),
    coalesce(p_store_settings -> 'paymentSettings' -> 'bangladesh' -> 'methods' -> 'nagad' ->> 'number', ''),
    coalesce(p_store_settings -> 'paymentSettings' -> 'bangladesh' -> 'methods' -> 'rocket' ->> 'number', ''),
    coalesce(p_store_settings -> 'paymentSettings' -> 'bangladesh' -> 'methods' -> 'bank' ->> 'number', ''),
    coalesce(p_store_settings -> 'paymentSettings' -> 'bangladesh' -> 'methods' -> 'bank' ->> 'accountNumber', ''),
    coalesce(p_store_settings -> 'paymentSettings' -> 'bangladesh' -> 'methods' -> 'bank' ->> 'accountName', ''),
    coalesce(p_store_settings -> 'paymentSettings' -> 'bangladesh' -> 'methods' -> 'bank' ->> 'routingNumber', ''),
    coalesce(p_store_settings -> 'settings' -> 'paymentSettings' ->> 'paymentNumber', ''),
    coalesce(p_store_settings -> 'settings' -> 'paymentSettings' ->> 'accountNumber', ''),
    coalesce(p_store_settings -> 'settings' -> 'paymentSettings' ->> 'accountName', ''),
    coalesce(p_store_settings -> 'settings' -> 'paymentSettings' ->> 'receiverName', ''),
    coalesce(p_store_settings -> 'settings' -> 'paymentSettings' ->> 'qrImageUrl', ''),
    coalesce(p_store_settings -> 'settings' -> 'paymentSettings' -> 'bangladesh' ->> 'receiverName', ''),
    coalesce(p_store_settings -> 'settings' -> 'paymentSettings' -> 'bangladesh' -> 'methods' -> 'bkash' ->> 'number', ''),
    coalesce(p_store_settings -> 'settings' -> 'paymentSettings' -> 'bangladesh' -> 'methods' -> 'nagad' ->> 'number', ''),
    coalesce(p_store_settings -> 'settings' -> 'paymentSettings' -> 'bangladesh' -> 'methods' -> 'rocket' ->> 'number', ''),
    coalesce(p_store_settings -> 'settings' -> 'paymentSettings' -> 'bangladesh' -> 'methods' -> 'bank' ->> 'number', ''),
    coalesce(p_store_settings -> 'settings' -> 'paymentSettings' -> 'bangladesh' -> 'methods' -> 'bank' ->> 'accountNumber', ''),
    coalesce(p_store_settings -> 'settings' -> 'paymentSettings' -> 'bangladesh' -> 'methods' -> 'bank' ->> 'accountName', ''),
    coalesce(p_store_settings -> 'settings' -> 'paymentSettings' -> 'bangladesh' -> 'methods' -> 'bank' ->> 'routingNumber', '')
  );
$$;

-- --------------------------------------------------------
-- 2. H2: team matching requires a confirmed email.
--    can_access_store / store_permission / store_can_delete
--    are the 2026-12-27b versions with the email branch
--    switched to confirmed_jwt_email(). The member_user_id
--    branch is unchanged. store_record_access() from b is
--    unchanged (it delegates to these); store_record_
--    access_data() is the 2026-12-27c version, restated so
--    this file still works if c was skipped.
-- --------------------------------------------------------
CREATE OR REPLACE FUNCTION public.can_access_store(p_owner_id TEXT)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT p_owner_id IS NOT NULL AND (
    public.is_platform_owner()
    OR auth.uid()::text = p_owner_id
    OR EXISTS (
      SELECT 1 FROM public.team_members tm
      WHERE tm.owner_id = p_owner_id
        AND lower(coalesce(tm.status, '')) IN ('active', 'accepted')
        AND (
          tm.member_user_id = auth.uid()::text
          OR (public.confirmed_jwt_email() <> ''
              AND lower(tm.email) = public.confirmed_jwt_email())
        )
    )
  );
$$;

CREATE OR REPLACE FUNCTION public.store_permission(p_owner_id TEXT, p_permission TEXT)
RETURNS BOOLEAN LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_role TEXT;
  v_permissions JSONB;
BEGIN
  IF p_owner_id IS NULL OR p_permission IS NULL THEN RETURN FALSE; END IF;
  IF public.is_platform_owner() OR auth.uid()::text = p_owner_id THEN
    RETURN TRUE;
  END IF;
  SELECT tm.role, coalesce(tm.permissions, '{}'::jsonb)
    INTO v_role, v_permissions
    FROM public.team_members tm
   WHERE tm.owner_id = p_owner_id
     AND lower(coalesce(tm.status, '')) IN ('active', 'accepted')
     AND (tm.member_user_id = auth.uid()::text
          OR (public.confirmed_jwt_email() <> ''
              AND lower(tm.email) = public.confirmed_jwt_email()))
   ORDER BY (tm.member_user_id = auth.uid()::text) DESC
   LIMIT 1;
  IF NOT FOUND THEN RETURN FALSE; END IF;
  IF v_permissions ? p_permission
     AND (v_permissions ->> p_permission) IN ('true', 'false') THEN
    RETURN (v_permissions ->> p_permission)::boolean;
  END IF;
  RETURN public.role_default_permission(v_role, p_permission);
END;
$$;

CREATE OR REPLACE FUNCTION public.store_can_delete(p_owner_id TEXT, p_permission TEXT)
RETURNS BOOLEAN LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE v_role TEXT;
BEGIN
  IF p_owner_id IS NULL OR p_permission IS NULL THEN RETURN FALSE; END IF;
  IF public.is_platform_owner() OR auth.uid()::text = p_owner_id THEN
    RETURN TRUE;
  END IF;
  IF p_permission IN ('deleteProduct', 'refund') THEN
    RETURN public.store_permission(p_owner_id, p_permission);
  END IF;
  SELECT replace(lower(trim(coalesce(tm.role, ''))), '_', ' ')
    INTO v_role
    FROM public.team_members tm
   WHERE tm.owner_id = p_owner_id
     AND lower(coalesce(tm.status, '')) IN ('active', 'accepted')
     AND (tm.member_user_id = auth.uid()::text
          OR (public.confirmed_jwt_email() <> ''
              AND lower(tm.email) = public.confirmed_jwt_email()))
   ORDER BY (tm.member_user_id = auth.uid()::text) DESC
   LIMIT 1;
  IF NOT FOUND THEN RETURN FALSE; END IF;
  RETURN v_role IN ('manager', 'admin', 'accountant', 'inventory manager', 'owner')
     AND public.store_permission(p_owner_id, p_permission);
END;
$$;

CREATE OR REPLACE FUNCTION public.store_record_access_data(
  p_owner_id TEXT, p_collection TEXT, p_record_id TEXT, p_action TEXT, p_data JSONB)
RETURNS BOOLEAN LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  -- Devices: staff self-request path (2026-12-27c).
  IF p_collection = 'devices'
     AND p_record_id <> '__meta'
     AND auth.uid() IS NOT NULL
     AND public.can_access_store(p_owner_id) THEN
    IF p_action = 'select' THEN
      RETURN TRUE;
    END IF;
    IF p_action = 'insert'
       AND p_data IS NOT NULL
       AND p_data->>'employeeId' = auth.uid()::text
       AND lower(coalesce(p_data->>'status', '')) = 'pending' THEN
      RETURN TRUE;
    END IF;
    IF p_action = 'update_old'
       AND p_data IS NOT NULL
       AND p_data->>'employeeId' = auth.uid()::text THEN
      RETURN TRUE;
    END IF;
    IF p_action = 'update_new'
       AND p_data IS NOT NULL
       AND p_data->>'employeeId' = auth.uid()::text
       AND lower(coalesce(p_data->>'status', '')) = 'pending' THEN
      RETURN TRUE;
    END IF;
  END IF;
  RETURN public.store_record_access(p_owner_id, p_collection, p_record_id, p_action);
END;
$$;

-- --------------------------------------------------------
-- 3. H1: guard trigger. This is the 2026-12-27b
--    guard_user_privilege_columns() with store_settings
--    JSONB checks added; every b rule is preserved.
--    New rules (platform owner + service role exempt):
--      * INSERT: ownedPlans/activePlan are stripped, so a
--        new account can only start with safe defaults.
--      * UPDATE ownedPlans: nobody but platform may change
--        it (the app only writes it from the Owner Panel).
--      * UPDATE activePlan: the store owner may switch to
--        Free, back to the plan in users.plan, or clear it.
--        Anything else (e.g. 'Lifetime' on a Free account,
--        or a team member switching) is rejected. Switching
--        to a previously-owned lower paid plan is no longer
--        possible from the client; platform can set it.
--      * UPDATE paymentSettings (top level or
--        settings.paymentSettings): store owner/platform
--        only. A team member changing real payment numbers
--        is rejected; a team settings save that merely
--        re-serialises the app's payment defaults has the
--        old payment sub-object restored instead, so normal
--        settings saves keep working and numbers never move.
-- --------------------------------------------------------
CREATE OR REPLACE FUNCTION public.guard_user_privilege_columns()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_old_settings JSONB;
  v_new_settings JSONB;
  v_old_identity JSONB;
  v_new_identity JSONB;
  v_old_has_identity BOOLEAN;
  v_new_active TEXT;
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN NEW; -- service role / SQL editor
  END IF;
  IF lower(coalesce(NEW.subscription_status, 'active')) NOT IN
       ('active','pending','trial','expired','suspended','blocked',
        'cancelled','canceled','deleted','inactive','past_due') THEN
    RAISE EXCEPTION 'Invalid subscription status';
  END IF;
  IF TG_OP = 'INSERT' THEN
    -- A future trial start would extend the free trial; clamp
    -- instead of rejecting (device clocks skew).
    IF NEW.trial_started_at IS NULL OR NEW.trial_started_at > NOW() THEN
      NEW.trial_started_at := NOW();
    END IF;
    IF NEW.created_at IS NOT NULL AND NEW.created_at > NOW() THEN
      NEW.created_at := NOW();
    END IF;
    IF public.is_platform_owner() THEN
      RETURN NEW;
    END IF;
    IF lower(coalesce(NEW.plan, 'free')) <> 'free' THEN
      RAISE EXCEPTION 'New accounts start on the Free plan';
    END IF;
    IF lower(coalesce(NEW.role, 'owner')) IN ('platformowner','platform_owner','superadmin','admin') THEN
      RAISE EXCEPTION 'Role cannot be self-assigned';
    END IF;
    IF lower(coalesce(NEW.status, 'active')) <> 'active' THEN
      RAISE EXCEPTION 'Account status cannot be self-assigned';
    END IF;
    IF lower(coalesce(NEW.subscription_status, 'active')) <> 'active' THEN
      RAISE EXCEPTION 'New accounts start with an active subscription status';
    END IF;
    NEW.subscription_expires_at := NULL;
    NEW.plan_expires_at := NULL;
    -- H1: no self-granted plan state at signup.
    IF NEW.store_settings IS NOT NULL
       AND jsonb_typeof(NEW.store_settings) = 'object' THEN
      NEW.store_settings := NEW.store_settings - 'ownedPlans' - 'activePlan';
    END IF;
    RETURN NEW;
  END IF;
  -- UPDATE: H1 JSONB checks (before the team-member branch
  -- below returns early; platform owner exempt).
  IF NOT public.is_platform_owner() THEN
    v_old_settings := coalesce(OLD.store_settings, '{}'::jsonb);
    v_new_settings := coalesce(NEW.store_settings, '{}'::jsonb);
    IF (v_old_settings -> 'ownedPlans')
         IS DISTINCT FROM (v_new_settings -> 'ownedPlans') THEN
      RAISE EXCEPTION 'Owned plans can only be changed by the platform owner';
    END IF;
    IF lower(coalesce(v_old_settings ->> 'activePlan', ''))
         IS DISTINCT FROM lower(coalesce(v_new_settings ->> 'activePlan', '')) THEN
      v_new_active := lower(trim(coalesce(v_new_settings ->> 'activePlan', '')));
      IF NOT (auth.uid()::text = OLD.id
              AND v_new_active IN ('', 'free',
                    lower(trim(coalesce(OLD.plan, 'free'))))) THEN
        RAISE EXCEPTION 'Active plan can only be switched by the store owner to Free or the subscribed plan';
      END IF;
    END IF;
    IF auth.uid()::text <> OLD.id
       AND ((v_old_settings -> 'paymentSettings')
              IS DISTINCT FROM (v_new_settings -> 'paymentSettings')
            OR (v_old_settings -> 'settings' -> 'paymentSettings')
              IS DISTINCT FROM (v_new_settings -> 'settings' -> 'paymentSettings')) THEN
      v_old_identity := public.payment_identity(v_old_settings);
      v_new_identity := public.payment_identity(v_new_settings);
      SELECT coalesce(bool_or(elem <> ''), FALSE)
        INTO v_old_has_identity
        FROM jsonb_array_elements_text(v_old_identity) AS elem;
      IF v_old_has_identity AND v_old_identity IS DISTINCT FROM v_new_identity THEN
        RAISE EXCEPTION 'Payment numbers can only be changed by the store owner';
      END IF;
      -- No real numbers changed (app default re-serialisation,
      -- or numbers appearing where none were saved): restore
      -- the old payment sub-objects and let the rest of the
      -- settings save proceed.
      IF jsonb_typeof(v_new_settings) = 'object' THEN
        IF v_old_settings ? 'paymentSettings' THEN
          v_new_settings := jsonb_set(v_new_settings, '{paymentSettings}',
                                      v_old_settings -> 'paymentSettings');
        ELSE
          v_new_settings := v_new_settings - 'paymentSettings';
        END IF;
        IF jsonb_typeof(v_old_settings -> 'settings') = 'object'
           AND (v_old_settings -> 'settings') ? 'paymentSettings' THEN
          IF jsonb_typeof(v_new_settings -> 'settings') <> 'object' THEN
            v_new_settings := jsonb_set(v_new_settings, '{settings}', '{}'::jsonb);
          END IF;
          v_new_settings := jsonb_set(v_new_settings,
                                      '{settings,paymentSettings}',
                                      v_old_settings -> 'settings' -> 'paymentSettings');
        ELSIF jsonb_typeof(v_new_settings -> 'settings') = 'object' THEN
          v_new_settings := jsonb_set(v_new_settings, '{settings}',
                                      (v_new_settings -> 'settings') - 'paymentSettings');
        END IF;
        NEW.store_settings := v_new_settings;
      END IF;
    END IF;
  END IF;
  -- UPDATE by a team member on the store owner's row: only
  -- store_settings (and updated_at) may change.
  IF NOT public.is_platform_owner() AND OLD.id <> auth.uid()::text THEN
    IF NEW.id IS DISTINCT FROM OLD.id
       OR NEW.email IS DISTINCT FROM OLD.email
       OR NEW.full_name IS DISTINCT FROM OLD.full_name
       OR NEW.brand_name IS DISTINCT FROM OLD.brand_name
       OR NEW.phone IS DISTINCT FROM OLD.phone
       OR NEW.role IS DISTINCT FROM OLD.role
       OR NEW.plan IS DISTINCT FROM OLD.plan
       OR NEW.subscription_status IS DISTINCT FROM OLD.subscription_status
       OR NEW.billing_duration IS DISTINCT FROM OLD.billing_duration
       OR NEW.currency IS DISTINCT FROM OLD.currency
       OR NEW.business_type IS DISTINCT FROM OLD.business_type
       OR NEW.status IS DISTINCT FROM OLD.status
       OR NEW.subscription_expires_at IS DISTINCT FROM OLD.subscription_expires_at
       OR NEW.plan_expires_at IS DISTINCT FROM OLD.plan_expires_at
       OR NEW.trial_started_at IS DISTINCT FROM OLD.trial_started_at
       OR NEW.created_at IS DISTINCT FROM OLD.created_at
    THEN
      RAISE EXCEPTION 'Team members may only change store settings';
    END IF;
    RETURN NEW;
  END IF;
  IF public.is_platform_owner() THEN
    RETURN NEW;
  END IF;
  -- UPDATE of own row: privilege columns are platform-only.
  IF NEW.id IS DISTINCT FROM OLD.id
     OR lower(coalesce(NEW.plan,'free')) IS DISTINCT FROM lower(coalesce(OLD.plan,'free'))
     OR lower(coalesce(NEW.role,'owner')) IS DISTINCT FROM lower(coalesce(OLD.role,'owner'))
     OR lower(coalesce(NEW.status,'active')) IS DISTINCT FROM lower(coalesce(OLD.status,'active'))
     OR NEW.subscription_expires_at IS DISTINCT FROM OLD.subscription_expires_at
     OR NEW.plan_expires_at IS DISTINCT FROM OLD.plan_expires_at
     OR NEW.trial_started_at IS DISTINCT FROM OLD.trial_started_at
     OR lower(coalesce(NEW.email,'')) IS DISTINCT FROM lower(coalesce(OLD.email,''))
     OR coalesce(NEW.billing_duration,'monthly') IS DISTINCT FROM coalesce(OLD.billing_duration,'monthly')
  THEN
    RAISE EXCEPTION 'Plan, role and account status can only be changed by the platform owner';
  END IF;
  IF lower(coalesce(NEW.subscription_status,'active'))
       IS DISTINCT FROM lower(coalesce(OLD.subscription_status,'active'))
     AND NOT (
       lower(coalesce(OLD.subscription_status,'active')) IN ('active','pending')
       AND lower(coalesce(NEW.subscription_status,'active')) IN ('active','pending')
     )
  THEN
    RAISE EXCEPTION 'Subscription status can only be changed by the platform owner';
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS trg_guard_user_privileges ON public.users;
CREATE TRIGGER trg_guard_user_privileges
  BEFORE INSERT OR UPDATE ON public.users
  FOR EACH ROW EXECUTE FUNCTION public.guard_user_privilege_columns();

-- --------------------------------------------------------
-- 4. Policies: H3 write gate + H2 confirmed-email selects
--    + M5 owner-only subscription requests.
--    SELECT policies from 2026-12-27b are unchanged except
--    users/team_members/team_invitations (email branch now
--    confirmed-only). Every store-data INSERT/UPDATE/DELETE
--    policy from b/c is recreated verbatim plus
--    AND store_write_allowed(...). users, notifications and
--    subscription_requests writes are NOT gated (renewal
--    path must stay open for an expired owner).
-- --------------------------------------------------------
DO $$
DECLARE r RECORD;
BEGIN
  FOR r IN
    SELECT schemaname, tablename, policyname FROM pg_policies
    WHERE schemaname = 'public'
      AND (
        (tablename IN ('categories','products','customers','suppliers',
                       'sales','purchases','expenses','online_orders',
                       'store_records','team_members','team_invitations')
         AND cmd IN ('INSERT','UPDATE','DELETE','ALL'))
        OR (tablename, policyname) IN (
             ('users','users_select'),
             ('team_members','team_members_select'),
             ('team_invitations','team_invitations_select'),
             ('subscription_requests','subscription_requests_select'),
             ('subscription_requests','subscription_requests_insert'),
             ('subscription_requests','subscription_requests_update'),
             ('subscription_requests','subscription_requests_delete'))
      )
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON %I.%I', r.policyname, r.schemaname, r.tablename);
  END LOOP;
END $$;

-- H2: a team member reads the store owner's profile only via
-- a linked member_user_id or a confirmed email match.
CREATE POLICY users_select ON public.users FOR SELECT TO authenticated
  USING (
    public.is_platform_owner()
    OR id = auth.uid()::text
    OR EXISTS (
      SELECT 1 FROM public.team_members tm
      WHERE tm.owner_id = users.id
        AND lower(coalesce(tm.status, '')) IN ('active', 'accepted')
        AND (tm.member_user_id = auth.uid()::text
             OR (public.confirmed_jwt_email() <> ''
                 AND lower(tm.email) = public.confirmed_jwt_email()))
    )
  );

-- Store data tables (2026-12-27b permission matrix + H3 gate).
CREATE POLICY categories_insert ON public.categories FOR INSERT TO authenticated
  WITH CHECK (public.store_permission(user_id, 'categories') AND public.store_write_allowed(user_id));
CREATE POLICY categories_update ON public.categories FOR UPDATE TO authenticated
  USING (public.store_permission(user_id, 'categories') AND public.store_write_allowed(user_id))
  WITH CHECK (public.store_permission(user_id, 'categories') AND public.store_write_allowed(user_id));
CREATE POLICY categories_delete ON public.categories FOR DELETE TO authenticated
  USING (public.store_can_delete(user_id, 'categories') AND public.store_write_allowed(user_id));
CREATE POLICY products_insert ON public.products FOR INSERT TO authenticated
  WITH CHECK (public.store_permission(user_id, 'createProduct') AND public.store_write_allowed(user_id));
CREATE POLICY products_update ON public.products FOR UPDATE TO authenticated
  USING ((public.store_permission(user_id, 'editProduct') OR public.store_permission(user_id, 'stockAdjustment')) AND public.store_write_allowed(user_id))
  WITH CHECK ((public.store_permission(user_id, 'editProduct') OR public.store_permission(user_id, 'stockAdjustment')) AND public.store_write_allowed(user_id));
CREATE POLICY products_delete ON public.products FOR DELETE TO authenticated
  USING (public.store_can_delete(user_id, 'deleteProduct') AND public.store_write_allowed(user_id));
CREATE POLICY customers_insert ON public.customers FOR INSERT TO authenticated
  WITH CHECK ((public.store_permission(user_id, 'customers') OR public.store_permission(user_id, 'pos') OR public.store_permission(user_id, 'quickSale')) AND public.store_write_allowed(user_id));
CREATE POLICY customers_update ON public.customers FOR UPDATE TO authenticated
  USING ((public.store_permission(user_id, 'customers') OR public.store_permission(user_id, 'pos') OR public.store_permission(user_id, 'quickSale')) AND public.store_write_allowed(user_id))
  WITH CHECK ((public.store_permission(user_id, 'customers') OR public.store_permission(user_id, 'pos') OR public.store_permission(user_id, 'quickSale')) AND public.store_write_allowed(user_id));
CREATE POLICY customers_delete ON public.customers FOR DELETE TO authenticated
  USING (public.store_can_delete(user_id, 'customers') AND public.store_write_allowed(user_id));
CREATE POLICY suppliers_insert ON public.suppliers FOR INSERT TO authenticated
  WITH CHECK (public.store_permission(user_id, 'suppliers') AND public.store_write_allowed(user_id));
CREATE POLICY suppliers_update ON public.suppliers FOR UPDATE TO authenticated
  USING (public.store_permission(user_id, 'suppliers') AND public.store_write_allowed(user_id))
  WITH CHECK (public.store_permission(user_id, 'suppliers') AND public.store_write_allowed(user_id));
CREATE POLICY suppliers_delete ON public.suppliers FOR DELETE TO authenticated
  USING (public.store_can_delete(user_id, 'suppliers') AND public.store_write_allowed(user_id));
CREATE POLICY sales_insert ON public.sales FOR INSERT TO authenticated
  WITH CHECK ((public.store_permission(user_id, 'sales') OR public.store_permission(user_id, 'pos') OR public.store_permission(user_id, 'quickSale')) AND public.store_write_allowed(user_id));
CREATE POLICY sales_update ON public.sales FOR UPDATE TO authenticated
  USING ((public.store_permission(user_id, 'sales') OR public.store_permission(user_id, 'refund') OR public.store_permission(user_id, 'customerDue')) AND public.store_write_allowed(user_id))
  WITH CHECK ((public.store_permission(user_id, 'sales') OR public.store_permission(user_id, 'refund') OR public.store_permission(user_id, 'customerDue')) AND public.store_write_allowed(user_id));
CREATE POLICY sales_delete ON public.sales FOR DELETE TO authenticated
  USING (public.store_can_delete(user_id, 'refund') AND public.store_write_allowed(user_id));
CREATE POLICY purchases_insert ON public.purchases FOR INSERT TO authenticated
  WITH CHECK (public.store_permission(user_id, 'purchases') AND public.store_write_allowed(user_id));
CREATE POLICY purchases_update ON public.purchases FOR UPDATE TO authenticated
  USING (public.store_permission(user_id, 'purchases') AND public.store_write_allowed(user_id))
  WITH CHECK (public.store_permission(user_id, 'purchases') AND public.store_write_allowed(user_id));
CREATE POLICY purchases_delete ON public.purchases FOR DELETE TO authenticated
  USING (public.store_can_delete(user_id, 'purchases') AND public.store_write_allowed(user_id));
CREATE POLICY expenses_insert ON public.expenses FOR INSERT TO authenticated
  WITH CHECK (public.store_permission(user_id, 'expenses') AND public.store_write_allowed(user_id));
CREATE POLICY expenses_update ON public.expenses FOR UPDATE TO authenticated
  USING (public.store_permission(user_id, 'expenses') AND public.store_write_allowed(user_id))
  WITH CHECK (public.store_permission(user_id, 'expenses') AND public.store_write_allowed(user_id));
CREATE POLICY expenses_delete ON public.expenses FOR DELETE TO authenticated
  USING (public.store_can_delete(user_id, 'expenses') AND public.store_write_allowed(user_id));
CREATE POLICY online_orders_insert ON public.online_orders FOR INSERT TO authenticated
  WITH CHECK (public.store_permission(user_id, 'sales') AND public.store_write_allowed(user_id));
CREATE POLICY online_orders_update ON public.online_orders FOR UPDATE TO authenticated
  USING (public.store_permission(user_id, 'sales') AND public.store_write_allowed(user_id))
  WITH CHECK (public.store_permission(user_id, 'sales') AND public.store_write_allowed(user_id));
CREATE POLICY online_orders_delete ON public.online_orders FOR DELETE TO authenticated
  USING (public.store_can_delete(user_id, 'sales') AND public.store_write_allowed(user_id));

-- store_records (2026-12-27c device-aware matrix + H3 gate).
-- Note: an expired store's staff device request is also
-- blocked; the store is read-only until renewed.
CREATE POLICY store_records_insert ON public.store_records FOR INSERT TO authenticated
  WITH CHECK (public.store_record_access_data(owner_id, collection, record_id, 'insert', data)
              AND public.store_write_allowed(owner_id));
CREATE POLICY store_records_update ON public.store_records FOR UPDATE TO authenticated
  USING ((public.store_record_access_data(owner_id, collection, record_id, 'update_old', data)
          OR public.store_record_access(owner_id, collection, record_id, 'update'))
         AND public.store_write_allowed(owner_id))
  WITH CHECK ((public.store_record_access_data(owner_id, collection, record_id, 'update_new', data)
               OR public.store_record_access(owner_id, collection, record_id, 'update'))
              AND public.store_write_allowed(owner_id));
CREATE POLICY store_records_delete ON public.store_records FOR DELETE TO authenticated
  USING (public.store_record_access(owner_id, collection, record_id, 'delete')
         AND public.store_write_allowed(owner_id));

-- team_members / team_invitations: H2 confirmed-email select
-- (this is what stops an unconfirmed signup reading the
-- invite token); management writes are H3-gated.
CREATE POLICY team_members_select ON public.team_members FOR SELECT TO authenticated
  USING (
    public.is_store_owner(owner_id)
    OR member_user_id = auth.uid()::text
    OR (public.confirmed_jwt_email() <> ''
        AND lower(email) = public.confirmed_jwt_email())
  );
CREATE POLICY team_members_insert ON public.team_members FOR INSERT TO authenticated
  WITH CHECK (public.is_store_owner(owner_id) AND public.store_write_allowed(owner_id));
CREATE POLICY team_members_update ON public.team_members FOR UPDATE TO authenticated
  USING (public.is_store_owner(owner_id) AND public.store_write_allowed(owner_id))
  WITH CHECK (public.is_store_owner(owner_id) AND public.store_write_allowed(owner_id));
CREATE POLICY team_members_delete ON public.team_members FOR DELETE TO authenticated
  USING (public.is_store_owner(owner_id) AND public.store_write_allowed(owner_id));

CREATE POLICY team_invitations_select ON public.team_invitations FOR SELECT TO authenticated
  USING (
    public.is_store_owner(owner_id)
    OR (public.confirmed_jwt_email() <> ''
        AND lower(email) = public.confirmed_jwt_email())
  );
CREATE POLICY team_invitations_insert ON public.team_invitations FOR INSERT TO authenticated
  WITH CHECK (public.is_store_owner(owner_id) AND public.store_write_allowed(owner_id));
CREATE POLICY team_invitations_update ON public.team_invitations FOR UPDATE TO authenticated
  USING (public.is_store_owner(owner_id) AND public.store_write_allowed(owner_id))
  WITH CHECK (public.is_store_owner(owner_id) AND public.store_write_allowed(owner_id));
CREATE POLICY team_invitations_delete ON public.team_invitations FOR DELETE TO authenticated
  USING (public.is_store_owner(owner_id) AND public.store_write_allowed(owner_id));

-- M5: subscription requests are owner-only. This replaces
-- the 2026-12-27b tail policies that let any team member
-- read/create requests for the store. Update keeps the
-- 2026-12-27 shape (own row; the guard trigger from that
-- migration limits the requester to cancelling a pending
-- request). Not H3-gated: this is the renewal path.
CREATE POLICY subscription_requests_select ON public.subscription_requests
  FOR SELECT TO authenticated
  USING (public.is_platform_owner() OR user_id = auth.uid()::text);
CREATE POLICY subscription_requests_insert ON public.subscription_requests
  FOR INSERT TO authenticated
  WITH CHECK (
    public.is_platform_owner()
    OR (user_id = auth.uid()::text AND coalesce(status, 'pending') = 'pending')
  );
CREATE POLICY subscription_requests_update ON public.subscription_requests
  FOR UPDATE TO authenticated
  USING (public.is_platform_owner() OR user_id = auth.uid()::text)
  WITH CHECK (public.is_platform_owner() OR user_id = auth.uid()::text);
CREATE POLICY subscription_requests_delete ON public.subscription_requests
  FOR DELETE TO authenticated
  USING (public.is_platform_owner());
REVOKE ALL ON public.subscription_requests FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.subscription_requests TO authenticated;

-- --------------------------------------------------------
-- 5. M4: cashier-tier limits.
--
-- buy_price visibility: NOT fixable safely in RLS. Postgres
-- column privileges are per database ROLE, and owner and
-- cashier share the 'authenticated' role, so revoking
-- SELECT (buy_price) would break the owner's own POS/reports
-- (the client selects *). A cashier-safe view would need a
-- client change to read from it, and sales.items JSONB also
-- carries buyingPrice per line, which no column rule can
-- hide. So: cashier can still SEE buy_price (documented
-- residual risk), but cannot CHANGE it (trigger below).
-- Proper fix later: strip buyingPrice from sale items at
-- write time + a products view without buy_price for staff,
-- with the client reading the view for cashier roles.
-- Likewise customers.total_due stays cashier-writable: a
-- due sale and a due collection both legitimately move it.
-- The sale-level due is protected below.
-- --------------------------------------------------------
CREATE OR REPLACE FUNCTION public.guard_cashier_sale_update()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.is_cashier_tier(OLD.user_id) THEN
    RETURN NEW;
  END IF;
  -- Amounts and identity of an existing sale are frozen for
  -- cashier-tier staff (corrections/voids need refund,
  -- manager, or the owner).
  IF NEW.id IS DISTINCT FROM OLD.id
     OR NEW.user_id IS DISTINCT FROM OLD.user_id
     OR NEW.invoice_no IS DISTINCT FROM OLD.invoice_no
     OR NEW.customer_id IS DISTINCT FROM OLD.customer_id
     OR NEW.items IS DISTINCT FROM OLD.items
     OR NEW.subtotal IS DISTINCT FROM OLD.subtotal
     OR NEW.discount IS DISTINCT FROM OLD.discount
     OR NEW.vat IS DISTINCT FROM OLD.vat
     OR NEW.grand_total IS DISTINCT FROM OLD.grand_total
     OR NEW.created_at IS DISTINCT FROM OLD.created_at
     OR NEW.public_link_expires_at IS DISTINCT FROM OLD.public_link_expires_at
     OR (NEW.metadata ->> 'opId') IS DISTINCT FROM (OLD.metadata ->> 'opId')
  THEN
    RAISE EXCEPTION 'Cashier cannot change sale amounts; ask a manager or the owner';
  END IF;
  -- paid/due may move only as a due collection: paid up and
  -- due down by exactly the same amount, never negative,
  -- never paid beyond the bill. (Identical re-upserts from
  -- the sync queue pass: both deltas are zero.)
  IF (NEW.paid_amount IS DISTINCT FROM OLD.paid_amount
      OR NEW.due_amount IS DISTINCT FROM OLD.due_amount)
     AND (coalesce(NEW.paid_amount, 0) < coalesce(OLD.paid_amount, 0)
     OR coalesce(NEW.due_amount, 0) > coalesce(OLD.due_amount, 0)
     OR coalesce(NEW.paid_amount, 0) < 0
     OR coalesce(NEW.due_amount, 0) < 0
     OR coalesce(NEW.paid_amount, 0) > coalesce(OLD.grand_total, 0)
     OR (coalesce(NEW.paid_amount, 0) - coalesce(OLD.paid_amount, 0))
        <> (coalesce(OLD.due_amount, 0) - coalesce(NEW.due_amount, 0)))
  THEN
    RAISE EXCEPTION 'Cashier can only collect due (paid up, due down by the same amount)';
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS trg_guard_cashier_sale_update ON public.sales;
CREATE TRIGGER trg_guard_cashier_sale_update
  BEFORE UPDATE ON public.sales
  FOR EACH ROW EXECUTE FUNCTION public.guard_cashier_sale_update();

-- New sales by cashier-tier staff: amounts must at least be
-- sane (no negative bill/paid/due through the API).
CREATE OR REPLACE FUNCTION public.guard_cashier_sale_insert()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF public.is_cashier_tier(NEW.user_id)
     AND (coalesce(NEW.grand_total, 0) < 0
          OR coalesce(NEW.paid_amount, 0) < 0
          OR coalesce(NEW.due_amount, 0) < 0
          OR coalesce(NEW.subtotal, 0) < 0
          OR coalesce(NEW.discount, 0) < 0) THEN
    RAISE EXCEPTION 'Sale amounts cannot be negative';
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS trg_guard_cashier_sale_insert ON public.sales;
CREATE TRIGGER trg_guard_cashier_sale_insert
  BEFORE INSERT ON public.sales
  FOR EACH ROW EXECUTE FUNCTION public.guard_cashier_sale_insert();

-- Products: direct UPDATE already needs editProduct/
-- stockAdjustment (cashier defaults have neither). If a
-- cashier is explicitly granted editProduct, buy_price and
-- stock still cannot move directly; stock moves only
-- through the sale-matched RPC below.
CREATE OR REPLACE FUNCTION public.guard_cashier_product_update()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF public.is_cashier_tier(OLD.user_id)
     AND (NEW.id IS DISTINCT FROM OLD.id
          OR NEW.user_id IS DISTINCT FROM OLD.user_id
          OR NEW.buy_price IS DISTINCT FROM OLD.buy_price
          OR NEW.stock IS DISTINCT FROM OLD.stock) THEN
    RAISE EXCEPTION 'Cashier cannot change buying price or stock directly';
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS trg_guard_cashier_product_update ON public.products;
CREATE TRIGGER trg_guard_cashier_product_update
  BEFORE UPDATE ON public.products
  FOR EACH ROW EXECUTE FUNCTION public.guard_cashier_product_update();

-- Customers: cashier cannot extend/revoke the public due
-- link or move a customer between stores.
CREATE OR REPLACE FUNCTION public.guard_cashier_customer_update()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF public.is_cashier_tier(OLD.user_id)
     AND (NEW.id IS DISTINCT FROM OLD.id
          OR NEW.user_id IS DISTINCT FROM OLD.user_id
          OR NEW.public_link_expires_at IS DISTINCT FROM OLD.public_link_expires_at) THEN
    RAISE EXCEPTION 'Cashier cannot change the public due link or move customers';
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS trg_guard_cashier_customer_update ON public.customers;
CREATE TRIGGER trg_guard_cashier_customer_update
  BEFORE UPDATE ON public.customers
  FOR EACH ROW EXECUTE FUNCTION public.guard_cashier_customer_update();

-- Stock RPCs (2026-12-27b versions + H3 gate in
-- can_adjust_stock + M4 sale matching for cashier-tier
-- stock-out). The sync queue saves the sale row FIRST
-- (metadata.opId = queue op id, items carry productId +
-- quantity) and only then calls adjust_product_stock_once,
-- so a legitimate cashier sale always has a matching sale;
-- a bare API stock decrement does not.
CREATE OR REPLACE FUNCTION public.can_adjust_stock(p_owner_id TEXT, p_delta NUMERIC)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.store_write_allowed(p_owner_id) AND CASE
    WHEN p_delta < 0 THEN
      public.store_permission(p_owner_id, 'pos')
      OR public.store_permission(p_owner_id, 'quickSale')
      OR public.store_permission(p_owner_id, 'sales')
      OR public.store_permission(p_owner_id, 'stockAdjustment')
      OR public.store_permission(p_owner_id, 'editProduct')
    WHEN p_delta > 0 THEN
      public.store_permission(p_owner_id, 'purchases')
      OR public.store_permission(p_owner_id, 'stockAdjustment')
      OR public.store_permission(p_owner_id, 'inventory')
      OR public.store_permission(p_owner_id, 'refund')
      OR public.store_permission(p_owner_id, 'editProduct')
    ELSE public.can_access_store(p_owner_id)
  END;
$$;

CREATE OR REPLACE FUNCTION public.adjust_product_stock(
  p_owner_id TEXT, p_product_id TEXT, p_delta NUMERIC)
RETURNS NUMERIC LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_stock NUMERIC;
BEGIN
  IF p_delta IS NULL OR p_delta = 'NaN'::numeric OR abs(p_delta) > 1000000 THEN
    RAISE EXCEPTION 'Invalid stock delta';
  END IF;
  IF NOT public.can_adjust_stock(p_owner_id, p_delta) THEN
    RAISE EXCEPTION 'Not allowed to adjust stock for this store';
  END IF;
  -- No op id = no sale to match against: cashier-tier staff
  -- must go through adjust_product_stock_once with a sale.
  IF p_delta < 0 AND public.is_cashier_tier(p_owner_id) THEN
    RAISE EXCEPTION 'Cashier stock-out must match a saved sale';
  END IF;
  UPDATE public.products
     SET stock = GREATEST(0, coalesce(stock, 0) + p_delta),
         updated_at = NOW()
   WHERE id = p_product_id AND user_id = p_owner_id
   RETURNING stock INTO v_stock;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Product not found in this store';
  END IF;
  RETURN v_stock;
END;
$$;

CREATE OR REPLACE FUNCTION public.adjust_product_stock_once(
  p_owner_id TEXT, p_product_id TEXT, p_delta NUMERIC, p_op_id TEXT)
RETURNS NUMERIC LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_stock NUMERIC;
  v_inserted BOOLEAN;
  v_sold_qty NUMERIC;
BEGIN
  IF p_owner_id IS NULL OR p_product_id IS NULL
     OR p_op_id IS NULL OR length(trim(p_op_id)) = 0 OR length(p_op_id) > 200 THEN
    RAISE EXCEPTION 'Invalid stock operation';
  END IF;
  IF p_delta IS NULL OR p_delta = 'NaN'::numeric OR abs(p_delta) > 1000000 THEN
    RAISE EXCEPTION 'Invalid stock delta';
  END IF;
  IF NOT public.can_adjust_stock(p_owner_id, p_delta) THEN
    RAISE EXCEPTION 'Not allowed to adjust stock for this store';
  END IF;
  IF p_delta < 0 AND public.is_cashier_tier(p_owner_id) THEN
    -- Stock-out must be covered by a saved sale carrying
    -- this op id and at least this quantity of the product.
    SELECT coalesce(sum(
             CASE WHEN (elem ->> 'quantity') ~ '^-?[0-9]+(\.[0-9]+)?$'
                  THEN abs((elem ->> 'quantity')::numeric) ELSE 0 END), 0)
      INTO v_sold_qty
      FROM public.sales s,
           jsonb_array_elements(
             CASE WHEN jsonb_typeof(coalesce(s.items, '[]'::jsonb)) = 'array'
                  THEN coalesce(s.items, '[]'::jsonb) ELSE '[]'::jsonb END
           ) AS elem
     WHERE s.user_id = p_owner_id
       AND s.metadata ->> 'opId' = p_op_id
       AND elem ->> 'productId' = p_product_id;
    IF coalesce(v_sold_qty, 0) < abs(p_delta) THEN
      RAISE EXCEPTION 'Cashier stock-out must match a saved sale';
    END IF;
  END IF;
  IF p_delta = 0 THEN
    SELECT stock INTO v_stock FROM public.products
     WHERE id = p_product_id AND user_id = p_owner_id;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Product not found in this store';
    END IF;
    RETURN coalesce(v_stock, 0);
  END IF;
  INSERT INTO public.stock_adjustment_ops (owner_id, op_id, product_id, delta, actor_id)
  VALUES (p_owner_id, p_op_id, p_product_id, p_delta, auth.uid()::text)
  ON CONFLICT (owner_id, op_id, product_id) DO NOTHING
  RETURNING TRUE INTO v_inserted;
  IF v_inserted THEN
    UPDATE public.products
       SET stock = GREATEST(0, coalesce(stock, 0) + p_delta),
           updated_at = NOW()
     WHERE id = p_product_id AND user_id = p_owner_id
     RETURNING stock INTO v_stock;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Product not found in this store';
    END IF;
    UPDATE public.stock_adjustment_ops
       SET resulting_stock = v_stock
     WHERE owner_id = p_owner_id AND op_id = p_op_id AND product_id = p_product_id;
    RETURN v_stock;
  END IF;
  SELECT stock INTO v_stock FROM public.products
   WHERE id = p_product_id AND user_id = p_owner_id;
  IF FOUND THEN
    RETURN coalesce(v_stock, 0);
  END IF;
  SELECT resulting_stock INTO v_stock FROM public.stock_adjustment_ops
   WHERE owner_id = p_owner_id AND op_id = p_op_id AND product_id = p_product_id;
  RETURN coalesce(v_stock, 0);
END;
$$;

-- --------------------------------------------------------
-- 6. H2: invite acceptance + membership claim require a
--    confirmed email. (2026-12-27 versions + the confirmed
--    check. get_team_invitation(token) is unchanged: the
--    secret token itself is the credential there, and its
--    payload carries no token back.)
-- --------------------------------------------------------
CREATE OR REPLACE FUNCTION public.accept_team_invitation(p_token TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE inv RECORD;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Sign in with the invited email to accept this invitation';
  END IF;
  IF NOT public.email_is_confirmed() THEN
    RAISE EXCEPTION 'Please confirm your email first, then accept this invitation';
  END IF;
  SELECT * INTO inv FROM public.team_invitations
   WHERE token = trim(coalesce(p_token, '')) FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Invitation not found'; END IF;
  IF inv.status <> 'pending' THEN
    RAISE EXCEPTION 'This invitation has already been used or revoked';
  END IF;
  IF inv.expires_at IS NOT NULL AND inv.expires_at < NOW() THEN
    UPDATE public.team_invitations SET status = 'expired' WHERE id = inv.id;
    RAISE EXCEPTION 'Invitation expired. Please ask the store owner to send a new invitation.';
  END IF;
  IF lower(inv.email) <> public.confirmed_jwt_email() THEN
    RAISE EXCEPTION 'This invitation was sent to a different email address';
  END IF;
  INSERT INTO public.team_members
    (owner_id, name, email, phone, role, permissions, status, member_user_id)
  VALUES (
    inv.owner_id,
    coalesce(nullif(inv.name, ''), split_part(inv.email, '@', 1)),
    lower(inv.email),
    inv.phone,
    lower(coalesce(inv.role, 'cashier')),
    coalesce(inv.permissions, '{}'::jsonb),
    'active',
    auth.uid()::text
  )
  ON CONFLICT (owner_id, lower(email)) DO UPDATE
    SET name = EXCLUDED.name,
        phone = coalesce(EXCLUDED.phone, public.team_members.phone),
        role = EXCLUDED.role,
        permissions = EXCLUDED.permissions,
        status = 'active',
        member_user_id = EXCLUDED.member_user_id,
        updated_at = NOW();
  UPDATE public.team_invitations
     SET status = 'accepted', accepted_by = auth.uid()::text, accepted_at = NOW()
   WHERE id = inv.id;
  RETURN jsonb_build_object(
    'invitationId', inv.id,
    'ownerId', inv.owner_id,
    'role', inv.role,
    'permissions', coalesce(inv.permissions, '{}'::jsonb)
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.claim_team_membership()
RETURNS INTEGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE n INTEGER;
BEGIN
  IF auth.uid() IS NULL OR NOT public.email_is_confirmed() THEN
    RETURN 0;
  END IF;
  UPDATE public.team_members
     SET member_user_id = auth.uid()::text, last_active_at = NOW()
   WHERE lower(email) = public.confirmed_jwt_email()
     AND lower(coalesce(status, '')) IN ('active', 'accepted');
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END;
$$;

-- --------------------------------------------------------
-- 7. M7: public invoice/due RPCs check link expiry.
--    (2026-12-27b versions + the expiry condition. A NULL
--    expiry is treated as expired: section 0 backfills
--    every existing row and new rows default to +90 days,
--    so NULL only appears if someone cleared it, which
--    must not resurrect a permanent link.)
-- --------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_public_invoice(p_invoice_number TEXT)
RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  s RECORD;
  u RECORD;
  v_count INTEGER;
BEGIN
  IF p_invoice_number IS NULL
     OR trim(p_invoice_number) !~ '^[A-Za-z0-9][A-Za-z0-9._/-]{7,127}$' THEN
    RETURN NULL;
  END IF;
  SELECT count(*) INTO v_count FROM public.sales
   WHERE invoice_no = trim(p_invoice_number);
  IF v_count <> 1 THEN RETURN NULL; END IF;
  SELECT * INTO s FROM public.sales WHERE invoice_no = trim(p_invoice_number) LIMIT 1;
  IF s.public_link_expires_at IS NULL OR s.public_link_expires_at <= NOW() THEN
    RETURN NULL;
  END IF;
  SELECT brand_name, phone, store_settings INTO u
    FROM public.users WHERE id = s.user_id LIMIT 1;
  RETURN jsonb_build_object(
    'invoiceNo', s.invoice_no,
    'date', s.created_at,
    'customerName', s.customer_name,
    'items', public.public_sale_items(s.items),
    'subtotal', s.subtotal,
    'discount', s.discount,
    'tax', s.vat,
    'total', s.grand_total,
    'paidAmount', s.paid_amount,
    'dueAmount', s.due_amount,
    'paymentMethod', s.payment_method,
    'store', jsonb_build_object(
      'brandName', coalesce(u.brand_name, ''),
      'phone', coalesce(u.phone, ''),
      'address', coalesce(u.store_settings -> 'settings' ->> 'storeAddress', '')
    )
  );
END;
$$;
CREATE OR REPLACE FUNCTION public.get_public_invoice(p_invoice_no TEXT, p_compat BOOLEAN)
RETURNS JSONB LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.get_public_invoice(p_invoice_no);
$$;

CREATE OR REPLACE FUNCTION public.get_public_due(p_customer_id TEXT)
RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  c RECORD;
  u RECORD;
  v_sales JSONB;
BEGIN
  IF p_customer_id IS NULL
     OR trim(p_customer_id) !~ '^[A-Za-z0-9][A-Za-z0-9._-]{5,127}$' THEN
    RETURN NULL;
  END IF;
  SELECT * INTO c FROM public.customers WHERE id = trim(p_customer_id) LIMIT 1;
  IF NOT FOUND THEN RETURN NULL; END IF;
  IF c.public_link_expires_at IS NULL OR c.public_link_expires_at <= NOW() THEN
    RETURN NULL;
  END IF;
  SELECT brand_name, phone, store_settings INTO u
    FROM public.users WHERE id = c.user_id LIMIT 1;
  SELECT coalesce(jsonb_agg(row_to_json(x)::jsonb ORDER BY x.date DESC), '[]'::jsonb)
    INTO v_sales
    FROM (
      SELECT invoice_no AS "invoiceNo", created_at AS date,
             subtotal, discount, vat AS tax, grand_total AS total,
             paid_amount AS "paidAmount", due_amount AS "dueAmount",
             public.public_sale_items(items) AS items
      FROM public.sales
      WHERE customer_id = c.id AND user_id = c.user_id
      ORDER BY created_at DESC
      LIMIT 20
    ) x;
  RETURN jsonb_build_object(
    'customer', jsonb_build_object(
      'id', c.id,
      'name', c.name,
      'phone', coalesce(c.phone, ''),
      'address', coalesce(c.address, ''),
      'dueAmount', coalesce(c.total_due, 0),
      'totalDue', coalesce(c.total_due, 0)
    ),
    'sales', v_sales,
    'store', jsonb_build_object(
      'brandName', coalesce(u.brand_name, ''),
      'phone', coalesce(u.phone, ''),
      'address', coalesce(u.store_settings -> 'settings' ->> 'storeAddress', '')
    )
  );
END;
$$;

-- --------------------------------------------------------
-- 8. Function grants (same pattern as 2026-12-27b).
-- --------------------------------------------------------
REVOKE ALL ON FUNCTION public.email_is_confirmed() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.confirmed_jwt_email() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.store_write_allowed(TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.is_cashier_tier(TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.payment_identity(JSONB) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.can_access_store(TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.store_permission(TEXT, TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.store_can_delete(TEXT, TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.store_record_access_data(TEXT, TEXT, TEXT, TEXT, JSONB) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.can_adjust_stock(TEXT, NUMERIC) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.adjust_product_stock(TEXT, TEXT, NUMERIC) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.adjust_product_stock_once(TEXT, TEXT, NUMERIC, TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.accept_team_invitation(TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.claim_team_membership() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.get_public_invoice(TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.get_public_invoice(TEXT, BOOLEAN) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.get_public_due(TEXT) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.email_is_confirmed() TO authenticated;
GRANT EXECUTE ON FUNCTION public.confirmed_jwt_email() TO authenticated;
GRANT EXECUTE ON FUNCTION public.store_write_allowed(TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_cashier_tier(TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.can_access_store(TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.store_permission(TEXT, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.store_can_delete(TEXT, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.store_record_access_data(TEXT, TEXT, TEXT, TEXT, JSONB) TO authenticated;
GRANT EXECUTE ON FUNCTION public.can_adjust_stock(TEXT, NUMERIC) TO authenticated;
GRANT EXECUTE ON FUNCTION public.adjust_product_stock(TEXT, TEXT, NUMERIC) TO authenticated;
GRANT EXECUTE ON FUNCTION public.adjust_product_stock_once(TEXT, TEXT, NUMERIC, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.accept_team_invitation(TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.claim_team_membership() TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_public_invoice(TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_public_invoice(TEXT, BOOLEAN) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_public_due(TEXT) TO anon, authenticated;
-- payment_identity is only called from inside the guard
-- trigger; no direct grant.

-- ========================================================
-- VERIFICATION (run manually after applying; all commented)
-- ========================================================
-- 1. No permissive policies survive (expect 0 rows):
--   SELECT tablename, policyname, qual FROM pg_policies
--    WHERE schemaname = 'public' AND qual = 'true';
-- 2. Every store-data write policy carries the H3 gate
--    (expect 0 rows):
--   SELECT tablename, policyname FROM pg_policies
--    WHERE schemaname = 'public'
--      AND tablename IN ('categories','products','customers',
--        'suppliers','sales','purchases','expenses',
--        'online_orders','store_records','team_members',
--        'team_invitations')
--      AND cmd IN ('INSERT','UPDATE','DELETE')
--      AND coalesce(qual,'') || coalesce(with_check,'')
--          NOT LIKE '%store_write_allowed%';
-- 3. Who is read-only right now (run as SQL editor; the
--    function is caller-sensitive, so this lists raw
--    entitlement inputs, not store_write_allowed output):
--   SELECT id, email, plan, subscription_status, status,
--          coalesce(plan_expires_at, subscription_expires_at)
--            AS paid_expiry,
--          coalesce(trial_started_at, created_at) AS trial_start
--     FROM public.users
--    WHERE lower(coalesce(plan,'free')) IN ('free','starter')
--      AND coalesce(trial_started_at, created_at)
--            < NOW() - INTERVAL '32 days';
-- 4. Public links already expired by the backfill:
--   SELECT count(*) FROM public.sales
--    WHERE public_link_expires_at <= NOW();
--   SELECT count(*) FROM public.customers
--    WHERE public_link_expires_at <= NOW()
--      AND coalesce(total_due,0) > 0;  -- due links now dead
--      -- but money still owed: extend these if wanted:
--      -- UPDATE public.customers
--      --    SET public_link_expires_at = NOW() + INTERVAL '90 days'
--      --  WHERE public_link_expires_at <= NOW()
--      --    AND coalesce(total_due,0) > 0;
-- 5. Team members whose email is NOT confirmed in auth
--    (they lose email-based access until they confirm;
--    member_user_id-linked members are unaffected):
--   SELECT tm.owner_id, tm.email, tm.role, tm.member_user_id
--     FROM public.team_members tm
--     LEFT JOIN auth.users au
--       ON lower(au.email) = lower(tm.email)
--    WHERE lower(coalesce(tm.status,'')) IN ('active','accepted')
--      AND (au.id IS NULL OR au.email_confirmed_at IS NULL);
-- 6. Manual API checks (as the named user, via the app or
--    PostgREST): Free-expired owner INSERT into sales ->
--    RLS rejection, SELECT still works, INSERT into
--    subscription_requests (own id) works; owner UPDATE
--    users SET store_settings ownedPlans=['Lifetime'] ->
--    'Owned plans can only be changed...'; team member
--    UPDATE owner paymentSettings number -> 'Payment
--    numbers can only be changed...'; cashier UPDATE sales
--    SET grand_total=1 -> 'Cashier cannot change...';
--    cashier adjust_product_stock_once with a made-up op id
--    -> 'Cashier stock-out must match a saved sale';
--    unconfirmed signup SELECT team_invitations -> 0 rows.

-- ========================================================
-- CLEANUP: fake ownedPlans / activePlan (H1 leftovers)
-- Run the SELECT first and review every row by hand: a row
-- can also be a legitimate platform grant where ownedPlans
-- was written but users.plan was not updated. For a legit
-- grant, fix users.plan/expiry instead of stripping. Only
-- then run the UPDATEs (SQL editor / service role only;
-- they are commented out and nothing runs automatically).
-- ========================================================
-- SELECT id, email, plan, subscription_status,
--        coalesce(plan_expires_at, subscription_expires_at)
--          AS paid_expiry,
--        store_settings -> 'ownedPlans' AS owned_plans,
--        store_settings ->> 'activePlan' AS active_plan
--   FROM public.users
--  WHERE (
--          jsonb_typeof(store_settings -> 'ownedPlans') = 'array'
--          AND EXISTS (
--            SELECT 1
--              FROM jsonb_array_elements_text(
--                     store_settings -> 'ownedPlans') AS p
--             WHERE lower(p) NOT IN
--                     ('free', lower(trim(coalesce(plan,'free'))))
--          )
--        )
--     OR lower(coalesce(store_settings ->> 'activePlan',''))
--          NOT IN ('', 'free', lower(trim(coalesce(plan,'free'))));
--
-- -- Strip ownedPlans back to [Free, users.plan] and clear a
-- -- forged activePlan. Review the SELECT output first!
-- UPDATE public.users
--    SET store_settings =
--          jsonb_set(
--            CASE
--              WHEN lower(coalesce(store_settings ->> 'activePlan',''))
--                     IN ('', 'free',
--                         lower(trim(coalesce(plan,'free'))))
--              THEN store_settings
--              ELSE store_settings - 'activePlan'
--            END,
--            '{ownedPlans}',
--            CASE WHEN lower(trim(coalesce(plan,'free'))) = 'free'
--                 THEN '["Free"]'::jsonb
--                 ELSE jsonb_build_array(
--                        'Free',
--                        initcap(lower(trim(plan))))
--            END)
--  WHERE jsonb_typeof(store_settings -> 'ownedPlans') = 'array'
--    AND EXISTS (
--          SELECT 1
--            FROM jsonb_array_elements_text(
--                   store_settings -> 'ownedPlans') AS p
--           WHERE lower(p) NOT IN
--                   ('free', lower(trim(coalesce(plan,'free'))))
--        );
