-- YearInvo device authorization fix — 2026-12-27c
-- Problem (Boss report): a cashier with POS/Quick Sale permission
-- was blocked by "Device Authorization Required" and the request
-- never reached the owner. Migration b required teamManagement
-- permission for ALL devices store_records access, so staff could
-- neither insert their Pending request nor read the approval.
-- Fix: store members may SELECT devices (to see own approval) and
-- INSERT/UPDATE only their OWN device row while it stays Pending
-- (data->>'employeeId' = auth.uid(), status Pending) — they can
-- never self-approve. Owner/platform/teamManagement keep full
-- access (approve/revoke/delete). Idempotent; safe to re-run.
-- Apply AFTER migration-2026-12-27b-reaudit.sql.

CREATE OR REPLACE FUNCTION public.store_record_access_data(
  p_owner_id TEXT, p_collection TEXT, p_record_id TEXT, p_action TEXT, p_data JSONB)
RETURNS BOOLEAN LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  -- Devices: staff self-request path.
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
    -- 'update_old' = USING (old row: must be own row, any status,
    -- so a Revoked device can re-request); 'update_new' = WITH
    -- CHECK (new row: own + still Pending, never self-approve).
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

DROP POLICY IF EXISTS store_records_select ON public.store_records;
DROP POLICY IF EXISTS store_records_insert ON public.store_records;
DROP POLICY IF EXISTS store_records_update ON public.store_records;
DROP POLICY IF EXISTS store_records_delete ON public.store_records;

CREATE POLICY store_records_select ON public.store_records FOR SELECT TO authenticated
  USING (public.store_record_access_data(owner_id, collection, record_id, 'select', data));
CREATE POLICY store_records_insert ON public.store_records FOR INSERT TO authenticated
  WITH CHECK (public.store_record_access_data(owner_id, collection, record_id, 'insert', data));
CREATE POLICY store_records_update ON public.store_records FOR UPDATE TO authenticated
  USING (public.store_record_access_data(owner_id, collection, record_id, 'update_old', data)
         OR public.store_record_access(owner_id, collection, record_id, 'update'))
  WITH CHECK (public.store_record_access_data(owner_id, collection, record_id, 'update_new', data)
         OR public.store_record_access(owner_id, collection, record_id, 'update'));
CREATE POLICY store_records_delete ON public.store_records FOR DELETE TO authenticated
  USING (public.store_record_access(owner_id, collection, record_id, 'delete'));
