import { useEffect, useMemo, useState } from "react";
import type { AppData } from "../../domain/types";
import type { FitAnalysis, FitInput } from "../../domain/profileFit";
import { fitInputFor } from "../../domain/profileInsights";

/**
 * Runs the movement analysis in a Web Worker and remembers results by input,
 * so the week, the suggestions page and a later visit share one calculation.
 * Without workers (old browsers, tests) the same function runs after the
 * current frame, loaded on demand.
 */
type Reply = { id: number; result?: FitAnalysis; error?: string };
const results = new Map<string, FitAnalysis>();
const running = new Map<string, Promise<FitAnalysis>>();
const waiting = new Map<number, (reply: Reply) => void>();
let worker: Worker | null = null;
let workerFailed = false;
let nextId = 1;

function remember(key: string, result: FitAnalysis) {
  if (results.size >= 12) results.clear();
  results.set(key, result);
}
async function inPage(input: FitInput): Promise<FitAnalysis> {
  const { analyzeFit } = await import("../../domain/profileFit");
  await new Promise((resolve) => setTimeout(resolve, 0));
  return analyzeFit(input);
}
function startWorker(): Worker | null {
  if (workerFailed || typeof Worker === "undefined") return null;
  if (worker) return worker;
  try {
    worker = new Worker(new URL("./fit.worker.ts", import.meta.url), {
      type: "module",
    });
    worker.onmessage = (event: MessageEvent<Reply>) => {
      const resolve = waiting.get(event.data.id);
      waiting.delete(event.data.id);
      resolve?.(event.data);
    };
    worker.onerror = () => {
      // A worker that cannot start (for example, offline before the cache)
      // hands its pending jobs back to the page.
      workerFailed = true;
      worker?.terminate();
      worker = null;
      for (const [id, resolve] of waiting) resolve({ id, error: "worker" });
      waiting.clear();
    };
    return worker;
  } catch {
    workerFailed = true;
    return null;
  }
}
function analyze(key: string, input: FitInput): Promise<FitAnalysis> {
  const existing = running.get(key);
  if (existing) return existing;
  const job = (async () => {
    const current = startWorker();
    if (current) {
      const id = nextId++;
      const reply = await new Promise<Reply>((resolve) => {
        waiting.set(id, resolve);
        current.postMessage({ id, input });
      });
      if (reply.result) return reply.result;
      if (reply.error !== "worker") throw new Error(reply.error);
    }
    return inPage(input);
  })();
  running.set(key, job);
  job
    .then((result) => remember(key, result))
    .catch(() => undefined)
    .finally(() => running.delete(key));
  return job;
}

export interface FitState {
  /** The profile exists and the analysis can run. */
  ready: boolean;
  analysis: FitAnalysis | null;
  pending: boolean;
  error: string;
}

export function useFitAnalysis(data: AppData, enabled = true): FitState {
  const input = useMemo(() => {
    if (!enabled) return null;
    try {
      return fitInputFor(data);
    } catch {
      return null;
    }
  }, [data, enabled]);
  const key = useMemo(() => (input ? JSON.stringify(input) : ""), [input]);
  const [state, setState] = useState<{
    key: string;
    analysis: FitAnalysis | null;
    error: string;
  }>({ key: "", analysis: null, error: "" });
  useEffect(() => {
    if (!input || results.has(key)) return;
    let alive = true;
    analyze(key, input).then(
      (analysis) => alive && setState({ key, analysis, error: "" }),
      (cause: Error) =>
        alive && setState({ key, analysis: null, error: cause.message }),
    );
    return () => {
      alive = false;
    };
  }, [key, input]);
  if (!input)
    return { ready: false, analysis: null, pending: false, error: "" };
  const cached = results.get(key) ?? null;
  const own = state.key === key ? state : null;
  const analysis = cached ?? own?.analysis ?? null;
  return {
    ready: true,
    analysis,
    pending: !analysis && !own?.error,
    error: own?.error ?? "",
  };
}
