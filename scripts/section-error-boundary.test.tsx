import { GlobalRegistrator } from "@happy-dom/global-registrator";
GlobalRegistrator.register();

import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import {
  SectionErrorBoundary,
  sanitizeErrorText,
  type SectionErrorReport,
} from "@/components/errors/SectionErrorBoundary";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement;
let root: Root;
let reports: SectionErrorReport[];
let mounts: number;
let shouldThrow: boolean;

function Faulty() {
  mounts++;
  if (shouldThrow) throw new Error("render boom token=abc123");
  return <p data-testid="faulty-ok">Módulo recuperado</p>;
}
function Healthy() {
  return <p data-testid="healthy">Otro módulo OK</p>;
}

function Shell() {
  const [mod, setMod] = useState<"faulty" | "healthy">("faulty");
  return (
    <div>
      <nav data-testid="shell">
        <button data-testid="go-healthy" onClick={() => setMod("healthy")}>Healthy</button>
      </nav>
      <SectionErrorBoundary scope={`nova:${mod}`} label="Test" onError={(r) => reports.push(r)}>
        {mod === "faulty" ? <Faulty /> : <Healthy />}
      </SectionErrorBoundary>
    </div>
  );
}

const q = (id: string) => container.querySelector(`[data-testid="${id}"]`);
const click = (el: Element | null) =>
  act(() => { el!.dispatchEvent(new window.MouseEvent("click", { bubbles: true })); });

beforeEach(() => {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container, { onCaughtError: () => {} }); // React's own caught-error log silenced in tests only
  reports = [];
  mounts = 0;
  shouldThrow = true;
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe("SectionErrorBoundary", () => {
  test("a module that throws during render shows the localized fallback; shell stays mounted", () => {
    act(() => root.render(<Shell />));
    expect(q("section-error")).not.toBeNull();
    expect(container.textContent).toContain("Esta sección no se pudo mostrar");
    expect(q("shell")).not.toBeNull();
  });

  test("logs exactly once per caught error, with scope and sanitized message", () => {
    act(() => root.render(<Shell />));
    expect(reports.length).toBe(1);
    expect(reports[0].scope).toBe("nova:faulty");
    expect(reports[0].name).toBe("Error");
    expect(reports[0].message).not.toContain("abc123");
    expect(reports[0].message).toContain("[redacted]");
  });

  test("retry remounts the module", () => {
    act(() => root.render(<Shell />));
    const before = mounts;
    shouldThrow = false;
    const retry = [...container.querySelectorAll("button")].find((b) => b.textContent?.includes("Reintentar"));
    click(retry!);
    expect(mounts).toBeGreaterThan(before);
    expect(q("faulty-ok")).not.toBeNull();
    expect(q("section-error")).toBeNull();
  });

  test("another module keeps working after a failure", () => {
    act(() => root.render(<Shell />));
    click(q("go-healthy"));
    expect(q("healthy")).not.toBeNull();
    expect(q("section-error")).toBeNull();
  });

  test("sanitizer removes bearer tokens, JWTs and e-mails", () => {
    const out = sanitizeErrorText("Bearer abc.def x eyJaaaaaaaaa.bbbbbbbbbb.cc user@mail.com");
    expect(out).not.toContain("abc.def");
    expect(out).not.toContain("eyJ");
    expect(out).not.toContain("user@mail.com");
  });
});
