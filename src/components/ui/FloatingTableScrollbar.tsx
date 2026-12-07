"use client";

import React, { useEffect, useRef, useState, useCallback } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";

interface BarMetrics {
  left: number;
  width: number;
  scrollWidth: number;
  scrollLeft: number;
  canScrollLeft: boolean;
  canScrollRight: boolean;
}

/**
 * Thanh cuộn ngang nổi (Floating Sticky Horizontal Scrollbar) cho mọi bảng dữ liệu dài.
 * Tự động xuất hiện ở cạnh dưới màn hình khi bảng cần cuộn ngang nhưng đáy bảng đang nằm khuất bên dưới khung nhìn,
 * và tự động ẩn ngay khi thanh cuộn ngang gốc của bảng xuất hiện trong màn hình.
 */
export function FloatingTableScrollbar() {
  const [metrics, setMetrics] = useState<BarMetrics | null>(null);
  const activeTargetRef = useRef<HTMLElement | null>(null);
  const trackRef = useRef<HTMLDivElement | null>(null);
  const syncingFromTargetRef = useRef(false);
  const syncingFromTrackRef = useRef(false);
  const rafRef = useRef<number | null>(null);

  const evaluateTables = useCallback(() => {
    if (typeof window === "undefined") return;

    const vh = window.innerHeight;
    const candidates = document.querySelectorAll<HTMLElement>(
      ".overflow-x-auto, .overflow-auto, [data-table-scroll]"
    );

    let chosen: HTMLElement | null = null;
    let chosenRect: DOMRect | null = null;

    for (let i = 0; i < candidates.length; i++) {
      const el = candidates[i];
      if (el === trackRef.current) continue;
      if (!el.hasAttribute("data-floating-scroll") && !el.querySelector("table")) {
        continue;
      }

      // Kiểm tra thực sự cần cuộn ngang
      if (el.scrollWidth <= el.clientWidth + 6) continue;

      const rect = el.getBoundingClientRect();
      if (rect.width < 120 || rect.height < 60) continue;

      // Bảng đang hiển thị trên màn hình nhưng đáy bảng (nơi có thanh cuộn gốc) vẫn khuất bên dưới
      if (rect.top < vh - 64 && rect.bottom > vh + 8) {
        chosen = el;
        chosenRect = rect;
        break;
      }
    }

    if (!chosen || !chosenRect) {
      activeTargetRef.current = null;
      setMetrics((prev) => (prev === null ? null : null));
      return;
    }

    activeTargetRef.current = chosen;
    const maxScroll = Math.max(0, chosen.scrollWidth - chosen.clientWidth);
    const currentLeft = chosen.scrollLeft;

    const next: BarMetrics = {
      left: Math.round(chosenRect.left),
      width: Math.round(chosenRect.width),
      scrollWidth: chosen.scrollWidth,
      scrollLeft: currentLeft,
      canScrollLeft: currentLeft > 2,
      canScrollRight: currentLeft < maxScroll - 2,
    };

    setMetrics((prev) => {
      if (
        prev &&
        prev.left === next.left &&
        prev.width === next.width &&
        prev.scrollWidth === next.scrollWidth &&
        Math.abs(prev.scrollLeft - next.scrollLeft) < 1 &&
        prev.canScrollLeft === next.canScrollLeft &&
        prev.canScrollRight === next.canScrollRight
      ) {
        return prev;
      }
      return next;
    });

    if (trackRef.current && !syncingFromTrackRef.current) {
      syncingFromTargetRef.current = true;
      trackRef.current.scrollLeft = currentLeft;
      requestAnimationFrame(() => {
        syncingFromTargetRef.current = false;
      });
    }
  }, []);

  const scheduleEvaluate = useCallback(() => {
    if (rafRef.current !== null) return;
    rafRef.current = window.requestAnimationFrame(() => {
      rafRef.current = null;
      evaluateTables();
    });
  }, [evaluateTables]);

  useEffect(() => {
    evaluateTables();

    const onAnyScroll = (e: Event) => {
      const target = e.target;
      if (target === trackRef.current) return;

      if (target instanceof HTMLElement && target === activeTargetRef.current) {
        if (!syncingFromTrackRef.current && trackRef.current) {
          syncingFromTargetRef.current = true;
          trackRef.current.scrollLeft = target.scrollLeft;
          requestAnimationFrame(() => {
            syncingFromTargetRef.current = false;
          });
        }
      }
      scheduleEvaluate();
    };

    window.addEventListener("scroll", onAnyScroll, { passive: true, capture: true });
    window.addEventListener("resize", scheduleEvaluate, { passive: true });

    const rootEl = document.getElementById("app-main-scroll") || document.body;
    const mutationObserver = new MutationObserver(() => {
      scheduleEvaluate();
    });
    mutationObserver.observe(rootEl, {
      childList: true,
      subtree: true,
      attributes: false,
    });

    const resizeObserver = new ResizeObserver(() => {
      scheduleEvaluate();
    });
    resizeObserver.observe(rootEl);

    return () => {
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
      }
      window.removeEventListener("scroll", onAnyScroll, { capture: true });
      window.removeEventListener("resize", scheduleEvaluate);
      mutationObserver.disconnect();
      resizeObserver.disconnect();
    };
  }, [evaluateTables, scheduleEvaluate]);

  // Đồng bộ scrollLeft khi thanh nổi vừa xuất hiện lần đầu
  useEffect(() => {
    if (metrics && trackRef.current && activeTargetRef.current) {
      if (Math.abs(trackRef.current.scrollLeft - activeTargetRef.current.scrollLeft) > 1) {
        syncingFromTargetRef.current = true;
        trackRef.current.scrollLeft = activeTargetRef.current.scrollLeft;
        requestAnimationFrame(() => {
          syncingFromTargetRef.current = false;
        });
      }
    }
  }, [metrics]);

  const handleTrackScroll = (e: React.UIEvent<HTMLDivElement>) => {
    if (syncingFromTargetRef.current) return;
    const target = activeTargetRef.current;
    if (!target) return;

    syncingFromTrackRef.current = true;
    target.scrollLeft = e.currentTarget.scrollLeft;
    scheduleEvaluate();
    requestAnimationFrame(() => {
      syncingFromTrackRef.current = false;
    });
  };

  const nudgeBy = (delta: number) => {
    const target = activeTargetRef.current;
    if (!target) return;
    target.scrollBy({ left: delta, behavior: "smooth" });
  };

  if (!metrics) return null;

  // Trừ chiều rộng 2 nút bấm trái/phải (2 * 28px + khoảng đệm) để tỷ lệ thanh cuộn chính xác
  const controlsWidth = 68;
  const innerSpacerWidth = Math.max(
    metrics.width,
    metrics.scrollWidth - controlsWidth
  );

  return (
    <div
      style={{
        left: `${metrics.left}px`,
        width: `${metrics.width}px`,
      }}
      className="fixed bottom-1.5 z-40 pointer-events-none px-2 transition-opacity duration-150"
      aria-label="Thanh cuộn ngang bảng dữ liệu"
    >
      <div className="pointer-events-auto flex items-center gap-1 rounded-lg border border-slate-300/90 bg-white/95 backdrop-blur-md px-1.5 py-1 shadow-md">
        <button
          type="button"
          onClick={() => nudgeBy(-320)}
          disabled={!metrics.canScrollLeft}
          title="Cuộn sang trái"
          className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100 hover:text-slate-900 disabled:opacity-35 disabled:pointer-events-none transition-colors cursor-pointer"
        >
          <ChevronLeft className="h-3.5 w-3.5" />
        </button>

        <div
          ref={trackRef}
          onScroll={handleTrackScroll}
          className="flex-1 overflow-x-auto overflow-y-hidden py-0.5 [&::-webkit-scrollbar]:h-2.5 [&::-webkit-scrollbar-track]:rounded-full [&::-webkit-scrollbar-track]:bg-slate-100 [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-slate-400 hover:[&::-webkit-scrollbar-thumb]:bg-slate-500"
        >
          <div style={{ width: `${innerSpacerWidth}px`, height: "1px" }} />
        </div>

        <button
          type="button"
          onClick={() => nudgeBy(320)}
          disabled={!metrics.canScrollRight}
          title="Cuộn sang phải"
          className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100 hover:text-slate-900 disabled:opacity-35 disabled:pointer-events-none transition-colors cursor-pointer"
        >
          <ChevronRight className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}
