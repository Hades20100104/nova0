import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { createThread } from "@/lib/threads.functions";
import { runSkill } from "@/lib/sections.functions";
import { NovaSphereClient } from "@/components/NovaSphereClient";
import { ModuleSidebar } from "@/components/dashboard/ModuleSidebar";
import { ClockBadge } from "@/components/dashboard/ClockBadge";
import { LiquidChatBar } from "@/components/dashboard/LiquidChatBar";
import { InlineChatPanel } from "@/components/dashboard/InlineChatPanel";
import { ActivityDrawer } from "@/components/dashboard/ActivityDrawer";
import { NovaSection } from "@/components/sections/ModuleSections";
import { DynamicSection } from "@/components/dynamic/DynamicSection";
import { SectionErrorBoundary } from "@/components/errors/SectionErrorBoundary";
import { useUserSections } from "@/hooks/use-user-sections";
import { getModule } from "@/lib/modules";
import { usePersona, customThemeClass } from "@/lib/personalization";
import { useTheme, novaThemeClass, fontClass } from "@/lib/theme";
import { useIsMobile } from "@/hooks/use-mobile";
import { Sheet, SheetContent } from "@/components/ui/sheet";
import { ArrowLeft, Menu } from "lucide-react";
import type { Layout } from "@/lib/section-blocks";

