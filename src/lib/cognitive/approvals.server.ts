import { createHmac, timingSafeEqual } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { PlannerSnapshotSchema, type PlannerSnapshot } from "./planner";

function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value && typeof value === "object")
    return `{${Object.entries(value)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([k, v]) => `${JSON.stringify(k)}:${canonical(v)}`)
      .join(",")}}`;
  return JSON.stringify(value) ?? "null";
}

function signature(
  snapshot: PlannerSnapshot,
  userId: string,
  threadId: string,
  messageId: string,
  secret: string,
): string {
  return createHmac("sha256", secret)
    .update(canonical({ version: 1, userId, threadId, messageId, snapshot }))
    .digest("hex");
}

export function signPlannerSnapshot(
  snapshot: PlannerSnapshot,
  binding: { userId: string; threadId: string; messageId: string },
  key: string,
): string {
  if (key.length < 32) throw new Error("Planner signing key unavailable");
  return signature(snapshot, binding.userId, binding.threadId, binding.messageId, key);
}

export function verifyPlannerSnapshot(
  raw: unknown,
  signed: unknown,
  binding: { userId: string; threadId: string; messageId: string },
  key: string,
): PlannerSnapshot {
  const snapshot = PlannerSnapshotSchema.parse(raw);
  if (typeof signed !== "string" || !/^[a-f0-9]{64}$/.test(signed) || key.length < 32)
    throw new Error("Unsigned planner approval");
  const expected = signature(snapshot, binding.userId, binding.threadId, binding.messageId, key);
  if (!timingSafeEqual(Buffer.from(expected, "hex"), Buffer.from(signed, "hex")))
    throw new Error("Altered planner approval");
  return snapshot;
}

/** Append-only ledger blocks replay even if owners restore an old signed message. */
export async function claimPlannerApproval(
  supabase: SupabaseClient,
  token: string,
  userId: string,
  threadId: string,
): Promise<void> {
  const { error } = await supabase
    .from("cognitive_approval_claims")
    .insert({ token, user_id: userId, thread_id: threadId });
  if (error)
    throw new Error(
      "La confirmación no puede ejecutarse: ya fue utilizada o el registro seguro no está disponible.",
    );
}
