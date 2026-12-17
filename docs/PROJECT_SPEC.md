# AutoML Studio — Project Handoff

**Purpose:** Transfer the project context to another ChatGPT account and continue planning and implementation without restarting.

**Project status:** Planning and architecture defined. No implementation progress has been confirmed yet. Treat all phases below as a roadmap, not completed work.

---

## 1. Project overview

**Working name:** AutoML Studio

**One-line pitch:** An AI-powered ML engineering workspace that takes users from raw tabular datasets to explainable, deployable, and monitored machine-learning models.

**Target users:** Developers, students, and small teams who want to build and deploy tabular ML models without manually managing the full ML lifecycle.

**Initial scope:**
- Tabular classification and regression only.
- CSV upload and dataset profiling.
- Automated preprocessing and model training.
- Model comparison and experiment tracking.
- A GenAI assistant that configures and launches workflows with user approval.
- Model explanations.
- Live prediction APIs.
- Basic model and API monitoring.
- Docker-based deployment on managed cloud services; Kubernetes is deferred.

**Important positioning:** Do not try to recreate Google Vertex AI, DataRobot, H2O Driverless AI, or Amazon SageMaker. Build a focused, transparent, developer-friendly product with a strong end-to-end workflow, cost-aware model selection, data-quality/leakage checks, grounded AI orchestration, and simple deployment.

---

## 2. Product user journey

A typical user should be able to:

1. Register and create a project.
2. Upload a CSV dataset.
3. View a dataset profile: dimensions, column types, missing values, duplicates, statistics, and possible data-quality issues.
4. Select a target column and confirm classification or regression.
5. Configure a training objective, such as prioritising recall or minimising RMSE.
6. Start an AutoML experiment.
7. See background-job progress.
8. Compare candidate models using appropriate metrics, training time, and model size.
9. Inspect global feature importance and individual explanations.
10. Ask the AI Data Scientist to explain results or configure another experiment.
11. Select and deploy a model.
12. Receive an authenticated prediction API endpoint and test it in a playground.
13. Monitor input drift, prediction distributions, API latency, and errors.
14. Review model versions and consider retraining when justified by evidence.

---

## 3. Architecture

### Frontend
- Next.js / React
- Tailwind CSS
- Recharts for dashboard visualisations
- Lucide icons

Responsibilities:
- Landing page, authentication screens, dashboard
- Dataset upload and profile
- Experiment configuration and leaderboard
- AI assistant chat
- Model registry/deployment pages
- Prediction playground
- Monitoring dashboard

### Backend
- Python + FastAPI
- REST APIs
- Authentication and authorisation
- Project, dataset, experiment, job, model, and deployment management
- Validation and orchestration of user requests

### ML engine
- Pandas and NumPy
- Scikit-learn Pipelines and ColumnTransformer
- XGBoost (optional in first MVP if installation/resources are difficult)
- Optuna for hyperparameter optimisation
- SHAP for explainability

Responsibilities:
- Dataset profiling
- Train/validation/test splitting
- Preprocessing
- Candidate model training
- Cross-validation and evaluation
- Hyperparameter search
- Saving the complete fitted preprocessing + model pipeline

### Background execution
- Redis + Celery
- Training must run in background workers, not inside a long-running browser request.
- API creates a job ID and returns quickly.
- Frontend polls job status initially; SSE/WebSockets can be added later.

### Experiment tracking and registry
- MLflow for parameters, metrics, artefacts, runs, and model versions.
- DVC can be considered later for dataset/pipeline versioning; it is not essential for the first MVP.

### GenAI agent
- LangGraph + an LLM API
- The LLM interprets user intent and calls controlled backend tools.
- The ML engine, not the LLM, performs calculations and training.
- All metrics and status explanations must be retrieved from actual database/MLflow records.
- Ask for user confirmation before expensive training or deployment.
- Never give the agent unrestricted shell, database, or cloud credentials.

