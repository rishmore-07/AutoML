import type { WorkflowStepItem } from "@/config/site";

interface WorkflowStepProps {
  readonly item: WorkflowStepItem;
}

export function WorkflowStep({ item }: WorkflowStepProps) {
  return (
    <li className="relative flex flex-col justify-between rounded-lg border border-border bg-card p-5">
      <div>
        <div className="mb-3 flex items-center justify-between gap-2">
          <span className="inline-flex items-center rounded border border-primary/25 bg-primary/10 px-2 py-0.5 font-mono text-xs font-semibold text-primary">
            Step {item.step}
          </span>
          <span className="font-mono text-[11px] text-muted-foreground">
            {item.phase}
          </span>
        </div>
        <h3 className="text-sm font-semibold tracking-tight text-foreground sm:text-base">
          {item.title}
        </h3>
        <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
          {item.description}
        </p>
      </div>
    </li>
  );
}
