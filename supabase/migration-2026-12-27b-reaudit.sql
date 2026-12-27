-- ========================================================
-- YearInvo reaudit migration — 2026-12-27b (slice A)
-- IDEMPOTENT: safe to run multiple times.
-- Apply manually in the Supabase SQL editor (project
-- khntourzpzwyshnlpvak) AFTER migration-2026-12-27-security.sql.
-- The app never executes this file.
--
-- DEPLOY ORDER: apply this migration before (or together with)
-- the client build that sends stock op ids. The client falls
-- back to absolute-stock upserts while adjust_product_stock_once
-- is missing, which is retry-safe on its own, but an op that
-- partially synced via that fallback and retries only after this
-- migration lands could apply its delta a second time.
--
-- What this fixes:
--   1. Stock retry idempotency: stock_adjustment_ops guard
--      table + adjust_product_stock_once() apply a queued
--      CREATE_SALE / CREATE_PURCHASE delta at most once per
--      (store, op id, product).
--   2. Team RLS is role/permission-aware (mirrors
--      src/types roleDefaultPermissions + team_members
--      .permissions overrides): cashier/staff get no payroll,
--      personal-ledger or audit store_records; deletes are
--      restricted; store owner + platform owner keep full
--      access.
--   3. Notifications cannot be forged for another user;
--      subscription/approval notices are platform-only.
--   4. Trial insert guard: trial_started_at is clamped to
--      now (never future), subscription_status must be valid
--      (new self-signups start 'active').
--   5. Public invoice/due RPCs whitelist item fields, reject
--      ambiguous invoice numbers, and drop store email.
-- ========================================================

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- --------------------------------------------------------
-- 0. Prerequisites (no-ops when the 2026-12-27 migration ran)
-- --------------------------------------------------------
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS status TEXT DEFAULT 'active';
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS subscription_expires_at TIMESTAMPTZ;
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS plan_expires_at TIMESTAMPTZ;
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS trial_started_at TIMESTAMPTZ;
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS store_settings JSONB DEFAULT '{}'::jsonb;
ALTER TABLE public.team_members ADD COLUMN IF NOT EXISTS member_user_id TEXT;
ALTER TABLE public.team_members ADD COLUMN IF NOT EXISTS permissions JSONB DEFAULT '{}'::jsonb;

CREATE TABLE IF NOT EXISTS public.store_records (
  owner_id TEXT NOT NULL,
  collection TEXT NOT NULL,
  record_id TEXT NOT NULL,
  data JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  PRIMARY KEY (owner_id, collection, record_id)
);

CREATE TABLE IF NOT EXISTS public.notifications (
  id TEXT NOT NULL,
  owner_id TEXT NOT NULL,
  user_id TEXT,
  title TEXT,
  message TEXT,
  type TEXT,
  priority TEXT,
  is_read BOOLEAN DEFAULT FALSE,
  data JSONB DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  PRIMARY KEY (owner_id, id)
);

-- --------------------------------------------------------
-- 1. Stock idempotency guard. One row per applied
--    (store, queue op, product) delta. Written ONLY by
--    adjust_product_stock_once() (SECURITY DEFINER); direct
--    table access is denied to anon and authenticated.
--    Prune rows older than ~180 days occasionally; a queued
--    op older than that will never legitimately retry.
-- --------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.stock_adjustment_ops (
  owner_id TEXT NOT NULL,
  op_id TEXT NOT NULL,
  product_id TEXT NOT NULL,
  delta NUMERIC NOT NULL,
  resulting_stock NUMERIC,
  actor_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (owner_id, op_id, product_id)
);
CREATE INDEX IF NOT EXISTS idx_stock_adjustment_ops_created
  ON public.stock_adjustment_ops(created_at);
CREATE INDEX IF NOT EXISTS idx_team_members_member_user
  ON public.team_members(member_user_id);
CREATE INDEX IF NOT EXISTS idx_notifications_owner_user
  ON public.notifications(owner_id, user_id);

ALTER TABLE public.stock_adjustment_ops ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.stock_adjustment_ops FROM anon, authenticated;

-- --------------------------------------------------------
-- 2. Helper functions (SECURITY DEFINER so policy checks do
--    not recurse through RLS).
-- --------------------------------------------------------
CREATE OR REPLACE FUNCTION public.current_jwt_email()
RETURNS TEXT LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT lower(coalesce(auth.jwt() ->> 'email', ''));
$$;

CREATE OR REPLACE FUNCTION public.is_platform_owner()
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.current_jwt_email() = 'yearinvo@gmail.com'
      OR EXISTS (
        SELECT 1 FROM public.users u
        WHERE u.id = auth.uid()::text
          AND lower(coalesce(u.role, '')) IN ('platformowner', 'platform_owner', 'superadmin')
      );
$$;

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
          OR lower(tm.email) = public.current_jwt_email()
        )
    )
  );
