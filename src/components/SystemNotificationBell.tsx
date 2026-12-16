"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Bell,
  Car,
  UserCheck,
  GraduationCap,
  CalendarClock,
  HardDrive,
  Pin,
  CheckCheck,
  AlertTriangle,
  Clock,
  ShieldAlert,
  Sparkles,
} from "lucide-react";
import { useToast } from "@/components/ui/toast";
import type {
  NotificationCategory,
  SystemNotificationItem,
} from "@/lib/system-notifications";
import type { UserNotificationFlags } from "@/lib/notification-prefs";

type BellAllowedFlags = UserNotificationFlags & { isAdmin?: boolean };

export interface PushSettingsPrefs {
  newCourse: boolean;
  pendingReview: boolean;
  carExpiry: boolean;
  teacherExpiry: boolean;
  newExamDate: boolean;
  newCarCheckDate: boolean;
}

const DEFAULT_PREFS: PushSettingsPrefs = {
  newCourse: true,
  pendingReview: true,
  carExpiry: true,
  teacherExpiry: true,
  newExamDate: true,
  newCarCheckDate: true,
};

export function readPushPrefsFromStorage(): PushSettingsPrefs {
  if (typeof window === "undefined") return DEFAULT_PREFS;
  try {
    const raw = localStorage.getItem("daiphat_push_settings");
    if (!raw) return DEFAULT_PREFS;
    const parsed = JSON.parse(raw);
    return {
      newCourse: parsed.newCourse ?? true,
      pendingReview: parsed.pendingReview ?? true,
      carExpiry: parsed.carExpiry ?? true,
      teacherExpiry: parsed.teacherExpiry ?? true,
      newExamDate: parsed.newExamDate ?? true,
      newCarCheckDate: parsed.newCarCheckDate ?? true,
    };
  } catch {
    return DEFAULT_PREFS;
  }
}

export function notifySystemNotificationsChanged() {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("system-notifications-changed"));
  }
}

function isCategoryEnabledByPrefs(
  category: NotificationCategory,
  prefs: PushSettingsPrefs
): boolean {
  switch (category) {
    case "car_expiry":
      return prefs.carExpiry;
    case "teacher_expiry":
      return prefs.teacherExpiry;
    case "pending_review":
      return prefs.pendingReview;
    case "new_course":
      return prefs.newCourse;
    case "new_exam_date":
      return prefs.newExamDate;
    case "new_car_check":
      return prefs.newCarCheckDate;
    case "nas_access":
    case "login_otp":
      return true;
    default:
      return true;
  }
}

function renderCategoryIcon(
  category: NotificationCategory,
  severity: SystemNotificationItem["severity"]
) {
  if (category === "car_expiry") {
    return (
      <div
        className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
          severity === "expired"
            ? "bg-rose-100 text-rose-600"
            : "bg-amber-100 text-amber-700"
        }`}
      >
        <Car className="w-4 h-4" />
      </div>
    );
  }
  if (category === "teacher_expiry") {
    return (
      <div
        className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
          severity === "expired"
            ? "bg-rose-100 text-rose-600"
            : "bg-amber-100 text-amber-700"
        }`}
      >
        <UserCheck className="w-4 h-4" />
      </div>
    );
  }
  if (category === "nas_access" || category === "login_otp") {
    return (
      <div className="w-8 h-8 rounded-xl bg-indigo-100 text-indigo-700 flex items-center justify-center shrink-0">
        <HardDrive className="w-4 h-4" />
      </div>
    );
  }
  if (category === "pending_review" && severity === "warning") {
    return (
      <div className="w-8 h-8 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
        <AlertTriangle className="w-4 h-4" />
      </div>
    );
  }
  if (category === "new_exam_date" || category === "new_car_check") {
    return (
      <div className="w-8 h-8 rounded-xl bg-sky-100 text-sky-700 flex items-center justify-center shrink-0">
        <CalendarClock className="w-4 h-4" />
      </div>
    );
  }
  return (
    <div className="w-8 h-8 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
      <GraduationCap className="w-4 h-4" />
    </div>
  );
}

