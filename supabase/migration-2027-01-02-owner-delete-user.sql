-- ============================================================
-- YearInvo: PlatformOwner permanent account delete (2027-01-02)
-- Run in Supabase Dashboard > SQL Editor, project
-- khntourzpzwyshnlpvak. Re-run safe.
--
-- owner_delete_user(target_user_id, confirm_email):
--  * caller must be yearinvo@gmail.com (auth JWT email)
--  * confirm_email must match target email exactly
--  * PROTECTED keepers can never be deleted:
--    yearinvo@gmail.com, info.yearmedia@gmail.com
--    (also any role='platformowner' row, and the caller)
--  * deletes non-FK data (store_records, notifications,
--    subscription_requests, team rows by email), then
--    public.users (categories/products/customers/suppliers/
--    sales/purchases/expenses/online_orders/team_members/
--    team_invitations cascade via FK), then auth.users so the
--    login identity itself is gone (identities/sessions cascade).
-- Without this migration the app falls back to client cleanup
-- (profile + store data); the Auth identity then remains.
-- ============================================================

CREATE OR REPLACE FUNCTION public.owner_delete_user(
  target_user_id TEXT,
  confirm_email TEXT
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  caller_email TEXT := lower(coalesce(auth.jwt() ->> 'email', ''));
  target_email TEXT;
  target_role  TEXT;
BEGIN
  IF caller_email <> 'yearinvo@gmail.com' THEN
    RAISE EXCEPTION 'only platform owner can delete accounts';
  END IF;

  SELECT lower(email), lower(coalesce(role, ''))
    INTO target_email, target_role
    FROM public.users
   WHERE id = target_user_id;

  IF target_email IS NULL THEN
    RAISE EXCEPTION 'user not found';
  END IF;
  IF target_email IN ('yearinvo@gmail.com', 'info.yearmedia@gmail.com')
     OR target_role = 'platformowner'
     OR target_email = caller_email THEN
    RAISE EXCEPTION 'protected account cannot be deleted';
  END IF;
  IF lower(trim(coalesce(confirm_email, ''))) <> target_email THEN
    RAISE EXCEPTION 'confirm email does not match';
  END IF;

  DELETE FROM public.store_records        WHERE owner_id = target_user_id;
  DELETE FROM public.notifications        WHERE owner_id = target_user_id OR user_id = target_user_id;
  DELETE FROM public.subscription_requests WHERE user_id = target_user_id OR lower(coalesce(email,'')) = target_email;
  DELETE FROM public.team_members         WHERE lower(email) = target_email;
  DELETE FROM public.team_invitations     WHERE lower(email) = target_email;

  DELETE FROM public.users WHERE id = target_user_id;

  -- Login identity. Guarded so a future auth-schema change
  -- cannot roll back the profile/store deletion above.
  BEGIN
    DELETE FROM auth.users WHERE id::text = target_user_id OR lower(email) = target_email;
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'auth.users delete failed for %: %', target_email, SQLERRM;
  END;

  RETURN TRUE;
END;
$$;

REVOKE ALL ON FUNCTION public.owner_delete_user(TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.owner_delete_user(TEXT, TEXT) TO authenticated;