$$;

CREATE OR REPLACE FUNCTION public.is_store_owner(p_owner_id TEXT)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.is_platform_owner() OR auth.uid()::text = p_owner_id;
$$;

-- Role defaults, mirroring roleDefaultPermissions in
-- src/types/index.ts. 'staff' (legacy invite default) gets the
-- Custom Role set; unknown roles get nothing (fail closed).
CREATE OR REPLACE FUNCTION public.role_default_permission(p_role TEXT, p_permission TEXT)
RETURNS BOOLEAN LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  SELECT CASE replace(lower(trim(coalesce(p_role, ''))), '_', ' ')
    WHEN 'owner' THEN TRUE
    WHEN 'manager' THEN p_permission = ANY (ARRAY[
      'dashboard','quickSale','pos','products','createProduct','editProduct',
      'categories','inventory','stockAdjustment','purchases','suppliers',
      'sales','refund','salesHistory','customers','customerDue','expenses',
      'capitalInvestment','profitLoss','reports','notifications','auditLog'])
    WHEN 'admin' THEN p_permission = ANY (ARRAY[
      'dashboard','quickSale','pos','products','createProduct','editProduct',
      'categories','inventory','stockAdjustment','purchases','suppliers',
      'sales','refund','salesHistory','customers','customerDue','expenses',
      'capitalInvestment','profitLoss','reports','notifications','auditLog'])
    WHEN 'cashier' THEN p_permission = ANY (ARRAY[
      'dashboard','quickSale','pos','products','categories','sales',
      'salesHistory','customers','customerDue','notifications'])
    WHEN 'inventory manager' THEN p_permission = ANY (ARRAY[
      'dashboard','products','createProduct','editProduct','categories',
      'inventory','stockAdjustment','purchases','suppliers','notifications'])
    WHEN 'accountant' THEN p_permission = ANY (ARRAY[
      'dashboard','purchases','suppliers','salesHistory','customers',
      'customerDue','expenses','capitalInvestment','profitLoss','reports',
      'notifications','payroll','auditLog'])
    WHEN 'custom role' THEN p_permission = ANY (ARRAY[
      'dashboard','quickSale','pos','products','sales','salesHistory',
      'customers','notifications'])
    WHEN 'staff' THEN p_permission = ANY (ARRAY[
      'dashboard','quickSale','pos','products','sales','salesHistory',
      'customers','notifications'])
    ELSE FALSE
  END;
$$;

-- Effective permission of the caller in a store: platform and
-- store owner always pass; a team member's explicit
-- permissions override wins over the role default (the UI
-- stores the full effective map, so an explicit false also
-- counts). Non-members never pass.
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
          OR lower(tm.email) = public.current_jwt_email())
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

-- Deletes are stricter than writes: the stored permissions map
-- is the full effective map, so "explicitly granted" cannot be
-- told apart from a role default. Cashier/staff/custom members
-- therefore cannot delete store records at all, except through
-- the two permissions that default false for them and so imply
-- a deliberate grant (deleteProduct, refund). Manager /
-- accountant / inventory-manager members may delete within
-- their effective permissions. Owner + platform always may.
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
          OR lower(tm.email) = public.current_jwt_email())
   ORDER BY (tm.member_user_id = auth.uid()::text) DESC
   LIMIT 1;
  IF NOT FOUND THEN RETURN FALSE; END IF;
  RETURN v_role IN ('manager', 'admin', 'accountant', 'inventory manager', 'owner')
     AND public.store_permission(p_owner_id, p_permission);
END;
$$;

-- Per-collection access for store_records. The '__meta' marker
-- stays readable by any store member: it only carries a count,
-- and it is what lets a role-restricted collection load as
-- "authoritative empty" instead of triggering a local-cache
-- re-upload the member is not allowed to make.
CREATE OR REPLACE FUNCTION public.store_record_access(
  p_owner_id TEXT, p_collection TEXT, p_record_id TEXT, p_action TEXT)
