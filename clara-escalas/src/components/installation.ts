import { useEffect } from "react";

/**
 * The browser's install prompt arrives once, early. It is kept here from
 * startup, so Settings (loaded on demand) can still offer installation.
 */
type InstallChoice = { outcome: "accepted" | "dismissed"; platform: string };
export interface InstallPromptEvent extends Event {
  prompt(): Promise<InstallChoice | void>;
  userChoice: Promise<InstallChoice>;
}
export type Installation = {
  prompt: InstallPromptEvent | null;
  installed: boolean;
};

let installation: Installation = { prompt: null, installed: false };
const installationListeners = new Set<() => void>();
let removeInstallListeners: (() => void) | undefined;

export function updateInstallation(next: Installation) {
  installation = next;
  installationListeners.forEach((listener) => listener());
}

export function subscribeInstallation(listener: () => void) {
  installationListeners.add(listener);
  if (!removeInstallListeners) {
    const displayMode = window.matchMedia("(display-mode: standalone)");
    const updateDisplayMode = () => {
      const installed =
        displayMode.matches ||
        (navigator as Navigator & { standalone?: boolean }).standalone === true;
      updateInstallation({ ...installation, installed });
    };
    const onInstallPrompt = (event: Event) => {
      event.preventDefault();
      updateInstallation({
        ...installation,
        prompt: event as InstallPromptEvent,
      });
    };
    const onInstalled = () =>
      updateInstallation({ prompt: null, installed: true });
    window.addEventListener("beforeinstallprompt", onInstallPrompt);
    window.addEventListener("appinstalled", onInstalled);
    displayMode.addEventListener("change", updateDisplayMode);
    updateDisplayMode();
    removeInstallListeners = () => {
      window.removeEventListener("beforeinstallprompt", onInstallPrompt);
      window.removeEventListener("appinstalled", onInstalled);
      displayMode.removeEventListener("change", updateDisplayMode);
    };
  }
  return () => {
    installationListeners.delete(listener);
    if (!installationListeners.size) {
      removeInstallListeners?.();
      removeInstallListeners = undefined;
    }
  };
}

export function getInstallation() {
  return installation;
}

/** Call at application startup so a prompt is retained before Settings opens. */
export function useInstallPromptCapture(): void {
  useEffect(() => subscribeInstallation(() => {}), []);
}
