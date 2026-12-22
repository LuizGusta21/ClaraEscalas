import { useEffect, useState } from "react";
import type { PlanJob, PlanJobs } from "./planJobs";

type Input<K extends PlanJob> = PlanJobs[K]["input"];
type Output<K extends PlanJob> = PlanJobs[K]["output"];

interface Waiting {
  kind: PlanJob;
  input: Input<PlanJob>;
  resolve: (value: never) => void;
  reject: (cause: Error) => void;
}
/** A newer question of the same kind took the place of this one. */
class Replaced extends Error {}

/**
 * One worker, one question at a time. Only the newest question of each kind
 * waits: tapping "+" five times composes two schedules, not five.
 */
class Lane {
  private worker: Worker | null = null;
  /** No workers here (old browser, blocked script): the page does the work. */
  private inPage = typeof Worker === "undefined";
  private running: Waiting | null = null;
  private readonly waiting = new Map<PlanJob, Waiting>();

  ask<K extends PlanJob>(kind: K, input: Input<K>): Promise<Output<K>> {
    return new Promise((resolve, reject) => {
      this.waiting.get(kind)?.reject(new Replaced());
      this.waiting.set(kind, { kind, input, resolve, reject });
      this.next();
    });
  }

  private next() {
    const job = [...this.waiting.values()][0];
    if (this.running || !job) return;
    this.waiting.delete(job.kind);
    this.running = job;
    if (!this.inPage)
      try {
        this.worker ??= this.open();
        this.worker.postMessage({ kind: job.kind, input: job.input });
        return;
      } catch {
        this.inPage = true;
      }
    void this.runInPage(job);
  }

  private open(): Worker {
    const worker = new Worker(new URL("./planWorker.ts", import.meta.url), {
      type: "module",
    });
    worker.onmessage = ({
      data,
    }: MessageEvent<{ value?: unknown; error?: string }>) =>
      this.finish(data.value, data.error);
    // The script did not load: the question on hold is answered in the page.
    worker.onerror = () => {
      worker.terminate();
      this.worker = null;
      this.inPage = true;
      if (this.running) void this.runInPage(this.running);
    };
    return worker;
  }

  private async runInPage(job: Waiting) {
    try {
      const { runPlanJob } = await import("./planJobs");
      this.finish(runPlanJob(job.kind, job.input), undefined);
    } catch (cause) {
      this.finish(undefined, (cause as Error).message);
    }
  }

  private finish(value: unknown, error: string | undefined) {
    const job = this.running;
    this.running = null;
    if (error !== undefined) job?.reject(new Error(error));
    else job?.resolve(value as never);
    this.next();
  }
}

// The schedule never waits for the longer questions around it.
const lanes = { plan: new Lane(), advice: new Lane() };
export const askPlanner = <K extends PlanJob>(
  kind: K,
  input: Input<K>,
): Promise<Output<K>> =>
  (kind === "plan" ? lanes.plan : lanes.advice).ask(kind, input);

/**
 * The answer for the current input. While a new one is on its way the last
 * answer stays (with `pending`), so the screen does not blink at every tap.
 */
export function usePlanner<K extends PlanJob>(
  kind: K,
  input: Input<K> | null,
): { value: Output<K> | null; error: string; pending: boolean } {
  const key = input ? JSON.stringify(input) : "";
  const [answer, setAnswer] = useState<{
    key: string;
    value: Output<K> | null;
    error: string;
  }>({ key: "", value: null, error: "" });
  useEffect(() => {
    if (!key) return;
    let alive = true;
    // Taps in a row become one question.
    const timer = window.setTimeout(() => {
      askPlanner(kind, JSON.parse(key) as Input<K>).then(
        (value) => {
          if (alive) setAnswer({ key, value, error: "" });
        },
        (cause: Error) => {
          if (alive && !(cause instanceof Replaced))
            setAnswer({ key, value: null, error: cause.message });
        },
      );
    }, 30);
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, [kind, key]);
  const current = answer.key === key;
  return {
    value: key ? answer.value : null,
    error: current ? answer.error : "",
    pending: key !== "" && !current,
  };
}