RETURNS BOOLEAN LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF p_owner_id IS NULL OR p_collection IS NULL THEN RETURN FALSE; END IF;
  -- Platform owner, the store owner, and anyone touching their
  -- OWN records (incl. their own personal ledger) pass.
  IF public.is_platform_owner() OR auth.uid()::text = p_owner_id THEN
    RETURN TRUE;
  END IF;
  -- A team member never reaches the store owner's personal ledger.
  IF p_collection IN ('personalLedgerContacts', 'personalLedgerTransactions') THEN
    RETURN FALSE;
  END IF;
  IF p_record_id = '__meta' THEN
    IF p_action = 'select' THEN
      RETURN public.can_access_store(p_owner_id);
    END IF;
    IF p_action IN ('insert', 'update')
       AND p_collection IN ('products','categories','sales','customers',
                            'suppliers','expenses','purchases','onlineOrders') THEN
      RETURN public.can_access_store(p_owner_id);
    END IF;
    RETURN public.store_record_access(p_owner_id, p_collection, '__record__', p_action);
  END IF;
  RETURN CASE p_collection
    WHEN 'payroll' THEN
      CASE WHEN p_action = 'delete'
        THEN public.store_can_delete(p_owner_id, 'payroll')
        ELSE public.store_permission(p_owner_id, 'payroll') END
    WHEN 'auditLogs' THEN
      -- Audit trail: readable/writable with auditLog, but team
      -- members can never delete entries (owner/platform above).
      p_action <> 'delete' AND public.store_permission(p_owner_id, 'auditLog')
    WHEN 'team' THEN
      CASE WHEN p_action = 'delete'
        THEN public.store_can_delete(p_owner_id, 'teamManagement')
        ELSE public.store_permission(p_owner_id, 'teamManagement') END
    WHEN 'devices' THEN
      CASE WHEN p_action = 'delete'
        THEN public.store_can_delete(p_owner_id, 'teamManagement')
        ELSE public.store_permission(p_owner_id, 'teamManagement') END
    WHEN 'investments' THEN
      CASE WHEN p_action = 'delete'
        THEN public.store_can_delete(p_owner_id, 'capitalInvestment')
        ELSE public.store_permission(p_owner_id, 'capitalInvestment') END
    WHEN 'capitalWithdrawals' THEN
      CASE WHEN p_action = 'delete'
        THEN public.store_can_delete(p_owner_id, 'capitalInvestment')
        ELSE public.store_permission(p_owner_id, 'capitalInvestment') END
    WHEN 'adjustments' THEN
      CASE p_action
        WHEN 'select' THEN public.store_permission(p_owner_id, 'stockAdjustment')
                        OR public.store_permission(p_owner_id, 'inventory')
        WHEN 'delete' THEN public.store_can_delete(p_owner_id, 'stockAdjustment')
        ELSE public.store_permission(p_owner_id, 'stockAdjustment') END
    WHEN 'dueCollections' THEN
      CASE p_action
        WHEN 'select' THEN public.store_permission(p_owner_id, 'customerDue')
                        OR public.store_permission(p_owner_id, 'customers')
        WHEN 'delete' THEN public.store_can_delete(p_owner_id, 'customerDue')
        ELSE public.store_permission(p_owner_id, 'customerDue') END
    WHEN 'brands' THEN
      CASE p_action
        WHEN 'select' THEN public.store_permission(p_owner_id, 'categories')
                        OR public.store_permission(p_owner_id, 'products')
                        OR public.store_permission(p_owner_id, 'pos')
        WHEN 'delete' THEN public.store_can_delete(p_owner_id, 'categories')
        ELSE public.store_permission(p_owner_id, 'categories') END
    WHEN 'onlineProducts' THEN
      CASE p_action
        WHEN 'select' THEN public.store_permission(p_owner_id, 'products')
                        OR public.store_permission(p_owner_id, 'pos')
                        OR public.store_permission(p_owner_id, 'sales')
        WHEN 'insert' THEN public.store_permission(p_owner_id, 'createProduct')
        WHEN 'delete' THEN public.store_can_delete(p_owner_id, 'deleteProduct')
        ELSE public.store_permission(p_owner_id, 'editProduct')
          OR public.store_permission(p_owner_id, 'stockAdjustment') END
    WHEN 'onlineCustomers' THEN
      CASE p_action
        WHEN 'select' THEN public.store_permission(p_owner_id, 'customers')
                        OR public.store_permission(p_owner_id, 'customerDue')
                        OR public.store_permission(p_owner_id, 'pos')
        WHEN 'delete' THEN public.store_can_delete(p_owner_id, 'customers')
        ELSE public.store_permission(p_owner_id, 'customers') END
    WHEN 'loyalty' THEN
      CASE p_action
        WHEN 'select' THEN public.store_permission(p_owner_id, 'customers')
                        OR public.store_permission(p_owner_id, 'settings')
                        OR public.store_permission(p_owner_id, 'pos')
        WHEN 'delete' THEN public.store_can_delete(p_owner_id, 'settings')
        ELSE public.store_permission(p_owner_id, 'customers')
          OR public.store_permission(p_owner_id, 'settings') END
    WHEN 'qrTracking' THEN
      CASE p_action
        WHEN 'select' THEN public.store_permission(p_owner_id, 'products')
                        OR public.store_permission(p_owner_id, 'inventory')
                        OR public.store_permission(p_owner_id, 'pos')
        WHEN 'delete' THEN public.store_can_delete(p_owner_id, 'products')
        ELSE public.store_permission(p_owner_id, 'products')
          OR public.store_permission(p_owner_id, 'inventory') END
    WHEN 'onlineSettings' THEN
      CASE p_action
        WHEN 'select' THEN public.store_permission(p_owner_id, 'sales')
                        OR public.store_permission(p_owner_id, 'settings')
                        OR public.store_permission(p_owner_id, 'pos')
                        OR public.store_permission(p_owner_id, 'quickSale')
        WHEN 'delete' THEN public.store_can_delete(p_owner_id, 'settings')
        ELSE public.store_permission(p_owner_id, 'settings') END
    WHEN 'notifications' THEN
      CASE WHEN p_action = 'delete'
        THEN public.store_can_delete(p_owner_id, 'notifications')
        ELSE public.store_permission(p_owner_id, 'notifications') END
    ELSE FALSE
  END;
