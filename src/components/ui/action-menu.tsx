"use client";

import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { ChevronDown, MoreHorizontal } from "lucide-react";

export interface ActionMenuItem {
  key: string;
  label: string;
  description?: string;
  icon?: React.ReactNode;
  onClick?: () => void;
  href?: string;
  target?: string;
  download?: boolean;
  disabled?: boolean;
  tone?: "default" | "primary" | "success" | "warning" | "danger";
  badge?: string | number;
  dividerBefore?: boolean;
  hidden?: boolean;
}

export interface ActionMenuProps {
  label?: string;
  icon?: React.ReactNode;
  iconOnly?: boolean;
  variant?: "outline" | "dark" | "ghost";
  size?: "sm" | "md";
  badgeCount?: number;
  title?: string;
  items: ActionMenuItem[];
  className?: string;
  align?: "right" | "left";
}

export function ActionMenu({
  label = "Thao tác khác",
  icon,
  iconOnly = false,
  variant = "outline",
  size = "sm",
  badgeCount,
  title,
  items,
  className = "",
  align = "right",
}: ActionMenuProps) {
  const visibleItems = items.filter((item) => !item.hidden);
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [coords, setCoords] = useState<{
    top: number;
    left: number;
    openUpward: boolean;
  }>({ top: 0, left: 0, openUpward: false });

  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setMounted(true);
  }, []);

  const updatePosition = () => {
    if (!triggerRef.current) return;
    const rect = triggerRef.current.getBoundingClientRect();
    const menuWidth = 248;
    const estimatedHeight = Math.min(360, Math.max(80, visibleItems.length * 42 + 16));
    const spaceBelow = window.innerHeight - rect.bottom;
    const openUpward = spaceBelow < Math.min(240, estimatedHeight + 12) && rect.top > estimatedHeight;

    let left = align === "right" ? rect.right - menuWidth : rect.left;
    left = Math.max(8, Math.min(left, window.innerWidth - menuWidth - 8));

    const top = openUpward ? Math.max(8, rect.top - 6) : Math.min(window.innerHeight - 16, rect.bottom + 6);

    setCoords({ top, left, openUpward });
  };

  useEffect(() => {
    if (!open) return;

    updatePosition();

    const handleMouseDown = (e: MouseEvent) => {
      const targetNode = e.target as Node;
      if (
        triggerRef.current?.contains(targetNode) ||
        menuRef.current?.contains(targetNode)
      ) {
        return;
      }
      setOpen(false);
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
      }
    };

    const handleScroll = (e: Event) => {
      if (menuRef.current && menuRef.current.contains(e.target as Node)) {
        return;
      }
      setOpen(false);
    };

    const handleResize = () => {
      setOpen(false);
    };

    document.addEventListener("mousedown", handleMouseDown);
    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("scroll", handleScroll, true);
    window.addEventListener("resize", handleResize);

    return () => {
      document.removeEventListener("mousedown", handleMouseDown);
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("scroll", handleScroll, true);
      window.removeEventListener("resize", handleResize);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, visibleItems.length, align]);

  if (visibleItems.length === 0) return null;

  const heightCls =
    size === "md"
      ? iconOnly
        ? "h-9 w-9"
        : "h-9 px-3 text-xs sm:text-sm"
      : iconOnly
        ? "h-7 w-7"
        : "h-8 px-2.5 text-xs";

  const variantCls =
    variant === "dark"
      ? "bg-slate-800 hover:bg-slate-700 text-slate-100 border border-slate-700"
      : variant === "ghost"
        ? "bg-transparent hover:bg-slate-100 text-slate-500 hover:text-slate-800 border border-transparent hover:border-slate-200/80"
        : "bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 shadow-2xs";

  const toneCls = (tone?: ActionMenuItem["tone"]) => {
    switch (tone) {
      case "primary":
        return "text-indigo-700 hover:bg-indigo-50";
      case "success":
        return "text-emerald-700 hover:bg-emerald-50";
      case "warning":
        return "text-amber-800 hover:bg-amber-50";
      case "danger":
        return "text-rose-600 hover:bg-rose-50";
      default:
        return "text-slate-700 hover:bg-slate-100/80";
    }
  };

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        title={title || (iconOnly ? label : undefined)}
        aria-label={iconOnly ? label : undefined}
        aria-expanded={open}
        aria-haspopup="menu"
        className={`inline-flex items-center justify-center gap-1.5 rounded-lg font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${heightCls} ${variantCls} ${className}`}
      >
        {iconOnly ? (
          icon || <MoreHorizontal className="w-4 h-4 shrink-0" />
        ) : (
          <>
            {icon && <span className="shrink-0 flex items-center">{icon}</span>}
            <span>{label}</span>
            {typeof badgeCount === "number" && badgeCount > 0 && (
              <span className="inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 rounded-full bg-rose-600 text-white text-[10px] font-extrabold leading-none tabular-nums">
                {badgeCount > 99 ? "99+" : badgeCount}
              </span>
            )}
            <ChevronDown
              className={`w-3.5 h-3.5 shrink-0 opacity-70 transition-transform ${
                open ? "rotate-180" : ""
              }`}
            />
          </>
        )}
      </button>

      {mounted &&
        open &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            ref={menuRef}
            role="menu"
            style={{
              position: "fixed",
              top: `${coords.top}px`,
              left: `${coords.left}px`,
              width: "248px",
              transform: coords.openUpward ? "translateY(-100%)" : undefined,
            }}
            className="z-[70] rounded-xl border border-slate-200/90 bg-white shadow-[0_16px_40px_-10px_rgba(15,23,42,0.22)] py-1.5 max-h-[360px] overflow-y-auto animate-in fade-in duration-100"
          >
            {visibleItems.map((item) => {
              const rowClass = `w-full text-left px-3 py-2 text-xs font-semibold flex items-center justify-between gap-2 transition-colors cursor-pointer disabled:opacity-45 disabled:pointer-events-none ${toneCls(
                item.tone
              )}`;

              const inner = (
                <>
                  <div className="flex items-start gap-2.5 min-w-0 flex-1">
                    {item.icon && (
                      <span className="shrink-0 mt-0.5 flex items-center">
                        {item.icon}
                      </span>
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="truncate leading-snug">{item.label}</div>
                      {item.description && (
                        <div className="text-[10.5px] font-normal text-slate-400 leading-tight mt-0.5 line-clamp-2">
                          {item.description}
                        </div>
                      )}
                    </div>
                  </div>
                  {item.badge !== undefined && item.badge !== "" && (
                    <span className="shrink-0 px-1.5 py-0.5 rounded-full bg-slate-100 text-slate-700 text-[10px] font-bold tabular-nums">
                      {item.badge}
                    </span>
                  )}
                </>
              );

              return (
                <React.Fragment key={item.key}>
                  {item.dividerBefore && (
                    <div className="my-1 border-t border-slate-100" />
                  )}
                  {item.href && !item.disabled ? (
                    item.download || item.target === "_blank" ? (
                      <a
                        href={item.href}
                        target={item.target}
                        rel={item.target === "_blank" ? "noopener noreferrer" : undefined}
                        download={item.download}
                        role="menuitem"
                        onClick={() => setOpen(false)}
                        className={rowClass}
                      >
                        {inner}
                      </a>
                    ) : (
                      <Link
                        href={item.href}
                        role="menuitem"
                        onClick={() => setOpen(false)}
                        className={rowClass}
                      >
                        {inner}
                      </Link>
                    )
                  ) : (
                    <button
                      type="button"
                      role="menuitem"
                      disabled={item.disabled}
                      onClick={() => {
                        setOpen(false);
                        item.onClick?.();
                      }}
                      className={rowClass}
                    >
                      {inner}
                    </button>
                  )}
                </React.Fragment>
              );
            })}
          </div>,
          document.body
        )}
    </>
  );
}