### Storage and database
- PostgreSQL: users, projects, dataset metadata, jobs, experiments, model metadata, deployments, prediction metadata, conversations, audit logs.
- S3-compatible object storage: uploaded CSVs, processed files, model artefacts, reports, plots.
- Redis: job queue and transient coordination.
- Do not store large CSVs or model binaries directly in ordinary PostgreSQL rows.

### Monitoring
- Evidently for data/model drift reports.
- Prometheus for service metrics.
- Grafana for dashboards.
- Monitor API latency, errors, CPU/memory, feature drift, prediction drift, and model quality when ground-truth labels become available.
- Data drift alone does not prove accuracy has fallen.

### DevOps and hosting
- Docker and Docker Compose for local reproducibility.
- GitHub Actions for tests, linting, builds, smoke tests, and deployment.
- Frontend: Vercel is a possible option.
- Backend and worker: Render, Railway, or another managed application host.
- Managed PostgreSQL and Redis.
- S3-compatible object storage.
- Kubernetes is deferred until there is a genuine scaling need.

---

## 4. Suggested architecture flow

```text
Browser / Next.js
       |
       v
FastAPI backend ---- PostgreSQL (metadata)
       |             Object storage (datasets/models)
       |
       +---- Redis queue ---- Celery worker
       |                           |
       |                           v
       |                       ML engine
       |                           |
       |                       MLflow
       |
       +---- LangGraph agent ---- controlled tools
       |
       +---- Inference service ---- deployed model pipeline
                                      |
                                      v
                                  Predictions
                                      |
                                      v
                               Monitoring system
```

---

## 5. Core API design

Initial endpoints to consider:

### Authentication and projects
- `POST /auth/register`
- `POST /auth/login`
- `GET /projects`
- `POST /projects`
- `GET /projects/{project_id}`

### Datasets
- `POST /datasets/upload`
- `GET /datasets/{dataset_id}`
- `GET /datasets/{dataset_id}/profile`
- `GET /datasets/{dataset_id}/columns`

### Training and experiments
- `POST /training/start`
- `GET /training/{job_id}/status`
- `GET /experiments/{experiment_id}`
- `GET /experiments/{experiment_id}/models`
- `GET /experiments/{experiment_id}/explanations`

### Models and deployment
- `GET /models`
- `GET /models/{model_id}`
- `POST /models/{model_id}/deploy`
- `GET /deployments/{deployment_id}`
- `POST /deployments/{deployment_id}/predict`

### Monitoring
- `GET /deployments/{deployment_id}/monitoring`
- `GET /deployments/{deployment_id}/drift`

These are proposed API contracts. Define request/response schemas, validation, permissions, error codes, and versioning before treating them as final.

---

## 6. ML workflow details and correctness requirements

### Dataset intake
- Initially support CSV.
- Validate file size, extension/content, encoding, and malformed rows.
- Use safe generated storage names; do not trust user-supplied paths.
- Profile column types, missingness, duplicates, distributions, and target candidates.
- User must confirm the target and task type.

### Data splitting and leakage prevention
- Split data before fitting preprocessing transformations.
- Use a Scikit-learn Pipeline and ColumnTransformer so training and inference use identical transformations.
- Use stratified splits where appropriate for classification.
- Use chronological splits for time-series data if that is added in a future version.
- Keep the test set untouched until final evaluation.
- Flag possible leakage, but avoid claiming that a simple correlation check can detect every form of leakage.

### Preprocessing
- Numerical missing values: median imputation as a baseline.
- Categorical missing values: most-frequent or constant imputation.
- Categorical features: one-hot encoding as a baseline.
- Scaling where appropriate (for example, linear models/SVM).
- Handle class imbalance thoughtfully; any resampling must happen within training folds, not before splitting.

### Candidate models
Classification:
- Logistic Regression
- Decision Tree
- Random Forest
- XGBoost (optional)
- Support Vector Machine (optional; may be slower on larger data)

Regression:
- Linear Regression
- Decision Tree Regressor
- Random Forest Regressor
- Gradient Boosting / XGBoost Regressor

Start with three or four models per task and add more only after the pipeline is reliable.

