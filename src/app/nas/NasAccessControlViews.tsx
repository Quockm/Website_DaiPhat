"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ShieldAlert,
  ShieldCheck,
  ShieldX,
  Laptop,
  Wifi,
  Clock,
  Send,
  RefreshCw,
  CheckCircle2,
  XCircle,
  Ban,
  History,
  Search,
  X,
  UserCheck,
  Loader2,
  Lock,
  Unlock,
  KeyRound,
  AlertTriangle,
} from "lucide-react";

export type NasDeviceStatus = "NONE" | "PENDING" | "APPROVED" | "REJECTED" | "REVOKED";

export interface NasDeniedPayload {
  accessStatus: NasDeviceStatus;
  reasonCode?: "NO_REQUEST" | "PENDING_APPROVAL" | "IP_CHANGED" | "REJECTED" | "REVOKED";
  message: string;
  account?: {
    id: number;
    username: string;
    fullName: string;
    role: string;
  };
  identity: {
    clientIp: string;
    deviceCode: string;
    lanMac: string | null;
    userAgentSummary: string;
  };
  record?: {
    id: number;
    deviceLabel: string;
    requestReason: string;
    approvedIp: string;
    strictIpMatch: boolean;
    requestedAtDisplay: string;
    reviewedBy: string | null;
    reviewedAtDisplay: string | null;
    reviewNote: string | null;
  } | null;
}

export interface NasAdminDeviceItem {
  id: number;
  userId: number;
  username: string;
  fullName: string;
  userRole: string;
  deviceCode: string;
  clientIp: string;
  lanMac: string | null;
  deviceLabel: string;
  deviceInfo: string;
  requestReason: string;
  strictIpMatch: boolean;
  status: NasDeviceStatus;
  requestedAt: string;
  reviewedBy: string | null;
  reviewedAt: string | null;
  reviewNote: string | null;
  lastAccessAt: string | null;
  lastAccessIp: string | null;
}

export interface NasAdminLogItem {
  id: number;
  actionType: string;
  userId: number;
  username: string;
  fullName: string;
  userRole: string;
  deviceCode: string;
  lanMac: string | null;
  clientIp: string;
  deviceInfo: string;
  actorAdmin: string | null;
  details: string;
  createdAt: string;
}

function normalizeVi(str: string): string {
  return str
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase();
}

/* =========================================================================
 * 1. MÀN HÌNH CHẶN & GỬI YÊU CẦU CẤP QUYỀN TRUY CẬP Ổ NAS (DÀNH CHO NON-ADMIN)
 * ========================================================================= */
