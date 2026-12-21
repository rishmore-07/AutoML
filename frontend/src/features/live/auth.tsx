"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
  type FormEvent,
} from "react";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ApiError, isJsonObject } from "@/lib/api/errors";
import { requestJson, type ApiRequestOptions } from "@/lib/api/client";
import { ErrorList, Field, Panel } from "@/features/workspace/ui";
import { PageHeader } from "@/components/shared/page-header";

type Mode = "disabled" | "supabase" | "local-test";
type User = { id: string; created_at: string };
type Session = { token: string; user: User };
type State = {
  status: "checking" | "signed-out" | "authenticated" | "unavailable";
  session?: Session;
  error?: string;
};
const localEnabled = process.env.NEXT_PUBLIC_STUDIO_LOCAL_IDENTITY === "1";
const storageKey = "automl-studio:local-session";
let supabase: SupabaseClient | null = null;

function sdk() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key)
    throw new Error("Supabase OAuth configuration is required.");
  if (!supabase)
    supabase = createClient(url, key, {
      auth: {
        flowType: "pkce",
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    });
  return supabase;
}

function isUser(value: unknown): value is User {
  return (
    isJsonObject(value) &&
    typeof value.id === "string" &&
    typeof value.created_at === "string"
  );
}
function isConfig(value: unknown): value is { mode: Mode } {
  return (
    isJsonObject(value) &&
    ["disabled", "supabase", "local-test"].includes(String(value.mode))
  );
}
export function errorMessage(error: unknown): string {
  return error instanceof ApiError
    ? error.backend?.message || error.message
    : error instanceof Error
      ? error.message
      : "The request could not be completed.";
}

type AuthContextValue = State & {
  mode: Mode;
  signInLocal: (token: string) => Promise<void>;
  signInOAuth: (provider: "github" | "google") => Promise<void>;
  signOut: () => Promise<void>;
  api: <T>(
    path: `/${string}`,
    guard: (value: unknown) => value is T,
    options?: ApiRequestOptions,
  ) => Promise<T>;
};
const Context = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<State>({ status: "checking" });
  const [mode, setMode] = useState<Mode>("disabled");
  const generation = useRef(0);
  const validate = useCallback(async (token: string) => {
    const attempt = ++generation.current;
    try {
      const { data } = await requestJson("/api/v1/me", isUser, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (attempt === generation.current)
        setState({ status: "authenticated", session: { token, user: data } });
      return true;
    } catch (error) {
      if (attempt === generation.current) {
        const unauthenticated =
          error instanceof ApiError && error.status === 401;
        if (unauthenticated) sessionStorage.removeItem(storageKey);
        setState({
          status: unauthenticated ? "signed-out" : "unavailable",
          error: errorMessage(error),
        });
      }
      return false;
    }
  }, []);

  useEffect(() => {
    let active = true;
    let unsubscribe: (() => void) | undefined;
    void (async () => {
      try {
        const { data } = await requestJson("/api/v1/auth/config", isConfig);
        if (!active) return;
        setMode(data.mode);
        if (data.mode === "local-test" && localEnabled) {
          const token = sessionStorage.getItem(storageKey);
          if (token) await validate(token);
          else setState({ status: "signed-out" });
        } else if (data.mode === "supabase") {
          const client = sdk();
          const { data: subscription } = client.auth.onAuthStateChange(
            (_event, session) => {
              if (!active) return;
              if (session) void validate(session.access_token);
              else {
                generation.current += 1;
                setState({ status: "signed-out" });
              }
            },
          );
          unsubscribe = () => subscription.subscription.unsubscribe();
        } else setState({ status: "signed-out" });
      } catch (error) {
        if (active)
          setState({ status: "unavailable", error: errorMessage(error) });
      }
    })();
    return () => {
      active = false;
      generation.current += 1;
      unsubscribe?.();
    };
  }, [validate]);

  const signOut = useCallback(async () => {
    generation.current += 1;
    sessionStorage.removeItem(storageKey);
    setState({ status: "signed-out" });
    if (supabase) await supabase.auth.signOut({ scope: "local" });
  }, []);
  const token = state.session?.token;
  const api = useCallback(
    async <T,>(
      path: `/${string}`,
      guard: (value: unknown) => value is T,
      options: ApiRequestOptions = {},
    ) => {
      if (!token) throw new Error("Sign in to access this workspace.");
      const attempt = generation.current;
      const headers = new Headers(options.headers);
      headers.set("Authorization", `Bearer ${token}`);
      try {
        return (await requestJson(path, guard, { ...options, headers })).data;
      } catch (error) {
        if (
          error instanceof ApiError &&
          error.status === 401 &&
          generation.current === attempt
        )
          await signOut();
        throw error;
      }
    },
    [token, signOut],
  );
  return (
    <Context.Provider
      value={{
        ...state,
        mode,
        api,
        signOut,
        signInLocal: async (value) => {
          if (!localEnabled || mode !== "local-test")
            throw new Error("Local identity is unavailable.");
          if (await validate(value.trim()))
            sessionStorage.setItem(storageKey, value.trim());
          else throw new Error("The local access token could not be verified.");
        },
        signInOAuth: async (provider) => {
          if (mode !== "supabase")
            throw new Error("Hosted OAuth is unavailable.");
          const { error } = await sdk().auth.signInWithOAuth({
            provider,
            options: { redirectTo: `${window.location.origin}/dashboard` },
          });
          if (error) throw error;
        },
      }}
    >
      {children}
    </Context.Provider>
  );
}