export default function SystemNotificationBell({
  enabled,
  initialAllowedFlags,
}: {
  enabled: boolean;
  initialAllowedFlags?: BellAllowedFlags;
}) {
  const router = useRouter();
  const { toast } = useToast();

  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<"all" | "expired" | "expiring" | "pending" | "events">("all");
  const [prefs, setPrefs] = useState<PushSettingsPrefs>(DEFAULT_PREFS);
  const [allowedFlags, setAllowedFlags] = useState<BellAllowedFlags | null>(
    initialAllowedFlags || null
  );
  const [rawPinned, setRawPinned] = useState<SystemNotificationItem[]>([]);
  const [rawEvents, setRawEvents] = useState<SystemNotificationItem[]>([]);
  const [markingEvents, setMarkingEvents] = useState(false);

  const dropdownRef = useRef<HTMLDivElement>(null);
  const initializedRef = useRef(false);
  const lastEventIdRef = useRef<number>(0);

  useEffect(() => {
    if (initialAllowedFlags) {
      setAllowedFlags(initialAllowedFlags);
    }
  }, [initialAllowedFlags]);

  useEffect(() => {
    setPrefs(readPushPrefsFromStorage());
    const onPrefsUpdated = () => {
      setPrefs(readPushPrefsFromStorage());
    };
    window.addEventListener("push-settings-changed", onPrefsUpdated);
    return () => window.removeEventListener("push-settings-changed", onPrefsUpdated);
  }, []);

  const fetchNotifications = useCallback(async () => {
    if (!enabled) return;
    try {
      const res = await fetch("/api/notifications", { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json();
      if (!data?.ok) return;

      const pList: SystemNotificationItem[] = Array.isArray(data.pinnedItems)
        ? data.pinnedItems
        : [];
      const eList: SystemNotificationItem[] = Array.isArray(data.eventItems)
        ? data.eventItems
        : [];
      const latestId = Number(data.latestEventId || 0);

      if (data.allowedFlags) {
        setAllowedFlags(data.allowedFlags);
      }
      setRawPinned(pList);
      setRawEvents(eList);

      const currentPrefs = readPushPrefsFromStorage();

      if (!initializedRef.current) {
        initializedRef.current = true;
        lastEventIdRef.current = latestId;

        // Nhắc 1 lần khi mở phiên làm việc nếu có Xe hoặc Giáo viên sắp hết hạn / quá hạn (tách riêng 2 nhóm)
        const expCars = currentPrefs.carExpiry
          ? pList.filter((i) => i.category === "car_expiry" && i.severity === "expired").length
          : 0;
        const warnCars = currentPrefs.carExpiry
          ? pList.filter((i) => i.category === "car_expiry" && i.severity !== "expired").length
          : 0;
        const expTeachers = currentPrefs.teacherExpiry
          ? pList.filter((i) => i.category === "teacher_expiry" && i.severity === "expired").length
          : 0;
        const warnTeachers = currentPrefs.teacherExpiry
          ? pList.filter((i) => i.category === "teacher_expiry" && i.severity !== "expired").length
          : 0;

        const totalExp = expCars + expTeachers;
        const totalWarn = warnCars + warnTeachers;

        if (totalExp > 0 || totalWarn > 0) {
          const sessionKey = `dp_expiry_toast_v2_${expCars}_${warnCars}_${expTeachers}_${warnTeachers}`;
          if (!sessionStorage.getItem(sessionKey)) {
            sessionStorage.setItem(sessionKey, "1");

            const title =
              totalExp > 0 && totalWarn > 0
                ? `Cảnh báo hạn: ${totalExp} đã quá hạn • ${totalWarn} sắp hết hạn`
                : totalExp > 0
                  ? `Cảnh báo hạn: ${totalExp} mục đã quá hạn`
                  : `Cảnh báo hạn: ${totalWarn} mục sắp hết hạn`;

            const descParts: string[] = [];
            if (totalExp > 0) {
              const sub: string[] = [];
              if (expCars > 0) sub.push(`${expCars} xe`);
              if (expTeachers > 0) sub.push(`${expTeachers} GV`);
              descParts.push(`Đã quá hạn: ${sub.join(", ")}`);
            }
            if (totalWarn > 0) {
              const sub: string[] = [];
              if (warnCars > 0) sub.push(`${warnCars} xe`);
              if (warnTeachers > 0) sub.push(`${warnTeachers} GV`);
              descParts.push(`Sắp hết hạn: ${sub.join(", ")}`);
            }

            toast({
              type: totalExp > 0 ? "error" : "warning",
              title,
              description: `${descParts.join(" • ")}. Bấm chuông góc phải để xem chi tiết.`,
              durationMs: 6500,
            });
          }
        }
        return;
      }

      // Có sự kiện mới phát sinh trong lúc đang mở ứng dụng -> bật Toast tự động
      if (latestId > lastEventIdRef.current) {
        const newest = eList.find(
          (item) =>
            (item.eventDbId || 0) > lastEventIdRef.current &&
            !item.isRead &&
            isCategoryEnabledByPrefs(item.category, currentPrefs)
        );
        lastEventIdRef.current = latestId;
        if (newest) {
          toast({
            type: newest.severity === "warning" ? "warning" : "info",
            title: newest.title,
            description: newest.message,
            durationMs: newest.severity === "warning" ? 8000 : 6000,
          });
        }
      }
    } catch {
      // Ignore network hiccup
    }
  }, [enabled, toast]);

  useEffect(() => {
    if (!enabled) return;
    fetchNotifications();
    const timer = setInterval(fetchNotifications, 15_000);
    const onChanged = () => fetchNotifications();
    window.addEventListener("system-notifications-changed", onChanged);
    window.addEventListener("rbac-matrix-updated", onChanged);
    return () => {
      clearInterval(timer);
      window.removeEventListener("system-notifications-changed", onChanged);
      window.removeEventListener("rbac-matrix-updated", onChanged);
    };
  }, [enabled, fetchNotifications]);

  useEffect(() => {
    const onOtherPopover = (e: Event) => {
      const detail = (e as CustomEvent<string>).detail;
      if (detail && detail !== "system") {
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
    const onClickOutside = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onClickOutside);
    window.addEventListener("keydown", onEsc);
    return () => {
      document.removeEventListener("mousedown", onClickOutside);
      window.removeEventListener("keydown", onEsc);
    };
  }, [open]);

  const pinnedItems = useMemo(
    () => rawPinned.filter((i) => isCategoryEnabledByPrefs(i.category, prefs)),
    [rawPinned, prefs]
  );

  const expiredItems = useMemo(
    () =>
      pinnedItems.filter(
        (i) =>
          (i.category === "car_expiry" || i.category === "teacher_expiry") &&
          i.severity === "expired"
      ),
    [pinnedItems]
  );

  const expiringSoonItems = useMemo(
    () =>
      pinnedItems.filter(
        (i) =>
          (i.category === "car_expiry" || i.category === "teacher_expiry") &&
          i.severity !== "expired"
      ),
    [pinnedItems]
  );

  const pendingItems = useMemo(
    () =>
      pinnedItems.filter(
        (i) => i.category !== "car_expiry" && i.category !== "teacher_expiry"
      ),
    [pinnedItems]
  );

  const expiredCarCount = useMemo(
    () => expiredItems.filter((i) => i.category === "car_expiry").length,
    [expiredItems]
  );
  const expiredTeacherCount = useMemo(
    () => expiredItems.filter((i) => i.category === "teacher_expiry").length,
    [expiredItems]
  );
  const expiringCarCount = useMemo(
    () => expiringSoonItems.filter((i) => i.category === "car_expiry").length,
    [expiringSoonItems]
  );
  const expiringTeacherCount = useMemo(
    () => expiringSoonItems.filter((i) => i.category === "teacher_expiry").length,
    [expiringSoonItems]
  );

  const eventItems = useMemo(
    () => rawEvents.filter((i) => isCategoryEnabledByPrefs(i.category, prefs)),
    [rawEvents, prefs]
  );

  const unreadEventIds = useMemo(
    () =>
      eventItems
        .filter((e) => !e.isRead && e.eventDbId)
        .map((e) => e.eventDbId as number),
    [eventItems]
  );

  const expiredCount = expiredItems.length;
  const expiringSoonCount = expiringSoonItems.length;
  const otherAlertCount = pendingItems.length + unreadEventIds.length;
  const badgeCount = expiredCount + expiringSoonCount + otherAlertCount;
  const hasExpired = expiredCount > 0;

  const handleClickItem = async (item: SystemNotificationItem) => {
    setOpen(false);
    // Chỉ đánh dấu đã đọc với thông báo sự kiện; thông báo hạn Xe & GV luôn ghim tới khi cập nhật hạn mới
    if (!item.pinned && !item.isRead && item.eventDbId) {
      setRawEvents((prev) =>
        prev.map((x) => (x.id === item.id ? { ...x, isRead: true } : x))
      );
      fetch("/api/notifications", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids: [item.eventDbId] }),
      }).catch(() => {});
    }
    router.push(item.linkUrl);
  };

  const handleMarkAllEventsRead = async () => {
    if (unreadEventIds.length === 0) return;
    setMarkingEvents(true);
    try {
      const res = await fetch("/api/notifications", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids: unreadEventIds }),
      });
      if (res.ok) {
        setRawEvents((prev) => prev.map((e) => ({ ...e, isRead: true })));
      }
    } finally {
      setMarkingEvents(false);
    }
  };

  if (!enabled) return null;

  const showCar = allowedFlags ? allowedFlags.car : true;
  const showTeacher = allowedFlags ? allowedFlags.teacher : true;
  const showAnyExpiry = showCar || showTeacher;

  const formatBreakdownText = (carCnt: number, teacherCnt: number) => {
    if (showCar && showTeacher) return `Xe: ${carCnt} • GV: ${teacherCnt}`;
    if (showCar) return `Xe: ${carCnt}`;
    if (showTeacher) return `GV: ${teacherCnt}`;
    return "";
  };

  const renderBreakdownJsx = (carCnt: number, teacherCnt: number) => {
    if (showCar && showTeacher) {
      return (
        <>
          Xe: <b>{carCnt}</b> • GV: <b>{teacherCnt}</b>
        </>
      );
    }
    if (showCar) {
      return (
        <>
          Xe: <b>{carCnt}</b>
        </>
      );
    }
    if (showTeacher) {
      return (
        <>
          GV: <b>{teacherCnt}</b>
        </>
      );
    }
    return null;
  };

  const effectiveTab =
    !showAnyExpiry && (tab === "expired" || tab === "expiring") ? "all" : tab;

  const visibleExpired =
    showAnyExpiry && (effectiveTab === "all" || effectiveTab === "expired")
      ? expiredItems
      : [];
  const visibleExpiring =
    showAnyExpiry && (effectiveTab === "all" || effectiveTab === "expiring")
      ? expiringSoonItems
      : [];
  const visiblePending =
    effectiveTab === "all" || effectiveTab === "pending" ? pendingItems : [];
  const visibleEvents =
    effectiveTab === "all" || effectiveTab === "events" ? eventItems : [];
  const hasVisibleItems =
    visibleExpired.length > 0 ||
    visibleExpiring.length > 0 ||
    visiblePending.length > 0 ||
    visibleEvents.length > 0;

  const emptyStateSubtitle = !showAnyExpiry
    ? "Thông báo khóa học, lịch thi và cập nhật thuộc phạm vi tài khoản của bạn sẽ hiển thị tại đây."
    : showCar && !showTeacher
      ? "Cảnh báo hạn Phương tiện, Phí DAT và lịch kiểm tra xe sẽ tự động hiện tại đây."
      : !showCar && showTeacher
        ? "Cảnh báo hạn GPLX của Đội ngũ Giáo viên sẽ tự động hiện tại đây."
        : "Mọi cảnh báo hạn Xe, Giáo viên, khóa mới và lịch thi sẽ tự động hiện tại đây.";

  const tooltipSummary = (() => {
    if (badgeCount === 0) return "Thông báo hệ thống";
    const parts: string[] = [];
    if (expiredCount > 0) {
      const b = formatBreakdownText(expiredCarCount, expiredTeacherCount);
      parts.push(`Đã quá hạn: ${expiredCount}${b ? ` (${b})` : ""}`);
    }
    if (expiringSoonCount > 0) {
      const b = formatBreakdownText(expiringCarCount, expiringTeacherCount);
      parts.push(`Sắp hết hạn: ${expiringSoonCount}${b ? ` (${b})` : ""}`);
    }
    if (pendingItems.length > 0) {
      parts.push(`Chờ duyệt/cấp quyền: ${pendingItems.length}`);
    }
    if (unreadEventIds.length > 0) {
      parts.push(`Sự kiện mới: ${unreadEventIds.length}`);
    }
    return parts.join(" • ");
  })();

  return (
    <div ref={dropdownRef} className="relative shrink-0">
      <button
        type="button"
        onClick={() => {
          const nextOpen = !open;
          setOpen(nextOpen);
          if (nextOpen) {
            window.dispatchEvent(
              new CustomEvent("dp-header-popover-open", { detail: "system" })
            );
            fetchNotifications();
          }
        }}
        className={`relative inline-flex items-center justify-center h-8 rounded-lg border text-xs font-semibold transition-all cursor-pointer gap-1.5 ${
          badgeCount > 0
            ? hasExpired
              ? "px-2 border-rose-300 bg-rose-50 text-rose-800 hover:bg-rose-100"
              : expiringSoonCount > 0
                ? "px-2 border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100"
                : "px-2 border-indigo-200 bg-indigo-50 text-indigo-800 hover:bg-indigo-100"
            : "w-8 sm:w-auto sm:px-2.5 border-slate-200/90 bg-white hover:bg-slate-50 text-slate-600 hover:text-slate-900"
        }`}
        title={tooltipSummary}
      >
        <Bell
          className={`w-4 h-4 shrink-0 ${
            badgeCount > 0
              ? hasExpired
                ? "text-rose-600"
                : expiringSoonCount > 0
                  ? "text-amber-600"
                  : "text-indigo-600"
              : "text-slate-400"
          }`}
        />
        {expiredCount > 0 && (
          <span
            className="inline-flex items-center justify-center min-w-[20px] h-[18px] px-1.5 rounded-full bg-rose-600 text-white text-[10.5px] font-extrabold leading-none tabular-nums"
            title={`Đã quá hạn: ${expiredCount}${
              formatBreakdownText(expiredCarCount, expiredTeacherCount)
                ? ` (${formatBreakdownText(expiredCarCount, expiredTeacherCount)})`
                : ""
            }`}
          >
            <span className="hidden lg:inline font-semibold mr-1">Quá hạn</span>
            <span>{expiredCount > 99 ? "99+" : expiredCount}</span>
          </span>
        )}
        {expiringSoonCount > 0 && (
          <span
            className="inline-flex items-center justify-center min-w-[20px] h-[18px] px-1.5 rounded-full bg-amber-500 text-white text-[10.5px] font-extrabold leading-none tabular-nums"
            title={`Sắp hết hạn: ${expiringSoonCount}${
              formatBreakdownText(expiringCarCount, expiringTeacherCount)
                ? ` (${formatBreakdownText(expiringCarCount, expiringTeacherCount)})`
                : ""
            }`}
          >
            <span className="hidden lg:inline font-semibold mr-1">Sắp hết hạn</span>
            <span>{expiringSoonCount > 99 ? "99+" : expiringSoonCount}</span>
          </span>
        )}
        {otherAlertCount > 0 && (
          <span
            className="inline-flex items-center justify-center min-w-[20px] h-[18px] px-1.5 rounded-full bg-indigo-600 text-white text-[10.5px] font-extrabold leading-none tabular-nums"
            title={`Chờ duyệt / sự kiện mới: ${otherAlertCount}`}
          >
            <span className="hidden xl:inline font-semibold mr-1">Mới</span>
            <span>{otherAlertCount > 99 ? "99+" : otherAlertCount}</span>
          </span>
        )}
      </button>

      {open && (
        <div className="fixed left-3 right-3 top-16 sm:absolute sm:left-auto sm:right-0 sm:top-full sm:mt-2 sm:w-[460px] rounded-2xl border border-slate-200 bg-white shadow-[0_20px_50px_-12px_rgba(15,23,42,0.28)] z-50 overflow-hidden">
          {/* Header */}
          <div className="px-4 py-3 bg-slate-900 text-white flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
              <Bell className="w-4 h-4 text-amber-400 shrink-0" />
              <span className="text-xs sm:text-sm font-bold truncate mr-1">
                Thông báo Hệ thống
              </span>
              {expiredCount > 0 && (
                <span className="px-1.5 py-0.5 rounded-full bg-rose-500 text-white text-[10.5px] font-extrabold tabular-nums">
                  Quá hạn {expiredCount}
                </span>
              )}
              {expiringSoonCount > 0 && (
                <span className="px-1.5 py-0.5 rounded-full bg-amber-400 text-slate-950 text-[10.5px] font-extrabold tabular-nums">
                  Sắp hết {expiringSoonCount}
                </span>
              )}
              {otherAlertCount > 0 && (
                <span className="px-1.5 py-0.5 rounded-full bg-indigo-500 text-white text-[10.5px] font-extrabold tabular-nums">
                  Khác {otherAlertCount}
                </span>
              )}
            </div>

            {unreadEventIds.length > 0 && (
              <button
                type="button"
                disabled={markingEvents}
                onClick={handleMarkAllEventsRead}
                className="text-[11px] font-semibold text-indigo-300 hover:text-white inline-flex items-center gap-1 shrink-0 cursor-pointer disabled:opacity-50"
                title="Đánh dấu đã đọc các thông báo sự kiện (cảnh báo hạn Xe & GV vẫn giữ cố định)"
              >
                <CheckCheck className="w-3.5 h-3.5" />
                <span>Đã đọc sự kiện</span>
              </button>
            )}
          </div>

          {/* Tóm tắt tách biệt 2 nhóm: Đã quá hạn & Sắp hết hạn */}
          {showAnyExpiry && (expiredCount > 0 || expiringSoonCount > 0) && (
            <div className="px-3 pt-2.5 pb-1 bg-slate-50 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setTab(effectiveTab === "expired" ? "all" : "expired")}
                className={`text-left px-3 py-2 rounded-xl border transition-all cursor-pointer ${
                  effectiveTab === "expired"
                    ? "bg-rose-600 text-white border-rose-600 shadow-xs"
                    : "bg-rose-50/80 border-rose-200/90 text-rose-900 hover:bg-rose-100/70"
                }`}
              >
                <div className="flex items-center justify-between gap-1.5">
                  <span className="text-[11px] font-bold inline-flex items-center gap-1">
                    <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
                    Đã quá hạn
                  </span>
                  <span className="text-base font-black tabular-nums leading-none">
                    {expiredCount}
                  </span>
                </div>
                <p
                  className={`text-[10.5px] mt-1 tabular-nums ${
                    effectiveTab === "expired" ? "text-rose-100" : "text-rose-700/90"
                  }`}
                >
                  {renderBreakdownJsx(expiredCarCount, expiredTeacherCount)}
                </p>
              </button>

              <button
                type="button"
                onClick={() => setTab(effectiveTab === "expiring" ? "all" : "expiring")}
                className={`text-left px-3 py-2 rounded-xl border transition-all cursor-pointer ${
                  effectiveTab === "expiring"
                    ? "bg-amber-600 text-white border-amber-600 shadow-xs"
                    : "bg-amber-50/80 border-amber-200/90 text-amber-950 hover:bg-amber-100/70"
                }`}
              >
                <div className="flex items-center justify-between gap-1.5">
                  <span className="text-[11px] font-bold inline-flex items-center gap-1">
                    <Clock className="w-3.5 h-3.5 shrink-0" />
                    Sắp hết hạn
                  </span>
                  <span className="text-base font-black tabular-nums leading-none">
                    {expiringSoonCount}
                  </span>
                </div>
                <p
                  className={`text-[10.5px] mt-1 tabular-nums ${
                    effectiveTab === "expiring" ? "text-amber-100" : "text-amber-800/90"
                  }`}
                >
                  {renderBreakdownJsx(expiringCarCount, expiringTeacherCount)}
                </p>
              </button>
            </div>
          )}

          {/* Bộ lọc nhanh */}
          <div className="px-3 py-2 bg-slate-50 border-b border-slate-100 flex flex-wrap items-center gap-1.5 text-xs">
            <button
              type="button"
              onClick={() => setTab("all")}
              className={`px-2.5 py-1 rounded-lg font-bold transition-colors cursor-pointer tabular-nums ${
                effectiveTab === "all"
                  ? "bg-slate-900 text-white"
                  : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-100"
              }`}
            >
              Tất cả ({pinnedItems.length + eventItems.length})
            </button>
            {showAnyExpiry && (
              <>
                <button
                  type="button"
                  onClick={() => setTab("expired")}
                  className={`px-2.5 py-1 rounded-lg font-bold transition-colors cursor-pointer inline-flex items-center gap-1 tabular-nums ${
                    effectiveTab === "expired"
                      ? "bg-rose-600 text-white"
                      : "bg-white border border-rose-200 text-rose-700 hover:bg-rose-50"
                  }`}
                >
                  <ShieldAlert className="w-3 h-3" />
                  <span>Quá hạn ({expiredCount})</span>
                </button>
                <button
                  type="button"
                  onClick={() => setTab("expiring")}
                  className={`px-2.5 py-1 rounded-lg font-bold transition-colors cursor-pointer inline-flex items-center gap-1 tabular-nums ${
                    effectiveTab === "expiring"
                      ? "bg-amber-600 text-white"
                      : "bg-white border border-amber-200 text-amber-800 hover:bg-amber-50"
                  }`}
                >
                  <Clock className="w-3 h-3" />
                  <span>Sắp hết hạn ({expiringSoonCount})</span>
                </button>
              </>
            )}
            {pendingItems.length > 0 && (
              <button
                type="button"
                onClick={() => setTab("pending")}
                className={`px-2.5 py-1 rounded-lg font-bold transition-colors cursor-pointer inline-flex items-center gap-1 tabular-nums ${
                  effectiveTab === "pending"
                    ? "bg-sky-600 text-white"
                    : "bg-white border border-sky-200 text-sky-700 hover:bg-sky-50"
                }`}
              >
                <Pin className="w-3 h-3" />
                <span>Chờ duyệt ({pendingItems.length})</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setTab("events")}
              className={`px-2.5 py-1 rounded-lg font-bold transition-colors cursor-pointer tabular-nums ${
                effectiveTab === "events"
                  ? "bg-indigo-600 text-white"
                  : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-100"
              }`}
            >
              Sự kiện ({unreadEventIds.length})
            </button>
          </div>

          {/* Danh sách thông báo */}
          <div className="max-h-[400px] overflow-y-auto divide-y divide-slate-100">
            {pinnedItems.length === 0 && eventItems.length === 0 ? (
              <div className="py-12 px-4 text-center space-y-1.5">
                <div className="w-10 h-10 rounded-full bg-slate-100 text-slate-400 flex items-center justify-center mx-auto">
                  <Sparkles className="w-5 h-5" />
                </div>
                <p className="text-xs sm:text-sm font-bold text-slate-700">
                  Hệ thống chưa có cảnh báo mới
                </p>
                <p className="text-xs text-slate-400">
                  {emptyStateSubtitle}
                </p>
              </div>
            ) : !hasVisibleItems ? (
              <div className="py-10 px-4 text-center space-y-1">
                <p className="text-xs sm:text-sm font-bold text-slate-700">
                  Không có mục nào trong nhóm này
                </p>
                <p className="text-xs text-slate-400">
                  Chọn thẻ lọc khác hoặc bấm &ldquo;Tất cả&rdquo; để xem toàn bộ thông báo.
                </p>
              </div>
            ) : (
              <>
                {/* NHÓM 1: ĐÃ QUÁ HẠN */}
                {visibleExpired.length > 0 && (
                  <div className="bg-rose-50/40 divide-y divide-rose-100/80">
                    <div className="px-3.5 py-1.5 bg-rose-100/80 text-[10.5px] font-extrabold uppercase tracking-wider text-rose-900 flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1">
                        <ShieldAlert className="w-3 h-3 text-rose-700" />
                        Đã quá hạn — Cần gia hạn / cập nhật ngay
                      </span>
                      <span className="tabular-nums">
                        {formatBreakdownText(expiredCarCount, expiredTeacherCount)}
                      </span>
                    </div>

                    {visibleExpired.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => handleClickItem(item)}
                        className="w-full text-left px-3.5 py-2.5 hover:bg-rose-50/90 transition-colors flex items-start gap-3 cursor-pointer"
                      >
                        {renderCategoryIcon(item.category, item.severity)}
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-extrabold truncate text-rose-700">
                              {item.title}
                            </span>
                            <span className="px-1.5 py-0.2 rounded text-[10px] font-bold shrink-0 bg-rose-100 text-rose-700 border border-rose-200">
                              {item.createdAtDisplay}
                            </span>
                          </div>
                          <p className="text-[11.5px] text-slate-600 mt-0.5 leading-snug">
                            {item.message}
                          </p>
                        </div>
                      </button>
                    ))}
                  </div>
                )}

                {/* NHÓM 2: SẮP HẾT HẠN */}
                {visibleExpiring.length > 0 && (
                  <div className="bg-amber-50/35 divide-y divide-amber-100/80">
                    <div className="px-3.5 py-1.5 bg-amber-100/70 text-[10.5px] font-extrabold uppercase tracking-wider text-amber-900 flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1">
                        <Clock className="w-3 h-3 text-amber-700" />
                        Sắp hết hạn — Chuẩn bị gia hạn
                      </span>
                      <span className="tabular-nums">
                        {formatBreakdownText(expiringCarCount, expiringTeacherCount)}
                      </span>
                    </div>

                    {visibleExpiring.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => handleClickItem(item)}
                        className="w-full text-left px-3.5 py-2.5 hover:bg-amber-50/90 transition-colors flex items-start gap-3 cursor-pointer"
                      >
                        {renderCategoryIcon(item.category, item.severity)}
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-extrabold truncate text-slate-900">
                              {item.title}
                            </span>
                            <span className="px-1.5 py-0.2 rounded text-[10px] font-bold shrink-0 bg-amber-100 text-amber-800 border border-amber-200">
                              {item.createdAtDisplay}
                            </span>
                          </div>
                          <p className="text-[11.5px] text-slate-600 mt-0.5 leading-snug">
                            {item.message}
                          </p>
                        </div>
                      </button>
                    ))}
                  </div>
                )}

                {/* NHÓM 3: CHỜ DUYỆT / CẤP QUYỀN */}
                {visiblePending.length > 0 && (
                  <div className="bg-sky-50/35 divide-y divide-sky-100/80">
                    <div className="px-3.5 py-1.5 bg-sky-100/70 text-[10.5px] font-extrabold uppercase tracking-wider text-sky-900 flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1">
                        <AlertTriangle className="w-3 h-3 text-sky-700" />
                        Đang chờ xét duyệt / cấp quyền
                      </span>
                      <span className="tabular-nums">{visiblePending.length}</span>
                    </div>

                    {visiblePending.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => handleClickItem(item)}
                        className="w-full text-left px-3.5 py-2.5 hover:bg-sky-50/80 transition-colors flex items-start gap-3 cursor-pointer"
                      >
                        {renderCategoryIcon(item.category, item.severity)}
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-extrabold truncate text-slate-900">
                              {item.title}
                            </span>
                            <span className="px-1.5 py-0.2 rounded text-[10px] font-bold shrink-0 bg-sky-100 text-sky-800 border border-sky-200">
                              {item.createdAtDisplay}
                            </span>
                          </div>
                          <p className="text-[11.5px] text-slate-600 mt-0.5 leading-snug">
                            {item.message}
                          </p>
                        </div>
                      </button>
                    ))}
                  </div>
                )}

                {/* NHÓM 4: THÔNG BÁO SỰ KIỆN PHÁT SINH */}
                {visibleEvents.length > 0 && (
                  <div className="divide-y divide-slate-100">
                    {tab === "all" && (visibleExpired.length > 0 || visibleExpiring.length > 0 || visiblePending.length > 0) && (
                      <div className="px-3.5 py-1.5 bg-slate-100/80 text-[10.5px] font-extrabold uppercase tracking-wider text-slate-600">
                        Hoạt động &amp; Lịch mới gần đây
                      </div>
                    )}
                    {visibleEvents.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => handleClickItem(item)}
                        className={`w-full text-left px-3.5 py-2.5 hover:bg-indigo-50/50 transition-colors flex items-start gap-3 cursor-pointer ${
                          item.isRead ? "bg-white opacity-75" : "bg-indigo-50/25"
                        }`}
                      >
                        {renderCategoryIcon(item.category, item.severity)}
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between gap-2">
                            <span
                              className={`text-xs truncate ${
                                item.isRead
                                  ? "font-semibold text-slate-700"
                                  : "font-extrabold text-slate-900"
                              }`}
                            >
                              {item.title}
                            </span>
                            {!item.isRead && (
                              <span className="w-2 h-2 rounded-full bg-indigo-600 shrink-0" />
                            )}
                          </div>
                          <p className="text-[11.5px] text-slate-600 mt-0.5 leading-snug line-clamp-2">
                            {item.message}
                          </p>
                          <p className="text-[10.5px] text-slate-400 mt-1 font-mono">
                            {item.createdAtDisplay}
                          </p>
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
