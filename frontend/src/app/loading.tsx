export default function RootLoading() {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-label="Loading AutoML Studio"
      className="flex min-h-[60vh] w-full flex-col items-center justify-center gap-3 px-4"
    >
      <div
        aria-hidden="true"
        className="size-7 animate-spin rounded-full border-2 border-border border-t-primary"
      />
      <p className="font-mono text-xs text-muted-foreground">
        Loading workspace…
      </p>
    </div>
  );
}
