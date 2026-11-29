-- Pending: applying this migration through Lovable Database failed because the database is inaccessible.
-- Apply with the migration tool when connectivity returns. Critical approvals fail closed until then.
CREATE TABLE public.cognitive_approval_claims (
  token uuid PRIMARY KEY,
  user_id uuid NOT NULL,
  thread_id uuid NOT NULL,
  claimed_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT ON public.cognitive_approval_claims TO authenticated;
GRANT ALL ON public.cognitive_approval_claims TO service_role;
ALTER TABLE public.cognitive_approval_claims ENABLE ROW LEVEL SECURITY;
CREATE INDEX cognitive_approval_claims_user_id_idx ON public.cognitive_approval_claims(user_id);
CREATE POLICY "Owners read approval claims" ON public.cognitive_approval_claims FOR SELECT TO authenticated USING ((select auth.uid()) = user_id);
CREATE POLICY "Owners append approval claims" ON public.cognitive_approval_claims FOR INSERT TO authenticated WITH CHECK ((select auth.uid()) = user_id AND EXISTS (SELECT 1 FROM public.assistant_threads t WHERE t.id = thread_id AND t.user_id = (select auth.uid())));