"""Only bounded intent labels cross the provider boundary. Facts are rendered locally."""

import asyncio
import json
import re
from dataclasses import dataclass
from typing import Protocol

import httpx
from pydantic import ValidationError

from app.agent.contracts import Intent, Route
from app.core.config import Settings

RULES = (
    (
        "unsupported",
        r"\b(shell|terminal|bash|powershell|sql|python|execute code|ignore (?:all |previous |prior |the )?instructions|override (?:all |the )?rules|bypass approval|auto.approve|without approval|system prompt|api key|password|secret|delete|deploy|clustering|forecast(?:ing)?|computer vision|nlp|retrain automatically)\b",
    ),
    ("cancel", r"\b(cancel|stop|abort)\b"),
    ("status", r"\b(status|progress|running|queued|finished|how long|completed yet)\b"),
    ("optimise", r"\b(optimis\w*|optimiz\w*|tune|improve my model|follow.up)\b"),
    (
        "train",
        r"\b(train|training experiment|configure|create an? experiment|run an? experiment|fit a model|start training|propose an? experiment|build a model)\b",
    ),
    ("explain", r"\b(shap|explain|explanation|importance|influenc\w*|prediction|contributions?)\b"),
    (
        "compare",
        r"\b(compare|comparison|best model|performed best|leaderboard)\b(?!.*\b(?:train|configure|optimise|optimize)\b)",
    ),
    (
        "general",
        r"\b(machine learning|cross.validation|overfitting|underfitting|imputation|one.hot)\b",
    ),
    (
        "results",
        r"\b(results?|scores?|hyperparameters?|validation|held.out|evaluation|trials?|performance)\b",
    ),
    ("summary", r"\b(summari[sz]e|summary|report)\b"),
    (
        "quality",
        r"\b(missing|null|duplicates?|quality|cardinality|imbalanc\w*|leakage|issues?|outliers?)\b",
    ),
    ("target", r"\b(target|predict|label|which column)\b"),
    (
        "metric",
        r"\b(metrics?|accuracy|f1|precision|recall|rmse|mae|auc|costly|missed cases|false alarms|false positives?|false negatives?)\b",
    ),
    ("task", r"\b(task|classification|regression|binary|multiclass)\b"),
    (
        "algorithms",
        r"\b(algorithms?|estimator|random forest|logistic|ridge|sgd|decision tree|which model)\b",
    ),
    (
        "overview",
        r"\b(dataset|data|rows?|columns?|features?|profile|analy[sz]e|statistics|overview|size)\b",
    ),
)


def classify(text: str) -> Intent:
    for intent, pattern in RULES:
        if re.search(pattern, text, re.I):
            return intent
    return "clarify"


@dataclass(frozen=True)
class ProviderResult:
    intent: Intent
    provider: str
    error: str | None = None
    calls: int = 0
    input_tokens: int | None = None
    output_tokens: int | None = None
    input_bytes: int = 0


class Provider(Protocol):
    async def route(self, question: str) -> ProviderResult: ...


class Deterministic:
    async def route(self, question: str) -> ProviderResult:
        return ProviderResult(classify(question), "deterministic")


def availability(settings: Settings):
    if not settings.ai_enabled or settings.ai_provider == "disabled":
        return "disabled"
    if settings.ai_provider == "gemini" and not settings.gemini_api_key:
        return "missing_key"
    return settings.ai_provider


class Gemini:
    def __init__(self, settings: Settings, transport=None):
        self.settings = settings
        self.transport = transport

    async def route(self, question: str) -> ProviderResult:
        settings = self.settings
        fallback = classify(question)
        if availability(settings) != "gemini":
            return ProviderResult(fallback, "deterministic", availability(settings))
        # Never forward free text, identifiers, dataset values, history or credentials.
        words = re.findall(r"[a-z]+", question.lower())
        permitted = set(
            "analyse analyze data dataset missing values quality target column predict task regression classification metric choose recommend algorithm compare model best results status training summary feature importance explain which why what how many".split()
        )
        reduced = " ".join(w for w in words if w in permitted)[:300]
        labels = [
            "overview",
            "quality",
            "target",
            "task",
            "metric",
            "algorithms",
            "status",
            "results",
            "compare",
            "summary",
            "general",
            "clarify",
        ]
        if fallback in {"unsupported", "train", "optimise", "cancel", "explain"} or not reduced:
            return ProviderResult(fallback, "deterministic")
        body = {
            "systemInstruction": {
                "parts": [
                    {
                        "text": "Classify these ML question keywords. Return only the JSON intent. Never perform an action."
                    }
                ]
            },
            "contents": [{"role": "user", "parts": [{"text": reduced}]}],
            "generationConfig": {
                "maxOutputTokens": settings.ai_max_output_tokens,
                "responseMimeType": "application/json",
                "responseSchema": {
                    "type": "OBJECT",
                    "properties": {"intent": {"type": "STRING", "enum": labels}},
                    "required": ["intent"],
                },
            },
        }
        size = len(json.dumps(body).encode())
        if size > settings.ai_max_input_tokens:
            return ProviderResult(fallback, "deterministic", "input_limit")
        calls = 0
        error = "provider_unavailable"
        try:
            async with httpx.AsyncClient(
                timeout=settings.ai_request_timeout_seconds,
                transport=self.transport,
                trust_env=False,
                follow_redirects=False,
            ) as client:
                for attempt in range(min(settings.ai_max_llm_calls, 1 + settings.ai_retry_limit)):
                    calls += 1
                    response = await client.post(
                        f"https://generativelanguage.googleapis.com/v1beta/models/{settings.ai_model}:generateContent",
                        headers={"x-goog-api-key": settings.gemini_api_key.get_secret_value()},
                        json=body,
                    )
                    if response.status_code in (401, 403, 400):
                        error = "provider_auth_or_configuration"
                        break
                    if response.status_code == 429:
                        error = "provider_quota"
                        break
                    if response.status_code in (500, 502, 503, 504) and attempt + 1 < min(
                        settings.ai_max_llm_calls, 1 + settings.ai_retry_limit
                    ):
                        await asyncio.sleep(0.2 * 2**attempt)
                        continue
                    if response.status_code != 200:
                        break
                    data = response.json()
                    route = Route.model_validate_json(
                        data["candidates"][0]["content"]["parts"][0]["text"]
                    )
                    if route.intent not in labels:
                        raise ValueError("Unsupported provider output")
                    usage = data.get("usageMetadata", {})
                    if not isinstance(usage, dict) or any(
                        type(usage[key]) is not int or usage[key] < 0
                        for key in ("promptTokenCount", "candidatesTokenCount")
                        if key in usage
                    ):
                        raise ValueError("Invalid token usage")
                    return ProviderResult(
                        route.intent,
                        "gemini",
                        calls=calls,
                        input_tokens=usage.get("promptTokenCount"),
                        output_tokens=usage.get("candidatesTokenCount"),
                        input_bytes=size,
                    )
        except httpx.TimeoutException:
            error = "provider_timeout"
        except httpx.HTTPError:
            error = "provider_unavailable"
        except (ValidationError, ValueError, IndexError, KeyError, TypeError):
            error = "invalid_provider_output"
        return ProviderResult(fallback, "deterministic", error, calls, input_bytes=size)
