"use client";

import { useState } from "react";
import { Bot, CheckCircle2, MessageSquare, UserRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { StatusIndicator } from "@/components/shared/status-indicator";
import type { ApprovalRequest, Conversation, Project } from "./contracts";
import { canDecideApproval } from "./validation";
import { DemoHeader, DemoLink, Field, Notice, Panel } from "./ui";

// A small safe renderer for the controlled fixture Markdown dialect. React escapes
// all text; there is no HTML rendering or execution of assistant-supplied content.
function InlineMarkdown({ text }: { text: string }) {
  return (
    <>
      {text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g).map((part, index) =>
        part.startsWith("**") && part.endsWith("**") ? (
          <strong key={index}>{part.slice(2, -2)}</strong>
        ) : part.startsWith("`") && part.endsWith("`") ? (
          <code
            key={index}
            className="rounded bg-muted px-1 py-0.5 font-mono text-xs break-all"
          >
            {part.slice(1, -1)}
          </code>
        ) : (
          part
        ),
      )}
    </>
  );
}

function MarkdownMessage({ markdown }: { markdown: string }) {
  return (
    <div className="space-y-2 text-sm leading-relaxed">
      {markdown.split(/\n\n+/).map((block, index) =>
        block.startsWith("## ") ? (
          <h3 key={index} className="font-semibold">
            <InlineMarkdown text={block.slice(3)} />
          </h3>
        ) : block.split("\n").every((line) => line.startsWith("- ")) ? (
          <ul key={index} className="list-disc space-y-1 pl-5">
            {block.split("\n").map((line, i) => (
              <li key={i}>
                <InlineMarkdown text={line.slice(2)} />
              </li>
            ))}
          </ul>
        ) : (
          <p key={index}>
            <InlineMarkdown text={block} />
          </p>
        ),
      )}
    </div>
  );
}

export function ApprovalCard({
  approval,
  status,
  onDecision,
}: {
  approval: ApprovalRequest;
  status: ApprovalRequest["status"];
  onDecision: (status: "approved" | "rejected") => void;
}) {
  const [decision, setDecision] = useState<"approved" | "rejected" | null>(
    null,
  );
  return (
    <section
      aria-label="Sample approval request"
      className="mt-3 rounded-lg border border-info/30 bg-background p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold">
          Review {approval.action === "train" ? "training" : "deployment"}{" "}
          proposal
        </h3>
        <StatusIndicator
          compact
          tone={
            status === "pending"
              ? "warning"
              : status === "approved"
                ? "success"
                : "neutral"
          }
          label={
            status === "approved" || status === "rejected"
              ? `Demo ${status}`
              : status
          }
        />
      </div>
      <dl className="mt-3 grid grid-cols-[minmax(75px,1fr)_minmax(0,2fr)] gap-2 text-xs">
        <dt className="text-muted-foreground">Subject</dt>
        <dd className="break-words">{approval.subject}</dd>
        <dt className="text-muted-foreground">Configuration</dt>
        <dd>{approval.config}</dd>
        <dt className="text-muted-foreground">Resource budget</dt>
        <dd>{approval.budget}</dd>
        <dt className="text-muted-foreground">Expected impact</dt>
        <dd>{approval.impact}</dd>
        <dt className="text-muted-foreground">Expiry</dt>
        <dd>{approval.expiresAt}</dd>
      </dl>
      <div className="mt-4 flex flex-wrap gap-2">
        <Button
          size="sm"
          disabled={!canDecideApproval(status)}
          onClick={() => setDecision("approved")}
        >
          Approve sample
        </Button>
        <Button
          variant="outline"
          size="sm"
          disabled={!canDecideApproval(status)}
          onClick={() => setDecision("rejected")}
        >
          Reject sample
        </Button>
      </div>
      {!canDecideApproval(status) && (
        <p role="status" className="mt-2 text-xs text-muted-foreground">
          {status === "expired"
            ? "The sample approval has expired."
            : `Sample decision: ${status}. No operation was executed.`}
        </p>
      )}
      <Dialog
        open={decision !== null}
        onOpenChange={(open) => {
          if (!open) setDecision(null);
        }}
      >
        <DialogContent>
          <DialogTitle>
            {decision === "approved"
              ? "Approve sample proposal"
              : "Reject sample proposal"}
          </DialogTitle>
          <DialogDescription>
            This changes only the displayed demonstration decision. A real
            action requires a persisted, authenticated approval.
          </DialogDescription>
          <Button
            onClick={() => {
              if (decision && canDecideApproval(status)) onDecision(decision);
              setDecision(null);
            }}
          >
            Confirm demo decision
          </Button>
        </DialogContent>
      </Dialog>
    </section>
  );
}

