import { analyzeFit, type FitInput } from "../../domain/profileFit";

// The 52-week simulation and the search for rest moves run here, off the
// rendering thread, so the screen stays responsive on simple phones.
self.onmessage = (event: MessageEvent<{ id: number; input: FitInput }>) => {
  const { id, input } = event.data;
  try {
    self.postMessage({ id, result: analyzeFit(input) });
  } catch (cause) {
    self.postMessage({ id, error: (cause as Error).message });
  }
};