export function NasAccessDeniedGate({
  denied,
  onApproved,
  onDeniedStateChange,
  onToast,
}: {
  denied: NasDeniedPayload;
  onApproved: () => void;
  onDeniedStateChange: (next: NasDeniedPayload) => void;
  onToast: (msg: string) => void;
}) {
  const [deviceLabel, setDeviceLabel] = useState(denied.record?.deviceLabel || "");
  const [requestReason, setRequestReason] = useState(
    denied.record?.requestReason || "Tra cứu hồ sơ lưu trữ & dữ liệu công việc trên Ổ NAS"
  );
  const [submitting, setSubmitting] = useState(false);
  const [checking, setChecking] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [editingWhilePending, setEditingWhilePending] = useState(false);

  useEffect(() => {
    if (denied.record?.deviceLabel && !deviceLabel) {
      setDeviceLabel(denied.record.deviceLabel);
    }
  }, [denied.record?.deviceLabel, deviceLabel]);

  const checkAccessStatus = useCallback(
    async (silent = false) => {
      if (!silent) setChecking(true);
      try {
        const res = await fetch("/api/nas/access", { cache: "no-store" });
        const data = await res.json();
        if (res.ok && data?.ok && data.access) {
          if (data.access.authorized) {
            onToast("Admin đã cấp quyền truy cập Ổ NAS cho máy tính này!");
            onApproved();
            return;
          }
          onDeniedStateChange({
            accessStatus: data.access.status,
            reasonCode: data.access.reasonCode,
            message: data.access.message || denied.message,
            account: data.access.account || denied.account,
            identity: data.access.identity || denied.identity,
            record: data.access.record || null,
          });
        }
      } catch {
        // Ignore background poll error
      } finally {
        if (!silent) setChecking(false);
      }
    },
    [denied.account, denied.identity, denied.message, onApproved, onDeniedStateChange, onToast]
  );

  // Tự động kiểm tra mỗi 7 giây khi đang ở trạng thái Chờ Admin phê duyệt
  useEffect(() => {
    if (denied.accessStatus !== "PENDING") return;
    const timer = setInterval(() => {
      checkAccessStatus(true);
    }, 7000);
    return () => clearInterval(timer);
  }, [denied.accessStatus, checkAccessStatus]);

  const handleSubmitRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!deviceLabel.trim()) {
      setErrorMsg("Vui lòng nhập Tên máy tính hoặc Vị trí bàn làm việc để Admin nhận diện.");
      return;
    }

    setSubmitting(true);
    setErrorMsg(null);
    try {
      const screenSpecs =
        typeof window !== "undefined" && window.screen
          ? `Màn hình ${window.screen.width}x${window.screen.height}`
          : "";

      const res = await fetch("/api/nas/access", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "request",
          deviceLabel: deviceLabel.trim(),
          requestReason: requestReason.trim(),
          clientSpecs: screenSpecs,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setErrorMsg(data.message || "Không thể gửi yêu cầu cấp quyền.");
        return;
      }

      setEditingWhilePending(false);
      onToast(data.message || "Đã gửi yêu cầu cấp quyền tới Admin!");
      if (data.access) {
        onDeniedStateChange({
          accessStatus: data.access.status,
          reasonCode: data.access.reasonCode,
          message: data.access.message,
          account: data.access.account || denied.account,
          identity: data.access.identity || denied.identity,
          record: data.access.record || null,
        });
      }
    } catch (err: any) {
      setErrorMsg(err?.message || "Lỗi kết nối khi gửi yêu cầu.");
    } finally {
      setSubmitting(false);
    }
  };

  const isPending = denied.accessStatus === "PENDING" && !editingWhilePending;
  const isIpChanged = denied.reasonCode === "IP_CHANGED";
  const isRejected = denied.accessStatus === "REJECTED";
  const isRevoked = denied.accessStatus === "REVOKED" && !isIpChanged;

  return (
    <div className="max-w-3xl mx-auto py-4 sm:py-6">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        {/* Banner Tiêu đề */}
        <div className="px-6 py-5 bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 text-white flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="w-12 h-12 rounded-2xl bg-indigo-500/20 border border-indigo-400/30 flex items-center justify-center shrink-0">
              <KeyRound className="w-6 h-6 text-indigo-300" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-extrabold tracking-tight">
                Kiểm Soát Quyền Truy Cập Ổ NAS Theo Máy Tính (IP / MAC)
              </h2>
              <p className="text-xs text-slate-300 mt-0.5">
                Tài khoản không phải Admin chỉ được phép truy cập Ổ NAS trên đúng máy tính và địa chỉ IP đã được Admin phê duyệt.
              </p>
            </div>
          </div>
        </div>

        <div className="p-5 sm:p-6 space-y-5">
          {/* Lưới thông tin Định danh Máy tính & IP hiện tại */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                Tài khoản đang đăng nhập
              </p>
              <p className="text-sm font-bold text-slate-900 mt-1">
                {denied.account?.fullName || "Nhân sự"}{" "}
                <span className="text-xs font-mono font-normal text-slate-500">
                  (@{denied.account?.username || "user"})
                </span>
              </p>
              <span className="inline-block mt-1 px-2 py-0.5 rounded text-[11px] font-semibold bg-indigo-50 text-indigo-700 border border-indigo-200">
                Vai trò: {denied.account?.role || "Nhân viên"}
              </span>
            </div>

            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                <Wifi className="w-3.5 h-3.5 text-indigo-600" />
                Địa chỉ IP mạng hiện tại
              </p>
              <p className="text-sm font-mono font-extrabold text-indigo-700 mt-1">
                {denied.identity.clientIp}
              </p>
              <p className="text-[11px] text-slate-500 mt-1 truncate">
                {denied.identity.userAgentSummary}
              </p>
            </div>

            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 sm:col-span-2 flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                  <Laptop className="w-3.5 h-3.5 text-indigo-600" />
                  Mã định danh Máy tính / MAC-ID
                </p>
                <div className="flex flex-wrap items-center gap-2 mt-1">
                  <span className="px-2.5 py-1 rounded-lg bg-slate-900 text-emerald-300 font-mono text-xs sm:text-sm font-bold tracking-wider">
                    {denied.identity.deviceCode}
                  </span>
                  {denied.identity.lanMac && (
                    <span className="px-2.5 py-1 rounded-lg bg-indigo-50 text-indigo-800 border border-indigo-200 font-mono text-xs font-bold">
                      MAC Vật lý: {denied.identity.lanMac}
                    </span>
                  )}
                </div>
              </div>
              <p className="text-[11.5px] text-slate-500 max-w-xs">
                Khi chuyển sang máy tính khác hoặc đổi mạng IP khác, hệ thống sẽ tự động khóa và yêu cầu cấp quyền lại.
              </p>
            </div>
          </div>

          {/* Trạng thái cảnh báo cụ thể */}
          {isIpChanged && (
            <div className="p-4 rounded-xl bg-amber-50 border border-amber-300 text-amber-900 flex items-start gap-3">
              <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
              <div className="text-xs sm:text-sm space-y-1">
                <p className="font-bold">Phát hiện truy cập từ Địa chỉ IP mới!</p>
                <p>
                  Máy tính này trước đó được Admin cấp quyền cho địa chỉ IP{" "}
                  <strong className="font-mono">{denied.record?.approvedIp}</strong>, nhưng hiện tại đang kết nối từ IP{" "}
                  <strong className="font-mono">{denied.identity.clientIp}</strong>. Vui lòng gửi lại yêu cầu xác nhận bên dưới.
                </p>
              </div>
            </div>
          )}

          {isRejected && (
            <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-900 flex items-start gap-3">
              <ShieldX className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
              <div className="text-xs sm:text-sm space-y-1">
                <p className="font-bold">Yêu cầu truy cập trước đó đã bị từ chối</p>
                <p>
                  {denied.record?.reviewNote
                    ? `Phản hồi từ Admin: "${denied.record.reviewNote}"`
                    : "Admin chưa chấp thuận yêu cầu truy cập từ thiết bị này."}
                  {denied.record?.reviewedBy ? ` (${denied.record.reviewedBy})` : ""}
                </p>
              </div>
            </div>
          )}

          {isRevoked && (
            <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-900 flex items-start gap-3">
              <Ban className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
              <div className="text-xs sm:text-sm space-y-1">
                <p className="font-bold">Quyền truy cập trên máy tính này đã bị thu hồi</p>
                <p>
                  {denied.record?.reviewNote
                    ? `Ghi chú thu hồi: "${denied.record.reviewNote}"`
                    : "Admin đã khóa quyền truy cập Ổ NAS của thiết bị này. Bạn có thể gửi yêu cầu cấp lại bên dưới."}
                </p>
              </div>
            </div>
          )}

          {errorMsg && (
            <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs sm:text-sm font-medium flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* TRẠNG THÁI CHỜ DUYỆT HOẶC FORM GỬI YÊU CẦU */}
          {isPending ? (
            <div className="p-5 rounded-2xl bg-amber-50/70 border border-amber-200 space-y-4">
              <div className="flex items-start gap-3.5">
                <div className="w-10 h-10 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
                  <Clock className="w-5 h-5 animate-pulse" />
                </div>
                <div className="space-y-1 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-sm sm:text-base font-extrabold text-amber-950">
                      Đang chờ Admin phê duyệt quyền truy cập
                    </h3>
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-200/70 text-amber-900">
                      <span className="w-1.5 h-1.5 rounded-full bg-amber-600 animate-ping" />
                      Tự động mở khóa khi được duyệt
                    </span>
                  </div>
                  <p className="text-xs sm:text-sm text-amber-800">
                    Yêu cầu của bạn đã được ghi nhận cho máy{" "}
                    <strong>{denied.record?.deviceLabel || "hiện tại"}</strong> (IP:{" "}
                    <span className="font-mono font-semibold">{denied.identity.clientIp}</span> • MAC-ID:{" "}
                    <span className="font-mono font-semibold">{denied.identity.deviceCode}</span>). Ngay khi Admin bấm{" "}
                    <strong>Allow (Cho phép)</strong>, màn hình Ổ NAS sẽ tự động mở ra.
                  </p>
                  {denied.record?.requestedAtDisplay && (
                    <p className="text-xs text-amber-700 pt-1">
                      Thời điểm gửi yêu cầu: <strong>{denied.record.requestedAtDisplay}</strong>
                    </p>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2.5 pt-2 border-t border-amber-200/70">
                <button
                  type="button"
                  disabled={checking}
                  onClick={() => checkAccessStatus(false)}
                  className="h-9 px-4 rounded-xl bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-2 shadow-xs cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${checking ? "animate-spin" : ""}`} />
                  <span>{checking ? "Đang kiểm tra..." : "Kiểm tra phê duyệt ngay"}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setEditingWhilePending(true)}
                  className="h-9 px-3.5 rounded-xl border border-amber-300 bg-white hover:bg-amber-50 text-amber-900 text-xs font-semibold cursor-pointer"
                >
                  Sửa thông tin máy / Gửi lại
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmitRequest} className="space-y-4 pt-1 border-t border-slate-100">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Tên máy tính / Vị trí làm việc <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={deviceLabel}
                  onChange={(e) => setDeviceLabel(e.target.value)}
                  placeholder="Ví dụ: Máy bàn Phòng Đào tạo - Bàn số 2, hoặc Laptop cá nhân..."
                  className="w-full h-10 px-3.5 rounded-xl border border-slate-300 focus:border-indigo-500 focus:outline-none text-sm text-slate-900"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Lý do / Nhu cầu truy cập Ổ NAS
                </label>
                <textarea
                  rows={2}
                  value={requestReason}
                  onChange={(e) => setRequestReason(e.target.value)}
                  placeholder="Nhập mục đích sử dụng để Admin xét duyệt..."
                  className="w-full p-3 rounded-xl border border-slate-300 focus:border-indigo-500 focus:outline-none text-sm text-slate-900 resize-none"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <p className="text-xs text-slate-500 flex items-center gap-1.5">
                  <ShieldAlert className="w-4 h-4 text-indigo-600 shrink-0" />
                  <span>Hệ thống sẽ lưu lịch sử IP, MAC-ID và tài khoản phê duyệt để đối soát bảo mật.</span>
                </p>

                <div className="flex items-center gap-2">
                  {editingWhilePending && (
                    <button
                      type="button"
                      onClick={() => setEditingWhilePending(false)}
                      className="h-10 px-4 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 cursor-pointer"
                    >
                      Hủy
                    </button>
                  )}
                  <button
                    type="submit"
                    disabled={submitting}
                    className="h-10 px-5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs sm:text-sm font-bold inline-flex items-center gap-2 shadow-xs cursor-pointer"
                  >
                    {submitting ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Send className="w-4 h-4" />
                    )}
                    <span>{submitting ? "Đang gửi yêu cầu..." : "Gửi yêu cầu cấp quyền truy cập"}</span>
                  </button>
                </div>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}

/* =========================================================================
 * 2. MODAL QUẢN TRỊ PHÊ DUYỆT THIẾT BỊ & LỊCH SỬ IP/MAC (DÀNH RIÊNG CHO ADMIN)
 * ========================================================================= */
export function NasAdminAccessModal({
  open,
  onClose,
  onPendingCountChange,
  onToast,
}: {
  open: boolean;
  onClose: () => void;
  onPendingCountChange: (count: number) => void;
  onToast: (msg: string) => void;
}) {
  const [activeTab, setActiveTab] = useState<"pending" | "devices" | "logs">("pending");
  const [loading, setLoading] = useState(false);
  const [processingId, setProcessingId] = useState<number | null>(null);
  const [devices, setDevices] = useState<NasAdminDeviceItem[]>([]);
  const [logs, setLogs] = useState<NasAdminLogItem[]>([]);
  const [searchText, setSearchText] = useState("");
  const [logActionFilter, setLogActionFilter] = useState<string>("ALL");

  // Lưu lựa chọn khóa IP và ghi chú cho từng thiết bị khi Admin chuẩn bị bấm Allow / Từ chối
  const [strictIpDrafts, setStrictIpDrafts] = useState<Record<number, boolean>>({});
  const [noteDrafts, setNoteDrafts] = useState<Record<number, string>>({});

  const loadOverview = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/nas/access?admin=1", { cache: "no-store" });
      const data = await res.json();
      if (res.ok && data?.ok && data.overview) {
        const devList: NasAdminDeviceItem[] = data.overview.devices || [];
        setDevices(devList);
        setLogs(data.overview.logs || []);
        const pCount = Number(data.overview.pendingCount || 0);
        onPendingCountChange(pCount);

        setStrictIpDrafts((prev) => {
          const next = { ...prev };
          for (const d of devList) {
            if (typeof next[d.id] !== "boolean") {
              next[d.id] = d.strictIpMatch;
            }
          }
          return next;
        });

        // Nếu không có yêu cầu chờ duyệt nào thì tự chuyển sang tab Danh sách Máy đã cấp phép để Admin tiện xem
        if (pCount === 0 && devList.length > 0) {
          setActiveTab((curr) => (curr === "pending" ? "devices" : curr));
        }
      }
    } catch {
      // Ignore
    } finally {
      setLoading(false);
    }
  }, [onPendingCountChange]);

  useEffect(() => {
    if (open) {
      loadOverview();
    }
  }, [open, loadOverview]);

  const handleReviewDecision = async (
    item: NasAdminDeviceItem,
    decision: "APPROVED" | "REJECTED" | "REVOKED",
    overrideStrictIp?: boolean
  ) => {
    setProcessingId(item.id);
    try {
      const strictIpMatch =
        typeof overrideStrictIp === "boolean"
          ? overrideStrictIp
          : strictIpDrafts[item.id] ?? item.strictIpMatch;
      const reviewNote = (noteDrafts[item.id] || "").trim();

      const res = await fetch("/api/nas/access", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "review",
          id: item.id,
          decision,
          strictIpMatch,
          reviewNote,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        onToast(data.message || "Không thể cập nhật trạng thái quyền.");
        return;
      }

      onToast(data.message || "Đã cập nhật phân quyền thiết bị!");
      if (data.overview) {
        setDevices(data.overview.devices || []);
        setLogs(data.overview.logs || []);
        onPendingCountChange(Number(data.overview.pendingCount || 0));
      } else {
        await loadOverview();
      }
    } catch (err: any) {
      onToast(err?.message || "Lỗi kết nối máy chủ.");
    } finally {
      setProcessingId(null);
    }
  };

  const pendingDevices = useMemo(
    () => devices.filter((d) => d.status === "PENDING"),
    [devices]
  );

  const filteredDevices = useMemo(() => {
    const q = normalizeVi(searchText.trim());
    if (!q) return devices;
    return devices.filter((d) =>
      normalizeVi(
        `${d.fullName} ${d.username} ${d.userRole} ${d.clientIp} ${d.deviceCode} ${d.lanMac || ""} ${d.deviceLabel}`
      ).includes(q)
    );
  }, [devices, searchText]);

  const filteredLogs = useMemo(() => {
    const q = normalizeVi(searchText.trim());
    return logs.filter((l) => {
      if (logActionFilter !== "ALL" && l.actionType !== logActionFilter) {
        return false;
      }
      if (!q) return true;
      return normalizeVi(
        `${l.fullName} ${l.username} ${l.clientIp} ${l.deviceCode} ${l.lanMac || ""} ${l.actorAdmin || ""} ${l.details}`
      ).includes(q);
    });
  }, [logs, searchText, logActionFilter]);

  if (!open) return null;

  const renderStatusBadge = (status: NasDeviceStatus) => {
    switch (status) {
      case "APPROVED":
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
            <CheckCircle2 className="w-3 h-3" />
            Đang cho phép (Allow)
          </span>
        );
      case "PENDING":
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-amber-50 text-amber-800 border border-amber-200">
            <Clock className="w-3 h-3" />
            Chờ duyệt
          </span>
        );
      case "REJECTED":
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-rose-50 text-rose-700 border border-rose-200">
            <XCircle className="w-3 h-3" />
            Đã từ chối
          </span>
        );
      case "REVOKED":
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-slate-100 text-slate-700 border border-slate-300">
            <Ban className="w-3 h-3" />
            Đã thu hồi
          </span>
        );
      default:
        return null;
    }
  };

  const renderLogActionBadge = (actionType: string) => {
    switch (actionType) {
      case "ADMIN_ALLOW":
        return (
          <span className="px-2 py-0.5 rounded text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
            Admin Cho phép
          </span>
        );
      case "ADMIN_REJECT":
        return (
          <span className="px-2 py-0.5 rounded text-[11px] font-bold bg-rose-50 text-rose-700 border border-rose-200">
            Admin Từ chối
          </span>
        );
      case "ADMIN_REVOKE":
        return (
          <span className="px-2 py-0.5 rounded text-[11px] font-bold bg-slate-200 text-slate-800">
            Admin Thu hồi
          </span>
        );
      case "REQUEST_ACCESS":
        return (
          <span className="px-2 py-0.5 rounded text-[11px] font-bold bg-amber-50 text-amber-800 border border-amber-200">
            Gửi yêu cầu
          </span>
        );
      case "BLOCKED_IP_CHANGE":
        return (
          <span className="px-2 py-0.5 rounded text-[11px] font-bold bg-orange-50 text-orange-700 border border-orange-200">
            Chặn đổi IP lạ
          </span>
        );
      case "ACCESS_SESSION":
        return (
          <span className="px-2 py-0.5 rounded text-[11px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200">
            Vào Ổ NAS
          </span>
        );
      default:
        return (
          <span className="px-2 py-0.5 rounded text-[11px] font-mono bg-slate-100 text-slate-600">
            {actionType}
          </span>
        );
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-2 sm:p-5">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-6xl h-[90vh] flex flex-col overflow-hidden">
        {/* Header Modal */}
        <div className="px-5 py-4 border-b border-slate-200 bg-slate-900 text-white flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-indigo-500/25 border border-indigo-400/30 flex items-center justify-center">
              <ShieldCheck className="w-5 h-5 text-emerald-400" />
            </div>
            <div>
              <h3 className="text-sm sm:text-base font-extrabold">
                Quản Trị Cấp Quyền Truy Cập Ổ NAS & Lịch Sử IP / MAC
              </h3>
              <p className="text-xs text-slate-300">
                Phê duyệt (Allow / Từ chối / Thu hồi) theo đúng máy tính & địa chỉ IP của từng nhân sự
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={loadOverview}
              disabled={loading}
              className="h-8 px-3 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin text-indigo-400" : ""}`} />
              <span>Làm mới</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="h-8 w-8 rounded-lg bg-slate-800 hover:bg-rose-600 flex items-center justify-center text-slate-300 hover:text-white transition-colors cursor-pointer"
              title="Đóng"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Thanh Tabs + Tìm kiếm */}
        <div className="px-5 py-3 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setActiveTab("pending")}
              className={`h-9 px-3.5 rounded-xl text-xs font-bold flex items-center gap-2 transition-all cursor-pointer ${
                activeTab === "pending"
                  ? "bg-indigo-600 text-white shadow-xs"
                  : "bg-white border border-slate-200 text-slate-700 hover:bg-slate-100"
              }`}
            >
              <UserCheck className="w-4 h-4" />
              <span>Yêu cầu chờ duyệt</span>
              {pendingDevices.length > 0 && (
                <span
                  className={`px-1.5 py-0.2 rounded-full text-[11px] font-extrabold ${
                    activeTab === "pending" ? "bg-amber-400 text-slate-950" : "bg-rose-600 text-white"
                  }`}
                >
                  {pendingDevices.length}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setActiveTab("devices")}
              className={`h-9 px-3.5 rounded-xl text-xs font-bold flex items-center gap-2 transition-all cursor-pointer ${
                activeTab === "devices"
                  ? "bg-indigo-600 text-white shadow-xs"
                  : "bg-white border border-slate-200 text-slate-700 hover:bg-slate-100"
              }`}
            >
              <Laptop className="w-4 h-4" />
              <span>Thiết bị đã đăng ký ({devices.length})</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab("logs")}
              className={`h-9 px-3.5 rounded-xl text-xs font-bold flex items-center gap-2 transition-all cursor-pointer ${
                activeTab === "logs"
                  ? "bg-indigo-600 text-white shadow-xs"
                  : "bg-white border border-slate-200 text-slate-700 hover:bg-slate-100"
              }`}
            >
              <History className="w-4 h-4" />
              <span>Lịch sử cho phép IP / MAC ({logs.length})</span>
            </button>
          </div>

          <div className="flex items-center gap-2 w-full sm:w-auto">
            {activeTab === "logs" && (
              <select
                value={logActionFilter}
                onChange={(e) => setLogActionFilter(e.target.value)}
                className="h-9 px-2.5 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 focus:outline-none focus:border-indigo-500"
              >
                <option value="ALL">Mọi sự kiện</option>
                <option value="ADMIN_ALLOW">Admin Cho phép (Allow)</option>
                <option value="REQUEST_ACCESS">Yêu cầu cấp quyền</option>
                <option value="ADMIN_REVOKE">Admin Thu hồi</option>
                <option value="ADMIN_REJECT">Admin Từ chối</option>
                <option value="BLOCKED_IP_CHANGE">Chặn đổi IP lạ</option>
                <option value="ACCESS_SESSION">Lịch sử vào NAS</option>
              </select>
            )}

            <div className="relative flex-1 sm:w-64">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
                placeholder="Tìm tên, tài khoản, IP, MAC..."
                className="w-full h-9 pl-8 pr-7 rounded-xl border border-slate-200 bg-white text-xs focus:outline-none focus:border-indigo-500"
              />
              {searchText && (
                <button
                  type="button"
                  onClick={() => setSearchText("")}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Nội dung chính của từng Tab */}
        <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-5 bg-slate-50/40">
          {loading && devices.length === 0 && logs.length === 0 ? (
            <div className="py-20 flex flex-col items-center justify-center gap-2 text-slate-400">
              <Loader2 className="w-7 h-7 animate-spin text-indigo-600" />
              <span className="text-xs font-medium text-slate-600">Đang tải danh sách thiết bị & lịch sử IP/MAC...</span>
            </div>
          ) : activeTab === "pending" ? (
            /* TAB 1: YÊU CẦU ĐANG CHỜ PHÊ DUYỆT */
            pendingDevices.length === 0 ? (
              <div className="py-16 text-center space-y-2 bg-white rounded-2xl border border-slate-200">
                <ShieldCheck className="w-10 h-10 text-emerald-500 mx-auto" />
                <p className="text-sm font-bold text-slate-800">
                  Hiện không có yêu cầu cấp quyền Ổ NAS nào đang chờ duyệt
                </p>
                <p className="text-xs text-slate-500">
                  Khi nhân sự đăng nhập từ máy tính mới và bấm xin quyền, yêu cầu sẽ hiển thị ngay tại đây.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {pendingDevices.map((item) => {
                  const strictChecked = strictIpDrafts[item.id] ?? item.strictIpMatch;
                  const isBusy = processingId === item.id;
                  return (
                    <div
                      key={item.id}
                      className="bg-white rounded-2xl border border-amber-200 shadow-xs p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                    >
                      <div className="space-y-2 flex-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-extrabold text-slate-900">
                            {item.fullName}
                          </span>
                          <span className="text-xs font-mono text-slate-500">
                            (@{item.username})
                          </span>
                          <span className="px-2 py-0.5 rounded text-[11px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200">
                            {item.userRole}
                          </span>
                          <span className="text-xs text-slate-400">• Gửi lúc {item.requestedAt}</span>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <span className="px-2.5 py-1 rounded-lg bg-slate-900 text-emerald-300 font-mono font-bold">
                            MAC-ID: {item.deviceCode}
                          </span>
                          {item.lanMac && (
                            <span className="px-2.5 py-1 rounded-lg bg-indigo-50 text-indigo-800 border border-indigo-200 font-mono font-bold">
                              MAC LAN: {item.lanMac}
                            </span>
                          )}
                          <span className="px-2.5 py-1 rounded-lg bg-sky-50 text-sky-800 border border-sky-200 font-mono font-bold">
                            IP: {item.clientIp}
                          </span>
                          <span className="text-slate-500">{item.deviceInfo}</span>
                        </div>

                        <div className="text-xs text-slate-700 bg-slate-50 rounded-xl p-3 border border-slate-100 space-y-1">
                          <p>
                            <strong className="text-slate-900">Tên máy / Vị trí:</strong>{" "}
                            {item.deviceLabel || "Chưa đặt tên"}
                          </p>
                          {item.requestReason && (
                            <p>
                              <strong className="text-slate-900">Lý do truy cập:</strong> {item.requestReason}
                            </p>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-col gap-2.5 lg:w-80 shrink-0 border-t lg:border-t-0 lg:border-l border-slate-100 pt-3 lg:pt-0 lg:pl-4">
                        <label className="flex items-start gap-2 text-xs text-slate-700 cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={strictChecked}
                            onChange={(e) =>
                              setStrictIpDrafts((prev) => ({
                                ...prev,
                                [item.id]: e.target.checked,
                              }))
                            }
                            className="mt-0.5 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                          />
                          <span>
                            <strong>Khóa chặt theo cả IP ({item.clientIp}) + Máy</strong>
                            <span className="block text-[11px] text-slate-500">
                              Bỏ tích nếu mạng văn phòng dùng IP động nhưng vẫn khóa cứng đúng máy tính này.
                            </span>
                          </span>
                        </label>

                        <input
                          type="text"
                          value={noteDrafts[item.id] || ""}
                          onChange={(e) =>
                            setNoteDrafts((prev) => ({ ...prev, [item.id]: e.target.value }))
                          }
                          placeholder="Ghi chú duyệt / lý do từ chối (tùy chọn)..."
                          className="w-full h-8 px-2.5 rounded-lg border border-slate-200 text-xs focus:outline-none focus:border-indigo-500"
                        />

                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleReviewDecision(item, "APPROVED")}
                            className="flex-1 h-9 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold flex items-center justify-center gap-1.5 shadow-xs cursor-pointer"
                          >
                            {isBusy ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <CheckCircle2 className="w-4 h-4" />
                            )}
                            <span>Cho phép (Allow)</span>
                          </button>

                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleReviewDecision(item, "REJECTED")}
                            className="h-9 px-3.5 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 disabled:opacity-50 text-rose-700 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                          >
                            <XCircle className="w-4 h-4" />
                            <span>Từ chối</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )
          ) : activeTab === "devices" ? (
            /* TAB 2: TẤT CẢ THIẾT BỊ ĐÃ CẤP PHÉP / ĐÃ THU HỒI */
            filteredDevices.length === 0 ? (
              <div className="py-16 text-center bg-white rounded-2xl border border-slate-200 text-xs sm:text-sm text-slate-500">
                Chưa có thiết bị nào khớp bộ lọc tìm kiếm.
              </div>
            ) : (
              <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                        <th className="py-3 px-3.5">Nhân sự</th>
                        <th className="py-3 px-3">Tên máy & Thiết bị</th>
                        <th className="py-3 px-3">IP & Mã MAC-ID</th>
                        <th className="py-3 px-3">Trạng thái & Người duyệt</th>
                        <th className="py-3 px-3">Truy cập cuối</th>
                        <th className="py-3 px-3.5 text-right">Thao tác Admin</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredDevices.map((d) => {
                        const isBusy = processingId === d.id;
                        return (
                          <tr key={d.id} className="hover:bg-slate-50/80">
                            <td className="py-3 px-3.5 align-top">
                              <p className="font-bold text-slate-900">{d.fullName}</p>
                              <p className="font-mono text-[11px] text-slate-500">@{d.username}</p>
                              <span className="inline-block mt-1 px-2 py-0.5 rounded text-[10.5px] font-semibold bg-slate-100 text-slate-700">
                                {d.userRole}
                              </span>
                            </td>

                            <td className="py-3 px-3 align-top max-w-[240px]">
                              <p className="font-bold text-slate-800">{d.deviceLabel || "—"}</p>
                              <p className="text-[11px] text-slate-500 mt-0.5">{d.deviceInfo}</p>
                              {d.requestReason && (
                                <p className="text-[11px] text-slate-400 italic mt-0.5 line-clamp-2">
                                  &ldquo;{d.requestReason}&rdquo;
                                </p>
                              )}
                            </td>

                            <td className="py-3 px-3 align-top space-y-1">
                              <div>
                                <span className="px-2 py-0.5 rounded bg-slate-900 text-emerald-300 font-mono text-[11px] font-bold">
                                  {d.deviceCode}
                                </span>
                              </div>
                              {d.lanMac && (
                                <div className="font-mono text-[11px] text-indigo-700 font-semibold">
                                  MAC: {d.lanMac}
                                </div>
                              )}
                              <div className="font-mono text-[11.5px] text-slate-700">
                                IP: <strong>{d.clientIp}</strong>
                              </div>
                              <div className="text-[10.5px] text-slate-500 flex items-center gap-1">
                                {d.strictIpMatch ? (
                                  <>
                                    <Lock className="w-3 h-3 text-amber-600" />
                                    <span>Khóa chặt IP + Máy</span>
                                  </>
                                ) : (
                                  <>
                                    <Unlock className="w-3 h-3 text-slate-400" />
                                    <span>Khóa Máy (cho phép đổi IP)</span>
                                  </>
                                )}
                              </div>
                            </td>

                            <td className="py-3 px-3 align-top space-y-1">
                              {renderStatusBadge(d.status)}
                              {d.reviewedBy && (
                                <p className="text-[11px] text-slate-500 mt-1">
                                  Bởi: <strong>{d.reviewedBy}</strong>
                                  {d.reviewedAt ? ` (${d.reviewedAt})` : ""}
                                </p>
                              )}
                              {d.reviewNote && (
                                <p className="text-[11px] text-rose-600">{d.reviewNote}</p>
                              )}
                            </td>

                            <td className="py-3 px-3 align-top font-mono text-[11px] text-slate-500">
                              {d.lastAccessAt ? (
                                <>
                                  <p className="text-slate-700 font-semibold">{d.lastAccessAt}</p>
                                  {d.lastAccessIp && <p>IP: {d.lastAccessIp}</p>}
                                </>
                              ) : (
                                "Chưa phát sinh"
                              )}
                            </td>

                            <td className="py-3 px-3.5 align-top text-right">
                              <div className="inline-flex flex-col items-end gap-1.5">
                                {d.status === "APPROVED" ? (
                                  <>
                                    <button
                                      type="button"
                                      disabled={isBusy}
                                      onClick={() => handleReviewDecision(d, "REVOKED")}
                                      className="h-7 px-2.5 rounded-lg bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                                    >
                                      <Ban className="w-3 h-3" />
                                      <span>Thu hồi quyền</span>
                                    </button>
                                    <button
                                      type="button"
                                      disabled={isBusy}
                                      onClick={() =>
                                        handleReviewDecision(d, "APPROVED", !d.strictIpMatch)
                                      }
                                      className="text-[11px] text-indigo-600 hover:underline font-medium cursor-pointer"
                                    >
                                      {d.strictIpMatch ? "Chuyển sang cho phép IP động" : "Bật lại khóa chặt IP"}
                                    </button>
                                  </>
                                ) : (
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => handleReviewDecision(d, "APPROVED")}
                                    className="h-7 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                                  >
                                    <CheckCircle2 className="w-3 h-3" />
                                    <span>Cho phép (Allow)</span>
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )
          ) : (
            /* TAB 3: LỊCH SỬ CẤP PHÉP & TRUY CẬP IP/MAC */
            filteredLogs.length === 0 ? (
              <div className="py-16 text-center bg-white rounded-2xl border border-slate-200 text-xs sm:text-sm text-slate-500">
                Chưa có bản ghi lịch sử IP/MAC nào khớp bộ lọc.
              </div>
            ) : (
              <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                        <th className="py-3 px-3.5 w-36">Thời gian</th>
                        <th className="py-3 px-3 w-36">Hành động</th>
                        <th className="py-3 px-3">Tài khoản</th>
                        <th className="py-3 px-3">Địa chỉ IP & MAC-ID</th>
                        <th className="py-3 px-3">Admin thực hiện</th>
                        <th className="py-3 px-3.5">Chi tiết lưu vết</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredLogs.map((log) => (
                        <tr key={log.id} className="hover:bg-slate-50/80">
                          <td className="py-2.5 px-3.5 font-mono text-[11.5px] text-slate-600 whitespace-nowrap">
                            {log.createdAt}
                          </td>
                          <td className="py-2.5 px-3 whitespace-nowrap">
                            {renderLogActionBadge(log.actionType)}
                          </td>
                          <td className="py-2.5 px-3">
                            <span className="font-bold text-slate-900">{log.fullName}</span>{" "}
                            <span className="font-mono text-[11px] text-slate-500">(@{log.username})</span>
                            <div className="text-[10.5px] text-slate-400">{log.userRole}</div>
                          </td>
                          <td className="py-2.5 px-3 font-mono text-[11px] space-y-0.5">
                            <div className="text-slate-800 font-bold">IP: {log.clientIp}</div>
                            <div className="text-emerald-700 font-semibold">MAC-ID: {log.deviceCode}</div>
                            {log.lanMac && <div className="text-indigo-600">LAN MAC: {log.lanMac}</div>}
                          </td>
                          <td className="py-2.5 px-3 text-slate-700 font-medium">
                            {log.actorAdmin || "—"}
                          </td>
                          <td className="py-2.5 px-3.5 text-slate-600 max-w-md">
                            <p>{log.details}</p>
                            {log.deviceInfo && (
                              <p className="text-[10.5px] text-slate-400 mt-0.5">{log.deviceInfo}</p>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )
          )}
        </div>
      </div>
    </div>
  );
}