### Metrics
Classification:
- Accuracy only when appropriate
- Precision, recall, F1
- ROC-AUC where appropriate
- PR-AUC for imbalanced datasets

Regression:
- MAE
- RMSE
- R-squared
- MAPE only when the target values make it mathematically meaningful

Do not optimise accuracy blindly. Let users select a primary metric and show trade-offs.

### Model selection
Compare validation/cross-validation results, then evaluate the selected candidate on an untouched test set. Consider latency, model size, training time, interpretability, and compute budget as well as predictive performance.

### Model artefacts
Save the complete fitted preprocessing + estimator pipeline, not only the estimator. Inference must apply exactly the same transformations used during training.

---

## 7. GenAI agent design

Possible controlled tools:
- `get_dataset_profile`
- `get_available_columns`
- `configure_experiment`
- `start_training`
- `get_training_status`
- `get_experiment_results`
- `compare_models`
- `get_feature_importance`
- `generate_report`
- `request_deployment`

Example request:
> “Predict customer churn. Prioritise recall and keep training under five minutes.”

Expected agent flow:
1. Understand intent.
2. Fetch dataset profile and available columns.
3. Ask user to confirm target/task if unclear.
4. Propose a workflow and compute budget.
5. Request approval.
6. Start the background job through a backend tool.
7. Retrieve actual job status and metrics.
8. Explain results using retrieved values.
9. Request explicit approval before deployment.

The agent must not invent metrics, claim a job succeeded without checking, or execute unapproved high-impact actions.

---

## 8. Competitor and related-project research

Products/frameworks to study:
- H2O Driverless AI: automated feature engineering, model building, explainability, deployment.
- DataRobot: enterprise AutoML, governance, model lifecycle.
- Google Vertex AI: managed ML workflows and deployment.
- Amazon SageMaker / Autopilot: managed model development and endpoints.
- Microsoft FLAML: resource-efficient AutoML and tuning.
- AutoGluon: automated model training and ensembling.
- PyCaret: simplified low-code ML workflows.
- MLflow: experiment tracking and model lifecycle.

Use these as references and potential underlying components, not targets to copy wholesale.

### Proposed differentiation
1. **AI Data Scientist:** a grounded agent that can configure and launch workflows with approval, not just chat.
2. **Cost-aware model selection:** compare model quality, training time, latency, memory, and model size.
3. **Dataset intelligence:** data-quality checks and understandable leakage warnings before training.
4. **Explainability:** global and individual SHAP explanations.
5. **Developer-first deployment:** easy-to-test authenticated prediction API, sample Python/JavaScript clients, and model versions.
6. **Monitoring:** understandable drift and service monitoring with clear caveats.

### Fair benchmarking
Compare against FLAML, AutoGluon, and/or PyCaret on the same public datasets, splits, metrics, and compute budgets. Measure:
- Predictive quality
- Training time
- Peak RAM/CPU
- Model size
- Deployment steps/time
- Usability/manual steps

Do not claim superiority without reproducible measurements.

---

## 9. Phase-by-phase development plan

The earlier planning estimate was 12 weeks for a focused build, with 14–16 weeks more realistic if learning the stack concurrently. This is ambitious and should be adjusted based on actual progress.

### Phase 0 — Foundation and environment (Week 1)
**Objective:** Establish the repo, development environment, frontend, backend, and database connection.

Tasks:
- Install Python, Node.js, Git, PostgreSQL, Docker.
- Create GitHub repository.
- Scaffold Next.js frontend.
- Scaffold FastAPI backend.
- Add a health-check endpoint.
- Call the backend from the frontend.
- Connect PostgreSQL.
- Add `.env.example` and keep secrets out of Git.

**Exit criteria:** Frontend displays data returned by FastAPI; backend can read/write a test database record.

### Phase 1 — Frontend shell (Week 2)
**Objective:** Build the navigation and core screens, initially with mock data.

Tasks:
- Landing page and dashboard.
- Sidebar/navbar.
- Dataset upload screen.
- Dataset profile screen.
- Experiment configuration and leaderboard screen.
- AI assistant screen shell.
- Model deployment and monitoring screen shells.
- Responsive layout.

