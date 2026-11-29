import { describe, expect, test } from "bun:test";
import { tool } from "ai";
import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  claimPlannerApproval,
  signPlannerSnapshot,
  verifyPlannerSnapshot,
} from "../src/lib/cognitive/approvals.server";
import { TaskExecutor, validatePlan } from "../src/lib/cognitive/planner";

const key = "test-only-signing-key-not-a-production-credential";
const binding = { userId: "owner", threadId: "thread", messageId: "message" };
async function snapshot() {
  const tools = {
    send_whatsapp: tool({
      inputSchema: z.object({ message: z.string() }),
      execute: async () => ({ ok: true }),
    }),
  };
  const plan = validatePlan(
    {
      goal: "Enviar un mensaje",
      requiredInformation: [],
      successCriteria: ["Mensaje enviado"],
      steps: [
        {
          id: "s1",
          title: "Enviar",
          kind: "tool",
          tool: "send_whatsapp",
          agent: null,
          dependsOn: [],
          requiredInformation: [],
          expectedResult: "Enviado",
          requiresConfirmation: false,
          confirmationReason: null,
        },
      ],
    },
    tools,
  );
  const executor = new TaskExecutor(plan, tools, "whatsapp");
  await executor.execute("s1", '{"message":"texto aprobado"}', "", {
    toolCallId: "call",
    messages: [],
  });
  return executor.snapshot();
}

describe("Persisted critical approvals", () => {
  test("signature accepts the original persisted snapshot despite JSON key reordering", async () => {
    const saved = await snapshot();
    const signed = signPlannerSnapshot(saved, binding, key);
    const reordered = {
      pending: saved.pending,
      states: saved.states,
      plan: saved.plan,
      module: saved.module,
    };
    expect(verifyPlannerSnapshot(reordered, signed, binding, key)).toEqual(saved);
  });
  test("forged arguments, token, states or confirmation flags invalidate the signature", async () => {
    const saved = await snapshot();
    const signed = signPlannerSnapshot(saved, binding, key);
    const changedArgs = structuredClone(saved);
    if (!changedArgs.pending) throw new Error("No token");
    changedArgs.pending.argumentsJson = '{"message":"otro destinatario y contenido"}';
    expect(() => verifyPlannerSnapshot(changedArgs, signed, binding, key)).toThrow("Altered");
    const changedToken = structuredClone(saved);
    if (!changedToken.pending) throw new Error("No token");
    changedToken.pending.token = crypto.randomUUID();
    expect(() => verifyPlannerSnapshot(changedToken, signed, binding, key)).toThrow("Altered");
    const changedStates = structuredClone(saved);
    const first = changedStates.states[0];
    if (!first) throw new Error("No state");
    first.status = "completed";
    expect(() => verifyPlannerSnapshot(changedStates, signed, binding, key)).toThrow("Altered");
    const changedPolicy = structuredClone(saved);
    const step = changedPolicy.plan.steps[0];
    if (!step) throw new Error("No step");
    step.requiresConfirmation = false;
    expect(() => verifyPlannerSnapshot(changedPolicy, signed, binding, key)).toThrow("Altered");
  });
  test("signatures cannot be transferred to another user, thread or message", async () => {
    const saved = await snapshot();
    const signed = signPlannerSnapshot(saved, binding, key);
    for (const property of ["userId", "threadId", "messageId"] as const) {
      expect(() =>
        verifyPlannerSnapshot(saved, signed, { ...binding, [property]: "other" }, key),
      ).toThrow("Altered");
    }
  });
  test("missing or malformed signature fails closed", async () => {
    const saved = await snapshot();
    expect(() => verifyPlannerSnapshot(saved, null, binding, key)).toThrow("Unsigned");
    expect(() => verifyPlannerSnapshot(saved, "client-generated", binding, key)).toThrow(
      "Unsigned",
    );
    expect(() => signPlannerSnapshot(saved, binding, "")).toThrow("unavailable");
  });
  test("append-only ledger accepts one claim and rejects concurrent or restored-trace replay", async () => {
    const tokens = new Set<string>();
    const rows: unknown[] = [];
    const db = {
      from: (table: string) => ({
        insert: async (row: { token: string; user_id: string; thread_id: string }) => {
          expect(table).toBe("cognitive_approval_claims");
          if (tokens.has(row.token)) return { error: { code: "23505" } };
          tokens.add(row.token);
          rows.push(row);
          return { error: null };
        },
      }),
    } as unknown as SupabaseClient;
    const token = crypto.randomUUID();
    const results = await Promise.allSettled([
      claimPlannerApproval(db, token, "owner", "thread"),
      claimPlannerApproval(db, token, "owner", "thread"),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    await expect(claimPlannerApproval(db, token, "owner", "thread")).rejects.toThrow(
      "confirmación",
    );
    expect(rows).toEqual([{ token, user_id: "owner", thread_id: "thread" }]);
  });
  test("unavailable ledger never permits an action", async () => {
    const db = {
      from: () => ({ insert: async () => ({ error: { code: "42P01" } }) }),
    } as unknown as SupabaseClient;
    await expect(claimPlannerApproval(db, crypto.randomUUID(), "owner", "thread")).rejects.toThrow(
      "no está disponible",
    );
  });
});
