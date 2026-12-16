"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ShieldCheck,
  Send,
  Search,
  KeyRound,
  Copy,
  Check,
  RefreshCw,
  Ban,
  Trash2,
  CheckCircle2,
  Clock,
  Laptop,
  History,
  Sparkles,
  Loader2,
  X,
  RotateCcw,
} from "lucide-react";
import { ActionMenu } from "@/components/ui/action-menu";
import { notifySystemNotificationsChanged } from "@/components/SystemNotificationBell";

interface LoginDeviceRow {
  id: number;
  userId: number;
  username: string;
  fullName: string;
  userRole: string;
  boPhan: string | null;
  deviceCode: string;
  lanMac: string | null;
  clientIp: string;
  deviceInfo: string | null;
  status: "PENDING" | "OTP_ISSUED" | "TRUSTED" | "REJECTED" | "REVOKED";
  otpExpiresAtDisplay: string | null;
  otpIsExpired: boolean;
  otpAttempts: number;
  requestedAtDisplay: string;
  reviewedBy: string | null;
  reviewedAtDisplay: string | null;
  reviewNote: string | null;
  trustedAtDisplay: string | null;
  lastLoginAtDisplay: string | null;
  lastLoginIp: string | null;
}

interface LoginDeviceLogRow {
  id: number;
  actionType: string;
  userId: number;
  username: string;
  fullName: string;
  userRole: string;
  deviceCode: string;
  lanMac: string | null;
  clientIp: string;
  deviceInfo: string | null;
  actorName: string | null;
  details: string | null;
  createdAtDisplay: string;
}

interface IssuedOtpModalData {
  otpCode: string;
  expiresInMinutes: number;
  fullName: string;
  username: string;
  userRole: string;
  deviceCode: string;
}

