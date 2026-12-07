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
  Sparkles,
} from "lucide-react";
import { useToast } from "@/components/ui/toast";
import type {
  NotificationCategory,
  SystemNotificationItem,
} from "@/lib/system-notifications";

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
}: {
  enabled: boolean;
}) {
  const router = useRouter();
  const { toast } = useToast();

  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<"all" | "expiry" | "events">("all");
  const [prefs, setPrefs] = useState<PushSettingsPrefs>(DEFAULT_PREFS);
  const [rawPinned, setRawPinned] = useState<SystemNotificationItem[]>([]);
  const [rawEvents, setRawEvents] = useState<SystemNotificationItem[]>([]);
  const [markingEvents, setMarkingEvents] = useState(false);

  const dropdownRef = useRef<HTMLDivElement>(null);
  const initializedRef = useRef(false);
  const lastEventIdRef = useRef<number>(0);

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

      setRawPinned(pList);
      setRawEvents(eList);

      const currentPrefs = readPushPrefsFromStorage();

      if (!initializedRef.current) {
        initializedRef.current = true;
        lastEventIdRef.current = latestId;

        // Nhắc 1 lần khi mở phiên làm việc nếu có Xe hoặc Giáo viên sắp hết hạn / quá hạn
        const activeCarAlerts = currentPrefs.carExpiry
          ? pList.filter((i) => i.category === "car_expiry").length
          : 0;
        const activeTeacherAlerts = currentPrefs.teacherExpiry
          ? pList.filter((i) => i.category === "teacher_expiry").length
          : 0;

        if (activeCarAlerts > 0 || activeTeacherAlerts > 0) {
          const sessionKey = `dp_expiry_toast_shown_${activeCarAlerts}_${activeTeacherAlerts}`;
          if (!sessionStorage.getItem(sessionKey)) {
            sessionStorage.setItem(sessionKey, "1");
            const parts: string[] = [];
            if (activeCarAlerts > 0) parts.push(`${activeCarAlerts} xe`);
            if (activeTeacherAlerts > 0) parts.push(`${activeTeacherAlerts} giáo viên`);
            toast({
              type: "warning",
              title: `Cảnh báo hạn: ${parts.join(" & ")} cần kiểm tra`,
              description:
                "Thông báo được lưu cố định tại chuông góc phải cho đến khi cập nhật hạn mới.",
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
            type: "info",
            title: newest.title,
            description: newest.message,
            durationMs: 6000,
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

  const badgeCount = pinnedItems.length + unreadEventIds.length;
  const hasExpired = pinnedItems.some((p) => p.severity === "expired");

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

  const showPinned = tab === "all" || tab === "expiry";
  const showEvents = tab === "all" || tab === "events";

  return (
    <div ref={dropdownRef} className="relative">
      <button
        type="button"
        onClick={() => {
          setOpen((v) => !v);
          if (!open) fetchNotifications();
        }}
        className={`relative inline-flex items-center justify-center h-8 w-8 sm:w-auto sm:px-2.5 rounded-lg border text-xs font-semibold transition-all cursor-pointer gap-1.5 ${
          badgeCount > 0
            ? hasExpired
              ? "border-rose-300 bg-rose-50 text-rose-800 hover:bg-rose-100"
              : "border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100"
            : "border-slate-200/90 bg-white hover:bg-slate-50 text-slate-600 hover:text-slate-900"
        }`}
        title={
          badgeCount > 0
            ? `Có ${pinnedItems.length} cảnh báo hạn/chờ duyệt và ${unreadEventIds.length} thông báo mới`
            : "Thông báo hệ thống"
        }
      >
        <Bell
          className={`w-4 h-4 shrink-0 ${
            badgeCount > 0
              ? hasExpired
                ? "text-rose-600"
                : "text-amber-600"
              : "text-slate-400"
          }`}
        />
        {badgeCount > 0 && (
          <span
            className={`inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 rounded-full text-white text-[10.5px] font-extrabold leading-none ${
              hasExpired ? "bg-rose-600" : "bg-amber-600"
            }`}
          >
            {badgeCount > 99 ? "99+" : badgeCount}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 mt-2 w-[calc(100vw-1.5rem)] sm:w-[420px] rounded-2xl border border-slate-200 bg-white shadow-[0_20px_50px_-12px_rgba(15,23,42,0.28)] z-50 overflow-hidden">
          {/* Header */}
          <div className="px-4 py-3 bg-slate-900 text-white flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <Bell className="w-4 h-4 text-amber-400 shrink-0" />
              <span className="text-xs sm:text-sm font-bold truncate">
                Thông báo Hệ thống
              </span>
              {badgeCount > 0 && (
                <span className="px-1.5 py-0.5 rounded-full bg-amber-500 text-slate-950 text-[10.5px] font-extrabold">
                  {badgeCount}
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

          {/* Bộ lọc nhanh */}
          <div className="px-3 py-2 bg-slate-50 border-b border-slate-100 flex items-center gap-1.5 text-xs">
            <button
              type="button"
              onClick={() => setTab("all")}
              className={`px-2.5 py-1 rounded-lg font-bold transition-colors cursor-pointer ${
                tab === "all"
                  ? "bg-slate-900 text-white"
                  : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-100"
              }`}
            >
              Tất cả ({pinnedItems.length + eventItems.length})
            </button>
            <button
              type="button"
              onClick={() => setTab("expiry")}
              className={`px-2.5 py-1 rounded-lg font-bold transition-colors cursor-pointer flex items-center gap-1 ${
                tab === "expiry"
                  ? "bg-amber-600 text-white"
                  : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-100"
              }`}
            >
              <Pin className="w-3 h-3" />
              <span>Hạn Xe/GV &amp; Duyệt ({pinnedItems.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setTab("events")}
              className={`px-2.5 py-1 rounded-lg font-bold transition-colors cursor-pointer ${
                tab === "events"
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
                  Mọi cảnh báo hạn Xe, Giáo viên, khóa mới và lịch thi sẽ tự động hiện tại đây.
                </p>
              </div>
            ) : (
              <>
                {/* NHÓM 1: CẢNH BÁO CỐ ĐỊNH (XE & GV SẮP HẾT HẠN / KHÓA CHỜ DUYỆT) */}
                {showPinned && pinnedItems.length > 0 && (
                  <div className="bg-amber-50/35 divide-y divide-amber-100/80">
                    <div className="px-3.5 py-1.5 bg-amber-100/60 text-[10.5px] font-extrabold uppercase tracking-wider text-amber-900 flex items-center justify-between">
                      <span className="inline-flex items-center gap-1">
                        <AlertTriangle className="w-3 h-3 text-amber-700" />
                        Ghim cố định — Chỉ tắt khi cập nhật hạn mới / duyệt xong
                      </span>
                      <span>{pinnedItems.length}</span>
                    </div>

                    {pinnedItems.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => handleClickItem(item)}
                        className="w-full text-left px-3.5 py-2.5 hover:bg-amber-50/90 transition-colors flex items-start gap-3 cursor-pointer"
                      >
                        {renderCategoryIcon(item.category, item.severity)}
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between gap-2">
                            <span
                              className={`text-xs font-extrabold truncate ${
                                item.severity === "expired"
                                  ? "text-rose-700"
                                  : "text-slate-900"
                              }`}
                            >
                              {item.title}
                            </span>
                            <span
                              className={`px-1.5 py-0.2 rounded text-[10px] font-bold shrink-0 ${
                                item.severity === "expired"
                                  ? "bg-rose-100 text-rose-700 border border-rose-200"
                                  : "bg-amber-100 text-amber-800 border border-amber-200"
                              }`}
                            >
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

                {/* NHÓM 2: THÔNG BÁO SỰ KIỆN PHÁT SINH */}
                {showEvents && eventItems.length > 0 && (
                  <div className="divide-y divide-slate-100">
                    {showPinned && pinnedItems.length > 0 && (
                      <div className="px-3.5 py-1.5 bg-slate-100/80 text-[10.5px] font-extrabold uppercase tracking-wider text-slate-600">
                        Hoạt động &amp; Lịch mới gần đây
                      </div>
                    )}
                    {eventItems.map((item) => (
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
