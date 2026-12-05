import { planStaffing, type StaffingInput } from "../../domain/staffing";

// Keep the bounded search off the rendering thread, including on mobile.
self.onmessage = (event: MessageEvent<StaffingInput>) => {
  try {
    self.postMessage({ result: planStaffing(event.data) });
  } catch (cause) {
    self.postMessage({ error: (cause as Error).message });
  }
};
