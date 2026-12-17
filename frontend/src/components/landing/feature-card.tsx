import {
  Activity,
  BarChart3,
  Bot,
  Cpu,
  Database,
  Sparkles,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import type { FeatureItem } from "@/config/site";

const FEATURE_ICONS = {
  database: Database,
  cpu: Cpu,
  "bar-chart": BarChart3,
  sparkles: Sparkles,
  bot: Bot,
  activity: Activity,
} as const;

interface FeatureCardProps {
  readonly feature: FeatureItem;
}

export function FeatureCard({ feature }: FeatureCardProps) {
  const Icon = FEATURE_ICONS[feature.iconName];
  const isImplemented = feature.status === "implemented";

  return (
    <Card className="h-full border-border/90 bg-card transition-colors hover:border-foreground/20">
      <CardHeader className="space-y-3 pb-3">
        <div className="flex items-center justify-between gap-2">
          <div
            aria-hidden="true"
            className="flex size-9 items-center justify-center rounded-md border border-border bg-muted text-foreground"
          >
            <Icon className="size-4" />
          </div>
          <Badge
            variant={isImplemented ? "default" : "secondary"}
            className="font-mono text-[11px] font-medium"
          >
            {feature.phaseLabel}
          </Badge>
        </div>
        <CardTitle className="text-base font-semibold tracking-tight">
          {feature.title}
        </CardTitle>
      </CardHeader>
      <CardContent>
        <p className="text-sm leading-relaxed text-muted-foreground">
          {feature.description}
        </p>
      </CardContent>
    </Card>
  );
}
