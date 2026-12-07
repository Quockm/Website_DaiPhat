"use client";

import React, { createContext, useCallback, useContext, useState } from "react";
import { CheckCircle2, AlertCircle, Info, AlertTriangle, X } from "lucide-react";

type ToastType = "success" | "error" | "info" | "warning";

interface ToastItem {
  id: string;
  title: string;
  description?: string;
  type: ToastType;
}

interface ToastContextValue {
  toast: (options: { title: string; description?: string; type?: ToastType; durationMs?: number }) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    return {
      toast: ({ title, description }: { title: string; description?: string; type?: ToastType }) => {
        if (typeof window !== "undefined") {
          console.info("[Toast]", title, description || "");
        }
      },
    };
  }
  return ctx;
}

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const removeToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const toast = useCallback(
    ({
      title,
      description,
      type = "info",
      durationMs = 3600,
    }: {
      title: string;
      description?: string;
      type?: ToastType;
      durationMs?: number;
    }) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [...prev.slice(-4), { id, title, description, type }]);
      setTimeout(() => removeToast(id), durationMs);
    },
    [removeToast]
  );

  return (
    <ToastContext.Provider value={{ toast }}>
      {children}
      {toasts.length > 0 && (
        <div
          aria-live="polite"
          className="fixed bottom-4 right-4 z-[100] flex flex-col gap-2 w-[calc(100vw-2rem)] sm:w-[360px] pointer-events-none"
        >
          {toasts.map((item) => {
            const Icon =
              item.type === "success"
                ? CheckCircle2
                : item.type === "error"
                  ? AlertCircle
                  : item.type === "warning"
                    ? AlertTriangle
                    : Info;
            const iconColor =
              item.type === "success"
                ? "text-emerald-600"
                : item.type === "error"
                  ? "text-rose-600"
                  : item.type === "warning"
                    ? "text-amber-600"
                    : "text-indigo-600";

            return (
              <div
                key={item.id}
                className="pointer-events-auto animate-ui-in flex items-start gap-3 rounded-xl border border-slate-200/90 bg-white/95 backdrop-blur-md px-3.5 py-3 shadow-[0_12px_32px_-8px_rgba(15,23,42,0.18)]"
              >
                <Icon className={`w-4 h-4 mt-0.5 shrink-0 ${iconColor}`} />
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-semibold text-slate-900 leading-snug">{item.title}</p>
                  {item.description && (
                    <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">{item.description}</p>
                  )}
                </div>
                <button
                  onClick={() => removeToast(item.id)}
                  className="text-slate-400 hover:text-slate-600 p-0.5 rounded-md transition-colors cursor-pointer"
                  aria-label="Đóng thông báo"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            );
          })}
        </div>
      )}
    </ToastContext.Provider>
  );
}
