export interface SchedulerAuthClient {
  rpc(
    fn: "verify_automation_scheduler_token",
    args: { candidate_token: string },
  ): PromiseLike<{ data: boolean | null; error: { message: string } | null }>;
}

const AUTHORIZATION_PATTERN = /^Bearer ([0-9a-f]{64})$/;

function unauthorized(): Response {
  return Response.json({ error: "Unauthorized" }, { status: 401 });
}

function unavailable(): Response {
  return Response.json({ error: "Scheduler authentication unavailable" }, { status: 503 });
}

/**
 * Authenticates pg_cron without exposing the Vault secret to application code.
 * Returns null only after the service-role-only RPC explicitly returns true.
 */
export async function authorizeAutomationScheduler(
  request: Request,
  supabase: SchedulerAuthClient,
): Promise<Response | null> {
  const authorization = request.headers.get("authorization");
  if (!authorization) return unauthorized();

  const match = AUTHORIZATION_PATTERN.exec(authorization);
  const candidateToken = match?.[1];
  if (!candidateToken) return unauthorized();

  try {
    const { data, error } = await supabase.rpc("verify_automation_scheduler_token", {
      candidate_token: candidateToken,
    });

    if (error || typeof data !== "boolean") return unavailable();
    return data ? null : unauthorized();
  } catch {
    return unavailable();
  }
}
