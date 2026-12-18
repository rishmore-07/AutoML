import assert from "node:assert/strict";
import { test } from "node:test";

import { parseApiBaseUrl, publicEnv, validateBuildApiBaseUrl } from "../src/config/env";
import { ApiError } from "../src/lib/api/errors";
import { checkSystemStatus, getHealth, getSystemInfo } from "../src/lib/api/system";

const health = { status: "healthy", service: "automl-studio-api" };
const responses: Record<string, unknown> = {
  "/": { name: "Test Studio", api_version: "v1", documentation_url: null },
  "/health": health,
  "/ready": { status: "ready", checks: { application: "ready", database: "ready" } },
  "/api/v1/system/info": {
    name: "Test Studio",
    version: "0.1.9",
    api_version: "v1",
    environment: "test",
    capabilities: ["health"],
  },
};

function backendError(status: number, code = "TEST_ERROR") {
  return Response.json({
    error: {
      code,
      message: "Backend error detail",
      request_id: "body-id",
      details: [{ source: "query", type: "int_parsing" }],
    },
  }, { status });
}

function pendingRequest(_input: RequestInfo | URL, options?: RequestInit): Promise<Response> {
  return new Promise((_, reject) => {
    const signal = options?.signal;
    assert.ok(signal);
    const watchdog = setTimeout(() => reject(new Error("No abort received")), 500);
    function abort() {
      clearTimeout(watchdog);
      reject(signal?.reason);
    }
    if (signal.aborted) {
      abort();
    } else {
      signal.addEventListener("abort", abort, { once: true });
    }
  });
}

test("validates public API origins and defaults to IPv4", () => {
  assert.equal(parseApiBaseUrl(undefined), "http://127.0.0.1:8000");
  assert.equal(parseApiBaseUrl(" https://api.example.test/ "), "https://api.example.test");
  for (const input of [
    "ftp://api.example.test",
    "https://user:secret@api.example.test",
    "https://api.example.test/api",
    "https://api.example.test/api/..",
    "https://api.example.test/?token=secret",
    "http:127.0.0.1:8000",
    "not-a-url",
  ]) {
    assert.throws(() => parseApiBaseUrl(input), /HTTP\(S\) origin/);
  }
});

test("requires an explicit non-local HTTPS API origin for deployment builds", () => {
  assert.equal(validateBuildApiBaseUrl("https://api.example.test/", undefined), "https://api.example.test");
  assert.equal(validateBuildApiBaseUrl(undefined, "local"), "http://127.0.0.1:8000");
  assert.throws(() => validateBuildApiBaseUrl(undefined, "production"), /Set NEXT_PUBLIC_API_BASE_URL/);
  assert.throws(() => validateBuildApiBaseUrl(undefined, "preview"), /STUDIO_BUILD_TARGET/);
  for (const origin of [
    "http://api.example.test", "https://app.localhost.", "https://127.1", "https://[::1]",
    "https://[::ffff:127.0.0.1]", "https://0.0.0.0",
  ]) {
    assert.throws(() => validateBuildApiBaseUrl(origin, "production"), /non-local HTTPS/);
  }
});

test("fetches the configured API and returns its status and response request ID", async (t) => {
  const fetch = t.mock.method(globalThis, "fetch", (input: URL, init: RequestInit) => {
    assert.equal(String(input), publicEnv.apiBaseUrl + "/health");
    assert.equal(init.cache, "no-store");
    assert.equal(init.credentials, "omit");
    return Promise.resolve(Response.json(health, { headers: { "X-Request-ID": "header-id" } }));
  });
  assert.deepEqual(await getHealth(), { data: health, status: 200, requestId: "header-id" });
  assert.equal(fetch.mock.callCount(), 1);
});

test("preserves a structured backend error and the body request ID", async (t) => {
  t.mock.method(globalThis, "fetch", async () => backendError(422));
  await assert.rejects(getHealth(), (error: ApiError) => {
    assert.equal(error.kind, "http");
    assert.equal(error.status, 422);
    assert.equal(error.requestId, "body-id");
    assert.deepEqual(error.backend?.details, [{ source: "query", type: "int_parsing" }]);
    assert.equal(error.backend?.code, "TEST_ERROR");
    assert.equal(error.message, "The API returned HTTP 422.");
    return true;
  });
});