END;
$$;

-- --------------------------------------------------------
-- 3. Replace policies on the tables this migration owns.
--    Dropping every existing policy first also removes the
--    old permissive USING(true) team_invitations policy if
--    migration-2026-11-17 was ever re-run after 2026-12-27.
-- --------------------------------------------------------
DO $$
DECLARE r RECORD;
BEGIN
  FOR r IN
    SELECT schemaname, tablename, policyname FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename IN ('users','categories','products','customers','suppliers',
                        'sales','purchases','expenses','online_orders',
                        'team_members','team_invitations',
                        'store_records','notifications')
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON %I.%I', r.policyname, r.schemaname, r.tablename);
  END LOOP;
END $$;

ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.suppliers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sales ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.purchases ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.expenses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.online_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.team_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.team_invitations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.store_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.users, public.categories, public.products, public.customers,
  public.suppliers, public.sales, public.purchases, public.expenses,
  public.online_orders, public.team_members, public.team_invitations,
  public.store_records, public.notifications
  FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.users, public.categories,
  public.products, public.customers, public.suppliers, public.sales,
  public.purchases, public.expenses, public.online_orders, public.team_members,
  public.team_invitations, public.store_records, public.notifications
  TO authenticated;

-- users: own row, platform full, team member reads the store
-- owner's profile; a member with settings/storeBranding may
-- update the owner's row, but the guard trigger (section 4)
-- then allows ONLY store_settings to change.
CREATE POLICY users_select ON public.users FOR SELECT TO authenticated
  USING (
    public.is_platform_owner()
    OR id = auth.uid()::text
    OR EXISTS (
      SELECT 1 FROM public.team_members tm
      WHERE tm.owner_id = users.id
        AND lower(coalesce(tm.status, '')) IN ('active', 'accepted')
        AND (tm.member_user_id = auth.uid()::text
             OR lower(tm.email) = public.current_jwt_email())
    )
  );
CREATE POLICY users_insert ON public.users FOR INSERT TO authenticated
  WITH CHECK (public.is_platform_owner() OR id = auth.uid()::text);
CREATE POLICY users_update ON public.users FOR UPDATE TO authenticated
  USING (
    public.is_platform_owner()
    OR id = auth.uid()::text
    OR public.store_permission(id, 'settings')
    OR public.store_permission(id, 'storeBranding')
  )
  WITH CHECK (
    public.is_platform_owner()
    OR id = auth.uid()::text
    OR public.store_permission(id, 'settings')
    OR public.store_permission(id, 'storeBranding')
  );
CREATE POLICY users_delete ON public.users FOR DELETE TO authenticated
  USING (public.is_platform_owner());

-- Store data tables: role/permission-aware. store_permission
-- already passes for the store owner and platform owner, so
-- they keep full access; team members get exactly their
-- effective permissions, and deletes go through
-- store_can_delete (see its comment).

CREATE POLICY categories_select ON public.categories FOR SELECT TO authenticated
  USING (public.store_permission(user_id, 'categories') OR public.store_permission(user_id, 'products') OR public.store_permission(user_id, 'pos'));
CREATE POLICY categories_insert ON public.categories FOR INSERT TO authenticated
  WITH CHECK (public.store_permission(user_id, 'categories'));
CREATE POLICY categories_update ON public.categories FOR UPDATE TO authenticated
  USING (public.store_permission(user_id, 'categories')) WITH CHECK (public.store_permission(user_id, 'categories'));
CREATE POLICY categories_delete ON public.categories FOR DELETE TO authenticated
  USING (public.store_can_delete(user_id, 'categories'));
CREATE POLICY products_select ON public.products FOR SELECT TO authenticated
  USING (public.store_permission(user_id, 'products') OR public.store_permission(user_id, 'pos') OR public.store_permission(user_id, 'quickSale') OR public.store_permission(user_id, 'inventory') OR public.store_permission(user_id, 'salesHistory'));
CREATE POLICY products_insert ON public.products FOR INSERT TO authenticated
  WITH CHECK (public.store_permission(user_id, 'createProduct'));
CREATE POLICY products_update ON public.products FOR UPDATE TO authenticated
  USING (public.store_permission(user_id, 'editProduct') OR public.store_permission(user_id, 'stockAdjustment')) WITH CHECK (public.store_permission(user_id, 'editProduct') OR public.store_permission(user_id, 'stockAdjustment'));
