import { runPlanJob, type PlanJob, type PlanJobs } from "./planJobs";

// The page and the worker share one TypeScript configuration, so the worker
// scope is described by the two members used here.
const scope = self as unknown as {
  onmessage:
    | ((
        event: MessageEvent<{
          kind: PlanJob;
          input: PlanJobs[PlanJob]["input"];
        }>,
      ) => void)
    | null;
  postMessage: (message: { value?: unknown; error?: string }) => void;
};

scope.onmessage = ({ data }) => {
  try {
    scope.postMessage({ value: runPlanJob(data.kind, data.input) });
  } catch (cause) {
    scope.postMessage({ error: (cause as Error).message });
  }
};
