-- SQL Migration: Agent Support for Divorce Applications & Documents
-- Run this once in your Supabase SQL Editor

----------------------------------------------------
-- 1. ADD AGENT COLUMNS TO DIVORCE APPLICATIONS
----------------------------------------------------
ALTER TABLE public.divorce_applications
  ADD COLUMN IF NOT EXISTS agent_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS agent_name TEXT,
  ADD COLUMN IF NOT EXISTS is_agent_application BOOLEAN DEFAULT FALSE;

CREATE INDEX IF NOT EXISTS idx_divorce_apps_agent_id
  ON public.divorce_applications(agent_id);

----------------------------------------------------
-- 2. RLS POLICIES FOR AGENTS ON DIVORCE APPLICATIONS
----------------------------------------------------
DROP POLICY IF EXISTS "Agents can insert their clients divorce applications" ON public.divorce_applications;
CREATE POLICY "Agents can insert their clients divorce applications"
ON public.divorce_applications
FOR INSERT
WITH CHECK (auth.uid() = agent_id);

DROP POLICY IF EXISTS "Agents can view their clients divorce applications" ON public.divorce_applications;
CREATE POLICY "Agents can view their clients divorce applications"
ON public.divorce_applications
FOR SELECT
USING (auth.uid() = agent_id);

-- Agents can ONLY edit/pre-fill their own divorce applications while UNVERIFIED
DROP POLICY IF EXISTS "Agents can update their unverified divorce applications" ON public.divorce_applications;
CREATE POLICY "Agents can update their unverified divorce applications"
ON public.divorce_applications
FOR UPDATE
USING (
  auth.uid() = agent_id
  AND (verified IS FALSE OR verified IS NULL)
)
WITH CHECK (
  auth.uid() = agent_id
  AND (verified IS FALSE OR verified IS NULL)
);

----------------------------------------------------
-- 3. RLS POLICIES FOR AGENTS ON DIVORCE DOCUMENTS
----------------------------------------------------
DROP POLICY IF EXISTS "Agents can view their clients divorce documents" ON public.divorce_documents;
CREATE POLICY "Agents can view their clients divorce documents"
ON public.divorce_documents
FOR SELECT
TO authenticated
USING (
  divorce_application_id IN (
    SELECT id FROM public.divorce_applications WHERE agent_id = auth.uid()
  )
);

DROP POLICY IF EXISTS "Agents can insert their clients divorce documents" ON public.divorce_documents;
CREATE POLICY "Agents can insert their clients divorce documents"
ON public.divorce_documents
FOR INSERT
TO authenticated
WITH CHECK (
  divorce_application_id IN (
    SELECT id FROM public.divorce_applications WHERE agent_id = auth.uid()
  )
);

DROP POLICY IF EXISTS "Agents can update their clients divorce documents" ON public.divorce_documents;
CREATE POLICY "Agents can update their clients divorce documents"
ON public.divorce_documents
FOR UPDATE
TO authenticated
USING (
  divorce_application_id IN (
    SELECT id FROM public.divorce_applications WHERE agent_id = auth.uid()
  )
);

DROP POLICY IF EXISTS "Agents can delete their clients divorce documents" ON public.divorce_documents;
CREATE POLICY "Agents can delete their clients divorce documents"
ON public.divorce_documents
FOR DELETE
TO authenticated
USING (
  divorce_application_id IN (
    SELECT id FROM public.divorce_applications WHERE agent_id = auth.uid()
  )
);

----------------------------------------------------
-- 4. RLS POLICIES FOR AGENTS ON DIVORCE CERTIFICATES
----------------------------------------------------
DROP POLICY IF EXISTS "Agents can view their clients divorce certificates" ON public.divorce_certificates;
CREATE POLICY "Agents can view their clients divorce certificates"
ON public.divorce_certificates
FOR SELECT
TO authenticated
USING (
  divorce_application_id IN (
    SELECT id FROM public.divorce_applications WHERE agent_id = auth.uid()
  )
);

----------------------------------------------------
-- 5. OPTIONAL: ENSURE AGENTS CAN ONLY UPDATE THEIR OWN UNVERIFIED MARRIAGE APPS
----------------------------------------------------
DROP POLICY IF EXISTS "Agents can update their clients applications" ON public.applications;
CREATE POLICY "Agents can update their clients applications"
ON public.applications
FOR UPDATE
USING (
  auth.uid() = agent_id
  AND (verified IS FALSE OR verified IS NULL)
)
WITH CHECK (
  auth.uid() = agent_id
  AND (verified IS FALSE OR verified IS NULL)
);
