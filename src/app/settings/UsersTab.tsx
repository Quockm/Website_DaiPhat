"use client";

import { useState, useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import {
  Loader2,
  Plus,
  UserCircle,
  CheckCircle2,
  XCircle,
  X,
  KeyRound,
  ShieldCheck,
  Bell,
  ChevronDown,
  Lock,
  Unlock,
} from "lucide-react";
import { ActionMenu } from "@/components/ui/action-menu";
import {
  getUsers,
  createUser,
  toggleUserActive,
  updateUserDepartmentAndRole,
  updateUserNotificationFlags,
  resetUserPassword,
} from "@/actions/users";
import { ROLES, ROLE_META, normalizeRole } from "@/lib/permissions";
import {
  getDefaultUserNotificationFlags,
  type UserNotificationFlags,
} from "@/lib/notification-prefs";
import { notifySystemNotificationsChanged } from "@/components/SystemNotificationBell";

const BO_PHAN_OPTIONS = [
  "Quản trị hệ thống",
  "Ban Giám đốc",
  "Phòng Đào tạo",
  "Phòng Đào tạo - Tuyển sinh",
  "Tuyển sinh & Đào tạo Tiến Thành",
  "Bộ phận Khảo thí",
  "Tuyển sinh Văn phòng",
  "Tuyển sinh Sân",
  "Phòng Kế toán",
  "Phòng Nhân sự",
  "Đội xe",
  "Bộ phận Lưu trữ",
  "Bộ phận Tư vấn",
];

export default function UsersTab() {
  const [users, setUsers] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [selectedRoleInModal, setSelectedRoleInModal] = useState<string>("Tuyển sinh Văn phòng");
  const [selectedBoPhanInModal, setSelectedBoPhanInModal] = useState<string>("Tuyển sinh Văn phòng");

  // Đặt lại mật khẩu cho nhân sự
  const [resetTarget, setResetTarget] = useState<any | null>(null);
  const [newPassword, setNewPassword] = useState("");
  const [resetError, setResetError] = useState("");
  const [resetSaving, setResetSaving] = useState(false);

  const fetchUsers = async () => {
    setLoading(true);
    const data = await getUsers();
    setUsers(data);
    setLoading(false);
  };

  useEffect(() => {
    fetchUsers();
  }, []);

  const handleRoleChangeInModal = (newRole: string) => {
    setSelectedRoleInModal(newRole);
    const defaultDept = ROLE_META[newRole]?.defaultBoPhan;
    if (defaultDept) {
      setSelectedBoPhanInModal(defaultDept);
    }
  };

  const handleCreate = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setSaving(true);
    setError("");

    const formData = new FormData(e.currentTarget);
    const res = await createUser(formData);

    if (res.success) {
      setShowModal(false);
      fetchUsers();
    } else {
      setError(res.error || "Đã xảy ra lỗi");
    }
    setSaving(false);
  };

  const handleToggle = async (id: number, currentStatus: boolean) => {
    const res = await toggleUserActive(id, !currentStatus);
    if (!res.success && res.error) {
      alert(res.error);
      return;
    }
    fetchUsers();
  };

  const handleChangeRoleQuick = async (user: any, nextRole: string) => {
    const suggestedBoPhan =
      nextRole === "Tuyển sinh Sân"
        ? "Tuyển sinh Sân"
        : nextRole === "Tuyển sinh Văn phòng"
          ? "Tuyển sinh Văn phòng"
          : ROLE_META[nextRole]?.defaultBoPhan || user.BoPhanNhap || "Văn phòng";

    const res = await updateUserDepartmentAndRole(user.ID, nextRole, suggestedBoPhan);
    if (!res.success && res.error) {
      alert(res.error);
      return;
    }
    fetchUsers();
  };

  const handleChangeBoPhanQuick = async (user: any, nextBoPhan: string) => {
    const currentRole = normalizeRole(user.Role);
    const res = await updateUserDepartmentAndRole(user.ID, currentRole, nextBoPhan);
    if (!res.success && res.error) {
      alert(res.error);
      return;
    }
    fetchUsers();
  };

  const handleToggleUserNotif = async (
    user: any,
    key: keyof UserNotificationFlags
  ) => {
    const currentFlags: UserNotificationFlags =
      user.notifFlags ||
      getDefaultUserNotificationFlags(user.Role, user.Username, user.FullName);
    const nextFlags: UserNotificationFlags = {
      ...currentFlags,
      [key]: !currentFlags[key],
    };

    setUsers((prev) =>
      prev.map((row) =>
        row.ID === user.ID ? { ...row, notifFlags: nextFlags } : row
      )
    );

    const res = await updateUserNotificationFlags(user.ID, nextFlags);
    if (!res.success) {
      setUsers((prev) =>
        prev.map((row) =>
          row.ID === user.ID ? { ...row, notifFlags: currentFlags } : row
        )
      );
      alert(res.error || "Không thể cập nhật cấu hình thông báo.");
      return;
    }

    if (typeof window !== "undefined") {
      window.dispatchEvent(
        new CustomEvent("user-notif-flags-updated", {
          detail: { userId: user.ID, flags: nextFlags },
        })
      );
    }
    notifySystemNotificationsChanged();
  };

  const handleConfirmResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetTarget) return;
    setResetSaving(true);
    setResetError("");
    const res = await resetUserPassword(resetTarget.ID, newPassword);
    setResetSaving(false);
    if (res.success) {
      setResetTarget(null);
      setNewPassword("");
      alert(`Đã cập nhật mật khẩu mới cho tài khoản '${resetTarget.Username}'.`);
    } else {
      setResetError(res.error || "Không thể đổi mật khẩu.");
    }
  };

  return (
    <div className="w-full min-w-0">
      <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden">
        <div className="p-4 sm:p-5 bg-slate-50/70 border-b border-slate-200 flex flex-row flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <h3 className="text-base sm:text-lg font-extrabold text-slate-900">
              Quản lý Tài khoản &amp; Phân quyền Phòng ban
            </h3>
            <p className="text-xs sm:text-sm text-slate-500 font-medium mt-0.5">
              Cấp tài khoản theo đúng vai trò nghiệp vụ (<b>Admin</b>, <b>Ban Giám đốc</b>, <b>Đào tạo</b>, <b>Đào tạo - Tuyển sinh</b>, <b>Tuyển sinh VP/Sân</b>, <b>Nhân sự</b>, <b>Đội xe</b>, <b>Khảo thí</b>, <b>Kế toán</b>, <b>Lưu trữ</b>, <b>Tư vấn</b>).
            </p>
          </div>
          <button
            onClick={() => {
              setError("");
              setShowModal(true);
            }}
            className="h-9 bg-indigo-600 hover:bg-indigo-700 text-white px-4 rounded-lg text-xs sm:text-sm font-bold flex items-center gap-2 transition-colors shadow-xs shrink-0 whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-4 h-4 shrink-0" /> Tạo Tài khoản
          </button>
        </div>

        <div className="p-0 bg-white">
          {loading ? (
            <div className="p-8 flex justify-center text-slate-400">
              <Loader2 className="w-8 h-8 animate-spin text-indigo-600" />
            </div>
          ) : (
            <div className="max-h-[70dvh] overflow-auto bg-white">
              <table className="w-full text-left text-sm text-slate-600 whitespace-nowrap">
                <thead className="sticky top-0 z-10 bg-slate-50 text-xs font-bold text-slate-600 uppercase tracking-wider border-b border-slate-200 shadow-[0_1px_0_0_#e2e8f0]">
                  <tr>
                    <th className="px-4 py-3.5">Nhân sự</th>
                    <th className="px-4 py-3.5">Tên đăng nhập</th>
                    <th className="px-4 py-3.5">Nhóm quyền (RBAC)</th>
                    <th className="px-4 py-3.5">Bộ phận / Nguồn hồ sơ</th>
                    <th className="px-4 py-3.5">Thông báo hiển thị</th>
                    <th className="px-4 py-3.5">Trạng thái</th>
                    <th className="px-4 py-3.5 text-right">Thao tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {users.map((u) => {
                    const role = normalizeRole(u.Role);
                    const meta = ROLE_META[role];
                    const effectiveBoPhan =
                      u.BoPhanNhap || meta?.defaultBoPhan || "Văn phòng";

                    return (
                      <tr
                        key={u.ID}
                        className={`hover:bg-indigo-50/25 transition-colors ${
                          u.IsActive ? "bg-white" : "bg-slate-50/70 opacity-75"
                        }`}
                      >
                        <td className="px-4 py-3.5 font-bold text-slate-800">
                          <div className="flex items-center gap-2.5">
                            <UserCircle className="w-6 h-6 text-slate-400 shrink-0" />
                            <span>{u.FullName}</span>
                          </div>
                        </td>
                        <td className="px-4 py-3.5 font-mono text-xs font-semibold text-slate-700">
                          {u.Username}
                        </td>
                        <td className="px-4 py-3.5">
                          <select
                            value={role}
                            onChange={(e) => handleChangeRoleQuick(u, e.target.value)}
                            className={`h-8 rounded-lg px-2.5 text-xs font-bold border cursor-pointer ${
                              meta?.badgeClass || "bg-slate-100 text-slate-700 border-slate-200"
                            }`}
                          >
                            {ROLES.map((r) => (
                              <option key={r} value={r} className="bg-white text-slate-800">
                                {r}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="px-4 py-3.5">
                          <select
                            value={
                              BO_PHAN_OPTIONS.includes(effectiveBoPhan)
                                ? effectiveBoPhan
                                : "Tuyển sinh Văn phòng"
                            }
                            onChange={(e) => handleChangeBoPhanQuick(u, e.target.value)}
                            className="h-8 rounded-lg px-2.5 text-xs font-semibold border border-slate-200 bg-white text-slate-700 cursor-pointer"
                          >
                            {BO_PHAN_OPTIONS.map((bp) => (
                              <option key={bp} value={bp}>
                                {bp}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="px-4 py-3.5">
                          <UserNotifCell
                            user={u}
                            onToggle={(key) => handleToggleUserNotif(u, key)}
                          />
                        </td>
                        <td className="px-4 py-3.5">
                          {u.IsActive ? (
                            <span className="inline-flex items-center gap-1 text-emerald-600 font-bold text-xs">
                              <CheckCircle2 className="w-4 h-4 shrink-0" /> Hoạt động
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-rose-600 font-bold text-xs">
                              <XCircle className="w-4 h-4 shrink-0" /> Đã khóa
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3.5 text-right">
                          <ActionMenu
                            iconOnly
                            variant="ghost"
                            label="Thao tác tài khoản"
                            items={[
                              {
                                key: "reset-pass",
                                label: "Đổi mật khẩu",
                                icon: <KeyRound className="w-3.5 h-3.5 text-indigo-600" />,
                                tone: "primary",
                                onClick: () => {
                                  setResetTarget(u);
                                  setNewPassword("");
                                  setResetError("");
                                },
                              },
                              {
                                key: "toggle-active",
                                label: u.IsActive ? "Khóa tài khoản" : "Mở khóa tài khoản",
                                icon: u.IsActive ? (
                                  <Lock className="w-3.5 h-3.5 text-rose-600" />
                                ) : (
                                  <Unlock className="w-3.5 h-3.5 text-emerald-600" />
                                ),
                                tone: u.IsActive ? "danger" : "success",
                                dividerBefore: true,
                                onClick: () => handleToggle(u.ID, u.IsActive),
                              },
                            ]}
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* Modal Tạo tài khoản mới */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm">
          <div className="bg-white rounded-xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden">
            <div className="bg-slate-50 border-b border-slate-200 px-6 py-4 flex justify-between items-center">
              <div className="flex items-center gap-3">
                <div className="p-2 rounded-lg bg-indigo-50 text-indigo-600 border border-indigo-100 shrink-0">
                  <ShieldCheck className="w-5 h-5" />
                </div>
                <h3 className="font-bold text-base sm:text-lg text-slate-800">Tạo Tài khoản mới</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700 transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleCreate}>
              <div className="p-6 bg-white space-y-4">
                {error && (
                  <div className="p-3 bg-rose-50 text-rose-600 rounded-lg text-xs sm:text-sm font-semibold border border-rose-100 text-center">
                    {error}
                  </div>
                )}
                <div>
                  <label className="block text-xs sm:text-sm font-semibold text-slate-700 mb-1">
                    Họ và Tên nhân sự
                  </label>
                  <input
                    name="fullName"
                    required
                    className="w-full h-10 px-3.5 border border-slate-200 rounded-lg text-sm font-medium focus:ring-2 focus:ring-indigo-500 outline-none bg-white"
                    placeholder="VD: Nguyễn Văn A"
                  />
                </div>
                <div>
                  <label className="block text-xs sm:text-sm font-semibold text-slate-700 mb-1">
                    Tên đăng nhập
                  </label>
                  <input
                    name="username"
                    required
                    pattern="[a-zA-Z0-9._-]{3,50}"
                    className="w-full h-10 px-3.5 border border-slate-200 rounded-lg text-sm font-mono focus:ring-2 focus:ring-indigo-500 outline-none bg-white"
                    placeholder="VD: khaothi_dp hoặc tuyensinh_vp01"
                  />
                </div>
                <div>
                  <label className="block text-xs sm:text-sm font-semibold text-slate-700 mb-1">
                    Mật khẩu (tối thiểu 8 ký tự)
                  </label>
                  <input
                    name="password"
                    type="password"
                    minLength={8}
                    required
                    className="w-full h-10 px-3.5 border border-slate-200 rounded-lg text-sm font-medium focus:ring-2 focus:ring-indigo-500 outline-none bg-white"
                    placeholder="Tối thiểu 8 ký tự..."
                  />
                </div>
                <div>
                  <label className="block text-xs sm:text-sm font-semibold text-slate-700 mb-1">
                    Nhóm quyền nghiệp vụ
                  </label>
                  <select
                    name="role"
                    value={selectedRoleInModal}
                    onChange={(e) => handleRoleChangeInModal(e.target.value)}
                    className="w-full h-10 px-3.5 border border-slate-200 rounded-lg text-sm font-semibold focus:ring-2 focus:ring-indigo-500 outline-none bg-white"
                  >
                    {ROLES.map((r) => (
                      <option key={r} value={r}>
                        {ROLE_META[r]?.label || r}
                      </option>
                    ))}
                  </select>
                  {ROLE_META[selectedRoleInModal] && (
                    <p className="mt-1.5 text-[11px] text-slate-500 leading-snug">
                      {ROLE_META[selectedRoleInModal].summary}
                    </p>
                  )}
                </div>
                <div>
                  <label className="block text-xs sm:text-sm font-semibold text-slate-700 mb-1">
                    Bộ phận / Nhãn nguồn nhập hồ sơ
                  </label>
                  <select
                    name="boPhanNhap"
                    value={selectedBoPhanInModal}
                    onChange={(e) => setSelectedBoPhanInModal(e.target.value)}
                    className="w-full h-10 px-3.5 border border-slate-200 rounded-lg text-sm font-medium focus:ring-2 focus:ring-indigo-500 outline-none bg-white"
                  >
                    {BO_PHAN_OPTIONS.map((bp) => (
                      <option key={bp} value={bp}>
                        {bp}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="bg-slate-50 border-t border-slate-200 px-6 py-3.5 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-200/70 rounded-lg transition-colors cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 text-sm font-bold text-white bg-indigo-600 hover:bg-indigo-700 disabled:bg-indigo-400 rounded-lg transition-colors shadow-xs flex justify-center items-center gap-2 cursor-pointer"
                >
                  {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : "Lưu Tài khoản"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Đặt lại mật khẩu */}
      {resetTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm">
          <div className="bg-white rounded-xl border border-slate-200 shadow-2xl w-full max-w-sm overflow-hidden">
            <div className="bg-slate-50 border-b border-slate-200 px-5 py-3.5 flex justify-between items-center">
              <h3 className="font-bold text-sm sm:text-base text-slate-800">
                Đặt lại mật khẩu: <span className="text-indigo-700 font-mono">{resetTarget.Username}</span>
              </h3>
              <button
                type="button"
                onClick={() => setResetTarget(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleConfirmResetPassword}>
              <div className="p-5 space-y-3">
                {resetError && (
                  <div className="p-2.5 bg-rose-50 text-rose-600 rounded-lg text-xs font-semibold border border-rose-100">
                    {resetError}
                  </div>
                )}
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Mật khẩu mới (tối thiểu 8 ký tự)
                  </label>
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Nhập mật khẩu mới..."
                    className="w-full h-10 px-3.5 border border-slate-200 rounded-lg text-sm focus:ring-2 focus:ring-indigo-500 outline-none"
                  />
                </div>
              </div>
              <div className="bg-slate-50 border-t border-slate-200 px-5 py-3 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setResetTarget(null)}
                  className="px-3.5 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-200/70 rounded-lg cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={resetSaving}
                  className="px-4 py-1.5 text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg cursor-pointer"
                >
                  {resetSaving ? "Đang lưu..." : "Cập nhật mật khẩu"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

function UserNotifCell({
  user,
  onToggle,
}: {
  user: any;
  onToggle: (key: keyof UserNotificationFlags) => void;
}) {
  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState({ top: 0, left: 0 });
  const btnRef = useRef<HTMLButtonElement>(null);
  const popRef = useRef<HTMLDivElement>(null);

  const nf: UserNotificationFlags =
    user.notifFlags ||
    getDefaultUserNotificationFlags(user.Role, user.Username, user.FullName);

  const items: Array<{ key: keyof UserNotificationFlags; label: string }> = [
    { key: "car", label: "Cảnh báo hạn Xe" },
    { key: "teacher", label: "Cảnh báo hạn Giáo viên" },
    { key: "courseExam", label: "Khóa học & Lịch thi" },
    { key: "zalo", label: "Tin nhắn Zalo OA" },
  ];

  const activeCount = items.filter((i) => nf[i.key]).length;

  useEffect(() => {
    if (!open) return;
    const rect = btnRef.current?.getBoundingClientRect();
    if (rect) {
      const w = 220;
      const openUp = window.innerHeight - rect.bottom < 190 && rect.top > 190;
      setCoords({
        top: openUp ? rect.top - 178 : rect.bottom + 6,
        left: Math.max(8, Math.min(rect.left, window.innerWidth - w - 8)),
      });
    }
    const onDown = (e: MouseEvent) => {
      if (
        !btnRef.current?.contains(e.target as Node) &&
        !popRef.current?.contains(e.target as Node)
      ) {
        setOpen(false);
      }
    };
    const onClose = () => setOpen(false);
    document.addEventListener("mousedown", onDown);
    window.addEventListener("scroll", onClose, true);
    window.addEventListener("resize", onClose);
    return () => {
      document.removeEventListener("mousedown", onDown);
      window.removeEventListener("scroll", onClose, true);
      window.removeEventListener("resize", onClose);
    };
  }, [open]);

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        onClick={() => setOpen((v) => !v)}
        className={`h-7 px-2.5 rounded-lg border text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
          activeCount > 0
            ? "bg-indigo-50/80 text-indigo-700 border-indigo-200 hover:bg-indigo-100"
            : "bg-slate-50 text-slate-500 border-slate-200 hover:bg-slate-100"
        }`}
        title="Bấm để bật/tắt các nhóm thông báo hiển thị cho tài khoản này"
      >
        <Bell className="w-3.5 h-3.5 shrink-0" />
        <span className="tabular-nums">{activeCount}/4</span>
        <ChevronDown className="w-3 h-3 opacity-70" />
      </button>

      {open &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            ref={popRef}
            style={{ top: coords.top, left: coords.left, width: 220 }}
            className="fixed z-[70] rounded-xl border border-slate-200 bg-white shadow-xl p-2 space-y-1"
          >
            <div className="px-2 py-1 text-[10.5px] font-extrabold uppercase tracking-wider text-slate-400">
              Thông báo hiển thị
            </div>
            {items.map((item) => {
              const checked = nf[item.key];
              return (
                <label
                  key={item.key}
                  className="flex items-center gap-2 px-2 py-1.5 rounded-lg hover:bg-slate-50 cursor-pointer text-xs font-semibold text-slate-700"
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => onToggle(item.key)}
                    className="w-3.5 h-3.5 rounded text-indigo-600 focus:ring-indigo-500"
                  />
                  <span>{item.label}</span>
                </label>
              );
            })}
          </div>,
          document.body
        )}
    </>
  );
}