CREATE POLICY products_delete ON public.products FOR DELETE TO authenticated
  USING (public.store_can_delete(user_id, 'deleteProduct'));
CREATE POLICY customers_select ON public.customers FOR SELECT TO authenticated
  USING (public.store_permission(user_id, 'customers') OR public.store_permission(user_id, 'customerDue') OR public.store_permission(user_id, 'pos') OR public.store_permission(user_id, 'quickSale'));
CREATE POLICY customers_insert ON public.customers FOR INSERT TO authenticated
  WITH CHECK (public.store_permission(user_id, 'customers') OR public.store_permission(user_id, 'pos') OR public.store_permission(user_id, 'quickSale'));
CREATE POLICY customers_update ON public.customers FOR UPDATE TO authenticated
  USING (public.store_permission(user_id, 'customers') OR public.store_permission(user_id, 'pos') OR public.store_permission(user_id, 'quickSale')) WITH CHECK (public.store_permission(user_id, 'customers') OR public.store_permission(user_id, 'pos') OR public.store_permission(user_id, 'quickSale'));
CREATE POLICY customers_delete ON public.customers FOR DELETE TO authenticated
  USING (public.store_can_delete(user_id, 'customers'));
CREATE POLICY suppliers_select ON public.suppliers FOR SELECT TO authenticated
  USING (public.store_permission(user_id, 'suppliers') OR public.store_permission(user_id, 'purchases'));
CREATE POLICY suppliers_insert ON public.suppliers FOR INSERT TO authenticated
  WITH CHECK (public.store_permission(user_id, 'suppliers'));
CREATE POLICY suppliers_update ON public.suppliers FOR UPDATE TO authenticated
  USING (public.store_permission(user_id, 'suppliers')) WITH CHECK (public.store_permission(user_id, 'suppliers'));
CREATE POLICY suppliers_delete ON public.suppliers FOR DELETE TO authenticated
  USING (public.store_can_delete(user_id, 'suppliers'));
CREATE POLICY sales_select ON public.sales FOR SELECT TO authenticated
  USING (public.store_permission(user_id, 'sales') OR public.store_permission(user_id, 'salesHistory') OR public.store_permission(user_id, 'pos') OR public.store_permission(user_id, 'quickSale') OR public.store_permission(user_id, 'reports') OR public.store_permission(user_id, 'profitLoss'));
CREATE POLICY sales_insert ON public.sales FOR INSERT TO authenticated
  WITH CHECK (public.store_permission(user_id, 'sales') OR public.store_permission(user_id, 'pos') OR public.store_permission(user_id, 'quickSale'));
CREATE POLICY sales_update ON public.sales FOR UPDATE TO authenticated
  USING (public.store_permission(user_id, 'sales') OR public.store_permission(user_id, 'refund') OR public.store_permission(user_id, 'customerDue')) WITH CHECK (public.store_permission(user_id, 'sales') OR public.store_permission(user_id, 'refund') OR public.store_permission(user_id, 'customerDue'));
CREATE POLICY sales_delete ON public.sales FOR DELETE TO authenticated
  USING (public.store_can_delete(user_id, 'refund'));
CREATE POLICY purchases_select ON public.purchases FOR SELECT TO authenticated
  USING (public.store_permission(user_id, 'purchases'));
CREATE POLICY purchases_insert ON public.purchases FOR INSERT TO authenticated
  WITH CHECK (public.store_permission(user_id, 'purchases'));
CREATE POLICY purchases_update ON public.purchases FOR UPDATE TO authenticated
  USING (public.store_permission(user_id, 'purchases')) WITH CHECK (public.store_permission(user_id, 'purchases'));
CREATE POLICY purchases_delete ON public.purchases FOR DELETE TO authenticated
  USING (public.store_can_delete(user_id, 'purchases'));
CREATE POLICY expenses_select ON public.expenses FOR SELECT TO authenticated
  USING (public.store_permission(user_id, 'expenses') OR public.store_permission(user_id, 'profitLoss') OR public.store_permission(user_id, 'reports'));
CREATE POLICY expenses_insert ON public.expenses FOR INSERT TO authenticated
  WITH CHECK (public.store_permission(user_id, 'expenses'));
CREATE POLICY expenses_update ON public.expenses FOR UPDATE TO authenticated
  USING (public.store_permission(user_id, 'expenses')) WITH CHECK (public.store_permission(user_id, 'expenses'));
CREATE POLICY expenses_delete ON public.expenses FOR DELETE TO authenticated
  USING (public.store_can_delete(user_id, 'expenses'));
CREATE POLICY online_orders_select ON public.online_orders FOR SELECT TO authenticated
  USING (public.store_permission(user_id, 'sales') OR public.store_permission(user_id, 'pos') OR public.store_permission(user_id, 'quickSale'));