**Exit criteria:** User can navigate the app without broken routes. Clearly label mock data as demo data.

### Phase 2 — Dataset ingestion and profiling (Week 3)
**Objective:** Upload and inspect CSV files.

Tasks:
- `POST /datasets/upload`.
- Validate size/type/content and handle malformed CSVs.
- Store file safely.
- Save dataset metadata in PostgreSQL.
- Generate row/column counts, types, missingness, duplicates, and descriptive statistics.
- Show profile in frontend.
- Let user select target column and confirm task.

**Exit criteria:** Upload several different sample datasets and display accurate profiles.

### Phase 3 — Core AutoML engine (Weeks 4–5)
**Objective:** Train and compare classification/regression models.

Tasks:
- Implement splitting.
- Implement preprocessing with Pipeline and ColumnTransformer.
- Implement classification candidates.
- Implement regression candidates.
- Evaluate with appropriate metrics.
- Return structured leaderboard.
- Save fitted preprocessing + model pipeline.
- Add tests for missing values, categorical features, class imbalance, and basic regression/classification.

**Exit criteria:** Both task types work end-to-end on representative datasets without manual model-specific code.

### Phase 4 — Background jobs and MLflow (Week 6)
**Objective:** Run training asynchronously and persist experiments.

Tasks:
- Configure Redis.
- Configure Celery worker.
- Create job records and statuses.
- Return job ID immediately from training endpoint.
- Track progress and failures.
- Integrate MLflow runs, metrics, parameters, and artefacts.
- Show job status and experiment history in frontend.

**Exit criteria:** Start a job, refresh the browser, and still retrieve its status and results.

### Phase 5 — Optuna and SHAP (Week 7)
**Objective:** Add bounded tuning and model explanations.

Tasks:
- Define metric-driven Optuna objective.
- Add trial/time budgets.
- Compare baseline and tuned model.
- Add global feature importance.
- Add SHAP summary and individual prediction explanation.
- Show explanations in frontend.

**Exit criteria:** User can inspect baseline/tuned results and explain at least one prediction.

### Phase 6 — GenAI Data Scientist (Week 8)
**Objective:** Let users configure workflows using natural language.

Tasks:
- Connect LLM API securely from backend.
- Create LangGraph flow.
- Implement controlled tools.
- Fetch real dataset and experiment data through tools.
- Ask clarifying questions where needed.
- Require approval before training/deployment.
- Ground explanations in real results.

**Exit criteria:** User can request a supported workflow in natural language, approve it, and trigger a real training job.

### Phase 7 — Model deployment and prediction API (Week 9)
**Objective:** Serve trained models to external callers.

Tasks:
- Register model artefacts and versions.
- Load complete fitted pipeline in inference service.
- Create deployment record and endpoint.
- Validate input schema.
- Add authentication/API key.
- Add prediction playground.
- Provide sample API request and client snippets.

**Exit criteria:** Call deployed model endpoint from Postman or a separate Python script and receive a valid prediction.

### Phase 8 — Monitoring (Week 10)
**Objective:** Monitor model inputs and service health.

Tasks:
- Log prediction metadata with privacy-aware retention.
- Integrate Evidently for drift.
- Add Prometheus metrics.
- Build Grafana or in-app dashboard.
- Simulate changed input distributions.
- Distinguish drift from measured model-performance decline.
- Add retraining recommendation, not automatic unreviewed promotion.

**Exit criteria:** A controlled drift simulation creates a visible monitoring alert/report.

### Phase 9 — Security and multi-user hardening (Week 11)
**Objective:** Isolate user data and protect endpoints.

Tasks:
- Registration/login and secure password hashing.
- Authentication and authorisation.
- Project/dataset/model ownership checks.
- Secure file handling and storage permissions.
- API keys and rate limits.
- Audit logs.
- Test cross-user access denial.

**Exit criteria:** One user cannot access another user's datasets, jobs, models, or deployments by guessing/changing IDs.

