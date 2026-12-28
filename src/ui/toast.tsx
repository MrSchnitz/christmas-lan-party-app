import { useSyncExternalStore } from "react";
import { CheckCircleFill, ExclamationTriangleFill } from "react-bootstrap-icons";

type Toast = { id: number; text: string; kind: "ok" | "error" };

let current: Toast | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((listener) => listener());

/** One toast at a time, bottom right, gone after 2.2 s. */
export function showToast(text: string, kind: Toast["kind"] = "ok") {
  clearTimeout(timer);
  current = { id: Date.now(), text, kind };
  emit();
  timer = setTimeout(() => {
    current = null;
    emit();
  }, kind === "error" ? 4000 : 2200);
}

export function ToastHost() {
  const toast = useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => current,
  );
  if (!toast) return null;
  return (
    <div key={toast.id} className={`toast ${toast.kind === "error" ? "toast--error" : ""}`} role="status">
      {toast.kind === "error" ? <ExclamationTriangleFill aria-hidden /> : <CheckCircleFill aria-hidden />}
      {toast.text}
    </div>
  );
}