CREATE POLICY online_orders_insert ON public.online_orders FOR INSERT TO authenticated
  WITH CHECK (public.store_permission(user_id, 'sales'));
CREATE POLICY online_orders_update ON public.online_orders FOR UPDATE TO authenticated
  USING (public.store_permission(user_id, 'sales')) WITH CHECK (public.store_permission(user_id, 'sales'));
CREATE POLICY online_orders_delete ON public.online_orders FOR DELETE TO authenticated
  USING (public.store_can_delete(user_id, 'sales'));

-- store_records: per-collection permission matrix.
CREATE POLICY store_records_select ON public.store_records FOR SELECT TO authenticated
  USING (public.store_record_access(owner_id, collection, record_id, 'select'));
CREATE POLICY store_records_insert ON public.store_records FOR INSERT TO authenticated
  WITH CHECK (public.store_record_access(owner_id, collection, record_id, 'insert'));
CREATE POLICY store_records_update ON public.store_records FOR UPDATE TO authenticated
  USING (public.store_record_access(owner_id, collection, record_id, 'update'))
  WITH CHECK (public.store_record_access(owner_id, collection, record_id, 'update'));
CREATE POLICY store_records_delete ON public.store_records FOR DELETE TO authenticated
  USING (public.store_record_access(owner_id, collection, record_id, 'delete'));

-- notifications: addressed notices are visible only to the
-- addressee, the store owner they belong to, and platform.
-- Inserts cannot forge a notice for another user:
--   * platform: anyone (subscription approvals);
--   * self-addressed: yourself;
--   * store owner -> own active team member (never a
--     subscription/approval/platform type);
--   * store-wide (user_id NULL) with the notifications
--     permission (never a subscription/approval/platform type).
-- Content edits by other store members are blocked by the
-- guard trigger in section 4 (marking read still works).
-- The store-owner-of-addressee branch lets an owner who sent a
-- notice to a team member read/update/delete it (and makes
-- INSERT ... RETURNING / upsert work for that sender).
CREATE POLICY notifications_select ON public.notifications FOR SELECT TO authenticated
  USING (
    public.is_platform_owner()
    OR user_id = auth.uid()::text
    OR owner_id = auth.uid()::text
    OR (user_id IS NULL AND public.can_access_store(owner_id))
    OR (
      user_id IS NOT NULL
      AND EXISTS (
        SELECT 1 FROM public.team_members tm
        WHERE tm.owner_id = auth.uid()::text
          AND tm.member_user_id = notifications.user_id
          AND lower(coalesce(tm.status, '')) IN ('active', 'accepted')
      )
    )
  );
CREATE POLICY notifications_insert ON public.notifications FOR INSERT TO authenticated
  WITH CHECK (
    public.is_platform_owner()
    OR (user_id = auth.uid()::text AND owner_id = auth.uid()::text)
    OR (
      user_id IS NOT NULL
      AND owner_id = user_id
      AND lower(coalesce(type, '')) NOT IN ('subscription', 'approval', 'platform')
      AND EXISTS (
        SELECT 1 FROM public.team_members tm
        WHERE tm.owner_id = auth.uid()::text
          AND tm.member_user_id = notifications.user_id
          AND lower(coalesce(tm.status, '')) IN ('active', 'accepted')
      )
    )
    OR (
      user_id IS NULL
      AND lower(coalesce(type, '')) NOT IN ('subscription', 'approval', 'platform')
      AND public.store_permission(owner_id, 'notifications')
    )
  );
CREATE POLICY notifications_update ON public.notifications FOR UPDATE TO authenticated
  USING (
    public.is_platform_owner()
    OR user_id = auth.uid()::text
    OR owner_id = auth.uid()::text
    OR (user_id IS NULL AND public.can_access_store(owner_id))
    OR (
      user_id IS NOT NULL
      AND EXISTS (
        SELECT 1 FROM public.team_members tm
        WHERE tm.owner_id = auth.uid()::text
          AND tm.member_user_id = notifications.user_id
          AND lower(coalesce(tm.status, '')) IN ('active', 'accepted')
      )
    )
  )
  WITH CHECK (
    public.is_platform_owner()
    OR user_id = auth.uid()::text
    OR owner_id = auth.uid()::text
    OR (user_id IS NULL AND public.can_access_store(owner_id))
    OR (
      user_id IS NOT NULL
      AND EXISTS (
        SELECT 1 FROM public.team_members tm
        WHERE tm.owner_id = auth.uid()::text
          AND tm.member_user_id = notifications.user_id
          AND lower(coalesce(tm.status, '')) IN ('active', 'accepted')
      )
    )
  );
