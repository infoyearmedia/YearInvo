-- ========================================================
-- YearInvo security migration — 2026-12-27
-- Strict RLS (audit items 1, 7, 8, 10, 16, 27, 30, 38).
-- IDEMPOTENT: safe to run multiple times.
-- Apply manually in the Supabase SQL editor (project
-- khntourzpzwyshnlpvak). The app never executes this file.
--
-- Model:
--   * Platform owner = yearinvo@gmail.com (JWT email) or a
--     public.users row with role platformowner/superadmin.
--   * Store owner = public.users.id = auth.uid()::text.
--   * Team member = public.team_members row (status active/
--     accepted) whose member_user_id = auth.uid()::text or
--     whose email matches the JWT email. Members can access
--     the inviting store's rows (can_access_store).
--   * anon gets NO table access. Public invoice/due links go
--     through SECURITY DEFINER RPCs requiring the exact
--     (high-entropy) invoice number / customer id.
-- ========================================================

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- --------------------------------------------------------
-- 1. Columns the frontend round-trips (add if missing)
-- --------------------------------------------------------
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS status TEXT DEFAULT 'active';
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS subscription_expires_at TIMESTAMPTZ;
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS plan_expires_at TIMESTAMPTZ;
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS trial_started_at TIMESTAMPTZ;
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS store_settings JSONB DEFAULT '{}'::jsonb;

ALTER TABLE public.categories ADD COLUMN IF NOT EXISTS metadata JSONB DEFAULT '{}'::jsonb;
ALTER TABLE public.categories ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();

ALTER TABLE public.products ADD COLUMN IF NOT EXISTS brand TEXT;
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS expiry_date DATE;
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS metadata JSONB DEFAULT '{}'::jsonb;

ALTER TABLE public.customers ADD COLUMN IF NOT EXISTS loyalty_points NUMERIC(12,2) DEFAULT 0;
ALTER TABLE public.customers ADD COLUMN IF NOT EXISTS metadata JSONB DEFAULT '{}'::jsonb;

ALTER TABLE public.suppliers ADD COLUMN IF NOT EXISTS metadata JSONB DEFAULT '{}'::jsonb;

ALTER TABLE public.sales ADD COLUMN IF NOT EXISTS metadata JSONB DEFAULT '{}'::jsonb;
ALTER TABLE public.sales ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();

ALTER TABLE public.purchases ADD COLUMN IF NOT EXISTS note TEXT;
ALTER TABLE public.purchases ADD COLUMN IF NOT EXISTS metadata JSONB DEFAULT '{}'::jsonb;
ALTER TABLE public.purchases ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();

ALTER TABLE public.expenses ADD COLUMN IF NOT EXISTS metadata JSONB DEFAULT '{}'::jsonb;
ALTER TABLE public.expenses ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();

ALTER TABLE public.online_orders ADD COLUMN IF NOT EXISTS metadata JSONB DEFAULT '{}'::jsonb;

ALTER TABLE public.team_members ADD COLUMN IF NOT EXISTS member_user_id TEXT;
ALTER TABLE public.team_members ADD COLUMN IF NOT EXISTS last_active_at TIMESTAMPTZ;

ALTER TABLE public.subscription_requests ADD COLUMN IF NOT EXISTS user_name TEXT;
ALTER TABLE public.subscription_requests ADD COLUMN IF NOT EXISTS brand_name TEXT;
ALTER TABLE public.subscription_requests ADD COLUMN IF NOT EXISTS current_plan TEXT;
ALTER TABLE public.subscription_requests ADD COLUMN IF NOT EXISTS approved_by TEXT;
ALTER TABLE public.subscription_requests ADD COLUMN IF NOT EXISTS start_date TIMESTAMPTZ;
ALTER TABLE public.subscription_requests ADD COLUMN IF NOT EXISTS expiry_date TIMESTAMPTZ;
ALTER TABLE public.subscription_requests ADD COLUMN IF NOT EXISTS notes TEXT;