export const Route = createFileRoute("/_authenticated/nova")({
  head: () => ({
    meta: [
      { title: "NOVA — IA Creativa Cósmica 3D" },
      { name: "description", content: "NOVA, tu asistente creativo con esfera 3D: genera imágenes, escribe, imagina y responde con voz tipo JARVIS." },
      { property: "og:title", content: "NOVA — IA Creativa Cósmica" },
      { property: "og:description", content: "Asistente creativo con voz e interfaz 3D. Crea imágenes, documentos y música con IA." },
      { property: "og:url", content: "https://nova0.lovable.app/nova" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
    links: [{ rel: "canonical", href: "https://nova0.lovable.app/nova" }],
  }),
  component: NovaHome,
});

function NovaHome() {
  const create = useServerFn(createThread);
  const [module, setModule] = useState("home");
  const [navOpen, setNavOpen] = useState(false);
  const [inlineThread, setInlineThread] = useState<string | null>(null);
  const isMobile = useIsMobile();
  const runSkillFn = useServerFn(runSkill);
  const { data: userSections = [] } = useUserSections("nova");

  const handleSelect = useCallback((slug: string) => {
    if (slug === "section:__new__") {
      setModule("home");
      setNavOpen(false);
      window.dispatchEvent(
        new CustomEvent("assistant:send", {
          detail: {
            text: "Crea una sección personalizada para mí. Pregúntame primero qué quiero trackear y luego llama a create_section.",
          },
        }),
      );
      return;
    }
    setModule(slug);
    setNavOpen(false);
  }, []);

  const startChat = async (slug = module, firstMessage?: string) => {
    try {
      const title = firstMessage ? firstMessage.slice(0, 60) : `NOVA · ${slug}`;
      const res = await create({ data: { assistant: "nova", module: slug, title } });
      const id = res.thread!.id;
      if (firstMessage && typeof window !== "undefined") {
        window.sessionStorage.setItem(`pending-msg:${id}`, firstMessage);
      }
      setInlineThread(id);
    } catch (e) { console.error(e); }
  };

  const submit = (text: string) => startChat(module, text);
  const seedChat = (text: string) => startChat(module, text);
  const runSkillCall = async (name: string, input: Record<string, unknown>) => {
    const res = await runSkillFn({ data: { name, input } });
    return res.output;
  };

  const sectionMatch = module.startsWith("section:")
    ? userSections.find((s) => s.slug === module.slice("section:".length))
    : undefined;
  const showSection = module !== "home";
  const { prefs } = useTheme();
  const { persona } = usePersona();
  const themeClass = `${novaThemeClass(prefs.nova)} ${fontClass(prefs.font)} ${customThemeClass(persona, "nova")}`;
  const headerLabel = sectionMatch
    ? sectionMatch.label
    : showSection
      ? getModule("nova", module).label
      : "IA Creativa · Consciente · Inspiradora";

  return (
    <div className={`nova-bg theme-transition ${themeClass} flex h-[100dvh] w-screen overflow-hidden`}>
      {/* Desktop sidebar */}
      <div className="hidden lg:flex">
        <ModuleSidebar assistant="nova" active={module} onSelect={handleSelect} />
      </div>

      {/* Mobile sidebar in sheet */}
      {isMobile && (
        <Sheet open={navOpen} onOpenChange={setNavOpen}>
          <SheetContent side="left" className="p-0 w-[86vw] max-w-sm border-r border-border/40 bg-transparent">
            <ModuleSidebar assistant="nova" active={module} onSelect={handleSelect} />
          </SheetContent>
        </Sheet>
      )}

      <main className="relative flex-1 flex flex-col min-w-0">
        <header className="flex items-center justify-between gap-3 px-4 md:px-6 py-3 border-b border-border/30">
          <div className="flex items-center gap-2 md:gap-3 min-w-0">
            <button
              onClick={() => setNavOpen(true)}
              className="lg:hidden grid h-9 w-9 place-items-center rounded-lg border border-primary/40 bg-primary/10 hover:bg-primary/20 transition shrink-0"
              title="Menú"
              aria-label="Abrir menú"
            >
              <Menu className="h-4 w-4" />
            </button>
            {showSection && (
              <button
                onClick={() => setModule("home")}
                className="grid h-9 w-9 place-items-center rounded-lg border border-primary/40 bg-primary/10 hover:bg-primary/20 transition shrink-0"
                title="Volver al inicio"
                aria-label="Volver al inicio"
              >
                <ArrowLeft className="h-4 w-4" />
              </button>
            )}
            <div className="min-w-0">
              <h1 className="font-display text-xl md:text-2xl tracking-[0.3em] glow-text truncate">NOVA</h1>
              <p className="text-[9px] md:text-[10px] uppercase tracking-[0.3em] text-muted-foreground truncate">
                {headerLabel}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <ActivityDrawer />
            <ClockBadge />
          </div>
        </header>

        {/* Stage: sphere stays mounted; section overlays when active */}
        <div className="relative flex-1 overflow-hidden min-h-[280px]">
          <div
            className="absolute inset-0 transition-opacity duration-500"
            style={{
              opacity: showSection ? 0 : 1,
              pointerEvents: showSection ? "none" : "auto",
            }}
          >
            <SectionErrorBoundary scope="nova:sphere" label="Esfera NOVA" variant="inline"><NovaSphereClient onSelect={handleSelect} active={module} /></SectionErrorBoundary>
          </div>
          {showSection && (
            <div key={module} className="absolute inset-0 overflow-y-auto p-4 md:p-6 animate-fade-in">
              <SectionErrorBoundary
                scope={`nova:${module}`}
                label={sectionMatch ? sectionMatch.label : getModule("nova", module).label}
              >
              {sectionMatch ? (
                <DynamicSection
                  layout={(sectionMatch.layout as unknown) as Layout}
                  label={sectionMatch.label}
                  onSeedChat={seedChat}
                  onRunSkill={runSkillCall}
                />
              ) : (
                <NovaSection slug={module} onChat={() => startChat(module)} />
              )}
              </SectionErrorBoundary>
            </div>
          )}
          {inlineThread && (
            <InlineChatPanel
              assistant="nova"
              threadId={inlineThread}
              module={module}
              onClose={() => setInlineThread(null)}
            />
          )}
        </div>

        <LiquidChatBar assistant="nova" onSubmit={submit} />
      </main>
    </div>
  );
}