CREATE POLICY notifications_delete ON public.notifications FOR DELETE TO authenticated
  USING (
    public.is_platform_owner()
    OR user_id = auth.uid()::text
    OR owner_id = auth.uid()::text
    OR (
      user_id IS NOT NULL
      AND EXISTS (
        SELECT 1 FROM public.team_members tm
        WHERE tm.owner_id = auth.uid()::text
          AND tm.member_user_id = notifications.user_id
          AND lower(coalesce(tm.status, '')) IN ('active', 'accepted')
      )
    )
  );

-- team_members / team_invitations: unchanged strict rules from
-- 2026-12-27, recreated here so no permissive policy survives.
CREATE POLICY team_members_select ON public.team_members FOR SELECT TO authenticated
  USING (
    public.is_store_owner(owner_id)
    OR member_user_id = auth.uid()::text
    OR lower(email) = public.current_jwt_email()
  );
CREATE POLICY team_members_insert ON public.team_members FOR INSERT TO authenticated
  WITH CHECK (public.is_store_owner(owner_id));
CREATE POLICY team_members_update ON public.team_members FOR UPDATE TO authenticated
  USING (public.is_store_owner(owner_id)) WITH CHECK (public.is_store_owner(owner_id));
CREATE POLICY team_members_delete ON public.team_members FOR DELETE TO authenticated
  USING (public.is_store_owner(owner_id));

CREATE POLICY team_invitations_select ON public.team_invitations FOR SELECT TO authenticated
  USING (
    public.is_store_owner(owner_id)
    OR lower(email) = public.current_jwt_email()
  );
CREATE POLICY team_invitations_insert ON public.team_invitations FOR INSERT TO authenticated
  WITH CHECK (public.is_store_owner(owner_id));
CREATE POLICY team_invitations_update ON public.team_invitations FOR UPDATE TO authenticated
  USING (public.is_store_owner(owner_id)) WITH CHECK (public.is_store_owner(owner_id));
CREATE POLICY team_invitations_delete ON public.team_invitations FOR DELETE TO authenticated
  USING (public.is_store_owner(owner_id));


-- --------------------------------------------------------
-- 4. Guard triggers.
-- --------------------------------------------------------
-- Users: no self plan/role/status escalation (2026-12-27),
-- plus reaudit additions: trial_started_at can never be in
-- the future (clamped, so a skewed device clock cannot break
-- signup or extend a trial), subscription_status must be a
-- known value (new self-signups start 'active'), and a team
-- member updating the owner's row (settings permission) may
-- change ONLY store_settings.
CREATE OR REPLACE FUNCTION public.guard_user_privilege_columns()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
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
    RETURN NEW;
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

-- Remediate any existing future-dated trial starts.
UPDATE public.users
   SET trial_started_at = LEAST(coalesce(created_at, NOW()), NOW())
 WHERE trial_started_at > NOW() + INTERVAL '5 minutes';

-- Notifications: a store member may mark a store-wide notice
-- read, but may not rewrite its content (forge-by-update).
CREATE OR REPLACE FUNCTION public.guard_notification_update()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NULL
     OR public.is_platform_owner()
     OR OLD.owner_id = auth.uid()::text
     OR OLD.user_id = auth.uid()::text THEN
    RETURN NEW;
  END IF;
  IF NEW.id IS DISTINCT FROM OLD.id
     OR NEW.owner_id IS DISTINCT FROM OLD.owner_id
     OR NEW.user_id IS DISTINCT FROM OLD.user_id
     OR NEW.title IS DISTINCT FROM OLD.title
     OR NEW.message IS DISTINCT FROM OLD.message
     OR NEW.type IS DISTINCT FROM OLD.type
     OR NEW.priority IS DISTINCT FROM OLD.priority
     OR NEW.data IS DISTINCT FROM OLD.data
     OR NEW.created_at IS DISTINCT FROM OLD.created_at
  THEN
    RAISE EXCEPTION 'Only the notice owner can edit this notification';
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS trg_guard_notification_update ON public.notifications;
CREATE TRIGGER trg_guard_notification_update
  BEFORE UPDATE ON public.notifications
  FOR EACH ROW EXECUTE FUNCTION public.guard_notification_update();

-- --------------------------------------------------------
-- 5. Stock RPCs. Permission depends on direction: taking
--    stock out needs a selling/stock permission, putting it
--    back needs a purchasing/stock/refund permission. Owner
--    and platform pass through store_permission.
-- --------------------------------------------------------
CREATE OR REPLACE FUNCTION public.can_adjust_stock(p_owner_id TEXT, p_delta NUMERIC)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT CASE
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

-- Idempotent variant used by the sync queue: the guard row and
-- the stock update commit atomically, so a retry of the same
-- (store, op, product) returns the current stock without
-- applying the delta again — even after a partial sync where
-- some line items already went through.
CREATE OR REPLACE FUNCTION public.adjust_product_stock_once(
  p_owner_id TEXT, p_product_id TEXT, p_delta NUMERIC, p_op_id TEXT)
