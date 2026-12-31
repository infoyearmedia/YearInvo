-- ========================================================
-- YearInvo — Platform-owner notifications (2026-12-31)
-- Boss: when (1) a new account/store opens, (2) a subscription
-- request arrives, or (3) a payment request is submitted, the
-- platform owner (yearinvo@gmail.com) must get a notification
-- in the Owner Panel + bell (and on the phone when device
-- notifications are enabled).
--
-- Client RLS deliberately forbids forging a notice for another
-- user, so a customer browser cannot insert a row addressed to
-- the platform owner. These SECURITY DEFINER triggers do it
-- server-side instead. Ids match the client-synthesized alerts
-- (owner_new_user_<id> / owner_sub_req_<id>) so the app dedupes
-- by id when both the durable row and the live alert arrive.
-- ON CONFLICT DO NOTHING = dedupe: replays never double-notify
-- and never reset a read notice back to unread.
--
-- Apply in: Supabase Dashboard -> SQL Editor (project
-- khntourzpzwyshnlpvak). Safe to re-run.
-- ========================================================

CREATE OR REPLACE FUNCTION public.notify_platform_owner(
  p_id TEXT,
  p_title TEXT,
  p_title_bn TEXT,
  p_message TEXT,
  p_message_bn TEXT,
  p_kind TEXT,
  p_section TEXT,
  p_entity_id TEXT
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_owner_id TEXT;
  v_now TIMESTAMPTZ := NOW();
  v_data JSONB;
BEGIN
  SELECT id INTO v_owner_id
  FROM public.users
  WHERE lower(email) = 'yearinvo@gmail.com'
  LIMIT 1;
  IF v_owner_id IS NULL THEN
    RETURN; -- platform owner row not created yet; nothing to address
  END IF;

  v_data := jsonb_build_object(
    'id', p_id,
    'type', 'platform',
    'priority', 'warning',
    'title', p_title,
    'titleBn', p_title_bn,
    'message', p_message,
    'messageBn', p_message_bn,
    'date', to_char(v_now, 'YYYY-MM-DD'),
    'createdAt', to_char(v_now AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
    'read', false,
    'entityId', p_entity_id,
    'entityType', CASE WHEN p_section = 'subscriptions' THEN 'subscription' ELSE 'system' END,
    'linkTab', 'owner',
    'meta', jsonb_build_object('kind', p_kind, 'ownerSection', p_section)
  );

  INSERT INTO public.notifications
    (id, owner_id, user_id, title, message, type, priority, is_read, data, created_at, updated_at)
  VALUES
    (p_id, v_owner_id, v_owner_id, p_title, p_message, 'platform', 'warning', false, v_data, v_now, v_now)
  ON CONFLICT (owner_id, id) DO NOTHING;
END;
$$;

REVOKE ALL ON FUNCTION public.notify_platform_owner(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT) FROM PUBLIC;

-- (1) New account / store signup --------------------------
CREATE OR REPLACE FUNCTION public.trg_notify_owner_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF lower(coalesce(NEW.email, '')) = 'yearinvo@gmail.com'
     OR lower(coalesce(NEW.role, '')) IN ('platformowner', 'platform_owner', 'superadmin') THEN
    RETURN NEW;
  END IF;
  PERFORM public.notify_platform_owner(
    'owner_new_user_' || NEW.id,
    'New account opened',
    'নতুন অ্যাকাউন্ট খুলেছে',
    coalesce(nullif(NEW.full_name, ''), NEW.email) || ' opened a new store "' ||
      coalesce(nullif(NEW.brand_name, ''), 'My Store') || '" (' || NEW.email || ').',
    coalesce(nullif(NEW.full_name, ''), NEW.email) || ' নতুন স্টোর "' ||
      coalesce(nullif(NEW.brand_name, ''), 'My Store') || '" খুলেছেন (' || NEW.email || ')।',
    'new_account',
    'users',
    NEW.id
  );
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_notify_owner_new_user ON public.users;
CREATE TRIGGER trg_notify_owner_new_user
  AFTER INSERT ON public.users
  FOR EACH ROW EXECUTE FUNCTION public.trg_notify_owner_new_user();

-- (2)+(3) Subscription request / payment request ----------
-- One row in subscription_requests is both: with a TrxID it is
-- a payment request awaiting verification, without one a plain
-- subscription request. One deduped notice per request.
CREATE OR REPLACE FUNCTION public.trg_notify_owner_subscription_request()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_has_payment BOOLEAN := coalesce(trim(NEW.transaction_id), '') <> '';
  v_who TEXT := coalesce(nullif(NEW.brand_name, ''), nullif(NEW.user_name, ''), NEW.email, 'A merchant');
  v_amount TEXT := CASE WHEN coalesce(NEW.amount, 0) > 0
    THEN ' ' || NEW.amount::TEXT || ' ' || coalesce(NEW.currency, 'BDT') ELSE '' END;
  v_method TEXT := CASE WHEN coalesce(NEW.payment_method, '') <> ''
    THEN ' (' || NEW.payment_method || ')' ELSE '' END;
  v_trx TEXT := CASE WHEN v_has_payment THEN ', TrxID ' || NEW.transaction_id ELSE '' END;
BEGIN
  IF coalesce(NEW.status, 'pending') <> 'pending' THEN
    RETURN NEW;
  END IF;
  PERFORM public.notify_platform_owner(
    'owner_sub_req_' || NEW.id,
    CASE WHEN v_has_payment THEN 'Subscription payment request' ELSE 'Subscription request' END,
    CASE WHEN v_has_payment THEN 'সাবস্ক্রিপশন পেমেন্ট রিকোয়েস্ট এসেছে' ELSE 'সাবস্ক্রিপশন রিকোয়েস্ট এসেছে' END,
    v_who || ' requested the ' || coalesce(NEW.requested_plan, 'Pro') || ' plan (' ||
      coalesce(NEW.billing_cycle, 'monthly') || ')' || v_amount || v_method || v_trx ||
      '. Approval is waiting in the Owner Panel.',
    v_who || ' ' || coalesce(NEW.requested_plan, 'Pro') || ' প্ল্যানের (' ||
      coalesce(NEW.billing_cycle, 'monthly') || ') সাবস্ক্রিপশন' ||
      CASE WHEN v_has_payment THEN ' পেমেন্ট' ELSE '' END || ' রিকোয়েস্ট পাঠিয়েছেন' ||
      v_amount || v_method || v_trx || '। ওনার প্যানেলে অ্যাপ্রুভালের অপেক্ষায় আছে।',
    CASE WHEN v_has_payment THEN 'payment_request' ELSE 'subscription_request' END,
    'subscriptions',
    NEW.id
  );
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_notify_owner_subscription_request ON public.subscription_requests;
CREATE TRIGGER trg_notify_owner_subscription_request
  AFTER INSERT ON public.subscription_requests
  FOR EACH ROW EXECUTE FUNCTION public.trg_notify_owner_subscription_request();

-- Realtime delivery to the owner's open app (polling fallback
-- in the client covers projects where this is already added).
DO $$
BEGIN
  BEGIN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.notifications;
  EXCEPTION WHEN duplicate_object THEN NULL;
  END;
END $$;
