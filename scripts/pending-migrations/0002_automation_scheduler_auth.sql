-- Pending Drizzle migration; intended tag: 0002_automation_scheduler_auth.
-- Register and apply only through the project's migration workflow.

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM vault.secrets
    WHERE name = 'nova_automation_scheduler_secret'
  ) THEN
    RAISE EXCEPTION 'Vault secret nova_automation_scheduler_secret already exists';
  END IF;

  PERFORM vault.create_secret(
    encode(extensions.gen_random_bytes(32), 'hex'),
    'nova_automation_scheduler_secret',
    'Authenticator for the NOVA automation scheduler; never expose this value.'
  );
END $$;
--> statement-breakpoint

CREATE FUNCTION public.verify_automation_scheduler_token(candidate_token text)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  stored_secret text;
BEGIN
  IF candidate_token IS NULL OR candidate_token !~ '^[0-9a-f]{64}$' THEN
    RETURN false;
  END IF;

  SELECT decrypted_secret
  INTO stored_secret
  FROM vault.decrypted_secrets
  WHERE name = 'nova_automation_scheduler_secret'
  ORDER BY created_at DESC
  LIMIT 1;

  IF stored_secret IS NULL THEN
    RAISE EXCEPTION 'Automation scheduler authentication is unavailable';
  END IF;

  RETURN stored_secret = candidate_token;
END;
$$;
--> statement-breakpoint

REVOKE EXECUTE ON FUNCTION public.verify_automation_scheduler_token(text)
FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.verify_automation_scheduler_token(text)
TO service_role;
--> statement-breakpoint

DO $$
DECLARE
  scheduler_job cron.job%ROWTYPE;
  expected_url constant text := 'https://project--c6adccff-6ecc-43e5-8d96-e24abc2e8af5.lovable.app/api/public/hooks/run-automations';
  secured_command constant text := $command$SELECT net.http_post(
  url := 'https://project--c6adccff-6ecc-43e5-8d96-e24abc2e8af5.lovable.app/api/public/hooks/run-automations',
  headers := jsonb_build_object(
    'Content-Type', 'application/json',
    'Authorization', 'Bearer ' || (
      SELECT decrypted_secret
      FROM vault.decrypted_secrets
      WHERE name = 'nova_automation_scheduler_secret'
      ORDER BY created_at DESC
      LIMIT 1
    )
  ),
  body := '{}'::jsonb
);$command$;
BEGIN
  SELECT *
  INTO STRICT scheduler_job
  FROM cron.job
  WHERE jobid = 1
  FOR UPDATE;

  IF scheduler_job.schedule <> '*/5 * * * *' THEN
    RAISE EXCEPTION 'Unexpected schedule for automation scheduler job 1';
  END IF;

  IF scheduler_job.command NOT LIKE '%net.http_post%'
    OR scheduler_job.command NOT LIKE '%' || expected_url || '%' THEN
    RAISE EXCEPTION 'Unexpected command for automation scheduler job 1';
  END IF;

  PERFORM cron.alter_job(scheduler_job.jobid, scheduler_job.schedule, secured_command);
END $$;
