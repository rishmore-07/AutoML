import {
  AlertTriangle,
  CheckCircle2,
  CircleDot,
  Info,
  XCircle,
} from "lucide-react";
import type { SemanticTone } from "@/types/workspace";
import { cn } from "@/lib/utils";

const TONE_STYLES: Readonly<Record<SemanticTone, string>> = {
  neutral: "border-border bg-muted/70 text-foreground-secondary",
  info: "border-info/25 bg-info-muted text-info",
  success: "border-success/25 bg-success-muted text-success",
  warning: "border-warning/30 bg-warning-muted text-warning",
  error: "border-destructive/30 bg-destructive-muted text-destructive",
};

const TONE_ICONS = {
  neutral: CircleDot,
  info: Info,
  success: CheckCircle2,
  warning: AlertTriangle,
  error: XCircle,
} as const;

interface StatusIndicatorProps {
  readonly tone?: SemanticTone;
  readonly label: string;
  readonly className?: string;
  readonly compact?: boolean;
}

export function StatusIndicator({
  tone = "neutral",
  label,
  className,
  compact = false,
}: StatusIndicatorProps) {
  const Icon = TONE_ICONS[tone];

  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-md border font-mono font-medium whitespace-nowrap",
        compact ? "px-2 py-0.5 text-[11px]" : "px-2.5 py-1 text-xs",
        TONE_STYLES[tone],
        className,
      )}
    >
      <Icon className="size-3.5 shrink-0" aria-hidden="true" />
      <span>{label}</span>
    </span>
  );
}
