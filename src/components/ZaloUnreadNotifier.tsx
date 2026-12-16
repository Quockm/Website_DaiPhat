"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { usePathname, useRouter } from "next/navigation";
import {
  MessageSquareMore,
  CheckCheck,
  ExternalLink,
  X,
  ArrowRight,
} from "lucide-react";
import { canReceiveZaloAlerts, type RbacMatrixMap } from "@/lib/permissions";

export interface ZaloUnreadItem {
  zaloUserId: string;
  displayName: string;
  avatarUrl: string | null;
  linkedPhone: string | null;
  customerTag: string;
  preview: string;
  unreadCount: number;
  lastMessageAt: string | null;
}

function formatRelativeVi(isoStr: string | null): string {
  if (!isoStr) return "";
  const dt = new Date(isoStr);
  if (isNaN(dt.getTime())) return "";
  const diffSec = Math.max(0, Math.floor((Date.now() - dt.getTime()) / 1000));
  if (diffSec < 60) return "Vừa xong";
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)} phút trước`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)} giờ trước`;
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(dt.getDate())}-${pad(dt.getMonth() + 1)}-${dt.getFullYear()}`;
}

function playGentleMessageChime() {
  try {
    const AudioCtx =
      typeof window !== "undefined"
        ? window.AudioContext || (window as any).webkitAudioContext
        : null;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(740, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(987.77, ctx.currentTime + 0.12);
    gain.gain.setValueAtTime(0.06, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.32);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.33);
  } catch {
    // Bỏ qua nếu trình duyệt chặn tự phát âm thanh trước khi người dùng tương tác
  }
}

export function notifyZaloUnreadChanged() {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("zalo-unread-changed"));
  }
}

export default function ZaloUnreadNotifier({
  userRole = "Guest",
  rbacMatrix,
  zaloEnabled,
  onUnreadCountChange,
}: {
  userRole?: string;
  rbacMatrix?: RbacMatrixMap | null;
  zaloEnabled?: boolean;
  onUnreadCountChange?: (totalUnreadMessages: number) => void;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const enabled =
    typeof zaloEnabled === "boolean"
      ? zaloEnabled
      : canReceiveZaloAlerts(userRole, rbacMatrix);

  const [open, setOpen] = useState(false);
  const [portalBody, setPortalBody] = useState<HTMLElement | null>(null);
  const [unreadConversations, setUnreadConversations] = useState(0);
  const [unreadMessages, setUnreadMessages] = useState(0);
  const [items, setItems] = useState<ZaloUnreadItem[]>([]);
  const [markingAll, setMarkingAll] = useState(false);

  // Thẻ thông báo nổi góc dưới phải khi có tin nhắn chưa đọc / tin mới đến
  const [floatingPopup, setFloatingPopup] = useState<{
    mode: "initial" | "new";
    unreadConversations: number;
    unreadMessages: number;
    topItem: ZaloUnreadItem;
  } | null>(null);

  const dropdownRef = useRef<HTMLDivElement>(null);
  const hasInitializedRef = useRef(false);
  const lastSignatureRef = useRef<string>("");
  const lastCountRef = useRef<number>(0);
  const popupTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    setPortalBody(document.body);
  }, []);

  const showPopup = useCallback(
    (payload: {
      mode: "initial" | "new";
      unreadConversations: number;
      unreadMessages: number;
      topItem: ZaloUnreadItem;
    }) => {
      setFloatingPopup(payload);
      if (popupTimerRef.current) clearTimeout(popupTimerRef.current);
      popupTimerRef.current = setTimeout(() => {
        setFloatingPopup(null);
      }, 9500);
    },
    []
  );

  const fetchUnread = useCallback(async () => {
    if (!enabled) {
      setUnreadConversations(0);
      setUnreadMessages(0);
      setItems([]);
      onUnreadCountChange?.(0);
      return;
    }

    try {
      const res = await fetch("/api/zalo/unread", { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json();
      if (!data?.ok || !data.enabled) {
        setUnreadConversations(0);
        setUnreadMessages(0);
        setItems([]);
        onUnreadCountChange?.(0);
        return;
      }

      const nextConvCount = Number(data.unreadConversations || 0);
      const nextMsgCount = Number(data.unreadMessages || 0);
      const nextSig = String(data.latestSignature || "");
      const nextItems: ZaloUnreadItem[] = Array.isArray(data.items) ? data.items : [];

      setUnreadConversations(nextConvCount);
      setUnreadMessages(nextMsgCount);
      setItems(nextItems);
      onUnreadCountChange?.(nextMsgCount);

      const onInboxPage = pathname?.startsWith("/zalo-oa/inbox");

      if (!hasInitializedRef.current) {
        hasInitializedRef.current = true;
        lastSignatureRef.current = nextSig;
        lastCountRef.current = nextMsgCount;

        // Lần đầu mở ứng dụng: nếu có tin chưa đọc và không đang đứng ở trang Hộp thư -> hiện thông báo nhắc
        if (nextMsgCount > 0 && nextItems[0] && !onInboxPage) {
          showPopup({
            mode: "initial",
            unreadConversations: nextConvCount,
            unreadMessages: nextMsgCount,
            topItem: nextItems[0],
          });
        }
        return;
      }

      // Phát hiện có tin nhắn Zalo MỚI vừa gửi đến!
      const hasNewArrival =
        nextMsgCount > 0 &&
        nextItems[0] &&
        (nextMsgCount > lastCountRef.current ||
          (nextSig !== "" && nextSig !== lastSignatureRef.current && nextMsgCount >= lastCountRef.current));

      lastSignatureRef.current = nextSig;
      lastCountRef.current = nextMsgCount;

      if (hasNewArrival && !onInboxPage) {
        playGentleMessageChime();
        showPopup({
          mode: "new",
          unreadConversations: nextConvCount,
          unreadMessages: nextMsgCount,
          topItem: nextItems[0],
        });
      }

      if (nextMsgCount === 0) {
        setFloatingPopup(null);
      }
    } catch {
      // Ignore network hiccup
    }
  }, [enabled, onUnreadCountChange, pathname, showPopup]);

  // Lắng nghe tự động mỗi 10 giây + sự kiện đọc tin từ trang Hộp thư
  useEffect(() => {
    if (!enabled) {
      hasInitializedRef.current = false;
      setUnreadConversations(0);
      setUnreadMessages(0);
      setItems([]);
      setFloatingPopup(null);
      onUnreadCountChange?.(0);
      return;
    }

    fetchUnread();
    const interval = setInterval(fetchUnread, 10_000);
    const onChanged = () => {
      fetchUnread();
    };
    window.addEventListener("zalo-unread-changed", onChanged);
    return () => {
      clearInterval(interval);
      window.removeEventListener("zalo-unread-changed", onChanged);
    };
  }, [enabled, fetchUnread, onUnreadCountChange]);

  // Đóng dropdown khi click ra ngoài hoặc khi mở popover khác trên thanh Header
  useEffect(() => {
    const onOtherPopover = (e: Event) => {
      const detail = (e as CustomEvent<string>).detail;
      if (detail && detail !== "zalo") {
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

  const handleOpenConversation = (zaloUserId?: string) => {
    setOpen(false);
    setFloatingPopup(null);
    if (zaloUserId) {
      router.push(`/zalo-oa/inbox?user=${encodeURIComponent(zaloUserId)}`);
    } else {
      router.push("/zalo-oa/inbox");
    }
  };

  const handleMarkAllRead = async () => {
    setMarkingAll(true);
    try {
      const res = await fetch("/api/zalo/unread", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "mark_all_read" }),
      });
      if (res.ok) {
        setUnreadConversations(0);
        setUnreadMessages(0);
        setItems([]);
        setFloatingPopup(null);
        lastCountRef.current = 0;
        lastSignatureRef.current = "";
        onUnreadCountChange?.(0);
      }
    } finally {
      setMarkingAll(false);
    }
  };

  if (!enabled) return null;

  const stackContainer =
    portalBody && typeof document !== "undefined"
      ? document.getElementById("dp-floating-notifications-stack")
      : null;
  const floatingPortalTarget = stackContainer || portalBody;

  return (
    <>
      {/* 1. NÚT CHUÔNG TIN NHẮN ZALO OA TRÊN THANH HEADER */}
      <div ref={dropdownRef} className="relative shrink-0">
        <button
          type="button"
          onClick={() => {
            const nextOpen = !open;
            setOpen(nextOpen);
            if (nextOpen) {
              window.dispatchEvent(
                new CustomEvent("dp-header-popover-open", { detail: "zalo" })
              );
              fetchUnread();
            }
          }}
          className={`relative inline-flex items-center h-8 gap-1.5 rounded-lg border px-2.5 text-xs font-semibold transition-all cursor-pointer ${
            unreadMessages > 0
              ? "border-sky-300 bg-sky-50 text-sky-800 hover:bg-sky-100 shadow-2xs"
              : "border-slate-200/90 bg-white hover:bg-slate-50 text-slate-600 hover:text-slate-900"
          }`}
          title={
            unreadMessages > 0
              ? `Có ${unreadMessages} tin nhắn Zalo OA chưa đọc từ ${unreadConversations} khách hàng`
              : "Không có tin nhắn Zalo OA chưa đọc"
          }
        >
          <MessageSquareMore
            className={`w-4 h-4 shrink-0 ${
              unreadMessages > 0 ? "text-sky-600" : "text-slate-400"
            }`}
          />
          <span className="hidden md:inline">Zalo OA</span>

          {unreadMessages > 0 && (
            <span className="inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 rounded-full bg-rose-600 text-white text-[10.5px] font-extrabold leading-none shadow-2xs animate-pulse">
              {unreadMessages > 99 ? "99+" : unreadMessages}
            </span>
          )}
        </button>

        {/* BẢNG DROPDOWN DANH SÁCH KHÁCH NHẮN CHƯA ĐỌC */}
        {open && (
          <div className="fixed left-3 right-3 top-16 sm:absolute sm:left-auto sm:right-0 sm:top-full sm:mt-2 sm:w-[380px] rounded-2xl border border-slate-200 bg-white shadow-[0_20px_50px_-12px_rgba(15,23,42,0.25)] z-50 overflow-hidden">
            <div className="px-4 py-3 bg-slate-900 text-white flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <MessageSquareMore className="w-4 h-4 text-sky-400 shrink-0" />
                <span className="text-xs sm:text-sm font-bold truncate">
                  Tin nhắn Zalo OA chưa đọc
                </span>
                {unreadMessages > 0 && (
                  <span className="px-1.5 py-0.5 rounded-full bg-rose-600 text-white text-[10.5px] font-extrabold">
                    {unreadMessages}
                  </span>
                )}
              </div>

              {unreadMessages > 0 && (
                <button
                  type="button"
                  disabled={markingAll}
                  onClick={handleMarkAllRead}
                  className="text-[11px] font-semibold text-sky-300 hover:text-white inline-flex items-center gap-1 shrink-0 cursor-pointer disabled:opacity-50"
                  title="Đánh dấu tất cả hội thoại là đã đọc"
                >
                  <CheckCheck className="w-3.5 h-3.5" />
                  <span>Đã đọc hết</span>
                </button>
              )}
            </div>

            <div className="max-h-[340px] overflow-y-auto divide-y divide-slate-100">
              {items.length === 0 ? (
                <div className="py-10 px-4 text-center space-y-1.5">
                  <div className="w-10 h-10 rounded-full bg-slate-100 text-slate-400 flex items-center justify-center mx-auto">
                    <MessageSquareMore className="w-5 h-5" />
                  </div>
                  <p className="text-xs sm:text-sm font-bold text-slate-700">
                    Không có tin nhắn chưa đọc
                  </p>
                  <p className="text-xs text-slate-400">
                    Mọi tin nhắn khách hàng gửi vào Zalo OA sẽ hiển thị ngay tại đây.
                  </p>
                </div>
              ) : (
                items.map((item) => (
                  <button
                    key={item.zaloUserId}
                    type="button"
                    onClick={() => handleOpenConversation(item.zaloUserId)}
                    className="w-full text-left px-4 py-3 hover:bg-sky-50/60 transition-colors flex items-start gap-3 cursor-pointer"
                  >
                    <div className="relative shrink-0 mt-0.5">
                      {item.avatarUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={item.avatarUrl}
                          alt={item.displayName}
                          className="w-9 h-9 rounded-full object-cover border border-slate-200"
                        />
                      ) : (
                        <div className="w-9 h-9 rounded-full bg-gradient-to-br from-sky-500 to-indigo-600 text-white font-bold text-xs flex items-center justify-center uppercase">
                          {item.displayName.charAt(0)}
                        </div>
                      )}
                      <span className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-rose-500 ring-2 ring-white" />
                    </div>

                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs sm:text-[13px] font-bold text-slate-900 truncate">
                          {item.displayName}
                        </span>
                        <span className="text-[10.5px] text-slate-400 shrink-0">
                          {formatRelativeVi(item.lastMessageAt)}
                        </span>
                      </div>

                      <p className="text-xs text-slate-600 line-clamp-2 mt-0.5 leading-snug">
                        {item.preview || "[Tin nhắn mới]"}
                      </p>

                      <div className="flex items-center justify-between gap-2 mt-1.5">
                        <div className="flex items-center gap-1.5 min-w-0">
                          {item.linkedPhone && (
                            <span className="text-[10.5px] font-mono font-semibold text-indigo-600 bg-indigo-50 px-1.5 py-0.2 rounded">
                              {item.linkedPhone}
                            </span>
                          )}
                          {item.customerTag && item.customerTag !== "Chưa phân loại" && (
                            <span className="text-[10px] font-semibold text-amber-800 bg-amber-50 border border-amber-200 px-1.5 py-0.2 rounded truncate">
                              {item.customerTag}
                            </span>
                          )}
                        </div>

                        <span className="px-1.5 py-0.5 rounded-full bg-sky-600 text-white text-[10px] font-extrabold shrink-0">
                          {item.unreadCount} tin mới
                        </span>
                      </div>
                    </div>
                  </button>
                ))
              )}
            </div>

            <div className="px-4 py-2.5 bg-slate-50 border-t border-slate-100 flex items-center justify-between">
              <span className="text-[11px] text-slate-500">
                {unreadConversations > 0
                  ? `${unreadConversations} cuộc hội thoại chờ phản hồi`
                  : "Hộp thư Zalo OA"}
              </span>
              <button
                type="button"
                onClick={() => handleOpenConversation()}
                className="text-xs font-bold text-indigo-600 hover:text-indigo-800 inline-flex items-center gap-1 cursor-pointer"
              >
                <span>Mở Hộp thư</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* 2. THẺ THÔNG BÁO NỔI GÓC DƯỚI PHẢI KHI CÓ TIN NHẮN ZALO CHƯA ĐỌC / VỪA ĐẾN (TỰ ĐỘNG XẾP CHỒNG CÙNG TOAST ĐÀO TẠO) */}
      {floatingPopup &&
        floatingPortalTarget &&
        createPortal(
          <div
            className={`${
              stackContainer
                ? "pointer-events-auto w-full"
                : "fixed bottom-5 right-5 z-[95] w-[calc(100vw-2rem)] sm:w-[370px]"
            } rounded-2xl border border-sky-200 bg-white shadow-[0_20px_48px_-10px_rgba(2,132,199,0.28)] overflow-hidden animate-ui-in`}
          >
            <div className="px-3.5 py-2 bg-gradient-to-r from-sky-600 to-indigo-600 text-white flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <MessageSquareMore className="w-4 h-4 shrink-0" />
                <span className="text-xs font-extrabold truncate">
                  {floatingPopup.mode === "new"
                    ? "Tin nhắn Zalo OA mới vừa đến!"
                    : `Có ${floatingPopup.unreadMessages} tin nhắn Zalo OA chưa đọc`}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setFloatingPopup(null)}
                className="text-white/80 hover:text-white p-0.5 rounded cursor-pointer"
                title="Đóng thông báo"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            <div
              onClick={() => handleOpenConversation(floatingPopup.topItem.zaloUserId)}
              className="p-3.5 hover:bg-sky-50/50 transition-colors cursor-pointer flex items-start gap-3"
            >
              {floatingPopup.topItem.avatarUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={floatingPopup.topItem.avatarUrl}
                  alt={floatingPopup.topItem.displayName}
                  className="w-10 h-10 rounded-full object-cover border border-slate-200 shrink-0"
                />
              ) : (
                <div className="w-10 h-10 rounded-full bg-gradient-to-br from-sky-500 to-indigo-600 text-white font-bold text-sm flex items-center justify-center uppercase shrink-0">
                  {floatingPopup.topItem.displayName.charAt(0)}
                </div>
              )}

              <div className="flex-1 min-w-0">
                <p className="text-xs sm:text-sm font-extrabold text-slate-900 truncate">
                  {floatingPopup.topItem.displayName}
                </p>
                <p className="text-xs text-slate-600 line-clamp-2 mt-0.5 leading-relaxed">
                  {floatingPopup.topItem.preview || "Khách hàng vừa gửi tin nhắn mới qua Zalo OA."}
                </p>
                <div className="mt-2 flex items-center justify-between">
                  <span className="text-[11px] text-slate-400">
                    {floatingPopup.unreadConversations > 1
                      ? `Và ${floatingPopup.unreadConversations - 1} khách hàng khác chưa đọc`
                      : formatRelativeVi(floatingPopup.topItem.lastMessageAt)}
                  </span>
                  <span className="text-xs font-bold text-sky-700 inline-flex items-center gap-1">
                    Trả lời ngay <ArrowRight className="w-3.5 h-3.5" />
                  </span>
                </div>
              </div>
            </div>
          </div>,
          floatingPortalTarget
        )}
    </>
  );
}