export default function LoginSecurityTab({
  onPendingCountChange,
}: {
  onPendingCountChange?: (cnt: number) => void;
}) {
  const [loading, setLoading] = useState(true);
  const [savingSettings, setSavingSettings] = useState(false);
  const [detectingChat, setDetectingChat] = useState(false);
  const [testingTele, setTestingTele] = useState(false);
  const [busyDeviceId, setBusyDeviceId] = useState<number | null>(null);

  const [loginOtpEnabled, setLoginOtpEnabled] = useState(true);
  const [adminDeviceLockEnabled, setAdminDeviceLockEnabled] = useState(true);
  const [bindingAdminDevice, setBindingAdminDevice] = useState(false);
  const [telegramEnabled, setTelegramEnabled] = useState(false);
  const [botTokenInput, setBotTokenInput] = useState("");
  const [botTokenMasked, setBotTokenMasked] = useState("");
  const [hasBotToken, setHasBotToken] = useState(false);
  const [adminChatId, setAdminChatId] = useState("");
  const [pollerHealth, setPollerHealth] = useState<{
    running: boolean;
    lastPollAt: string | null;
    conflictPausedUntil: number;
    lastError: string | null;
  } | null>(null);

  const [devices, setDevices] = useState<LoginDeviceRow[]>([]);
  const [logs, setLogs] = useState<LoginDeviceLogRow[]>([]);
  const [filterTab, setFilterTab] = useState<
    "waiting" | "trusted" | "revoked" | "logs"
  >("waiting");
  const [searchQuery, setSearchQuery] = useState("");

  const [bannerMsg, setBannerMsg] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);

  const [issuedModal, setIssuedModal] = useState<IssuedOtpModalData | null>(
    null
  );
  const [copiedType, setCopiedType] = useState<"code" | "msg" | null>(null);

  const showBanner = (type: "ok" | "err", text: string) => {
    setBannerMsg({ type, text });
    setTimeout(() => setBannerMsg(null), 5000);
  };

  const applySettingsFromServer = (s: any) => {
    if (!s) return;
    setLoginOtpEnabled(Boolean(s.loginOtpEnabled));
    setAdminDeviceLockEnabled(Boolean(s.adminDeviceLockEnabled ?? true));
    setTelegramEnabled(Boolean(s.telegramEnabled));
    setBotTokenMasked(s.botTokenMasked || "");
    setHasBotToken(Boolean(s.hasBotToken));
    setAdminChatId(s.adminChatId || "");
  };

  const loadData = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      try {
        const res = await fetch("/api/admin/login-devices", {
          cache: "no-store",
        });
        const json = await res.json();
        if (json?.success) {
          // QUAN TRỌNG: Làm mới ngầm (silent=true) KHÔNG ghi đè lên các ô cấu hình/công tắc mà Admin đang chỉnh sửa!
          if (!silent) {
            applySettingsFromServer(json.settings);
          } else {
            setBotTokenMasked(json.settings.botTokenMasked || "");
            setHasBotToken(Boolean(json.settings.hasBotToken));
          }
          setPollerHealth(json.pollerHealth || null);

          const devList: LoginDeviceRow[] = json.devices || [];
          setDevices(devList);
          setLogs(json.logs || []);

          const waitingCnt = devList.filter(
            (d) => d.status === "PENDING"
          ).length;
          onPendingCountChange?.(waitingCnt);
        }
      } catch {
        // Ignore silent refresh error
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [onPendingCountChange]
  );

  useEffect(() => {
    loadData(false);
    const t = setInterval(() => loadData(true), 8000);
    return () => clearInterval(t);
  }, [loadData]);

  const counts = useMemo(() => {
    return {
      waiting: devices.filter(
        (d) => d.status === "PENDING" || d.status === "OTP_ISSUED"
      ).length,
      trusted: devices.filter((d) => d.status === "TRUSTED").length,
      revoked: devices.filter(
        (d) => d.status === "REVOKED" || d.status === "REJECTED"
      ).length,
    };
  }, [devices]);

  const filteredDevices = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return devices.filter((d) => {
      if (
        filterTab === "waiting" &&
        d.status !== "PENDING" &&
        d.status !== "OTP_ISSUED"
      ) {
        return false;
      }
      if (filterTab === "trusted" && d.status !== "TRUSTED") return false;
      if (
        filterTab === "revoked" &&
        d.status !== "REVOKED" &&
        d.status !== "REJECTED"
      ) {
        return false;
      }
      if (!q) return true;
      return (
        d.username.toLowerCase().includes(q) ||
        d.fullName.toLowerCase().includes(q) ||
        d.userRole.toLowerCase().includes(q) ||
        d.deviceCode.toLowerCase().includes(q) ||
        (d.lanMac || "").toLowerCase().includes(q) ||
        d.clientIp.toLowerCase().includes(q)
      );
    });
  }, [devices, filterTab, searchQuery]);

  const saveSettingsInternal = useCallback(
    async (overrides?: {
      loginOtpEnabled?: boolean;
      adminDeviceLockEnabled?: boolean;
      telegramEnabled?: boolean;
      adminChatId?: string;
    }) => {
      setSavingSettings(true);
      try {
        const nextLoginOtp = overrides?.loginOtpEnabled ?? loginOtpEnabled;
        const nextAdminLock =
          overrides?.adminDeviceLockEnabled ?? adminDeviceLockEnabled;
        const nextTeleEnabled = overrides?.telegramEnabled ?? telegramEnabled;
        const nextChatId = overrides?.adminChatId ?? adminChatId;

        const res = await fetch("/api/admin/login-devices", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "save_settings",
            loginOtpEnabled: nextLoginOtp,
            adminDeviceLockEnabled: nextAdminLock,
            telegramEnabled: nextTeleEnabled,
            botToken: botTokenInput.trim() ? botTokenInput.trim() : "***",
            adminChatId: nextChatId,
          }),
        });
        const json = await res.json();
        if (json.success) {
          setBotTokenInput("");
          if (json.settings) {
            applySettingsFromServer(json.settings);
          }
          if (json.pollerHealth) {
            setPollerHealth(json.pollerHealth);
          }
          showBanner("ok", json.message || "Đã lưu cấu hình thành công!");
          return true;
        } else {
          showBanner("err", json.error || "Không thể lưu cấu hình.");
          return false;
        }
      } catch {
        showBanner("err", "Lỗi kết nối máy chủ.");
        return false;
      } finally {
        setSavingSettings(false);
      }
    },
    [loginOtpEnabled, adminDeviceLockEnabled, telegramEnabled, botTokenInput, adminChatId]
  );

  const handleBindCurrentAdminDevice = async () => {
    if (
      !window.confirm(
        "Khóa cứng máy tính & trình duyệt hiện tại làm MÁY ADMIN DUY NHẤT?\nCác máy Admin khác (nếu có) sẽ bị thu hồi quyền ngay lập tức."
      )
    ) {
      return;
    }
    setBindingAdminDevice(true);
    try {
      const res = await fetch("/api/admin/login-devices", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "bind_current_admin_device" }),
      });
      const json = await res.json();
      if (json.success) {
        showBanner(
          "ok",
          json.message || "Đã khóa cứng máy hiện tại làm máy Admin duy nhất!"
        );
        await loadData(true);
      } else {
        showBanner("err", json.error || "Không thể khóa thiết bị Admin.");
      }
    } catch {
      showBanner("err", "Lỗi kết nối máy chủ.");
    } finally {
      setBindingAdminDevice(false);
    }
  };

  const handleSaveSettings = async () => {
    await saveSettingsInternal();
  };

  // Cho phép nút "Lưu Cấu Hình" ở góc trên cùng trang Cài đặt cũng lưu luôn tab này
  useEffect(() => {
    const onGlobalSave = () => {
      void saveSettingsInternal();
    };
    window.addEventListener("save-login-security-tab", onGlobalSave);
    return () =>
      window.removeEventListener("save-login-security-tab", onGlobalSave);
  }, [saveSettingsInternal]);

  const handleDetectChatId = async () => {
    setDetectingChat(true);
    try {
      const res = await fetch("/api/admin/login-devices", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "detect_chat_id",
          botToken: botTokenInput.trim() ? botTokenInput.trim() : "***",
        }),
      });
      const json = await res.json();
      if (json.success && json.chatId) {
        setAdminChatId(json.chatId);
        setTelegramEnabled(true);
        await saveSettingsInternal({
          telegramEnabled: true,
          adminChatId: json.chatId,
        });
        showBanner(
          "ok",
          `Đã nhận diện Chat ID ${json.chatId} (${
            json.senderDisplay || "Admin"
          }) và tự động bật lưu cấu hình Telegram Admin!`
        );
      } else {
        showBanner("err", json.error || "Chưa tìm thấy tin nhắn từ Bot.");
      }
    } catch {
      showBanner("err", "Không thể dò Chat ID lúc này.");
    } finally {
      setDetectingChat(false);
    }
  };

  const handleTestTelegram = async () => {
    setTestingTele(true);
    try {
      const res = await fetch("/api/admin/login-devices", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "test_telegram",
          botToken: botTokenInput.trim() ? botTokenInput.trim() : "***",
          adminChatId,
        }),
      });
      const json = await res.json();
      if (json.success) {
        showBanner(
          "ok",
          "Đã gửi tin nhắn kiểm tra tới Telegram Admin thành công!"
        );
      } else {
        showBanner("err", json.error || "Gửi thử Telegram thất bại.");
      }
    } catch {
      showBanner("err", "Lỗi kết nối khi gửi tin thử.");
    } finally {
      setTestingTele(false);
    }
  };

  const handleApproveIssueOtp = async (dev: LoginDeviceRow) => {
    setBusyDeviceId(dev.id);
    try {
      const res = await fetch("/api/admin/login-devices", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "approve_issue_otp",
          deviceId: dev.id,
        }),
      });
      const json = await res.json();
      if (json.success && json.otpCode) {
        setIssuedModal({
          otpCode: json.otpCode,
          expiresInMinutes: json.expiresInMinutes || 10,
          fullName: dev.fullName,
          username: dev.username,
          userRole: dev.userRole,
          deviceCode: dev.deviceCode,
        });
        notifySystemNotificationsChanged();
        await loadData(true);
      } else {
        showBanner("err", json.error || "Không thể cấp OTP.");
      }
    } catch {
      showBanner("err", "Lỗi kết nối máy chủ.");
    } finally {
      setBusyDeviceId(null);
    }
  };

  const handleDeviceAction = async (
    dev: LoginDeviceRow,
    action: "reject" | "revoke" | "restore_trust" | "delete"
  ) => {
    const confirmMessages: Record<typeof action, string> = {
      reject: `Từ chối yêu cầu đăng nhập trên máy ${dev.deviceCode} của ${dev.fullName} (${dev.username})?`,
      revoke: `Thu hồi quyền tin cậy của máy ${dev.deviceCode} (${dev.fullName})?\nPhiên đăng nhập trên máy đó sẽ bị đăng xuất ngay lập tức và phải xin OTP lại.`,
      restore_trust: `Cấp lại quyền tin cậy vĩnh viễn cho máy ${dev.deviceCode} của ${dev.fullName}?`,
      delete: `Xóa hoàn toàn bản ghi máy ${dev.deviceCode} (${dev.fullName})?`,
    };

    if (!window.confirm(confirmMessages[action])) return;

    setBusyDeviceId(dev.id);
    try {
      const res = await fetch("/api/admin/login-devices", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, deviceId: dev.id }),
      });
      const json = await res.json();
      if (json.success) {
        showBanner("ok", "Đã cập nhật trạng thái thiết bị thành công!");
        notifySystemNotificationsChanged();
        await loadData(true);
      } else {
        showBanner("err", json.error || "Không thể thực hiện thao tác.");
      }
    } catch {
      showBanner("err", "Lỗi kết nối máy chủ.");
    } finally {
      setBusyDeviceId(null);
    }
  };

  const copyOtpText = (mode: "code" | "msg") => {
    if (!issuedModal) return;
    const content =
      mode === "code"
        ? issuedModal.otpCode
        : `Mã OTP đăng nhập hệ thống Đại Phát cho tài khoản ${issuedModal.username} (Máy ${issuedModal.deviceCode}): ${issuedModal.otpCode} (hiệu lực ${issuedModal.expiresInMinutes} phút).`;
    navigator.clipboard?.writeText(content);
    setCopiedType(mode);
    setTimeout(() => setCopiedType(null), 2200);
  };

  if (loading) {
    return (
      <div className="bg-white rounded-xl border border-slate-200 p-12 flex justify-center text-slate-400">
        <Loader2 className="w-7 h-7 animate-spin" />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {bannerMsg && (
        <div
          className={`rounded-xl px-4 py-3 text-sm font-semibold border ${
            bannerMsg.type === "ok"
              ? "bg-emerald-50 border-emerald-200 text-emerald-800"
              : "bg-rose-50 border-rose-200 text-rose-800"
          }`}
        >
          {bannerMsg.text}
        </div>
      )}

      {/* Khối 1: Cấu hình Bảo mật OTP & Bot Telegram Admin (tách riêng hoàn toàn với Thuê xe) */}
      <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden">
        <div className="p-4 sm:p-5 bg-slate-50/70 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base sm:text-lg font-extrabold text-slate-900 flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-indigo-600" />
              Bảo mật OTP Thiết bị &amp; Bot Telegram Admin
            </h3>
            <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
              Khóa theo định danh máy tính (MAC-ID) cho mọi tài khoản khác
              Admin. Bot Telegram Admin hoàn toàn độc lập với Telegram Thuê xe.
            </p>
          </div>

          <button
            type="button"
            onClick={handleSaveSettings}
            disabled={savingSettings}
            className="h-9 inline-flex items-center gap-2 px-4 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:bg-indigo-400 text-white text-xs sm:text-sm font-bold shadow-xs cursor-pointer"
          >
            {savingSettings ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Check className="w-4 h-4" />
            )}
            Lưu cấu hình OTP &amp; Telegram
          </button>
        </div>

        <div className="p-4 sm:p-6 space-y-5">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/40 flex items-start justify-between gap-3">
              <div>
                <h4 className="font-bold text-slate-900 text-sm">
                  Bắt buộc OTP khi vào lần đầu / đổi máy
                </h4>
                <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                  Áp dụng cho tất cả tài khoản (trừ Admin). Máy đã xác thực đúng
                  OTP sẽ được <b>tin cậy vĩnh viễn</b> đến khi Admin thu hồi
                  (không khóa IP).
                </p>
              </div>
              <label className="relative cursor-pointer shrink-0 mt-0.5">
                <input
                  type="checkbox"
                  checked={loginOtpEnabled}
                  onChange={() => {
                    const nextVal = !loginOtpEnabled;
                    setLoginOtpEnabled(nextVal);
                    void saveSettingsInternal({ loginOtpEnabled: nextVal });
                  }}
                  className="sr-only peer"
                />
                <div className="w-11 h-6 bg-slate-200 rounded-full peer peer-checked:after:translate-x-full after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-indigo-600" />
              </label>
            </div>

            <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/40 flex items-start justify-between gap-3">
              <div>
                <h4 className="font-bold text-slate-900 text-sm">
                  Nhận thông báo &amp; Duyệt OTP qua Telegram Admin
                </h4>
                <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                  Gửi thông báo kèm nút <b>Xác nhận &amp; Cấp OTP</b> trực tiếp
                  trên Telegram riêng của Admin để lấy mã 6 số gửi nhân viên.
                </p>
              </div>
              <label className="relative cursor-pointer shrink-0 mt-0.5">
                <input
                  type="checkbox"
                  checked={telegramEnabled}
                  onChange={() => {
                    const nextVal = !telegramEnabled;
                    setTelegramEnabled(nextVal);
                    void saveSettingsInternal({ telegramEnabled: nextVal });
                  }}
                  className="sr-only peer"
                />
                <div className="w-11 h-6 bg-slate-200 rounded-full peer peer-checked:after:translate-x-full after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-emerald-600" />
              </label>
            </div>
          </div>

          <div className="p-4 rounded-xl border border-indigo-200/80 bg-indigo-50/40 flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <h4 className="font-bold text-slate-900 text-sm">
                  Khóa cứng thiết bị Admin duy nhất
                </h4>
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                    adminDeviceLockEnabled
                      ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                      : "bg-slate-100 text-slate-600 border-slate-200"
                  }`}
                >
                  {adminDeviceLockEnabled ? "Đang bật" : "Đang tắt"}
                </span>
              </div>
              <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                Chỉ cho phép tài khoản <b>Admin</b> đăng nhập từ đúng máy tính đã khóa cứng (tự khóa ở lần đăng nhập đầu tiên hoặc bấm nút bên cạnh). Mọi máy lạ đều bị chặn và cảnh báo Telegram (nhắn <code className="px-1 py-0.5 rounded bg-white border border-slate-200 font-mono text-[11px]">/unlock_admin</code> để mở khóa khi đổi máy).
              </p>
            </div>
            <div className="flex items-center gap-3 shrink-0">
              <button
                type="button"
                onClick={handleBindCurrentAdminDevice}
                disabled={bindingAdminDevice}
                className="h-9 px-3 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:bg-slate-500 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                {bindingAdminDevice ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Laptop className="w-3.5 h-3.5" />
                )}
                Khóa máy này làm máy Admin duy nhất
              </button>
              <label className="relative cursor-pointer shrink-0">
                <input
                  type="checkbox"
                  checked={adminDeviceLockEnabled}
                  onChange={() => {
                    const nextVal = !adminDeviceLockEnabled;
                    setAdminDeviceLockEnabled(nextVal);
                    void saveSettingsInternal({
                      adminDeviceLockEnabled: nextVal,
                    });
                  }}
                  className="sr-only peer"
                />
                <div className="w-11 h-6 bg-slate-200 rounded-full peer peer-checked:after:translate-x-full after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-indigo-600" />
              </label>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-1">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                Bot Token Telegram Admin (tạo riêng trên @BotFather)
              </label>
              <input
                type="password"
                value={botTokenInput}
                onChange={(e) => setBotTokenInput(e.target.value)}
                placeholder={
                  hasBotToken
                    ? `Đang lưu: ${botTokenMasked} (nhập mới nếu muốn đổi)`
                    : "VD: 7812345678:AAH..."
                }
                className="w-full h-10 px-3.5 border border-slate-200 rounded-lg text-sm font-mono bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                Admin Chat ID (có thể nhập nhiều ID cách nhau dấu phẩy)
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={adminChatId}
                  onChange={(e) => setAdminChatId(e.target.value)}
                  placeholder="VD: 123456789 hoặc -100987654321"
                  className="flex-1 h-10 px-3.5 border border-slate-200 rounded-lg text-sm font-mono bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                />
                <button
                  type="button"
                  onClick={handleDetectChatId}
                  disabled={detectingChat}
                  title="Mở Bot Telegram bấm /start rồi bấm nút này để tự điền Chat ID"
                  className="h-10 px-3 rounded-lg border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-bold whitespace-nowrap inline-flex items-center gap-1.5 cursor-pointer"
                >
                  {detectingChat ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Sparkles className="w-3.5 h-3.5" />
                  )}
                  Dò Chat ID
                </button>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100 text-xs">
            <div className="flex items-center gap-2 text-slate-500">
              <span
                className={`w-2 h-2 rounded-full ${
                  telegramEnabled && hasBotToken && adminChatId
                    ? "bg-emerald-500"
                    : "bg-slate-300"
                }`}
              />
              <span>
                Trạng thái lắng nghe nút bấm Telegram:{" "}
                <b className="text-slate-700">
                  {telegramEnabled && hasBotToken && adminChatId
                    ? pollerHealth?.lastError
                      ? `Cảnh báo (${pollerHealth.lastError})`
                      : "Đang trực tuyến"
                    : "Chưa bật / Chưa nhập đủ Token & Chat ID"}
                </b>
              </span>
            </div>

            <button
              type="button"
              onClick={handleTestTelegram}
              disabled={testingTele}
              className="h-8 px-3 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              {testingTele ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Send className="w-3.5 h-3.5 text-indigo-600" />
              )}
              Gửi tin nhắn Test Telegram Admin
            </button>
          </div>
        </div>
      </div>

      {/* Khối 2: Danh sách Thiết bị & Duyệt OTP / Thu hồi quyền */}
      <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden">
        <div className="p-4 sm:p-5 bg-slate-50/70 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setFilterTab("waiting")}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                filterTab === "waiting"
                  ? "bg-amber-500 text-white shadow-2xs"
                  : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-50"
              }`}
            >
              <Clock className="w-3.5 h-3.5" />
              Chờ duyệt ({counts.waiting})
            </button>

            <button
              type="button"
              onClick={() => setFilterTab("trusted")}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                filterTab === "trusted"
                  ? "bg-emerald-600 text-white shadow-2xs"
                  : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-50"
              }`}
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              Tin cậy ({counts.trusted})
            </button>

            <button
              type="button"
              onClick={() => setFilterTab("revoked")}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                filterTab === "revoked"
                  ? "bg-rose-600 text-white shadow-2xs"
                  : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-50"
              }`}
            >
              <Ban className="w-3.5 h-3.5" />
              Thu hồi ({counts.revoked})
            </button>

            <button
              type="button"
              onClick={() => setFilterTab("logs")}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                filterTab === "logs"
                  ? "bg-slate-800 text-white shadow-2xs"
                  : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-50"
              }`}
            >
              <History className="w-3.5 h-3.5" />
              Nhật ký ({logs.length})
            </button>
          </div>

          <div className="flex items-center gap-2">
            {filterTab !== "logs" && (
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Tìm nhân viên, MAC-ID, IP..."
                  className="h-8 pl-8 pr-3 rounded-lg border border-slate-200 bg-white text-xs focus:outline-none focus:border-indigo-500"
                />
              </div>
            )}

            <button
              type="button"
              onClick={() => loadData(false)}
              className="h-8 px-2.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Làm mới
            </button>
          </div>
        </div>

        {filterTab === "logs" ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase font-bold">
                <tr>
                  <th className="px-4 py-3">Thời gian</th>
                  <th className="px-4 py-3">Nhân sự</th>
                  <th className="px-4 py-3">MAC-ID Máy</th>
                  <th className="px-4 py-3">Sự kiện</th>
                  <th className="px-4 py-3">Chi tiết / Người duyệt</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {logs.length === 0 ? (
                  <tr>
                    <td
                      colSpan={5}
                      className="px-4 py-10 text-center text-slate-400"
                    >
                      Chưa có nhật ký xác thực OTP thiết bị nào.
                    </td>
                  </tr>
                ) : (
                  logs.map((l) => (
                    <tr key={l.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-2.5 font-mono text-slate-500 whitespace-nowrap">
                        {l.createdAtDisplay}
                      </td>
                      <td className="px-4 py-2.5">
                        <div className="font-bold text-slate-800">
                          {l.fullName}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {l.username} • {l.userRole}
                        </div>
                      </td>
                      <td className="px-4 py-2.5">
                        <span className="font-mono font-bold text-slate-700 bg-slate-100 px-2 py-0.5 rounded">
                          {l.deviceCode}
                        </span>
                        <div className="text-[11px] text-slate-400 mt-0.5">
                          IP: {l.clientIp}
                        </div>
                      </td>
                      <td className="px-4 py-2.5 font-bold text-indigo-700">
                        {l.actionType}
                      </td>
                      <td className="px-4 py-2.5 text-slate-600">
                        <div>{l.details}</div>
                        {l.actorName && (
                          <div className="text-[11px] text-slate-400">
                            Bởi: {l.actorName}
                          </div>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase font-bold">
                <tr>
                  <th className="px-4 py-3">Tài khoản nhân sự</th>
                  <th className="px-4 py-3">Định danh máy (MAC-ID)</th>
                  <th className="px-4 py-3">Trạng thái</th>
                  <th className="px-4 py-3">Thời gian / Hoạt động</th>
                  <th className="px-4 py-3 text-right">Thao tác Admin</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredDevices.length === 0 ? (
                  <tr>
                    <td
                      colSpan={5}
                      className="px-4 py-12 text-center text-slate-400"
                    >
                      Không có thiết bị nào trong mục này.
                    </td>
                  </tr>
                ) : (
                  filteredDevices.map((dev) => {
                    const isBusy = busyDeviceId === dev.id;
                    return (
                      <tr key={dev.id} className="hover:bg-slate-50/60">
                        <td className="px-4 py-3">
                          <div className="font-bold text-slate-900 text-sm">
                            {dev.fullName}
                          </div>
                          <div className="text-slate-500 mt-0.5">
                            <span className="font-mono font-semibold text-indigo-600">
                              {dev.username}
                            </span>{" "}
                            • {dev.userRole}
                            {dev.boPhan ? ` (${dev.boPhan})` : ""}
                          </div>
                        </td>

                        <td className="px-4 py-3">
                          <div className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-slate-100 border border-slate-200 font-mono font-bold text-slate-800">
                            <Laptop className="w-3.5 h-3.5 text-indigo-600" />
                            {dev.deviceCode}
                          </div>
                          {dev.lanMac && (
                            <div className="text-[11px] text-emerald-700 font-mono mt-0.5">
                              LAN MAC: {dev.lanMac}
                            </div>
                          )}
                          <div className="text-[11px] text-slate-500 mt-0.5">
                            {dev.deviceInfo || "Trình duyệt"} • IP:{" "}
                            <span className="font-mono">{dev.clientIp}</span>
                          </div>
                        </td>

                        <td className="px-4 py-3">
                          {dev.status === "PENDING" && (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-100 text-amber-800 font-bold">
                              <Clock className="w-3 h-3" />
                              Chờ Admin duyệt OTP
                            </span>
                          )}
                          {dev.status === "OTP_ISSUED" && (
                            <div>
                              <span
                                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full font-bold ${
                                  dev.otpIsExpired
                                    ? "bg-slate-100 text-slate-600"
                                    : "bg-indigo-100 text-indigo-800"
                                }`}
                              >
                                <KeyRound className="w-3 h-3" />
                                {dev.otpIsExpired
                                  ? "OTP đã hết hạn"
                                  : "Đã cấp OTP (chờ nhập)"}
                              </span>
                              {dev.otpExpiresAtDisplay && (
                                <div className="text-[11px] text-slate-500 mt-1">
                                  Hạn: {dev.otpExpiresAtDisplay} • Sai:{" "}
                                  {dev.otpAttempts}/5
                                </div>
                              )}
                            </div>
                          )}
                          {dev.status === "TRUSTED" && (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-800 font-bold">
                              <CheckCircle2 className="w-3 h-3" />
                              Tin cậy vĩnh viễn
                            </span>
                          )}
                          {(dev.status === "REVOKED" ||
                            dev.status === "REJECTED") && (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-rose-100 text-rose-800 font-bold">
                              <Ban className="w-3 h-3" />
                              {dev.status === "REVOKED"
                                ? "Đã thu hồi"
                                : "Đã từ chối"}
                            </span>
                          )}
                        </td>

                        <td className="px-4 py-3 text-slate-500 space-y-0.5">
                          <div>Yêu cầu: {dev.requestedAtDisplay}</div>
                          {dev.trustedAtDisplay && (
                            <div className="text-emerald-700 font-medium">
                              Kích hoạt: {dev.trustedAtDisplay}
                            </div>
                          )}
                          {dev.lastLoginAtDisplay && (
                            <div>
                              Vào gần nhất: {dev.lastLoginAtDisplay} (
                              {dev.lastLoginIp || dev.clientIp})
                            </div>
                          )}
                          {dev.reviewedBy && (
                            <div className="text-[11px] text-slate-400">
                              Duyệt bởi: {dev.reviewedBy}
                            </div>
                          )}
                        </td>

                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center justify-end gap-1.5">
                            {(dev.status === "PENDING" ||
                              dev.status === "OTP_ISSUED") && (
                              <>
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => handleApproveIssueOtp(dev)}
                                  className="h-8 px-3 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-bold inline-flex items-center gap-1.5 shadow-2xs cursor-pointer"
                                >
                                  <KeyRound className="w-3.5 h-3.5" />
                                  {dev.status === "OTP_ISSUED"
                                    ? "Cấp lại OTP"
                                    : "Duyệt & Lấy OTP"}
                                </button>
                                <ActionMenu
                                  iconOnly
                                  variant="ghost"
                                  label="Thao tác khác"
                                  items={[
                                    {
                                      key: "restore-trust",
                                      label: "Duyệt thẳng (không cần OTP)",
                                      icon: <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />,
                                      tone: "success",
                                      disabled: isBusy,
                                      onClick: () =>
                                        handleDeviceAction(dev, "restore_trust"),
                                    },
                                    {
                                      key: "reject",
                                      label: "Từ chối thiết bị",
                                      icon: <Ban className="w-3.5 h-3.5 text-rose-600" />,
                                      tone: "danger",
                                      disabled: isBusy,
                                      dividerBefore: true,
                                      onClick: () => handleDeviceAction(dev, "reject"),
                                    },
                                  ]}
                                />
                              </>
                            )}

                            {dev.status === "TRUSTED" && (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() =>
                                  handleDeviceAction(dev, "revoke")
                                }
                                className="h-8 px-3 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 font-bold inline-flex items-center gap-1.5 cursor-pointer"
                              >
                                <Ban className="w-3.5 h-3.5" />
                                Thu hồi quyền
                              </button>
                            )}

                            {(dev.status === "REVOKED" ||
                              dev.status === "REJECTED") && (
                              <>
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => handleApproveIssueOtp(dev)}
                                  className="h-8 px-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-bold inline-flex items-center gap-1 cursor-pointer"
                                >
                                  <KeyRound className="w-3.5 h-3.5" />
                                  Cấp OTP lại
                                </button>
                                <ActionMenu
                                  iconOnly
                                  variant="ghost"
                                  label="Thao tác khác"
                                  items={[
                                    {
                                      key: "reopen",
                                      label: "Mở lại tin cậy thẳng",
                                      icon: <RotateCcw className="w-3.5 h-3.5 text-emerald-600" />,
                                      tone: "success",
                                      disabled: isBusy,
                                      onClick: () =>
                                        handleDeviceAction(dev, "restore_trust"),
                                    },
                                    {
                                      key: "delete",
                                      label: "Xóa bản ghi thiết bị",
                                      icon: <Trash2 className="w-3.5 h-3.5 text-rose-600" />,
                                      tone: "danger",
                                      disabled: isBusy,
                                      dividerBefore: true,
                                      onClick: () => handleDeviceAction(dev, "delete"),
                                    },
                                  ]}
                                />
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Popup hiển thị mã OTP 6 số vừa tạo để Admin copy gửi nhân viên */}
      {issuedModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center">
                  <KeyRound className="w-5 h-5" />
                </div>
                <div>
                  <h4 className="font-extrabold text-slate-900 text-base">
                    Mã OTP Truy cập Đã Tạo
                  </h4>
                  <p className="text-xs text-slate-500">
                    Hiệu lực {issuedModal.expiresInMinutes} phút — Gửi mã này
                    cho nhân sự
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIssuedModal(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5 text-xs space-y-1.5">
              <div>
                Nhân sự:{" "}
                <b className="text-slate-900">{issuedModal.fullName}</b> (
                <span className="font-mono text-indigo-600">
                  {issuedModal.username}
                </span>{" "}
                • {issuedModal.userRole})
              </div>
              <div>
                MAC-ID Máy:{" "}
                <span className="font-mono font-bold text-slate-800">
                  {issuedModal.deviceCode}
                </span>
              </div>
            </div>

            <div className="rounded-2xl bg-indigo-50/80 border-2 border-indigo-200 py-5 px-4 text-center">
              <div className="text-[11px] font-bold uppercase tracking-wider text-indigo-600 mb-1">
                Mã OTP 6 chữ số
              </div>
              <div className="font-mono text-4xl font-black tracking-[0.35em] text-indigo-950 select-all">
                {issuedModal.otpCode}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => copyOtpText("code")}
                className="h-10 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                {copiedType === "code" ? (
                  <>
                    <Check className="w-4 h-4" /> Đã copy 6 số!
                  </>
                ) : (
                  <>
                    <Copy className="w-4 h-4" /> Copy mã 6 số
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() => copyOtpText("msg")}
                className="h-10 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                {copiedType === "msg" ? (
                  <>
                    <Check className="w-4 h-4 text-emerald-600" /> Đã copy câu
                    nhắn!
                  </>
                ) : (
                  <>
                    <Copy className="w-4 h-4" /> Copy câu nhắn Zalo
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
