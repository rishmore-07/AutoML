# UI and workflow

Use an accessible project selector and consistent routes. The project context scopes every dataset, experiment, assistant conversation, model and deployment screen. The UI consumes the [API contract](API_SPECIFICATION.md).

| Route | Screen |
|---|---|
| `/` | Landing page, scope and public demo status |
| `/login`, `/register` | Identity-provider flow and callback result |
| `/dashboard` | Project list and recent experiments |
| `/projects/[projectId]/datasets` and `…/datasets/[datasetId]` | CSV upload, validation, profiles and warnings |
| `/projects/[projectId]/experiments` and `…/experiments/[experimentId]` | Config, admission and job status, comparison and explanations |
| `/projects/[projectId]/assistant` | Conversations, proposals and explicit approvals |
| `/projects/[projectId]/models` and `…/models/[modelId]` | Registry, versions and deployment approval |
| `/projects/[projectId]/deployments` and `…/deployments/[deploymentId]` | Prediction playground, keys, service health and drift |
| `/settings` | Account quotas and cleanup |

Distinguish queued, running, cancellation requested and terminal states. Show training rows used, validation versus final evaluation, metric averaging, budget use, and quota errors. Show only approved public resource profiles. Provide loading, empty, error, unauthorised and success states. Use keyboard navigation, text labels alongside colour, real chart values, and clear mock-data labels in the shell.

## Phase 0.5 implementation notes

- **Foundation:** Next.js App Router (`src/`), Tailwind CSS v4, `shadcn/ui` (`radix-nova` style with `button`, `badge`, `card`, `separator`), `lucide-react`, and `next-themes` (`class` strategy with system default and hydration-safe `useSyncExternalStore` toggle).
- **Design tokens (`frontend/src/app/globals.css`):** Neutral light/dark surfaces with a cobalt primary accent and dedicated `--success`, `--warning`, `--destructive`, `--border`, `--ring`, and `--sidebar*` tokens, Geist Sans/Mono fonts (`display: "swap"`), visible `:focus-visible` outlines, and `prefers-reduced-motion` handling.
- **Implemented routes:** `/` (landing page) and `/dashboard` (minimal workspace shell with active `Overview`, disabled/planned future sections, runtime status cards, and empty project state). Root `loading.tsx`, `error.tsx`, and `not-found.tsx` boundaries are in place.
- **Conventions:** `AppLogo`, `ThemeToggle`, `Navbar`, `Footer`, `AppSidebar`, `AppHeader`, `PageHeader`, `EmptyState`, `FeatureCard`, and `WorkflowStep` live under `frontend/src/components/`. No fake data, auth, or backend responses are mocked.
