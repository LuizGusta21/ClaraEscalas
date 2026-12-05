import { useSyncExternalStore } from "react";
import { Moon, Sun } from "lucide-react";

const key = "clara-theme";
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};
const snapshot = () =>
  document.documentElement.dataset.theme === "dark" ? "dark" : "light";
function applyTheme(value: string) {
  document.documentElement.dataset.theme = value;
  document
    .querySelector('meta[name="theme-color"]')
    ?.setAttribute("content", value === "dark" ? "#131614" : "#1f5f4f");
  listeners.forEach((listener) => listener());
}
window.addEventListener("storage", (event) => {
  if (event.key === key)
    applyTheme(event.newValue === "dark" ? "dark" : "light");
});

export default function ThemeToggle() {
  const theme = useSyncExternalStore(subscribe, snapshot);
  return (
    <button
      className="theme-toggle"
      title={theme === "dark" ? "Usar tema claro" : "Usar tema escuro"}
      aria-label={theme === "dark" ? "Usar tema claro" : "Usar tema escuro"}
      onClick={() => {
        const next = theme === "dark" ? "light" : "dark";
        applyTheme(next);
        try {
          localStorage.setItem(key, next);
        } catch {
          /* The theme still works for this visit. */
        }
      }}
    >
      {theme === "dark" ? <Sun size={17} /> : <Moon size={17} />}
      <span>{theme === "dark" ? "Claro" : "Escuro"}</span>
    </button>
  );
}
