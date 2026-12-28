# Open-source engineering references

Upstream sources were reviewed for architectural patterns and scope. AutoML Studio owns orchestration, resource admission, durable scheduling, experiment state, and serving. The competitors run in isolated benchmark environments.

| Project | Evidence and design lesson | Role and scope |
|---|---|---|
| FLAML | The orchestrator exposes time, memory and prediction constraints, with low-cost starting points in BlendSearch. Use measured costs to start cheaply and reserve time for final refit. [Task-oriented AutoML](https://microsoft.github.io/FLAML/docs/Use-Cases/Task-Oriented-AutoML/), [orchestrator](https://github.com/microsoft/FLAML/blob/main/flaml/automl/automl.py), [BlendSearch](https://github.com/microsoft/FLAML/blob/main/flaml/tune/searcher/blendsearch.py) | Primary reference and isolated benchmark. Defer specialised search and distributed execution |
| AutoGluon | Tabular predictor supports a time limit, CPU and soft memory controls, inference constraints, cost-aware leaderboards and trainer handling of candidate failures. Measure both warm and cold predictions. [Fit API](https://auto.gluon.ai/stable/api/autogluon.tabular.TabularPredictor.fit.html), [tabular guide](https://auto.gluon.ai/stable/tutorials/tabular/tabular-indepth.html), [trainer](https://github.com/autogluon/autogluon/blob/master/tabular/src/autogluon/tabular/trainer/abstract_trainer.py) | Primary reference and isolated benchmark. Defer stacking, distillation and concurrent fitting |
| PyCaret | Setup constructs a pipeline, comparison uses a shortlist and budget, and persistence saves fitted preprocessing with the model. Put the proposed configuration and observed failures in the experiment UI. [Setup](https://pycaret.gitbook.io/docs/get-started/functions/initialize), [comparison](https://pycaret.gitbook.io/docs/get-started/functions/train), [save and load](https://pycaret.gitbook.io/docs/get-started/functions/deploy), [classification API](https://pycaret.readthedocs.io/en/latest/api/classification.html) | Experiment UX reference. Defer a broad catalogue and notebook-global state |
| auto-sklearn | Pipeline search exposes per-run time and memory controls, dataset compression and bounded on-disk models. Its orchestrator has a fallback from run history. Capture candidate failures separately from experiment failure. [API](https://automl.github.io/auto-sklearn/master/api.html), [orchestrator](https://raw.githubusercontent.com/automl/auto-sklearn/master/autosklearn/automl.py) | Execution reference. Defer meta-learning, SMAC-based pipeline search and ensembling |
| H2O-3 | Enables run and model budgets, a separate leaderboard frame, explainability and MOJO export. Use independent scoring, resource columns and versioned serving artifacts. [AutoML docs](https://docs.h2o.ai/h2o/latest-stable/h2o-docs/automl.html), [Java orchestration](https://github.com/h2oai/h2o-3/blob/master/h2o-automl/src/main/java/ai/h2o/automl/AutoML.java) | Operations and serving reference. Defer JVM, distributed frames and stacks |
| MLJAR Supervised | Modes expose different budget, preprocessing, validation and explainability choices. The API documents persisted runs and per-model time taking precedence over total time. The source distinguishes admission, validation and budget errors. [Python API](https://supervised.mljar.com/api/), [modes](https://supervised.mljar.com/features/modes/), [orchestrator](https://github.com/mljar/mljar-supervised/blob/master/supervised/base_automl.py) | Reporting reference. Defer broad feature discovery, hill climbing and stacks |

Resolve source branches to the version and commit used in any later benchmark. Review the [license register](THIRD_PARTY_LICENSES.md) before redistribution. Benchmark results and package pins are pending.

## Phase 5 selected references

- [Optuna documentation](https://optuna.readthedocs.io/en/stable/) describes seeded samplers, study objectives and intermediate pruning. Optuna is used only within supervised optimised worker stages.
- [SHAP LinearExplainer](https://shap.readthedocs.io/en/stable/generated/shap.LinearExplainer.html) and [TreeExplainer](https://shap.readthedocs.io/en/stable/generated/shap.TreeExplainer.html) document the supported explanation approaches and output interpretation.
- [FLAML AutoML reference](https://microsoft.github.io/FLAML/docs/reference/automl/automl/) describes bounded native search. FLAML is isolated in a separate comparator image with no production runtime dependency.

## Phase 6 references

- [LangGraph interrupts](https://docs.langchain.com/oss/python/langgraph/interrupts) documents the interrupt and resume protocol.
- [Gemini structured output](https://ai.google.dev/gemini-api/docs/structured-output) describes the intent schema. [Model](https://ai.google.dev/gemini-api/docs/models/gemini-3.1-flash-lite) and [pricing](https://ai.google.dev/gemini-api/docs/pricing) describe availability and changing quotas.