RETURNS NUMERIC LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_stock NUMERIC;
  v_inserted BOOLEAN;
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
      -- Rolls back the guard row too, so a later retry (once the
      -- product exists) can still apply the delta exactly once.
      RAISE EXCEPTION 'Product not found in this store';
    END IF;
    UPDATE public.stock_adjustment_ops
       SET resulting_stock = v_stock
     WHERE owner_id = p_owner_id AND op_id = p_op_id AND product_id = p_product_id;
    RETURN v_stock;
  END IF;
  -- Already applied by an earlier attempt of this op: report
  -- the product's current stock, never re-apply the delta.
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
-- 6. Public invoice / due RPCs, hardened: exact match only,
--    whitelisted item fields (no buying price / product id /
--    margin can leak), capped item count, ambiguous invoice
--    numbers (same number in two stores) return NULL instead
--    of an arbitrary store's invoice, no store email.
-- --------------------------------------------------------
CREATE OR REPLACE FUNCTION public.public_sale_items(p_items JSONB)
RETURNS JSONB LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT coalesce(jsonb_agg(item ORDER BY ord), '[]'::jsonb)
  FROM (
    SELECT ord, jsonb_build_object(
      'productName', coalesce(elem ->> 'productName', elem ->> 'name', 'Item'),
      'sku', coalesce(elem ->> 'sku', ''),
      'quantity', coalesce(elem -> 'quantity', '1'::jsonb),
      'sellingPrice', coalesce(elem -> 'sellingPrice', elem -> 'price', '0'::jsonb),
      'unit', coalesce(elem ->> 'unit', ''),
      'total', coalesce(elem -> 'total', '0'::jsonb)
    ) AS item
    FROM jsonb_array_elements(
           CASE WHEN jsonb_typeof(coalesce(p_items, '[]'::jsonb)) = 'array'
                THEN coalesce(p_items, '[]'::jsonb) ELSE '[]'::jsonb END
         ) WITH ORDINALITY AS t(elem, ord)
    ORDER BY ord
    LIMIT 200
  ) capped;
$$;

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
-- 7. Function grants. Helpers used inside policies need
--    EXECUTE for the querying role; is_platform_owner /
--    current_jwt_email are also referenced by the anon-facing
--    platform_settings policy from 2026-12-27.
-- --------------------------------------------------------
REVOKE ALL ON FUNCTION public.current_jwt_email() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.is_platform_owner() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.can_access_store(TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.is_store_owner(TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.role_default_permission(TEXT, TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.store_permission(TEXT, TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.store_can_delete(TEXT, TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.store_record_access(TEXT, TEXT, TEXT, TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.can_adjust_stock(TEXT, NUMERIC) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.public_sale_items(JSONB) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.get_public_invoice(TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.get_public_invoice(TEXT, BOOLEAN) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.get_public_due(TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.adjust_product_stock(TEXT, TEXT, NUMERIC) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.adjust_product_stock_once(TEXT, TEXT, NUMERIC, TEXT) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.current_jwt_email() TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.is_platform_owner() TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.can_access_store(TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_store_owner(TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.role_default_permission(TEXT, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.store_permission(TEXT, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.store_can_delete(TEXT, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.store_record_access(TEXT, TEXT, TEXT, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.can_adjust_stock(TEXT, NUMERIC) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_public_invoice(TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_public_invoice(TEXT, BOOLEAN) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_public_due(TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.adjust_product_stock(TEXT, TEXT, NUMERIC) TO authenticated;
GRANT EXECUTE ON FUNCTION public.adjust_product_stock_once(TEXT, TEXT, NUMERIC, TEXT) TO authenticated;
-- public_sale_items is only called from inside the SECURITY
-- DEFINER public RPCs; no direct grant.

-- ========================================================
-- Verify after applying (run manually, expect 0 permissive):
--   SELECT tablename, policyname, qual FROM pg_policies
--    WHERE schemaname = 'public' AND qual = 'true';
--   SELECT count(*) FROM public.stock_adjustment_ops;
-- ========================================================

-- Platform branding is public presentation data (like payment numbers).
DROP POLICY IF EXISTS platform_settings_select ON public.platform_settings;
CREATE POLICY platform_settings_select ON public.platform_settings
  FOR SELECT USING (id IN ('payment','branding') OR public.is_platform_owner());

-- Staff may create/read subscription requests for their store owner.
DROP POLICY IF EXISTS subscription_requests_select ON public.subscription_requests;
CREATE POLICY subscription_requests_select ON public.subscription_requests
  FOR SELECT TO authenticated
  USING (public.is_platform_owner() OR public.can_access_store(user_id));
DROP POLICY IF EXISTS subscription_requests_insert ON public.subscription_requests;
CREATE POLICY subscription_requests_insert ON public.subscription_requests
  FOR INSERT TO authenticated
  WITH CHECK (
    public.is_platform_owner()
    OR (public.can_access_store(user_id) AND coalesce(status, 'pending') = 'pending')
  );
