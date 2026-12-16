"use client";

import { useState, useEffect, useRef } from "react";
import { Minus, Plus, RotateCcw, Monitor } from "lucide-react";

const STORAGE_KEY = "dp_ui_scale";
const MIN_SCALE = 0.9;
const MAX_SCALE = 1.35;
const STEP = 0.05;

const PRESETS = [
  { label: "Nhỏ", value: 0.95 },
  { label: "Tự động", value: 1 },
  { label: "Lớn vừa", value: 1.1 },
  { label: 'Màn 27"', value: 1.15 },
  { label: 'Màn 32"', value: 1.25 },
];

function clampScale(n: number): number {
  if (!Number.isFinite(n)) return 1;
  return Math.round(Math.min(MAX_SCALE, Math.max(MIN_SCALE, n)) * 100) / 100;
}

function applyScaleToDom(scale: number) {
  if (typeof document === "undefined") return;
  document.documentElement.style.setProperty("--ui-scale", String(scale));
}

export default function DisplayScaleControl() {
  const [scale, setScale] = useState<number>(1);
  const [open, setOpen] = useState(false);
  const [autoBasePx, setAutoBasePx] = useState<string>("15.5px");
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = clampScale(parseFloat(saved));
        setScale(parsed);
        applyScaleToDom(parsed);
      }
    } catch {
      // Ignore storage errors in private mode
    }

    const updateBaseInfo = () => {
      const base = getComputedStyle(document.documentElement)
        .getPropertyValue("--base-rem")
        .trim();
      if (base) setAutoBasePx(base);
    };
    updateBaseInfo();
    window.addEventListener("resize", updateBaseInfo);
    return () => window.removeEventListener("resize", updateBaseInfo);
  }, []);

  useEffect(() => {
    const onOtherPopover = (e: Event) => {
      const detail = (e as CustomEvent<string>).detail;
      if (detail && detail !== "scale") {
        setOpen(false);
      }
    };
    window.addEventListener("dp-header-popover-open", onOtherPopover);
    return () => {
      window.removeEventListener("dp-header-popover-open", onOtherPopover);
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  const updateScale = (next: number) => {
    const clamped = clampScale(next);
    setScale(clamped);
    applyScaleToDom(clamped);
    try {
      if (clamped === 1) {
        localStorage.removeItem(STORAGE_KEY);
      } else {
        localStorage.setItem(STORAGE_KEY, String(clamped));
      }
    } catch {
      // Ignore storage errors
    }
  };

  const percent = Math.round(scale * 100);
  const isCustom = percent !== 100;

  return (
    <div ref={containerRef} className="relative shrink-0">
      <button
        type="button"
        onClick={() => {
          const nextOpen = !open;
          setOpen(nextOpen);
          if (nextOpen) {
            window.dispatchEvent(
              new CustomEvent("dp-header-popover-open", { detail: "scale" })
            );
          }
        }}
        className={`inline-flex items-center h-8 gap-1 rounded-lg border px-2 text-xs font-semibold transition-colors cursor-pointer ${
          isCustom
            ? "border-indigo-200 bg-indigo-50/90 text-indigo-700 hover:bg-indigo-100/80"
            : "border-slate-200/90 bg-slate-50/80 text-slate-600 hover:bg-slate-100/80 hover:text-slate-900"
        }`}
        title="Tùy chỉnh cỡ chữ & tỷ lệ hiển thị cho màn hình lớn (A- / A+)"
        aria-label="Tùy chỉnh cỡ chữ hiển thị"
      >
        <span className="leading-none tracking-tight">Aa</span>
        {isCustom && (
          <span className="text-[10px] font-bold tabular-nums">{percent}%</span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 top-full mt-2 w-72 rounded-xl border border-slate-200 bg-white p-3.5 shadow-xl z-50 animate-ui-in">
          <div className="flex items-center justify-between mb-2.5">
            <div className="flex items-center gap-1.5">
              <Monitor className="w-3.5 h-3.5 text-indigo-600" />
              <span className="text-xs font-semibold text-slate-800">
                Cỡ hiển thị trên máy này
              </span>
            </div>
            {isCustom && (
              <button
                type="button"
                onClick={() => updateScale(1)}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-indigo-600 hover:text-indigo-800 cursor-pointer"
                title="Đặt về tự động theo màn hình"
              >
                <RotateCcw className="w-3 h-3" />
                Mặc định
              </button>
            )}
          </div>

          <div className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 border border-slate-200/80 p-1.5 mb-3">
            <button
              type="button"
              disabled={scale <= MIN_SCALE}
              onClick={() => updateScale(scale - STEP)}
              className="flex items-center justify-center gap-1 h-8 px-2.5 rounded-md bg-white border border-slate-200 text-slate-700 hover:bg-slate-100 disabled:opacity-40 disabled:pointer-events-none text-xs font-semibold shadow-2xs cursor-pointer"
              title="Thu nhỏ 5%"
            >
              <Minus className="w-3.5 h-3.5" />
              <span>A-</span>
            </button>

            <div className="flex flex-col items-center leading-tight">
              <span className="text-sm font-bold text-slate-900 tabular-nums">
                {percent}%
              </span>
              <span className="text-[10px] text-slate-400">
                Gốc tự động: {autoBasePx}
              </span>
            </div>

            <button
              type="button"
              disabled={scale >= MAX_SCALE}
              onClick={() => updateScale(scale + STEP)}
              className="flex items-center justify-center gap-1 h-8 px-2.5 rounded-md bg-white border border-slate-200 text-slate-700 hover:bg-slate-100 disabled:opacity-40 disabled:pointer-events-none text-xs font-semibold shadow-2xs cursor-pointer"
              title="Phóng to 5%"
            >
              <span>A+</span>
              <Plus className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="grid grid-cols-5 gap-1 mb-2">
            {PRESETS.map((p) => {
              const active = Math.abs(scale - p.value) < 0.01;
              return (
                <button
                  key={p.value}
                  type="button"
                  onClick={() => updateScale(p.value)}
                  className={`rounded-md py-1.5 px-1 text-center transition-colors cursor-pointer border ${
                    active
                      ? "bg-indigo-600 text-white border-indigo-600 font-semibold"
                      : "bg-slate-50 hover:bg-slate-100 text-slate-600 border-slate-200/80 font-medium"
                  }`}
                >
                  <div className="text-[10px] leading-tight truncate">{p.label}</div>
                  <div
                    className={`text-[10px] tabular-nums ${
                      active ? "text-indigo-100" : "text-slate-400"
                    }`}
                  >
                    {Math.round(p.value * 100)}%
                  </div>
                </button>
              );
            })}
          </div>

          <p className="text-[11px] text-slate-400 leading-relaxed">
            Tự động nâng cỡ chữ trên màn hình lớn (24&quot;–32&quot;) và lưu tùy chỉnh riêng trên trình duyệt máy này. Không ảnh hưởng khi in ấn A4.
          </p>
        </div>
      )}
    </div>
  );
}
