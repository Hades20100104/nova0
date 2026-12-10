import { authenticateCronRequest } from "@/integrations/supabase/cron-auth";

export type CronAuthenticator = (request: Request) => Promise<Response | null>;

function unavailable(): Response {
  return Response.json({ error: "Scheduler authentication unavailable" }, { status: 503 });
}

/**
 * Authenticates the pg_cron caller with Lovable's managed scheduling credential
 * (LOVABLE_CRON_SECRET, attached by the managed schedule). Returns null only
 * when the credential matches; any failure or exception rejects the request.
 */
export async function authorizeAutomationScheduler(
  request: Request,
  authenticate: CronAuthenticator = authenticateCronRequest,
): Promise<Response | null> {
  try {
    return await authenticate(request);
  } catch {
    return unavailable();
  }
}