export function useAuth() {
  const state = useContext(Context);
  if (!state) throw new Error("AuthProvider is required.");
  return state;
}

export function SignInPanel() {
  const auth = useAuth();
  const [token, setToken] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await auth.signInLocal(token);
      setToken("");
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="mx-auto max-w-xl space-y-6">
      <PageHeader
        title="Sign in to AutoML Studio"
        description="Authenticate to access your private projects and datasets."
      />
      <Panel title="Workspace access">
        {auth.status === "checking" ? (
          <p role="status">Restoring your session…</p>
        ) : (
          <>
            {auth.mode === "local-test" && localEnabled && (
              <form className="space-y-4" onSubmit={submit}>
                <p className="text-sm text-muted-foreground">
                  Isolated local identity. Enter a short-lived access token
                  issued by the local test issuer.
                </p>
                <Field id="local-token" label="Local access token">
                  <Input
                    id="local-token"
                    type="password"
                    autoComplete="off"
                    value={token}
                    onChange={(e) => setToken(e.target.value)}
                    required
                  />
                </Field>
                <Button type="submit" disabled={busy}>
                  {busy ? "Verifying…" : "Sign in"}
                </Button>
              </form>
            )}
            {auth.mode === "supabase" && (
              <div className="flex flex-wrap gap-3">
                {(["github", "google"] as const).map((provider) => (
                  <Button
                    key={provider}
                    onClick={() =>
                      void auth
                        .signInOAuth(provider)
                        .catch((failure) => setError(errorMessage(failure)))
                    }
                  >
                    Continue with {provider === "github" ? "GitHub" : "Google"}
                  </Button>
                ))}
              </div>
            )}
            {auth.mode === "disabled" && (
              <p className="text-sm text-muted-foreground">
                An identity provider must be configured for private workspace
                access.
              </p>
            )}
            <ErrorList errors={[error || auth.error || ""].filter(Boolean)} />
            {auth.status === "unavailable" && (
              <Button
                variant="outline"
                onClick={() => window.location.reload()}
              >
                Retry connection
              </Button>
            )}
          </>
        )}
        <Button asChild variant="outline">
          <Link href="/demo">Open demo workspace</Link>
        </Button>
      </Panel>
    </div>
  );
}

export function AuthGate({ children }: { children: ReactNode }) {
  const auth = useAuth();
  return auth.status === "authenticated" ? children : <SignInPanel />;
}
