import { describe, expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const projectRoot = fileURLToPath(new URL("../", import.meta.url));
const tag = "0002_automation_scheduler_auth";
const registeredPath = `${projectRoot}drizzle/migrations/${tag}.sql`;
const pendingPath = `${projectRoot}scripts/pending-migrations/${tag}.sql`;
const journalPath = `${projectRoot}drizzle/migrations/meta/_journal.json`;

interface JournalEntry {
  idx: number;
  version: string;
  when: number;
  tag: string;
  breakpoints: boolean;
}

interface Journal {
  version: string;
  dialect: string;
  entries: JournalEntry[];
}

const journal = JSON.parse(readFileSync(journalPath, "utf8")) as Journal;
const registered = existsSync(registeredPath);
const pending = existsSync(pendingPath);
const sqlPath = registered ? registeredPath : pendingPath;

describe("automation scheduler migration metadata", () => {
  test("keeps exactly one SQL source and a coherent registration state", () => {
    expect(registered || pending).toBe(true);
    expect(registered && pending).toBe(false);

    const entries = journal.entries.filter((entry) => entry.tag === tag);
    if (registered) {
      expect(entries).toHaveLength(1);
      expect(entries[0]).toMatchObject({
        idx: 2,
        version: "7",
        tag,
        breakpoints: true,
      });
      const previous = journal.entries.find((entry) => entry.idx === 1);
      expect(previous?.tag).toBe("0001_automation_runs");
      expect(entries[0]?.when).toBeGreaterThan(previous?.when ?? 0);
    } else {
      expect(entries).toHaveLength(0);
    }
  });

  test("keeps journal metadata sequential without requiring a custom snapshot", () => {
    expect(journal.version).toBe("7");
    expect(journal.dialect).toBe("postgresql");
    expect(journal.entries.map((entry) => entry.idx)).toEqual([
      ...new Set(journal.entries.map((entry) => entry.idx)),
    ]);
    expect(
      journal.entries.every((entry, index) => entry.idx === index),
    ).toBe(true);
    expect(existsSync(sqlPath)).toBe(true);
  });
});

describe("automation scheduler migration SQL", () => {
  test("uses schema-qualified cryptographic randomness and Vault secret creation", () => {
    const sql = readFileSync(sqlPath, "utf8");
    expect(sql).toContain("encode(extensions.gen_random_bytes(32), 'hex')");
    expect(sql).not.toContain("encode(gen_random_bytes(32)");
    expect(sql).toContain("PERFORM vault.create_secret(");
    expect(sql).toContain("'nova_automation_scheduler_secret'");
  });

  test("keeps the RPC definer locked down and service-role only", () => {
    const sql = readFileSync(sqlPath, "utf8").replace(/\s+/g, " ");
    expect(sql).toContain("SECURITY DEFINER SET search_path = ''");
    expect(sql).toContain(
      "REVOKE EXECUTE ON FUNCTION public.verify_automation_scheduler_token(text) FROM PUBLIC, anon, authenticated;",
    );
    expect(sql).toContain(
      "GRANT EXECUTE ON FUNCTION public.verify_automation_scheduler_token(text) TO service_role;",
    );
    expect(sql).toContain("FROM vault.decrypted_secrets");
  });

  test("updates only job 1 and resolves the Bearer token at runtime", () => {
    const sql = readFileSync(sqlPath, "utf8").replace(/\s+/g, " ");
    expect(sql).toContain("FROM cron.job WHERE jobid = 1 FOR UPDATE;");
    expect(sql).toContain("IF scheduler_job.schedule <> '*/5 * * * *' THEN");
    expect(sql).toContain(
      "PERFORM cron.alter_job(scheduler_job.jobid, scheduler_job.schedule, secured_command);",
    );
    expect(sql).toContain("'Authorization', 'Bearer ' || (");
    expect(sql).toContain("SELECT decrypted_secret FROM vault.decrypted_secrets");
    expect(sql).not.toMatch(/Bearer\s+[0-9a-f]{64}/i);
  });
});
