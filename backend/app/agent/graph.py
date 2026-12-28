"""The graph can interrupt and resume, but only the application can execute a mutation."""

from dataclasses import asdict
from typing import TypedDict
from uuid import UUID

from langgraph.checkpoint.memory import InMemorySaver
from langgraph.graph import END, START, StateGraph
from langgraph.types import Command, interrupt

from app.agent.provider import Deterministic, Gemini, availability
from app.agent.tools import Observation, Tools


class State(TypedDict, total=False):
    routing: dict
    observation: dict


class Gate(TypedDict, total=False):
    action: str
    digest: str
    decision: bool


def confirm(state):
    return {"decision": interrupt({"action": state["action"], "digest": state["digest"]})}


def checkpoint(reference: UUID, action: str, digest: str, stored=None, approved=False):
    # Each invocation has a private saver. Only the pure gate and digest are durable.
    saver = InMemorySaver()
    graph = StateGraph(Gate)
    graph.add_node("confirm", confirm)
    graph.add_edge(START, "confirm")
    graph.add_edge("confirm", END)
    application = graph.compile(checkpointer=saver)
    config = {
        "configurable": {"thread_id": str(reference), "checkpoint_ns": ""},
        "recursion_limit": 5,
    }
    if stored is None:
        application.invoke({"action": action, "digest": digest}, config)
        record = saver.get_tuple(config)
        return {"checkpoint": record.checkpoint, "metadata": record.metadata}
    previous = stored["checkpoint"]
    saver.put(config, previous, stored["metadata"], previous["channel_versions"])
    state = application.invoke(Command(resume=approved), config)
    return state["decision"] is approved and state["digest"] == digest and state["action"] == action


async def run(tools: Tools, allow_provider: bool):
    settings = tools.request.app.state.settings
    mode = availability(settings)
    provider = Gemini(settings) if mode == "gemini" and allow_provider else Deterministic()

    async def route(state: State):
        result = await provider.route(tools.message.text)
        return {"routing": asdict(result)}

    async def retrieve(state: State):
        intent = state["routing"]["intent"]
        if intent in {
            "overview",
            "quality",
            "target",
            "task",
            "metric",
            "algorithms",
            "train",
            "optimise",
        }:
            observation = await tools.analyse(intent)
        elif intent in {"status", "cancel", "results", "compare", "explain", "summary"}:
            observation = await tools.results(intent)
        elif intent == "general":
            concepts = {
                "overfitting": "Overfitting occurs when a model learns patterns specific to the training sample. Compare development and training scores and consider simpler estimators.",
                "underfitting": "Underfitting occurs when the estimator cannot represent the relationship between inputs and target. Compare development scores across eligible estimators.",
                "imputation": "Imputation replaces missing values using a rule fitted to the training partition. The pipeline applies those fitted values to validation and test partitions.",
                "one-hot": "One-hot encoding maps categorical values to indicator columns. Grouping infrequent categories bounds the transformed width.",
            }
            question = tools.message.text.lower().replace("one hot", "one-hot")
            answer = next(
                (value for name, value in concepts.items() if name in question),
                "Cross-validation evaluates a model on different development folds. Fit preprocessing inside each fold and reserve the test set for final evaluation.",
            )
            observation = Observation(answer=answer)
        elif intent == "unsupported":
            observation = Observation(
                answer="This assistant supports project analysis, bounded training and private model explanations. Use the project pages for other operations."
            )
        else:
            observation = Observation(
                answer="Which dataset or experiment should I review? You can ask for data quality, a metric recommendation or a training proposal."
            )
        if mode == "disabled" and observation.proposal:
            observation = Observation(
                answer="Assistant actions are disabled. Use Experiments to configure training or request an explanation.",
                evidence=observation.evidence,
                context=observation.context,
            )
        return {"observation": observation.model_dump(mode="json")}

    graph = StateGraph(State)
    graph.add_node("route", route)
    graph.add_node("retrieve", retrieve)
    graph.add_edge(START, "route")
    graph.add_edge("route", "retrieve")
    graph.add_edge("retrieve", END)
    result = await graph.compile().ainvoke({}, {"recursion_limit": settings.ai_max_graph_steps})
    routing = result["routing"]
    if mode == "gemini" and not allow_provider:
        routing["error"] = "daily_provider_limit"
    return Observation.model_validate(result["observation"]), routing
