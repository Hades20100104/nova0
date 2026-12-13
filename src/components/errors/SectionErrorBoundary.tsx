import { Component, Fragment, type ErrorInfo, type ReactNode } from "react";
import { AlertTriangle, RotateCcw } from "lucide-react";

/**
 * Isolates render errors of one section/module so the shell (header, sidebar,
 * chat bar) and other sections stay usable. Only catches render/lifecycle
 * errors — async and event-handler errors are handled where they happen.
 */

export type SectionErrorReport = {
  scope: string;
  name: string;
  message: string;
  stack?: string;
  componentStack?: string;
};

const SECRET_PATTERNS: RegExp[] = [
  /Bearer\s+[A-Za-z0-9._~+/=-]+/gi,
  /eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]+/g, // JWT
  /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, // e-mail
];
const QUERY_SECRET = /(\b(?:token|access_token|refresh_token|apikey|api_key|key|secret|password|signature|code)\s*[=:]\s*)[^&\s,;"']+/gi;

export function sanitizeErrorText(text: string, max = 500): string {
  let out = text.replace(QUERY_SECRET, "$1[redacted]");
  for (const re of SECRET_PATTERNS) out = out.replace(re, "[redacted]");
  return out.length > max ? `${out.slice(0, max)}…` : out;
}

export function buildSectionErrorReport(scope: string, error: unknown, info?: ErrorInfo): SectionErrorReport {
  const err = error instanceof Error ? error : null;
  return {
    scope,
    name: err?.name ?? typeof error,
    message: sanitizeErrorText(err?.message ?? String(error)),
    stack: err?.stack ? sanitizeErrorText(err.stack, 2000) : undefined,
    componentStack: info?.componentStack ? sanitizeErrorText(info.componentStack, 1500) : undefined,
  };
}

export function reportSectionError(report: SectionErrorReport) {
  // Single structured log per caught error; the boundary stops propagation,
  // so the root error component / global capture never sees it again.
  console.error("[section-error]", report);
}

type Props = {
  /** Section/module identifier used in logs, e.g. "nova:musica". */
  scope: string;
  /** Human label shown in the fallback. */
  label?: string;
  /** Visual size of the fallback. */
  variant?: "section" | "inline";
  children: ReactNode;
  onError?: (report: SectionErrorReport) => void;
};

type State = { error: unknown; attempt: number };

export class SectionErrorBoundary extends Component<Props, State> {
  state: State = { error: null, attempt: 0 };

  static getDerivedStateFromError(error: unknown): Partial<State> {
    return { error: error ?? new Error("Unknown render error") };
  }

  componentDidCatch(error: unknown, info: ErrorInfo) {
    const report = buildSectionErrorReport(this.props.scope, error, info);
    (this.props.onError ?? reportSectionError)(report);
  }

  componentDidUpdate(prev: Props) {
    // Switching to another section clears a previous failure.
    if (prev.scope !== this.props.scope && this.state.error) {
      this.setState({ error: null });
    }
  }

  retry = () => {
    // New key remounts the subtree from scratch (fresh state/effects).
    this.setState((s) => ({ error: null, attempt: s.attempt + 1 }));
  };

  render() {
    if (this.state.error) {
      const compact = this.props.variant === "inline";
      return (
        <div
          role="alert"
          data-testid="section-error"
          className={`relative flex items-center justify-center ${compact ? "h-full min-h-[200px] p-4" : "min-h-[320px] p-6"}`}
        >
          <div className="max-w-md w-full rounded-xl border border-primary/30 bg-card/50 backdrop-blur p-6 text-center shadow-[0_0_40px_var(--glow)]">
            <div className="mx-auto mb-3 grid h-11 w-11 place-items-center rounded-full border border-primary/40 bg-primary/10">
              <AlertTriangle className="h-5 w-5 text-primary" />
            </div>
            <div className="text-[10px] uppercase tracking-[0.3em] text-primary/80 font-mono">
              {this.props.label ?? "Sección"}
            </div>
            <h2 className="mt-1 font-display text-lg glow-text">Esta sección no se pudo mostrar</h2>
            <p className="mt-2 text-xs text-muted-foreground">
              El resto de la aplicación sigue funcionando. Puedes reintentar o cambiar de sección.
            </p>
            <button
              type="button"
              onClick={this.retry}
              className="mt-4 inline-flex items-center gap-1.5 rounded-lg border border-primary/40 bg-primary/15 px-4 py-2 text-xs hover:bg-primary/25 transition"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reintentar
            </button>
          </div>
        </div>
      );
    }
    return <Fragment key={this.state.attempt}>{this.props.children}</Fragment>;
  }
}