-- team_invitations may not exist on a fresh install yet.
CREATE TABLE IF NOT EXISTS public.team_invitations (
  id TEXT PRIMARY KEY DEFAULT uuid_generate_v4()::text,
  owner_id TEXT NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'staff',
  token TEXT UNIQUE NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  created_at TIMESTAMPTZ DEFAULT NOW(),
  expires_at TIMESTAMPTZ,
  accepted_by TEXT,
  accepted_at TIMESTAMPTZ
);
ALTER TABLE public.team_invitations ADD COLUMN IF NOT EXISTS permissions JSONB DEFAULT '{}'::jsonb;
ALTER TABLE public.team_invitations ADD COLUMN IF NOT EXISTS name TEXT;
ALTER TABLE public.team_invitations ADD COLUMN IF NOT EXISTS phone TEXT;
ALTER TABLE public.team_invitations ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();

-- --------------------------------------------------------
-- 2. Generic store_records: durable home for collections that
--    were local-only (brands, adjustments, dueCollections,
--    investments, withdrawals, payroll, audit, loyalty,
--    online settings/products/customers, personal ledger,
--    notifications read-map, devices, qrTracking, team list).
--    One row per record; record_id '__meta' marks a
--    collection as cloud-authoritative (even when empty),
--    '__singleton' holds object-shaped collections.
-- --------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.store_records (
  owner_id TEXT NOT NULL,
  collection TEXT NOT NULL,
  record_id TEXT NOT NULL,
  data JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  PRIMARY KEY (owner_id, collection, record_id)
);

