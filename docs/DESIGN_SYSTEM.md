# AutoML Studio — Design System (Phase 1.1)

This document records the Phase 1.1 design system and application shell architecture. It complements [UI and workflow](UI_UX_DESIGN.md) without altering the original [project specification](PROJECT_SPEC.md).

## 1. Design Principles

- **Data-first clarity:** Neutral surfaces, crisp hairline borders (`1px`), restrained cobalt primary accent, and zero decorative gradients or glassmorphism inside the workspace.
- **Honest state communication:** Never show fake analytics, fake user profiles, fake notifications, or hardcoded project IDs. Unimplemented modules stay clearly labeled and disabled.
- **Colour + text/icon parity:** Every semantic state (`success`, `warning`, `error`, `info`, `neutral`) pairs colour with an icon and explicit text label.
- **Server-first architecture:** App Router pages and static layout pieces stay React Server Components; client boundaries isolate only interactive shell controls, theme switching, and live status polling.

## 2. Semantic Design Tokens (`frontend/src/app/globals.css`)

All colours use `oklch(...)` CSS custom properties mapped in `@theme inline` for both `:root` (light) and `.dark` (dark):

- **Surfaces & text:** `--background`, `--surface-subtle`, `--card`, `--popover`, `--secondary`, `--muted`, `--foreground`, `--foreground-secondary`, `--muted-foreground`.
- **Interactive & focus:** `--primary`, `--primary-foreground`, `--accent`, `--accent-foreground`, `--border`, `--border-strong`, `--input`, `--ring`.
- **Semantic statuses:** `--success` / `--success-muted`, `--warning` / `--warning-muted`, `--destructive` / `--destructive-muted`, `--info` / `--info-muted`.
- **Sidebar tokens:** `--sidebar`, `--sidebar-foreground`, `--sidebar-primary`, `--sidebar-accent`, `--sidebar-border`, `--sidebar-ring`.
- **Typography:** Geist Sans (`--font-sans`), Geist Mono (`--font-mono`), `.text-numeric` (`font-variant-numeric: tabular-nums`) for aligned numeric values.
- **Layout & elevation:** `--sidebar-width: 16rem` (`256px`), `--sidebar-width-collapsed: 4rem` (`64px`), `--header-height: 3.5rem` (`56px`), `--content-max-width: 75rem` (`1200px`), `--radius: 0.5rem`, and subtle `--elevation-xs/sm/md` shadows.

## 3. Reusable Component Conventions

- **Primitives (`frontend/src/components/ui/`):** `button`, `badge`, `card`, `separator`, `input`, `select`, `checkbox`, `tooltip`, `dialog`, `dropdown-menu`, `tabs`, `skeleton`, `alert`, and `table` (with built-in `overflow-x-auto` wrapper).
- **Shared workspace primitives (`frontend/src/components/shared/`):** `AppLogo`, `ThemeToggle`, `ThemeModeSelector`, `PageHeader`, `SectionHeader`, `StatusIndicator`, `Breadcrumbs`, and `EmptyState`.
- **Shell & connectivity (`frontend/src/components/layout/`, `components/system/`):** `WorkspaceShell`, `AppSidebar` (collapsible with Radix tooltips), `AppHeader` (breadcrumbs, project context chip, single-source `HeaderSystemStatusPill`, unavailable `Auth (Phase 2)` chip, `ThemeToggle`), and `SystemStatusProvider` (shares one `useSystemStatus()` poll across header, sidebar, and `/dashboard`).

## 4. Navigation, Route Structure, and Project Context

- **App Router groups (`frontend/src/app/`):**
  - `(marketing)/page.tsx` → `/` (separate public landing page)
  - `(workspace)/layout.tsx` → shared `WorkspaceShell` wrapping `/dashboard`, `/projects`, and `/settings` (plus future `/projects/[projectId]/...` routes)
- **Sidebar hierarchy (`frontend/src/lib/navigation.ts`):**
  1. **Workspace:** `Overview` (`/dashboard`, global, active), `Projects` (`/projects`, global, shell)
  2. **Machine Learning (project-scoped, planned):** `Datasets` (Phase 2), `Experiments` (Phases 3–4), `Model Registry` (Phase 7)
  3. **Intelligence (project-scoped, planned):** `AI Data Scientist` (Phase 6)
  4. **Operations (project-scoped, planned):** `Deployments` (Phase 7), `Monitoring` (Phase 8)
  5. **Administration:** `Settings` (`/settings`, global, shell)
  6. **Bottom section:** live `SidebarSystemSummary`, `Docs`, `GitHub`, and expand/collapse control.
- **Project-context states (`src/types/workspace.ts`):** `no-projects`, `none-selected`, `selected`, `forbidden` (`403`), and `not-found` (`404`). Project-scoped items remain disabled (`aria-disabled="true"`) without a selected, implemented project.

## 5. Responsive & Accessibility Behaviour

- Verified at `375px`, `768px`, `1024px`, `1440px`, and `1920px` with zero horizontal page overflow.
- Mobile (`< lg`) uses a Radix `Dialog`-backed navigation drawer (`Escape` closes, focus trapped, backdrop dimmed).
- Desktop (`>= lg`) supports sidebar collapse (`256px` ↔ `64px`) with `Tooltip` labels, `:focus-visible` outlines, skip-to-content link, and `@media (prefers-reduced-motion: reduce)`.

## 6. Phase 1 product workspace

The existing shell, colours, typography, focus styles and primitives are shared between the live and demo routes. `/demo` is isolated by route namespace, uses sample project identities in the navigation context, and carries a persistent visible demo notice. Live project routes stay unavailable pending authenticated persistence. The sidebar preference is a local UI setting, independent of project data.

Feature modules in `frontend/src/features/workspace/` supply panel, statistic, field and bounded scrollable table patterns. Recharts uses the semantic colour tokens, disabled animation, responsive sizing and lazy client loading. Each chart provides a labelled expandable table of its actual sample values. Dataset profile sections identify exact, approximate and sampled statistics. Status text and icons accompany colour; dialog-based forms preserve focus and distinguish validation review from real execution.

The demo covers project directory, dataset profile, experiment configuration, job status, leaderboard, explainability, assistant, registry, deployment, prediction playground, monitoring and project settings. Regression and classification use applicable metrics and plots. The [frontend guide](../frontend/README.md) records routes and the data boundary.
