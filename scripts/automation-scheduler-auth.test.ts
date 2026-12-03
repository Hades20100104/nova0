import { describe, expect, mock, test } from "bun:test";
import {
  authorizeAutomationScheduler,
  type SchedulerAuthClient,
} from "../src/lib/automation-scheduler-auth.server";

const VALID_TEST_TOKEN = "a".repeat(64);

function requestWithAuthorization(authorization?: string): Request {
  return new Request("https://example.test/api/public/hooks/run-automations", {
    method: "POST",
    headers: authorization === undefined ? undefined : { authorization },
  });
}

function clientWithRpc(
  rpc: SchedulerAuthClient["rpc"],
): SchedulerAuthClient {
  return { rpc };
}

describe("automation scheduler authentication", () => {
  test("rejects a missing Authorization header without calling RPC", async () => {
    const rpc = mock(async () => ({ data: true, error: null }));
    const response = await authorizeAutomationScheduler(
      requestWithAuthorization(),
      clientWithRpc(rpc),
    );

    expect(response?.status).toBe(401);
    expect(rpc).not.toHaveBeenCalled();
  });

  test("rejects empty and malformed Bearer values without calling RPC", async () => {
    const rpc = mock(async () => ({ data: true, error: null }));
    const malformedValues = [
      "",
      "Bearer ",
      `bearer ${VALID_TEST_TOKEN}`,
      `Bearer  ${VALID_TEST_TOKEN}`,
      `Bearer ${VALID_TEST_TOKEN} extra`,
      `Basic ${VALID_TEST_TOKEN}`,
      "Bearer not-a-vault-token",
      VALID_TEST_TOKEN,
    ];

    for (const value of malformedValues) {
      const response = await authorizeAutomationScheduler(
        requestWithAuthorization(value),
        clientWithRpc(rpc),
      );
      expect(response?.status).toBe(401);
    }
    expect(rpc).not.toHaveBeenCalled();
  });

  test("rejects an incorrect token when RPC returns false", async () => {
    const rpc = mock(async () => ({ data: false, error: null }));
    const response = await authorizeAutomationScheduler(
      requestWithAuthorization(`Bearer ${VALID_TEST_TOKEN}`),
      clientWithRpc(rpc),
    );

    expect(response?.status).toBe(401);
    expect(rpc).toHaveBeenCalledWith("verify_automation_scheduler_token", {
      candidate_token: VALID_TEST_TOKEN,
    });
  });

  test("fails closed with 503 when RPC reports an error", async () => {
    const rpc = mock(async () => ({
      data: null,
      error: { message: "verification unavailable" },
    }));
    const response = await authorizeAutomationScheduler(
      requestWithAuthorization(`Bearer ${VALID_TEST_TOKEN}`),
      clientWithRpc(rpc),
    );

    expect(response?.status).toBe(503);
  });

  test("fails closed with 503 when RPC throws", async () => {
    const rpc = mock(async () => {
      throw new Error("verification unavailable");
    });
    const response = await authorizeAutomationScheduler(
      requestWithAuthorization(`Bearer ${VALID_TEST_TOKEN}`),
      clientWithRpc(rpc),
    );

    expect(response?.status).toBe(503);
  });

  test("allows only an explicitly valid RPC result", async () => {
    const rpc = mock(async () => ({ data: true, error: null }));
    const response = await authorizeAutomationScheduler(
      requestWithAuthorization(`Bearer ${VALID_TEST_TOKEN}`),
      clientWithRpc(rpc),
    );

    expect(response).toBeNull();
    expect(rpc).toHaveBeenCalledTimes(1);
  });
});
