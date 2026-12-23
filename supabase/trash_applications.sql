-- SQL Migration: 30-Day Trash (Soft Delete) Support for Applications & Divorce Applications
-- Run this once in your Supabase SQL Editor

----------------------------------------------------
-- 1. ADD TRASH COLUMNS TO APPLICATIONS TABLE
----------------------------------------------------
ALTER TABLE public.applications
  ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS deleted_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS deleted_by_name TEXT DEFAULT NULL;

CREATE INDEX IF NOT EXISTS idx_applications_deleted_at
  ON public.applications(deleted_at);

----------------------------------------------------
-- 2. ADD TRASH COLUMNS TO DIVORCE APPLICATIONS TABLE
----------------------------------------------------
ALTER TABLE public.divorce_applications
  ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS deleted_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS deleted_by_name TEXT DEFAULT NULL;

CREATE INDEX IF NOT EXISTS idx_divorce_applications_deleted_at
  ON public.divorce_applications(deleted_at);

----------------------------------------------------
-- 3. AUTO-PURGE FUNCTION (DELETE AFTER 30 DAYS)
----------------------------------------------------
CREATE OR REPLACE FUNCTION public.purge_expired_trashed_applications()
RETURNS json
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  deleted_marriage_count INTEGER := 0;
  deleted_divorce_count INTEGER := 0;
BEGIN
  -- Permanently remove marriage applications trashed more than 30 days ago
  -- (related documents/certificates cascade via foreign keys)
  WITH removed_marriage AS (
    DELETE FROM public.applications
    WHERE deleted_at IS NOT NULL
      AND deleted_at < NOW() - INTERVAL '30 days'
    RETURNING id
  )
  SELECT COUNT(*) INTO deleted_marriage_count FROM removed_marriage;

  -- Permanently remove divorce applications trashed more than 30 days ago
  WITH removed_divorce AS (
    DELETE FROM public.divorce_applications
    WHERE deleted_at IS NOT NULL
      AND deleted_at < NOW() - INTERVAL '30 days'
    RETURNING id
  )
  SELECT COUNT(*) INTO deleted_divorce_count FROM removed_divorce;

  RETURN json_build_object(
    'purged_marriage', deleted_marriage_count,
    'purged_divorce', deleted_divorce_count,
    'executed_at', NOW()
  );
END;
$$;

----------------------------------------------------
-- 4. OPTIONAL DAILY CRON JOB (IF pg_cron IS ENABLED)
----------------------------------------------------
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    -- Avoid duplicate schedules if this script is re-run
    PERFORM cron.unschedule('purge-expired-trashed-applications')
    WHERE EXISTS (
      SELECT 1 FROM cron.job WHERE jobname = 'purge-expired-trashed-applications'
    );

    PERFORM cron.schedule(
      'purge-expired-trashed-applications',
      '0 0 * * *',
      'SELECT public.purge_expired_trashed_applications();'
    );
  END IF;
EXCEPTION
  WHEN OTHERS THEN
    RAISE NOTICE 'pg_cron schedule skipped: %', SQLERRM;
END;
$$;