-- --------------------------------------------------------
-- 3. Notifications (approval notices must reach the customer
--    device, not only the approver's browser).
-- --------------------------------------------------------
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
-- 4. Platform settings (global payment numbers edited in the
--    Owner Panel; only id='payment' is publicly readable).
-- --------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.platform_settings (
  id TEXT PRIMARY KEY,
  data JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Seed: bKash is the only confirmed live method. Nagad /
-- Rocket / bank stay disabled with empty numbers until the
-- platform owner enters real ones. ON CONFLICT DO NOTHING so
-- re-running never overwrites the owner's edits.
INSERT INTO public.platform_settings (id, data)
VALUES (
  'payment',
  '{
    "bkash":  {"enabled": true,  "number": "01880769909", "type": "Personal", "accountName": "YearInvo",
               "instructions": "1. Open bKash App or dial *247#\n2. Select Send Money\n3. Enter the Number & Amount\n4. Add Store Name as Reference\n5. Copy TrxID and submit below"},
    "nagad":  {"enabled": true, "number": "01880769909", "type": "Personal", "accountName": "YearInvo", "instructions": "Send Money, then enter TrxID below."},
    "rocket": {"enabled": true, "number": "01880769909", "type": "Personal", "accountName": "YearInvo", "instructions": "Send Money, then enter TrxID below."},
    "bank":   {"enabled": false, "number": "", "type": "Bank Account", "accountName": "",
               "bankName": "", "branchName": "", "routingNumber": "", "instructions": ""},
    "receiverName": "YearInvo",
    "storeName": "YearInvo",
    "transactionIdInstruction": "Copy your transaction ID (TrxID) or Bank Reference Number and enter it below."
  }'::jsonb
)
ON CONFLICT (id) DO NOTHING;

-- --------------------------------------------------------
-- 5. Canonical plan names + trial/expiry backfill
--    (Free / Pro / Premium / Lifetime; legacy mapped).
-- --------------------------------------------------------
UPDATE public.users SET plan = CASE lower(coalesce(plan, 'free'))
  WHEN 'business' THEN 'premium'
  WHEN 'enterprise' THEN 'premium'
  WHEN 'tier2' THEN 'pro'
  WHEN 'starter' THEN 'free'
  WHEN 'premium' THEN 'premium'
  WHEN 'pro' THEN 'pro'
  WHEN 'lifetime' THEN 'lifetime'
  ELSE 'free' END;
UPDATE public.subscription_requests SET requested_plan = CASE lower(coalesce(requested_plan, 'pro'))
  WHEN 'business' THEN 'Premium' WHEN 'enterprise' THEN 'Premium'
  WHEN 'tier2' THEN 'Pro' WHEN 'starter' THEN 'Free'
  WHEN 'premium' THEN 'Premium' WHEN 'lifetime' THEN 'Lifetime'
  WHEN 'free' THEN 'Free' ELSE 'Pro' END;
UPDATE public.subscription_requests SET current_plan = CASE lower(coalesce(current_plan, 'free'))
  WHEN 'business' THEN 'Premium' WHEN 'enterprise' THEN 'Premium'
  WHEN 'tier2' THEN 'Pro' WHEN 'starter' THEN 'Free'
  WHEN 'premium' THEN 'Premium' WHEN 'lifetime' THEN 'Lifetime'
  WHEN 'pro' THEN 'Pro' ELSE 'Free' END;
UPDATE public.users SET plan_expires_at = subscription_expires_at
  WHERE plan_expires_at IS NULL AND subscription_expires_at IS NOT NULL;
UPDATE public.users SET trial_started_at = created_at
  WHERE trial_started_at IS NULL;

-- --------------------------------------------------------
-- 6. Indexes
-- --------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_products_user ON public.products(user_id);
CREATE INDEX IF NOT EXISTS idx_customers_user ON public.customers(user_id);
CREATE INDEX IF NOT EXISTS idx_suppliers_user ON public.suppliers(user_id);
CREATE INDEX IF NOT EXISTS idx_sales_user ON public.sales(user_id);
CREATE INDEX IF NOT EXISTS idx_sales_invoice ON public.sales(invoice_no);
CREATE INDEX IF NOT EXISTS idx_sales_customer ON public.sales(customer_id);
CREATE INDEX IF NOT EXISTS idx_purchases_user ON public.purchases(user_id);
CREATE INDEX IF NOT EXISTS idx_expenses_user ON public.expenses(user_id);
CREATE INDEX IF NOT EXISTS idx_online_orders_user ON public.online_orders(user_id);
CREATE INDEX IF NOT EXISTS idx_categories_user ON public.categories(user_id);
CREATE INDEX IF NOT EXISTS idx_team_members_owner ON public.team_members(owner_id);
CREATE INDEX IF NOT EXISTS idx_team_members_email ON public.team_members(lower(email));
CREATE UNIQUE INDEX IF NOT EXISTS uq_team_members_owner_email
  ON public.team_members(owner_id, lower(email));
CREATE INDEX IF NOT EXISTS idx_team_invitations_owner ON public.team_invitations(owner_id);
CREATE INDEX IF NOT EXISTS idx_subscription_requests_user ON public.subscription_requests(user_id);
CREATE INDEX IF NOT EXISTS idx_store_records_owner_collection
  ON public.store_records(owner_id, collection);
CREATE INDEX IF NOT EXISTS idx_notifications_owner ON public.notifications(owner_id);
CREATE INDEX IF NOT EXISTS idx_notifications_user ON public.notifications(user_id);

-- --------------------------------------------------------
-- 7. Helper functions (SECURITY DEFINER so policy checks do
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

-- --------------------------------------------------------
-- 8. Drop EVERY existing policy on the app tables (the old
--    permissive USING(true) set), then enable RLS + grants.
-- --------------------------------------------------------
DO $$
DECLARE r RECORD;
BEGIN
  FOR r IN
    SELECT schemaname, tablename, policyname FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename IN ('users','categories','products','customers','suppliers',
                        'sales','purchases','expenses','online_orders',
                        'team_members','team_invitations','subscription_requests',
                        'store_records','notifications','platform_settings')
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
ALTER TABLE public.subscription_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.store_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.platform_settings ENABLE ROW LEVEL SECURITY;

-- anon: no direct table access at all (public links use RPCs).
REVOKE ALL ON public.users, public.categories, public.products, public.customers,
  public.suppliers, public.sales, public.purchases, public.expenses,
  public.online_orders, public.team_members, public.team_invitations,
  public.subscription_requests, public.store_records, public.notifications
  FROM anon;
REVOKE ALL ON public.platform_settings FROM anon;
GRANT SELECT ON public.platform_settings TO anon;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.users, public.categories,
  public.products, public.customers, public.suppliers, public.sales,
  public.purchases, public.expenses, public.online_orders, public.team_members,
  public.team_invitations, public.subscription_requests, public.store_records,
  public.notifications TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.platform_settings TO authenticated;

-- --------------------------------------------------------
-- 9. Policies
-- --------------------------------------------------------
-- users: own row, platform full, team member may read the
-- store owner's profile (plan/brand/settings for the store).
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
  USING (public.is_platform_owner() OR id = auth.uid()::text)
  WITH CHECK (public.is_platform_owner() OR id = auth.uid()::text);
CREATE POLICY users_delete ON public.users FOR DELETE TO authenticated
  USING (public.is_platform_owner());

-- Store data tables: owner + accepted team + platform.
CREATE POLICY categories_all ON public.categories FOR ALL TO authenticated
  USING (public.can_access_store(user_id)) WITH CHECK (public.can_access_store(user_id));
CREATE POLICY products_all ON public.products FOR ALL TO authenticated
  USING (public.can_access_store(user_id)) WITH CHECK (public.can_access_store(user_id));
CREATE POLICY customers_all ON public.customers FOR ALL TO authenticated
  USING (public.can_access_store(user_id)) WITH CHECK (public.can_access_store(user_id));
CREATE POLICY suppliers_all ON public.suppliers FOR ALL TO authenticated
  USING (public.can_access_store(user_id)) WITH CHECK (public.can_access_store(user_id));
CREATE POLICY sales_all ON public.sales FOR ALL TO authenticated
  USING (public.can_access_store(user_id)) WITH CHECK (public.can_access_store(user_id));
CREATE POLICY purchases_all ON public.purchases FOR ALL TO authenticated
  USING (public.can_access_store(user_id)) WITH CHECK (public.can_access_store(user_id));
CREATE POLICY expenses_all ON public.expenses FOR ALL TO authenticated
  USING (public.can_access_store(user_id)) WITH CHECK (public.can_access_store(user_id));
CREATE POLICY online_orders_all ON public.online_orders FOR ALL TO authenticated
  USING (public.can_access_store(user_id)) WITH CHECK (public.can_access_store(user_id));
CREATE POLICY store_records_all ON public.store_records FOR ALL TO authenticated
  USING (public.can_access_store(owner_id)) WITH CHECK (public.can_access_store(owner_id));

-- team_members: owner manages; member reads own membership.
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

-- team_invitations: owner manages; invitee reads own invite.
-- Accepting goes through accept_team_invitation() RPC.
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

-- subscription_requests: own insert/read (+ own cancel via
-- trigger guard), platform reviews/updates.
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

-- notifications: store members + addressed user + platform.
CREATE POLICY notifications_all ON public.notifications FOR ALL TO authenticated
  USING (
    public.is_platform_owner()
    OR user_id = auth.uid()::text
    OR public.can_access_store(owner_id)
  )
  WITH CHECK (
    public.is_platform_owner()
    OR user_id = auth.uid()::text
    OR public.can_access_store(owner_id)
  );

-- platform_settings: payment row is world-readable (checkout
-- shows it pre-login); writes are platform-only.
CREATE POLICY platform_settings_select ON public.platform_settings
  FOR SELECT TO anon, authenticated
  USING (id = 'payment' OR public.is_platform_owner());
CREATE POLICY platform_settings_insert ON public.platform_settings
  FOR INSERT TO authenticated WITH CHECK (public.is_platform_owner());
CREATE POLICY platform_settings_update ON public.platform_settings
  FOR UPDATE TO authenticated
  USING (public.is_platform_owner()) WITH CHECK (public.is_platform_owner());
CREATE POLICY platform_settings_delete ON public.platform_settings
  FOR DELETE TO authenticated USING (public.is_platform_owner());

-- --------------------------------------------------------
-- 10. Guard triggers: no self plan/role/status escalation.
--     Service-role / SQL-editor writes (auth.uid() IS NULL)
--     and the platform owner are exempt.
-- --------------------------------------------------------
CREATE OR REPLACE FUNCTION public.guard_user_privilege_columns()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NULL OR public.is_platform_owner() THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'INSERT' THEN
    IF lower(coalesce(NEW.plan, 'free')) <> 'free' THEN
      RAISE EXCEPTION 'New accounts start on the Free plan';
    END IF;
    IF lower(coalesce(NEW.role, 'owner')) IN ('platformowner','platform_owner','superadmin','admin') THEN
      RAISE EXCEPTION 'Role cannot be self-assigned';
    END IF;
    IF lower(coalesce(NEW.status, 'active')) <> 'active' THEN
      RAISE EXCEPTION 'Account status cannot be self-assigned';
    END IF;
    NEW.subscription_expires_at := NULL;
    NEW.plan_expires_at := NULL;
    RETURN NEW;
  END IF;
  -- UPDATE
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
  -- subscription_status: owner may move active <-> pending
  -- (request submitted / withdrawn); nothing else.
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

CREATE OR REPLACE FUNCTION public.guard_subscription_request_update()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NULL OR public.is_platform_owner() THEN
    RETURN NEW;
  END IF;
  -- The requester may only cancel their own pending request;
  -- every other column must stay identical.
  IF OLD.user_id <> auth.uid()::text
     OR coalesce(OLD.status,'pending') <> 'pending'
     OR coalesce(NEW.status,'pending') <> 'cancelled'
     OR NEW.user_id IS DISTINCT FROM OLD.user_id
     OR NEW.requested_plan IS DISTINCT FROM OLD.requested_plan
     OR NEW.billing_cycle IS DISTINCT FROM OLD.billing_cycle
     OR NEW.amount IS DISTINCT FROM OLD.amount
     OR NEW.transaction_id IS DISTINCT FROM OLD.transaction_id
     OR NEW.approved_by IS DISTINCT FROM OLD.approved_by
     OR NEW.start_date IS DISTINCT FROM OLD.start_date
     OR NEW.expiry_date IS DISTINCT FROM OLD.expiry_date
  THEN
    RAISE EXCEPTION 'Only the platform owner can review subscription requests';
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS trg_guard_subscription_request ON public.subscription_requests;
CREATE TRIGGER trg_guard_subscription_request
  BEFORE UPDATE ON public.subscription_requests
  FOR EACH ROW EXECUTE FUNCTION public.guard_subscription_request_update();

-- updated_at maintenance
CREATE OR REPLACE FUNCTION public.touch_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at := NOW();
  RETURN NEW;
END;
$$;
DO $$
DECLARE t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY['users','categories','products','customers','suppliers',
                           'sales','purchases','expenses','online_orders',
                           'team_members','team_invitations','subscription_requests',
                           'store_records','notifications','platform_settings']
  LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS trg_touch_updated_at ON public.%I', t);
    EXECUTE format(
      'CREATE TRIGGER trg_touch_updated_at BEFORE UPDATE ON public.%I
       FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at()', t);
  END LOOP;
END $$;

-- --------------------------------------------------------
-- 11. Public RPCs (exact-match, minimal payload, no
--     buying prices / user ids leak).
-- --------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_public_invoice(p_invoice_number TEXT)
RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  s RECORD;
  u RECORD;
  v_items JSONB;
BEGIN
  IF p_invoice_number IS NULL OR length(trim(p_invoice_number)) < 8 THEN
    RETURN NULL;
  END IF;
  SELECT * INTO s FROM public.sales WHERE invoice_no = trim(p_invoice_number) LIMIT 1;
  IF NOT FOUND THEN RETURN NULL; END IF;
  SELECT brand_name, phone, email, store_settings INTO u
    FROM public.users WHERE id = s.user_id LIMIT 1;
  SELECT coalesce(jsonb_agg(elem - 'buyingPrice' - 'buying_price'), '[]'::jsonb)
    INTO v_items
    FROM jsonb_array_elements(coalesce(s.items, '[]'::jsonb)) AS elem;
  RETURN jsonb_build_object(
    'invoiceNo', s.invoice_no,
    'date', s.created_at,
    'customerName', s.customer_name,
    'items', v_items,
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
      'email', coalesce(u.email, ''),
      'address', coalesce(u.store_settings -> 'settings' ->> 'storeAddress', '')
    )
  );
END;
$$;
-- Compatibility overload for clients calling with p_invoice_no.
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
  IF p_customer_id IS NULL OR length(trim(p_customer_id)) < 6 THEN
    RETURN NULL;
  END IF;
  SELECT * INTO c FROM public.customers WHERE id = trim(p_customer_id) LIMIT 1;
  IF NOT FOUND THEN RETURN NULL; END IF;
  SELECT brand_name, phone, email, store_settings INTO u
    FROM public.users WHERE id = c.user_id LIMIT 1;
  SELECT coalesce(jsonb_agg(row_to_json(x)::jsonb ORDER BY x.date DESC), '[]'::jsonb)
    INTO v_sales
    FROM (
      SELECT invoice_no AS "invoiceNo", created_at AS date,
             subtotal, discount, vat AS tax, grand_total AS total,
             paid_amount AS "paidAmount", due_amount AS "dueAmount",
             (SELECT coalesce(jsonb_agg(elem - 'buyingPrice' - 'buying_price'), '[]'::jsonb)
                FROM jsonb_array_elements(coalesce(items, '[]'::jsonb)) AS elem) AS items
      FROM public.sales
      WHERE customer_id = c.id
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
      'email', coalesce(u.email, ''),
      'address', coalesce(u.store_settings -> 'settings' ->> 'storeAddress', '')
    )
  );
END;
$$;

-- Atomic stock adjustment (multi-device safe decrement).
CREATE OR REPLACE FUNCTION public.adjust_product_stock(
  p_owner_id TEXT, p_product_id TEXT, p_delta NUMERIC)
RETURNS NUMERIC LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_stock NUMERIC;
BEGIN
  IF NOT public.can_access_store(p_owner_id) THEN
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

-- Team invitation lookup by secret token (anon-safe: the
-- token itself is the credential, payload is minimal).
CREATE OR REPLACE FUNCTION public.get_team_invitation(p_token TEXT)
RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE inv RECORD; u RECORD;
BEGIN
  IF p_token IS NULL OR length(trim(p_token)) < 16 THEN RETURN NULL; END IF;
  SELECT * INTO inv FROM public.team_invitations WHERE token = trim(p_token) LIMIT 1;
  IF NOT FOUND THEN RETURN NULL; END IF;
  SELECT brand_name, full_name INTO u FROM public.users WHERE id = inv.owner_id LIMIT 1;
  RETURN jsonb_build_object(
    'id', inv.id,
    'ownerId', inv.owner_id,
    'email', inv.email,
    'name', inv.name,
    'phone', inv.phone,
    'role', inv.role,
    'permissions', coalesce(inv.permissions, '{}'::jsonb),
    'status', inv.status,
    'expiresAt', inv.expires_at,
    'storeName', coalesce(u.brand_name, ''),
    'invitedByName', coalesce(u.full_name, '')
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.accept_team_invitation(p_token TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE inv RECORD;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Sign in with the invited email to accept this invitation';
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
  IF lower(inv.email) <> public.current_jwt_email() THEN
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

-- Link pre-existing memberships (created before
-- member_user_id existed) to the signed-in auth user.
CREATE OR REPLACE FUNCTION public.claim_team_membership()
RETURNS INTEGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE n INTEGER;
BEGIN
  IF auth.uid() IS NULL THEN RETURN 0; END IF;
  UPDATE public.team_members
     SET member_user_id = auth.uid()::text, last_active_at = NOW()
   WHERE lower(email) = public.current_jwt_email()
     AND lower(coalesce(status, '')) IN ('active', 'accepted');
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END;
$$;

REVOKE ALL ON FUNCTION public.get_public_invoice(TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.get_public_invoice(TEXT, BOOLEAN) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.get_public_due(TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.get_team_invitation(TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.adjust_product_stock(TEXT, TEXT, NUMERIC) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.accept_team_invitation(TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.claim_team_membership() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_invoice(TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_public_invoice(TEXT, BOOLEAN) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_public_due(TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_team_invitation(TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.adjust_product_stock(TEXT, TEXT, NUMERIC) TO authenticated;
GRANT EXECUTE ON FUNCTION public.accept_team_invitation(TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.claim_team_membership() TO authenticated;
