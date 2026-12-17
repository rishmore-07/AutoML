import { ExternalLink } from "lucide-react";
import { AppLogo } from "@/components/shared/app-logo";
import { Badge } from "@/components/ui/badge";
import { SITE_CONFIG } from "@/config/site";

export function Footer() {
  return (
    <footer className="border-t border-border bg-card/40">
      <div className="mx-auto flex max-w-6xl flex-col gap-6 px-4 py-8 sm:px-6 md:flex-row md:items-center md:justify-between">
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2.5">
            <AppLogo href="/" />
            <Badge variant="outline" className="font-mono text-[11px]">
              {SITE_CONFIG.statusLabel}
            </Badge>
          </div>
          <p className="max-w-lg text-xs leading-relaxed text-muted-foreground">
            {SITE_CONFIG.phaseSummary}
          </p>
        </div>

        <nav
          aria-label="Footer links"
          className="flex flex-wrap items-center gap-5 text-sm text-muted-foreground"
        >
          <a
            href={SITE_CONFIG.docsUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 transition-colors hover:text-foreground"
          >
            Documentation
            <ExternalLink className="size-3" aria-hidden="true" />
          </a>
          <a
            href={SITE_CONFIG.githubUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 transition-colors hover:text-foreground"
          >
            GitHub Repository
            <ExternalLink className="size-3" aria-hidden="true" />
          </a>
        </nav>
      </div>
    </footer>
  );
}