test("keeps an HTTP error even when the proxy sends HTML", async (t) => {
  t.mock.method(globalThis, "fetch", async () => new Response("<html>private body</html>", {
    status: 502,
    headers: { "X-Request-ID": "gateway-id" },
  }));
  await assert.rejects(getHealth(), {
    kind: "http", status: 502, requestId: "gateway-id", message: "The API returned HTTP 502.",
  });
});

test("classifies malformed JSON as an unexpected successful response", async (t) => {
  t.mock.method(globalThis, "fetch", async () => new Response("{"));
  await assert.rejects(getHealth(), { kind: "invalid-response", status: 200 });
});

test("rejects a JSON body with a mismatched system contract", async (t) => {
  t.mock.method(globalThis, "fetch", async () => Response.json({ version: 42 }));
  await assert.rejects(getSystemInfo(), { kind: "invalid-response", status: 200 });
});

test("classifies a refused connection without retrying", async (t) => {
  const fetch = t.mock.method(globalThis, "fetch", async () => {
    throw new TypeError("private transport detail");
  });
  await assert.rejects(getHealth(), { kind: "network" });
  assert.equal(fetch.mock.callCount(), 1);
});

test("bounds a pending request with a timeout", async (t) => {
  t.mock.method(globalThis, "fetch", pendingRequest);
  await assert.rejects(getHealth({ timeoutMs: 5 }), { kind: "timeout" });
});

test("supports cancellation independently of the timeout", async (t) => {
  t.mock.method(globalThis, "fetch", pendingRequest);
  const controller = new AbortController();
  const result = getHealth({ signal: controller.signal });
  controller.abort();
  await assert.rejects(result, { kind: "aborted" });
});

test("moves from connected to unavailable and back based on fresh responses", async (t) => {
  let online = true;
  t.mock.method(globalThis, "fetch", async (url: URL) => {
    if (!online) {
      throw new TypeError("offline");
    }
    return Response.json(responses[url.pathname]);
  });

  const connected = await checkSystemStatus();
  assert.equal(connected.status, "connected");
  assert.equal(connected.healthy, true);
  assert.equal(connected.readiness, "ready");
  assert.equal(connected.database, "ready");
  assert.equal(connected.info?.version, "0.1.9");

  online = false;
  const offline = await checkSystemStatus();
  assert.equal(offline.status, "unavailable");
  assert.equal(offline.reachable, false);
  assert.equal(offline.database, "unknown");
  assert.equal(offline.info, undefined);

  online = true;
  assert.equal((await checkSystemStatus()).status, "connected");
});

test("distinguishes a reachable, healthy process from a readiness 503", async (t) => {
  let online = false;
  t.mock.method(globalThis, "fetch", async (url: URL) =>
    url.pathname === "/ready" && !online
      ? backendError(503, "DATABASE_UNAVAILABLE")
      : Response.json(responses[url.pathname]),
  );
  const result = await checkSystemStatus();
  assert.equal(result.status, "not-ready");
  assert.equal(result.reachable, true);
  assert.equal(result.healthy, true);
  assert.equal(result.readiness, "not-ready");
  assert.equal(result.database, "unavailable");
  assert.equal(result.error?.requestId, "body-id");
  online = true;
  const recovered = await checkSystemStatus();
  assert.equal(recovered.status, "connected");
  assert.equal(recovered.database, "ready");
});

test("requires explicit database readiness in a successful API response", async (t) => {
  t.mock.method(globalThis, "fetch", async (url: URL) =>
    url.pathname === "/ready"
      ? Response.json({ status: "ready", checks: { application: "ready" } })
      : Response.json(responses[url.pathname]),
  );
  const check = await checkSystemStatus();
  assert.equal(check.status, "invalid-response");
  assert.equal(check.healthy, true);
  assert.equal(check.database, "unknown");
});

test("reports timeouts and invalid responses instead of claiming a healthy connection", async (t) => {
  let timeout = true;
  t.mock.method(globalThis, "fetch", (url: URL, options: RequestInit) => {
    if (url.pathname === "/api/v1/system/info") {
      return timeout ? pendingRequest(url, options) : Promise.resolve(Response.json([]));
    }
    return Promise.resolve(Response.json(responses[url.pathname]));
  });
  assert.equal((await checkSystemStatus({ timeoutMs: 10 })).status, "timeout");
  timeout = false;
  assert.equal((await checkSystemStatus()).status, "invalid-response");
});