export function AssistantWorkspace({
  project,
  conversations,
}: {
  project: Project;
  conversations: readonly Conversation[];
}) {
  const [active, setActive] = useState(conversations[0].id);
  const [decisions, setDecisions] = useState<
    Record<string, "approved" | "rejected">
  >({});
  const [draft, setDraft] = useState("");
  const conversation = conversations.find((item) => item.id === active)!;
  return (
    <div className="space-y-6">
      <DemoHeader
        project={project}
        title="AI Data Scientist"
        description="Review sample conversations, controlled tool events and human approval states."
        actions={
          <DemoLink projectId={project.id} section="experiments/new">
            Manual configuration
          </DemoLink>
        }
      />
      <Notice>
        Sample transcripts only. No LLM provider is connected and no assistant
        tools execute. The manual configuration workflow is available
        independently.
      </Notice>
      <div className="grid min-w-0 gap-4 lg:grid-cols-[minmax(200px,0.31fr)_minmax(0,1fr)]">
        <Panel title="Conversations">
          <div className="space-y-2">
            {conversations.map((entry) => (
              <button
                key={entry.id}
                type="button"
                onClick={() => setActive(entry.id)}
                aria-pressed={entry.id === active}
                className={`flex w-full items-center gap-2 rounded-md border p-3 text-left text-sm ${entry.id === active ? "border-primary bg-primary/10 text-primary" : "border-border hover:bg-muted"}`}
              >
                <MessageSquare className="size-4 shrink-0" aria-hidden="true" />
                {entry.title}
              </button>
            ))}
          </div>
        </Panel>
        <Panel
          title={conversation.title}
          description="Explicitly labelled demonstration history"
        >
          <div key={conversation.id} className="space-y-6">
            {conversation.messages.map((message) => (
              <article
                key={message.id}
                className={`min-w-0 rounded-lg border p-4 ${message.role === "user" ? "border-border bg-muted/40" : "border-border bg-card"}`}
              >
                <div className="mb-3 flex items-center justify-between gap-2">
                  <span className="flex items-center gap-2 font-medium text-sm">
                    {message.role === "assistant" ? (
                      <Bot className="size-5 text-primary" aria-hidden="true" />
                    ) : (
                      <UserRound
                        className="size-5 text-muted-foreground"
                        aria-hidden="true"
                      />
                    )}
                    {message.role === "assistant"
                      ? "Sample assistant"
                      : "Sample user"}
                  </span>
                  <span className="font-mono text-xs text-muted-foreground">
                    {message.time}
                  </span>
                </div>
                <MarkdownMessage markdown={message.markdown} />
                {message.tools && (
                  <ul
                    className="mt-3 space-y-2 rounded-md border border-border p-3"
                    aria-label="Sample tool status"
                  >
                    {message.tools.map((tool) => (
                      <li
                        key={tool.name}
                        className="flex flex-wrap items-start justify-between gap-2"
                      >
                        <div>
                          <p className="font-mono text-xs">{tool.name}</p>
                          <p className="text-xs text-muted-foreground">
                            {tool.detail}
                          </p>
                        </div>
                        <StatusIndicator
                          label={tool.state}
                          tone={
                            tool.state === "completed"
                              ? "success"
                              : tool.state === "failed"
                                ? "error"
                                : "neutral"
                          }
                          compact
                        />
                      </li>
                    ))}
                  </ul>
                )}
                {message.approval && (
                  <ApprovalCard
                    approval={message.approval}
                    status={
                      decisions[message.approval.id] ?? message.approval.status
                    }
                    onDecision={(status) =>
                      setDecisions((previous) => ({
                        ...previous,
                        [message.approval!.id]: status,
                      }))
                    }
                  />
                )}
              </article>
            ))}
          </div>
          <div className="space-y-2 border-t border-border pt-4">
            <Field id="assistant-draft" label="Message draft">
              <textarea
                id="assistant-draft"
                className="min-h-20 w-full rounded-md border border-input bg-background p-2 text-sm"
                value={draft}
                maxLength={1000}
                onChange={(event) => setDraft(event.target.value)}
                placeholder="Draft a question for later integration"
              />
            </Field>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="flex gap-1.5 text-xs text-muted-foreground">
                <CheckCircle2 className="size-4" aria-hidden="true" /> Local
                draft · sending unavailable
              </p>
              <Button disabled>Send message (Phase 6)</Button>
            </div>
          </div>
        </Panel>
      </div>
    </div>
  );
}
