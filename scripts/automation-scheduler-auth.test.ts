import { afterEach, beforeEach, describe, expect, mock, test } from "bun:test";
import { authorizeAutomationScheduler } from "../src/lib/automation-scheduler-auth.server";

// Fake values for tests only; the real credential lives in managed secrets.
const TEST_SECRET = "test-current-secret-value";
const TEST_PREVIOUS = "test-previous-secret-value";
const saved = {
  current: process.env["LOVABLE_CRON_SECRET"],
  previous: process.env["LOVABLE_CRON_SECRET_PREVIOUS"],
};

function req(authorization?: string): Request {
  return new Request("https://example.test/api/public/hooks/run-automations", {
    method: "POST",
    headers: authorization === undefined ? undefined : { authorization },
  });
}

function restore(name: string, value: string | undefined) {
  if (value === undefined) delete process.env[name];
  else process.env[name] = value;
}

describe("automation scheduler authentication (managed cron credential)", () => {
  beforeEach(() => {
    process.env["LOVABLE_CRON_SECRET"] = TEST_SECRET;
    delete process.env["LOVABLE_CRON_SECRET_PREVIOUS"];
  });
  afterEach(() => {
    restore("LOVABLE_CRON_SECRET", saved.current);
    restore("LOVABLE_CRON_SECRET_PREVIOUS", saved.previous);
  });

  test("rejects a missing Authorization header", async () => {
    expect((await authorizeAutomationScheduler(req()))?.status).toBe(401);
  });

  test("rejects empty, malformed and non-Bearer values", async () => {
    for (const value of [
      "",
      "Bearer ",
      `Bearer  ${TEST_SECRET}`,
      `Bearer ${TEST_SECRET} extra`,
      `Basic ${TEST_SECRET}`,
      TEST_SECRET,
    ]) {
      expect((await authorizeAutomationScheduler(req(value)))?.status).toBe(401);
    }
  });

  test("rejects an arbitrary non-empty Bearer token, such as a public key", async () => {
    const res = await authorizeAutomationScheduler(req("Bearer eyJhbGciOiJIUzI1NiJ9.anon.key"));
    expect(res?.status).toBe(401);
  });

  test("accepts only the current managed credential", async () => {
    expect(await authorizeAutomationScheduler(req(`Bearer ${TEST_SECRET}`))).toBeNull();
  });

  test("accepts the previous credential during rotation", async () => {
    process.env["LOVABLE_CRON_SECRET_PREVIOUS"] = TEST_PREVIOUS;
    expect(await authorizeAutomationScheduler(req(`Bearer ${TEST_PREVIOUS}`))).toBeNull();
  });

  test("fails closed when the managed credential is not configured", async () => {
    delete process.env["LOVABLE_CRON_SECRET"];
    const res = await authorizeAutomationScheduler(req(`Bearer ${TEST_SECRET}`));
    expect(res?.status).toBe(500);
  });

  test("fails closed with 503 when the authenticator throws", async () => {
    const throwing = mock(async () => {
      throw new Error("unavailable");
    });
    const res = await authorizeAutomationScheduler(req(`Bearer ${TEST_SECRET}`), throwing);
    expect(res?.status).toBe(503);
  });
});