### Phase 10 — Docker, CI/CD, and cloud deployment (Week 12)
**Objective:** Deploy a reproducible public application.

Tasks:
- Dockerfiles for frontend, backend, and worker.
- Docker Compose for local development.
- Automated backend/frontend tests.
- GitHub Actions for checks and image builds.
- Deploy frontend, backend, worker, database, Redis, and object storage.
- Configure environment variables and secrets.
- Add smoke tests and health checks.
- Document deployment and limitations.

**Exit criteria:** A new user on another machine can register, upload a dataset, train a model, and call a deployed prediction endpoint using the public application.

---

## 10. Suggested repository structure

```text
automl-studio/
├── frontend/
│   ├── app/
│   │   ├── dashboard/
│   │   ├── datasets/
│   │   ├── experiments/
│   │   ├── models/
│   │   └── assistant/
│   ├── components/
│   └── package.json
├── backend/
│   ├── app/
│   │   ├── main.py
│   │   ├── api/
│   │   │   ├── auth.py
│   │   │   ├── datasets.py
│   │   │   ├── training.py
│   │   │   ├── experiments.py
│   │   │   ├── models.py
│   │   │   └── deployment.py
│   │   ├── ml_engine/
│   │   │   ├── profiling.py
│   │   │   ├── preprocessing.py
│   │   │   ├── training.py
│   │   │   ├── evaluation.py
│   │   │   └── optimization.py
│   │   ├── agents/
│   │   │   ├── graph.py
│   │   │   ├── tools.py
│   │   │   └── prompts.py
│   │   ├── monitoring/
│   │   ├── services/
│   │   ├── workers/
│   │   └── database/
│   └── requirements.txt
├── tests/
├── docker/
├── .github/workflows/
├── docker-compose.yml
├── README.md
└── .env.example
```

---

## 11. Scope control: what NOT to build initially

Defer these until the tabular MVP works:
- Kubernetes
- Distributed GPU training
- Deep-learning model support
- Image and NLP AutoML
- Multiple cloud-provider integrations
- Per-model dedicated servers
- Fully autonomous agents with unrestricted permissions
- Automatic production retraining and promotion
- Enterprise billing and complex tenancy features

Start with small, bounded CPU jobs and explicit limits on file size, training duration, concurrent jobs, and resource use. Free hosting tiers may sleep or impose CPU/RAM/runtime limits; don't promise unlimited training.

---

## 12. Final demonstration script

The project demo should show one complete journey:

1. Open public website and register.
2. Create a project.
3. Upload a public or synthetic customer-churn CSV.
4. Inspect the dataset profile.
5. Ask the AI Data Scientist to predict churn and prioritise recall.
6. Confirm target and training configuration.
7. Start training and show background job progress.
8. Compare model leaderboard.
9. Inspect SHAP explanation for one prediction.
10. Deploy the selected model.
11. Call the prediction API through the playground or Postman.
12. Show monitoring dashboard and a controlled drift simulation.

This is the strongest proof that the platform works end-to-end.

---

## 13. How the next ChatGPT conversation should help

Paste or upload this handoff and use the following instruction:

> You are helping me build AutoML Studio, an end-to-end AI-powered AutoML and MLOps platform. Read the project handoff carefully and treat it as the source of truth for the intended product and architecture. I am still learning many of these technologies, so explain concepts in beginner-friendly language, but guide me toward sound engineering practices. Do not dump the entire codebase at once. Work phase by phase, starting with Phase 0 and Phase 1. For each task, explain what we are building, why it is needed, the exact files to create, the commands to run, complete runnable code, how to test it, common errors, and clear exit criteria. Keep track of completed work and do not assume a task is complete until I confirm it works. Prefer a small working end-to-end increment over adding many unfinished technologies. Do not add Kubernetes, image/NLP AutoML, or other deferred scope until the tabular MVP is stable.

**Immediate next action:** Begin Phase 0 by checking the developer environment and creating the repository and minimal frontend/backend connection. Do not start by implementing every planned service at once.
