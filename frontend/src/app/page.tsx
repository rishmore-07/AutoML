import Link from "next/link";
import { ArrowRight, CheckCircle2, Info } from "lucide-react";
import { FeatureCard } from "@/components/landing/feature-card";
import { WorkflowStep } from "@/components/landing/workflow-step";
import { Footer } from "@/components/layout/footer";
import { Navbar } from "@/components/layout/navbar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import {
  ARCHITECTURE_HIGHLIGHTS,
  FEATURE_ITEMS,
  SITE_CONFIG,
  WORKFLOW_STEPS,
} from "@/config/site";

export default function LandingPage() {
  return (
    <div className="flex min-h-screen flex-col bg-background">
      <Navbar />

      <main id="main-content" className="flex-1">
        {/* Hero */}
        <section className="mx-auto max-w-6xl px-4 py-14 sm:px-6 sm:py-20">
          <div className="max-w-3xl space-y-6">
            <div className="inline-flex flex-wrap items-center gap-2 rounded-md border border-border bg-muted/60 px-3 py-1 text-xs">
              <span
                aria-hidden="true"
                className="size-1.5 rounded-full bg-primary"
              />
              <span className="font-mono font-medium text-foreground">
                {SITE_CONFIG.statusLabel}
              </span>
              <span className="text-muted-foreground">
                · Tabular Classification &amp; Regression
              </span>
            </div>

            <h1 className="text-3xl font-semibold tracking-tight text-foreground sm:text-5xl sm:leading-[1.12]">
              {SITE_CONFIG.tagline}
            </h1>

            <p className="max-w-2xl text-base leading-relaxed text-muted-foreground sm:text-lg">
              AutoML Studio is a resource-aware ML engineering workspace for
              automated tabular training, leakage-safe preprocessing, bounded
              explainability, optional AI Data Scientist recommendations, and
              authenticated model deployment.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <Button asChild size="lg">
                <Link href="/dashboard">
                  Open Workspace
                  <ArrowRight className="size-4" aria-hidden="true" />
                </Link>
              </Button>
              <Button asChild variant="outline" size="lg">
                <Link href="#workflow">Explore Workflow</Link>
              </Button>
            </div>

            <div className="flex items-start gap-2.5 rounded-md border border-border bg-card/70 p-3.5 text-xs leading-relaxed text-muted-foreground">
              <Info
                className="mt-0.5 size-4 shrink-0 text-primary"
                aria-hidden="true"
              />
              <p>
                <strong className="font-medium text-foreground">
                  Implementation status:
                </strong>{" "}
                Only the Next.js frontend shell and workspace layout are live in
                Phase 0.5. FastAPI endpoints, PostgreSQL persistence, ML
                pipelines, and serving roll out sequentially in upcoming phases.
              </p>
            </div>
          </div>
        </section>

        <Separator />

        {/* Product workflow */}
        <section
          id="workflow"
          className="mx-auto max-w-6xl scroll-mt-20 px-4 py-14 sm:px-6 sm:py-16"
        >
          <div className="mb-8 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
            <div className="space-y-1.5">
              <p className="font-mono text-xs font-medium tracking-wider text-primary uppercase">
                How it works
              </p>
              <h2 className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
                End-to-end tabular ML workflow
              </h2>
            </div>
            <p className="max-w-md text-sm text-muted-foreground">
              Every step enforces deterministic splits, budget checks, and
              reproducible artifacts before promotion.
            </p>
          </div>

          <ol className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {WORKFLOW_STEPS.map((item) => (
              <WorkflowStep key={item.step} item={item} />
            ))}
          </ol>
        </section>

        <Separator />

        {/* Feature overview */}
        <section
          id="features"
          className="mx-auto max-w-6xl scroll-mt-20 px-4 py-14 sm:px-6 sm:py-16"
        >
          <div className="mb-8 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div className="space-y-1.5">
              <p className="font-mono text-xs font-medium tracking-wider text-primary uppercase">
                Platform capabilities
              </p>
              <h2 className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
                Focused engineering over black-box hype
              </h2>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
              <Badge variant="default" className="font-mono text-[11px]">
                Phase 0.5 Active
              </Badge>
              <span>Landing &amp; Workspace Shell</span>
              <span aria-hidden="true">·</span>
              <Badge variant="secondary" className="font-mono text-[11px]">
                Planned
              </Badge>
              <span>Phases 2–8</span>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURE_ITEMS.map((feature) => (
              <FeatureCard key={feature.id} feature={feature} />
            ))}
          </div>
        </section>

        <Separator />

        {/* Architecture highlights */}
        <section
          id="architecture"
          className="mx-auto max-w-6xl scroll-mt-20 px-4 py-14 sm:px-6 sm:py-16"
        >
          <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
            <div className="space-y-3 lg:col-span-4">
              <p className="font-mono text-xs font-medium tracking-wider text-primary uppercase">
                Architecture v1.1
              </p>
              <h2 className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
                Engineered for correctness and bounded cost
              </h2>
              <p className="text-sm leading-relaxed text-muted-foreground">
                Designed as a modular FastAPI + PostgreSQL monolith with a
                supervised CPU worker, targeting zero mandatory paid runtime
                dependencies.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:col-span-8">
              {ARCHITECTURE_HIGHLIGHTS.map((item) => (
                <div
                  key={item.title}
                  className="rounded-lg border border-border bg-card p-5"
                >
                  <div className="flex items-start gap-2.5">
                    <CheckCircle2
                      className="mt-0.5 size-4 shrink-0 text-success"
                      aria-hidden="true"
                    />
                    <div className="space-y-1">
                      <h3 className="text-sm font-semibold text-foreground">
                        {item.title}
                      </h3>
                      <p className="text-xs font-medium text-foreground/85">
                        {item.summary}
                      </p>
                      <p className="pt-1 text-xs leading-relaxed text-muted-foreground">
                        {item.detail}
                      </p>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>
      </main>

      <Footer />
    </div>
  );
}
