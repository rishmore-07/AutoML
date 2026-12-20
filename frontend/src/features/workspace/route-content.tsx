import { notFound } from "next/navigation";
import type { DemoWorkspaceData } from "./contracts";
import { DemoOverview } from "./overview";
import { DatasetDetail, DatasetDirectory } from "./datasets";
import {
  ExperimentDirectory,
  ExperimentForm,
  Leaderboard,
  TrainingDetail,
} from "./experiments";
import { Explainability, ModelDetail, ModelDirectory } from "./models";
import { AssistantWorkspace } from "./assistant";
import { DeploymentDetail, DeploymentDirectory } from "./deployments";
import { Monitoring } from "./monitoring";
import { DemoHeader, Notice, Panel } from "./ui";
import { ProjectForm } from "./projects";

export function DemoRouteContent({
  data,
  section,
}: {
  data: DemoWorkspaceData;
  section: readonly string[];
}) {
  const { project, datasets, experiment, models } = data;
  const [area, id, child] = section;
  if (!area) return <DemoOverview data={data} />;
  if (section.length > 3) notFound();
  switch (area) {
    case "datasets": {
      if (!id)
        return <DatasetDirectory project={project} datasets={datasets} />;
      const dataset = datasets.find((item) => item.id === id);
      if (!dataset || child) notFound();
      return <DatasetDetail project={project} dataset={dataset} />;
    }
    case "experiments": {
      if (!id)
        return (
          <ExperimentDirectory project={project} experiment={experiment} />
        );
      if (id === "new" && !child)
        return <ExperimentForm project={project} datasets={datasets} />;
      if (id !== experiment.id) notFound();
      if (!child)
        return <TrainingDetail project={project} experiment={experiment} />;
      if (child === "leaderboard")
        return <Leaderboard project={project} experiment={experiment} />;
      notFound();
    }
    case "jobs":
      if (id === experiment.job.id && !child)
        return <TrainingDetail project={project} experiment={experiment} />;
      notFound();
    case "models": {
      if (!id) return <ModelDirectory project={project} models={models} />;
      const model = models.find((item) => item.id === id);
      if (!model) notFound();
      if (!child) return <ModelDetail data={data} model={model} />;
      if (child === "explain")
        return <Explainability data={data} model={model} />;
      notFound();
    }
    case "assistant":
      if (!id)
        return (
          <AssistantWorkspace
            project={project}
            conversations={data.conversations}
          />
        );
      notFound();
    case "deployments": {
      if (!id) return <DeploymentDirectory data={data} />;
      const deployment = data.deployments.find((item) => item.id === id);
      if (!deployment || child) notFound();
      return <DeploymentDetail data={data} deployment={deployment} />;
    }
    case "monitoring":
      if (!id) return <Monitoring data={data} />;
      notFound();
    case "settings":
      if (!id)
        return (
          <div className="space-y-6">
            <DemoHeader
              project={project}
              title="Project settings"
              description="Sample project metadata and resource boundaries."
              actions={<ProjectForm demo initial={project} />}
            />
            <Panel title="Project metadata">
              <dl className="space-y-3 text-sm">
                <div>
                  <dt className="font-medium">Name</dt>
                  <dd>{project.name}</dd>
                </div>
                <div>
                  <dt className="font-medium">Description</dt>
                  <dd>{project.description}</dd>
                </div>
                <div>
                  <dt className="font-medium">Task</dt>
                  <dd>{project.task}</dd>
                </div>
                <div>
                  <dt className="font-medium">Project ID</dt>
                  <dd className="font-mono">{project.id}</dd>
                </div>
              </dl>
            </Panel>
            <Notice>
              Project settings are illustrative. Changes, archive, deletion,
              storage quotas and tenant access require authenticated backend
              APIs.
            </Notice>
          </div>
        );
      notFound();
    default:
      notFound();
  }
}
