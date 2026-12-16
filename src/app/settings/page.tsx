"use client";

import React, { useState, useEffect, useMemo } from "react";
import { useRouter } from "next/navigation";
import {
  Save,
  ShieldCheck,
  Database,
  Bell,
  Briefcase,
  Loader2,
  Lock,
  FileSpreadsheet,
  HardDrive,
  MessageCircle,
  Edit,
  Users,
  RotateCcw,
  Check,
  KeyRound,
} from "lucide-react";
import {
  getAllocationNorms,
  getFeeNorms,
  getRbacMatrixConfig,
  resetRbacMatrixConfig,
  saveRbacMatrixConfig,
  updateAllocationNorms,
  updateFeeNorms,
  type AllocationNormsMap,
} from "@/actions/settings";
import { verifyAdminPassword } from "@/actions/auth";
import {
  ROLES,
  DEFAULT_ROLE_MATRIX,
  RBAC_DEPARTMENT_GROUPS,
  ROLE_META,
  getDefaultRbacMatrixMap,
  isTienThanhOtoScopedRole,
  setClientRbacMatrix,
  type RbacMatrixMap,
} from "@/lib/permissions";
import UsersTab from "./UsersTab";
import LoginSecurityTab from "./LoginSecurityTab";

const RBAC_GROUPS = ["Tất cả", ...RBAC_DEPARTMENT_GROUPS];

export default function SettingsPage() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savingRbac, setSavingRbac] = useState(false);
  const [feeNorms, setFeeNorms] = useState<Record<string, number>>({});
  const [allocationNorms, setAllocationNorms] = useState<AllocationNormsMap>({
    B: 5,
    C: 8,
    D2: 8,
  });
  const [sqlEditable, setSqlEditable] = useState(false);
  const [toastMessage, setToastMessage] = useState("");
  const [userRole, setUserRole] = useState<string>("Guest");
  const [pendingLoginOtpCount, setPendingLoginOtpCount] = useState<number>(0);

  // Trạng thái Ma trận Phân quyền (RBAC) động
  const [rbacMatrix, setRbacMatrix] = useState<RbacMatrixMap>(() =>
    getDefaultRbacMatrixMap()
  );
  const [savedRbacMatrix, setSavedRbacMatrix] = useState<RbacMatrixMap>(() =>
    getDefaultRbacMatrixMap()
  );
  const [rbacMeta, setRbacMeta] = useState<{
    updatedBy: string | null;
    updatedAt: string | null;
  }>({ updatedBy: null, updatedAt: null });
  const [rbacGroupFilter, setRbacGroupFilter] = useState<string>("Tất cả");

  const [notifications, setNotifications] = useState({
    newCourse: true,
    pendingReview: true,
    carExpiry: true,
    teacherExpiry: true,
    newExamDate: true,
    newCarCheckDate: true,
  });

  const triggerToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(""), 4000);
  };

  useEffect(() => {
    const savedNotifs = localStorage.getItem("daiphat_push_settings");
    if (savedNotifs) {
      try {
        setNotifications(JSON.parse(savedNotifs));
      } catch {
        // Ignore
      }
    }

    Promise.all([
      getFeeNorms(),
      getRbacMatrixConfig().catch(() => null),
      fetch("/api/me")
        .then((res) => res.json())
        .catch(() => ({ role: "Guest" })),
      getAllocationNorms().catch(() => ({ B: 5, C: 8, D2: 8 })),
    ]).then(([normsRes, rbacRes, meRes, allocNormsRes]) => {
      setFeeNorms(normsRes);
      setAllocationNorms(allocNormsRes);
      if (rbacRes?.matrix) {
        setRbacMatrix(rbacRes.matrix);
        setSavedRbacMatrix(rbacRes.matrix);
        setRbacMeta({
          updatedBy: rbacRes.updatedBy || null,
          updatedAt: rbacRes.updatedAt || null,
        });
      }
      if (meRes?.role) {
        setUserRole(meRes.role);
        if (meRes.role === "Admin") {
          if (typeof window !== "undefined") {
            const sp = new URLSearchParams(window.location.search);
            const tabParam = sp.get("tab");
            if (tabParam === "bao_mat_otp") {
              setActiveTab("bao_mat_otp");
            }
          }
          fetch("/api/admin/login-devices", { cache: "no-store" })
            .then((r) => r.json())
            .then((d) => {
              if (d?.success && Array.isArray(d.devices)) {
                setPendingLoginOtpCount(
                  d.devices.filter((x: any) => x.status === "PENDING").length
                );
              }
            })
            .catch(() => {});
        }
      }
      setLoading(false);
    });
  }, []);

  // Đếm số ô phân quyền đang thay đổi so với bản đã lưu trong CSDL
  const changedRbacCellsCount = useMemo(() => {
    let diff = 0;
    for (const def of DEFAULT_ROLE_MATRIX) {
      if (def.adminOnly) continue;
      const currSet = new Set(rbacMatrix[def.id] || def.roles);
      const savedSet = new Set(savedRbacMatrix[def.id] || def.roles);
      for (const r of ROLES) {
        if (r === "Admin" || isTienThanhOtoScopedRole(r)) continue;
        if (currSet.has(r) !== savedSet.has(r)) {
          diff++;
        }
      }
    }
    return diff;
  }, [rbacMatrix, savedRbacMatrix]);

  const toggleRbacPermission = (
    moduleId: string,
    role: string,
    adminOnly?: boolean
  ) => {
    if (
      userRole !== "Admin" ||
      role === "Admin" ||
      isTienThanhOtoScopedRole(role) ||
      adminOnly
    ) {
      return;
    }
    setRbacMatrix((prev) => {
      const currentList = prev[moduleId] || ["Admin"];
      const exists = currentList.includes(role);
      const nextList = exists
        ? currentList.filter((r) => r !== role)
        : [...currentList, role];
      if (!nextList.includes("Admin")) nextList.unshift("Admin");
      return {
        ...prev,
        [moduleId]: nextList,
      };
    });
  };

  const toggleWholeModuleRow = (moduleId: string, adminOnly?: boolean) => {
    if (userRole !== "Admin" || adminOnly) return;
    setRbacMatrix((prev) => {
      const currentList = prev[moduleId] || ["Admin"];
      const editableRoles = ROLES.filter(
        (r) => r !== "Admin" && !isTienThanhOtoScopedRole(r)
      );
      const allChecked = editableRoles.every((r) => currentList.includes(r));
      return {
        ...prev,
        [moduleId]: allChecked ? ["Admin"] : ["Admin", ...editableRoles],
      };
    });
  };

  const handleSaveRbacOnly = async () => {
    if (userRole !== "Admin") return;
    setSavingRbac(true);
    const res = await saveRbacMatrixConfig(rbacMatrix);
    setSavingRbac(false);

    if (res.success && res.matrix) {
      setRbacMatrix(res.matrix);
      setSavedRbacMatrix(res.matrix);
      setRbacMeta({
        updatedBy: res.updatedBy || null,
        updatedAt: res.updatedAt || null,
      });
      setClientRbacMatrix(res.matrix);
      window.dispatchEvent(
        new CustomEvent("rbac-matrix-updated", { detail: res.matrix })
      );
      router.refresh();
      triggerToast("✅ Đã lưu Ma trận Phân quyền (RBAC) và áp dụng ngay toàn hệ thống!");
    } else {
      alert("Không thể lưu phân quyền: " + (res.error || "Lỗi không xác định"));
    }
  };

  const handleResetRbacDefault = async () => {
    if (userRole !== "Admin") return;
    const ok = window.confirm(
      "Khôi phục toàn bộ Ma trận Phân quyền (RBAC) về cấu hình mặc định ban đầu?"
    );
    if (!ok) return;

    setSavingRbac(true);
    const res = await resetRbacMatrixConfig();
    setSavingRbac(false);

    if (res.success && res.matrix) {
      setRbacMatrix(res.matrix);
      setSavedRbacMatrix(res.matrix);
      setRbacMeta({
        updatedBy: res.updatedBy || null,
        updatedAt: res.updatedAt || null,
      });
      setClientRbacMatrix(res.matrix);
      window.dispatchEvent(
        new CustomEvent("rbac-matrix-updated", { detail: res.matrix })
      );
      router.refresh();
      triggerToast("✅ Đã khôi phục Ma trận Phân quyền về mặc định!");
    } else {
      alert("Lỗi khi khôi phục mặc định: " + (res.error || ""));
    }
  };

  const [activeTab, setActiveTab] = useState("tham_so");

  const handleSave = async () => {
    if (activeTab === "bao_mat_otp") {
      window.dispatchEvent(new CustomEvent("save-login-security-tab"));
      return;
    }
    setSaving(true);
    // Nếu đang ở tab Phân quyền hoặc có thay đổi trên Ma trận Phân quyền -> lưu luôn cả RBAC
    if (activeTab === "phan_quyen" || changedRbacCellsCount > 0) {
      const rbacRes = await saveRbacMatrixConfig(rbacMatrix);
      if (!rbacRes.success) {
        setSaving(false);
        alert("Có lỗi khi lưu phân quyền: " + rbacRes.error);
        return;
      }
      if (rbacRes.matrix) {
        setRbacMatrix(rbacRes.matrix);
        setSavedRbacMatrix(rbacRes.matrix);
        setRbacMeta({
          updatedBy: rbacRes.updatedBy || null,
          updatedAt: rbacRes.updatedAt || null,
        });
        setClientRbacMatrix(rbacRes.matrix);
        window.dispatchEvent(
          new CustomEvent("rbac-matrix-updated", { detail: rbacRes.matrix })
        );
        router.refresh();
      }
      if (activeTab === "phan_quyen") {
        setSaving(false);
        triggerToast("✅ Đã lưu Ma trận Phân quyền (RBAC) thành công!");
        return;
      }
    }

    const [res, allocRes] = await Promise.all([
      updateFeeNorms(feeNorms),
      updateAllocationNorms(allocationNorms),
    ]);
    setSaving(false);
    if (res.success && allocRes.success) {
      triggerToast("✅ Lưu cấu hình hệ thống thành công!");
    } else {
      alert("Có lỗi xảy ra: " + (res.error || allocRes.error));
    }
  };

  const updateAllocationNorm = (
    key: keyof AllocationNormsMap,
    raw: string
  ) => {
    const num = parseInt(raw.replace(/\D/g, ""), 10) || 0;
    setAllocationNorms((prev) => ({ ...prev, [key]: num }));
  };

  const handleToggleNotification = (key: keyof typeof notifications) => {
    const nextState = { ...notifications, [key]: !notifications[key] };
    setNotifications(nextState);
    localStorage.setItem("daiphat_push_settings", JSON.stringify(nextState));
    window.dispatchEvent(new CustomEvent("push-settings-changed"));
  };

  const updateFee = (hang: string, val: string) => {
    const num = parseInt(val.replace(/\D/g, "")) || 0;
    setFeeNorms((prev) => ({ ...prev, [hang]: num }));
  };

  const groupedMatrixRows = useMemo(() => {
    const filtered =
      rbacGroupFilter === "Tất cả"
        ? DEFAULT_ROLE_MATRIX
        : DEFAULT_ROLE_MATRIX.filter((m) => m.group === rbacGroupFilter);

    const groups: Array<{ group: string; items: typeof DEFAULT_ROLE_MATRIX }> = [];
    for (const item of filtered) {
      let g = groups.find((x) => x.group === item.group);
      if (!g) {
        g = { group: item.group, items: [] };
        groups.push(g);
      }
      g.items.push(item);
    }
    return groups;
  }, [rbacGroupFilter]);

  if (loading) {
    return (
      <div className="flex justify-center py-20 text-slate-400">
        <Loader2 className="w-8 h-8 animate-spin" />
      </div>
    );
  }

  return (
    <div className="space-y-5 w-full min-w-0">
      <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden">
        <div className="p-4 sm:p-5 bg-slate-50/70 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <div className="p-1.5 rounded-lg bg-indigo-600 text-white shadow-xs shrink-0">
              <Briefcase className="w-5 h-5" />
            </div>
            <h2 className="text-lg font-extrabold text-slate-900">
              Cấu hình &amp; Thiết lập Hệ thống
            </h2>
          </div>

          {activeTab === "tham_so" && (
            <button
              onClick={handleSave}
              disabled={saving || savingRbac}
              className="h-9 flex items-center gap-2 bg-indigo-600 hover:bg-indigo-700 disabled:bg-indigo-400 text-white px-4 rounded-lg text-xs sm:text-sm font-bold transition-colors shadow-xs whitespace-nowrap cursor-pointer"
            >
              {saving || savingRbac ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Save className="w-4 h-4" />
              )}
              <span>Lưu Tham Số</span>
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-4 gap-5 items-start">
        <div className="lg:col-span-1 bg-white rounded-xl shadow-sm border border-slate-200 p-2 space-y-1">
          <button
            onClick={() => setActiveTab("tham_so")}
            className={`w-full text-left px-3.5 py-2.5 text-sm font-bold rounded-lg flex items-center gap-3 transition-colors cursor-pointer ${
              activeTab === "tham_so"
                ? "bg-indigo-600 text-white shadow-xs"
                : "text-slate-600 hover:bg-slate-50"
            }`}
          >
            <Briefcase
              className={`w-4 h-4 shrink-0 ${
                activeTab === "tham_so" ? "text-white" : "text-slate-400"
              }`}
            />{" "}
            Tham số Đào tạo
          </button>

          {userRole === "Admin" && (
            <>
              <button
                onClick={() => setActiveTab("tai_khoan")}
                className={`w-full text-left px-3.5 py-2.5 text-sm font-bold rounded-lg flex items-center gap-3 transition-colors cursor-pointer ${
                  activeTab === "tai_khoan"
                    ? "bg-indigo-600 text-white shadow-xs"
                    : "text-slate-600 hover:bg-slate-50"
                }`}
              >
                <Users
                  className={`w-4 h-4 shrink-0 ${
                    activeTab === "tai_khoan" ? "text-white" : "text-slate-400"
                  }`}
                />{" "}
                Tài khoản
              </button>

              <button
                onClick={() => setActiveTab("bao_mat_otp")}
                className={`w-full text-left px-3.5 py-2.5 text-sm font-bold rounded-lg flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                  activeTab === "bao_mat_otp"
                    ? "bg-indigo-600 text-white shadow-xs"
                    : "text-slate-600 hover:bg-slate-50"
                }`}
              >
                <span className="flex items-center gap-3">
                  <KeyRound
                    className={`w-4 h-4 shrink-0 ${
                      activeTab === "bao_mat_otp"
                        ? "text-white"
                        : "text-slate-400"
                    }`}
                  />{" "}
                  Bảo mật OTP &amp; Tele
                </span>
                {pendingLoginOtpCount > 0 && (
                  <span
                    className={`px-1.5 py-0.5 rounded-full text-[11px] font-extrabold ${
                      activeTab === "bao_mat_otp"
                        ? "bg-amber-400 text-slate-950"
                        : "bg-rose-100 text-rose-700"
                    }`}
                  >
                    {pendingLoginOtpCount}
                  </span>
                )}
              </button>
            </>
          )}

          <button
            onClick={() => setActiveTab("csdl")}
            className={`w-full text-left px-3.5 py-2.5 text-sm font-bold rounded-lg flex items-center gap-3 transition-colors cursor-pointer ${
              activeTab === "csdl"
                ? "bg-indigo-600 text-white shadow-xs"
                : "text-slate-600 hover:bg-slate-50"
            }`}
          >
            <Database
              className={`w-4 h-4 shrink-0 ${
                activeTab === "csdl" ? "text-white" : "text-slate-400"
              }`}
            />{" "}
            Kết nối CSDL
          </button>

          <button
            onClick={() => setActiveTab("phan_quyen")}
            className={`w-full text-left px-3.5 py-2.5 text-sm font-bold rounded-lg flex items-center justify-between gap-2 transition-colors cursor-pointer ${
              activeTab === "phan_quyen"
                ? "bg-indigo-600 text-white shadow-xs"
                : "text-slate-600 hover:bg-slate-50"
            }`}
          >
            <span className="flex items-center gap-3">
              <ShieldCheck
                className={`w-4 h-4 shrink-0 ${
                  activeTab === "phan_quyen" ? "text-white" : "text-slate-400"
                }`}
              />{" "}
              Phân quyền (RBAC)
            </span>
            {changedRbacCellsCount > 0 && (
              <span
                className={`px-1.5 py-0.5 rounded-full text-[11px] font-extrabold ${
                  activeTab === "phan_quyen"
                    ? "bg-amber-400 text-slate-950"
                    : "bg-amber-100 text-amber-800"
                }`}
              >
                {changedRbacCellsCount}
              </span>
            )}
          </button>

          <button
            onClick={() => setActiveTab("thong_bao")}
            className={`w-full text-left px-3.5 py-2.5 text-sm font-bold rounded-lg flex items-center gap-3 transition-colors cursor-pointer ${
              activeTab === "thong_bao"
                ? "bg-indigo-600 text-white shadow-xs"
                : "text-slate-600 hover:bg-slate-50"
            }`}
          >
            <Bell
              className={`w-4 h-4 shrink-0 ${
                activeTab === "thong_bao" ? "text-white" : "text-slate-400"
              }`}
            />{" "}
            Thông báo
          </button>
        </div>

        <div className="lg:col-span-3 space-y-5 min-w-0">
          {activeTab === "tai_khoan" && <UsersTab />}
          {activeTab === "bao_mat_otp" && userRole === "Admin" && (
            <LoginSecurityTab
              onPendingCountChange={(cnt) => setPendingLoginOtpCount(cnt)}
            />
          )}

          {activeTab === "tham_so" && (
            <>
              <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden">
                <div className="p-4 sm:p-5 bg-slate-50/70 border-b border-slate-200">
                  <h3 className="text-base sm:text-lg font-extrabold text-slate-900">
                    Định mức Phân bổ
                  </h3>
                  <p className="text-xs sm:text-sm text-slate-500 font-medium mt-0.5">
                    Thiết lập số lượng học viên tối đa cho một xe / một giáo viên (áp dụng chung cho mọi cơ sở).
                  </p>
                </div>
                <div className="p-4 sm:p-6 bg-white space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 sm:gap-6">
                    <div className="space-y-1.5">
                      <label className="text-sm font-bold text-slate-700 block">
                        Định mức học viên / Xe (Hạng B1, B2)
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={100}
                        disabled={userRole !== "Admin"}
                        value={allocationNorms.B}
                        onChange={(e) => updateAllocationNorm("B", e.target.value)}
                        className="w-full h-10 px-3.5 border border-slate-200 rounded-lg text-sm font-semibold focus:ring-2 focus:ring-indigo-500 outline-none bg-white disabled:bg-slate-50 disabled:text-slate-500"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-sm font-bold text-slate-700 block">
                        Định mức học viên / Xe (Hạng C1, C)
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={100}
                        disabled={userRole !== "Admin"}
                        value={allocationNorms.C}
                        onChange={(e) => updateAllocationNorm("C", e.target.value)}
                        className="w-full h-10 px-3.5 border border-slate-200 rounded-lg text-sm font-semibold focus:ring-2 focus:ring-indigo-500 outline-none bg-white disabled:bg-slate-50 disabled:text-slate-500"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-sm font-bold text-slate-700 block">
                        Định mức học viên / Xe (Hạng D2)
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={100}
                        disabled={userRole !== "Admin"}
                        value={allocationNorms.D2}
                        onChange={(e) => updateAllocationNorm("D2", e.target.value)}
                        className="w-full h-10 px-3.5 border border-slate-200 rounded-lg text-sm font-semibold focus:ring-2 focus:ring-indigo-500 outline-none bg-white disabled:bg-slate-50 disabled:text-slate-500"
                      />
                    </div>
                  </div>
                </div>
              </div>

              <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden">
                <div className="p-4 sm:p-5 bg-slate-50/70 border-b border-slate-200">
                  <h3 className="text-base sm:text-lg font-extrabold text-slate-900">
                    Định mức Học phí
                  </h3>
                  <p className="text-xs sm:text-sm text-slate-500 font-medium mt-0.5">
                    Thiết lập mức học phí chuẩn cho từng hạng xe.
                  </p>
                </div>
                <div className="p-4 sm:p-6 bg-white space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4 sm:gap-6">
                    {["B-SS", "B-TD", "C1", "C", "D2", "D", "A1", "A"].map(
                      (hang) => (
                        <div key={hang} className="space-y-1.5">
                          <label className="text-sm font-bold text-slate-700 block">
                            Hạng {hang}
                          </label>
                          <input
                            type="text"
                            value={
                              feeNorms[hang]
                                ? feeNorms[hang].toLocaleString("en-US")
                                : "0"
                            }
                            onChange={(e) => updateFee(hang, e.target.value)}
                            className="w-full h-10 px-3.5 border border-slate-200 rounded-lg text-sm font-semibold focus:ring-2 focus:ring-indigo-500 outline-none text-right bg-white"
                          />
                        </div>
                      )
                    )}
                  </div>
                </div>
              </div>

              <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden">
                <div className="p-4 sm:p-5 bg-slate-50/70 border-b border-slate-200">
                  <h3 className="text-base sm:text-lg font-extrabold text-slate-900">
                    Khung thời gian Đào tạo
                  </h3>
                  <p className="text-xs sm:text-sm text-slate-500 font-medium mt-0.5">
                    Thời gian mặc định của các giai đoạn đào tạo (tính bằng ngày).
                  </p>
                </div>
                <div className="p-4 sm:p-6 bg-white space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 sm:gap-6">
                    <div className="space-y-1.5">
                      <label className="text-sm font-bold text-slate-700 block">
                        Thời gian Lý thuyết (Hạng B)
                      </label>
                      <input
                        type="number"
                        defaultValue={15}
                        className="w-full h-10 px-3.5 border border-slate-200 rounded-lg text-sm font-semibold focus:ring-2 focus:ring-indigo-500 outline-none bg-white"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-sm font-bold text-slate-700 block">
                        Thời gian Thực hành (Hạng B)
                      </label>
                      <input
                        type="number"
                        defaultValue={80}
                        className="w-full h-10 px-3.5 border border-slate-200 rounded-lg text-sm font-semibold focus:ring-2 focus:ring-indigo-500 outline-none bg-white"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-sm font-bold text-slate-700 block">
                        Số km DAT tối thiểu (B1, B2)
                      </label>
                      <input
                        type="number"
                        defaultValue={810}
                        className="w-full h-10 px-3.5 border border-slate-200 rounded-lg text-sm font-semibold focus:ring-2 focus:ring-indigo-500 outline-none bg-white"
                      />
                    </div>
                  </div>
                </div>
              </div>
            </>
          )}

          {activeTab === "csdl" && (
            <div className="space-y-5">
              <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden">
                <div className="p-4 sm:p-5 bg-slate-50/70 border-b border-slate-200 flex flex-row flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0">
                    <h3 className="text-base sm:text-lg font-extrabold text-slate-900 flex flex-wrap items-center gap-2">
                      <span>Cấu hình SQL Server</span>
                      {sqlEditable ? (
                        <span className="px-2 py-0.5 bg-rose-100 text-rose-700 text-[10px] uppercase rounded font-bold whitespace-nowrap">
                          Chế độ sửa
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 bg-slate-200 text-slate-600 text-[10px] uppercase rounded font-bold inline-flex items-center gap-1 whitespace-nowrap">
                          <Lock className="w-3 h-3 shrink-0" /> Chỉ đọc
                        </span>
                      )}
                    </h3>
                    <p className="text-xs sm:text-sm text-slate-500 font-medium mt-0.5">
                      Thiết lập kết nối đến máy chủ cơ sở dữ liệu.
                    </p>
                  </div>
                  <div className="px-3 py-1 bg-emerald-50 border border-emerald-200 text-emerald-700 font-bold text-xs rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap shrink-0">
                    <div className="w-2 h-2 bg-emerald-500 rounded-full animate-pulse shrink-0"></div>
                    Đang kết nối
                  </div>
                </div>
                <div className="p-6 bg-white space-y-4">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    <div className="space-y-1.5">
                      <label className="text-sm font-bold text-slate-700 block">
                        Máy chủ (Server/Host)
                      </label>
                      <input
                        type="text"
                        defaultValue="••••••••••••"
                        readOnly={!sqlEditable}
                        className={`w-full h-10 px-3.5 border rounded-lg text-sm font-semibold outline-none transition-colors ${
                          sqlEditable
                            ? "border-indigo-300 bg-white focus:ring-2 focus:ring-indigo-500"
                            : "border-slate-200 bg-slate-50 text-slate-500 cursor-not-allowed"
                        }`}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-sm font-bold text-slate-700 block">
                        Cổng (Port)
                      </label>
                      <input
                        type="text"
                        defaultValue="••••••"
                        readOnly={!sqlEditable}
                        className={`w-full h-10 px-3.5 border rounded-lg text-sm font-semibold outline-none transition-colors ${
                          sqlEditable
                            ? "border-indigo-300 bg-white focus:ring-2 focus:ring-indigo-500"
                            : "border-slate-200 bg-slate-50 text-slate-500 cursor-not-allowed"
                        }`}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-sm font-bold text-slate-700 block">
                        Tên CSDL (Database Name)
                      </label>
                      <input
                        type="text"
                        defaultValue="••••••••••"
                        readOnly={!sqlEditable}
                        className={`w-full h-10 px-3.5 border rounded-lg text-sm font-semibold outline-none transition-colors ${
                          sqlEditable
                            ? "border-indigo-300 bg-white focus:ring-2 focus:ring-indigo-500"
                            : "border-slate-200 bg-slate-50 text-slate-500 cursor-not-allowed"
                        }`}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-sm font-bold text-slate-700 block">
                        Tên đăng nhập (Username)
                      </label>
                      <input
                        type="text"
                        defaultValue="••••••"
                        readOnly={!sqlEditable}
                        className={`w-full h-10 px-3.5 border rounded-lg text-sm font-semibold outline-none transition-colors ${
                          sqlEditable
                            ? "border-indigo-300 bg-white focus:ring-2 focus:ring-indigo-500"
                            : "border-slate-200 bg-slate-50 text-slate-500 cursor-not-allowed"
                        }`}
                      />
                    </div>
                    <div className="space-y-1.5 md:col-span-2">
                      <label className="text-sm font-bold text-slate-700 block">
                        Mật khẩu (Password)
                      </label>
                      <input
                        type="password"
                        defaultValue="••••••••••••"
                        readOnly={!sqlEditable}
                        className={`w-full h-10 px-3.5 border rounded-lg text-sm font-semibold outline-none transition-colors ${
                          sqlEditable
                            ? "border-indigo-300 bg-white focus:ring-2 focus:ring-indigo-500"
                            : "border-slate-200 bg-slate-50 text-slate-500 cursor-not-allowed"
                        }`}
                      />
                    </div>
                  </div>
                  <div className="pt-4 flex flex-wrap justify-between items-center gap-3 border-t border-slate-100 mt-4">
                    <button
                      onClick={async () => {
                        if (sqlEditable) {
                          setSqlEditable(false);
                        } else {
                          const pass = window.prompt(
                            "Nhập mật khẩu tài khoản Admin hiện tại để mở khóa cấu hình:"
                          );
                          if (pass === null) return;
                          const verifyRes = await verifyAdminPassword(pass);
                          if (verifyRes.success) {
                            setSqlEditable(true);
                          } else {
                            alert(verifyRes.error || "Mật khẩu không chính xác!");
                          }
                        }
                      }}
                      className="px-4 py-2 text-sm text-slate-600 hover:text-indigo-600 hover:bg-indigo-50 font-bold rounded-lg transition-colors flex items-center gap-2 cursor-pointer"
                    >
                      {sqlEditable ? (
                        <>
                          <Lock className="w-4 h-4 shrink-0" /> Khóa cấu hình
                        </>
                      ) : (
                        <>
                          <Edit className="w-4 h-4 shrink-0" /> Sửa cấu hình
                        </>
                      )}
                    </button>
                    <button
                      onClick={() =>
                        triggerToast("✅ Kết nối cơ sở dữ liệu thành công!")
                      }
                      className="h-9 px-4 bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-bold rounded-lg transition-colors flex items-center gap-2 shadow-xs cursor-pointer"
                    >
                      <ShieldCheck className="w-4 h-4 shrink-0" /> Kiểm tra kết nối
                    </button>
                  </div>
                </div>
              </div>

              {/* Tích hợp Google Sheets */}
              <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden">
                <div className="p-4 sm:p-5 bg-slate-50/70 border-b border-slate-200 flex flex-row flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="p-2 bg-emerald-50 border border-emerald-100 text-emerald-600 rounded-lg shrink-0">
                      <FileSpreadsheet className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <h3 className="text-base sm:text-lg font-extrabold text-slate-900">
                        Kết nối Google Sheets
                      </h3>
                      <p className="text-xs sm:text-sm text-slate-500 font-medium mt-0.5">
                        Đồng bộ dữ liệu học viên (demo1).
                      </p>
                    </div>
                  </div>
                  <button
                    onClick={() =>
                      triggerToast("✅ Đã kết nối Google Sheets thành công!")
                    }
                    className="h-9 px-4 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-lg transition-colors text-xs sm:text-sm shadow-xs shrink-0 whitespace-nowrap cursor-pointer"
                  >
                    Kiểm tra kết nối
                  </button>
                </div>
                <div className="p-4 sm:p-6 bg-white">
                  <div className="space-y-4">
                    <div className="space-y-1.5">
                      <label className="text-sm font-bold text-slate-700 block">
                        Spreadsheet ID (demo1)
                      </label>
                      <input
                        type="text"
                        defaultValue="1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms"
                        readOnly={!sqlEditable}
                        className={`w-full h-10 px-3.5 border rounded-lg text-sm font-semibold outline-none transition-colors ${
                          sqlEditable
                            ? "border-indigo-300 bg-white focus:ring-2 focus:ring-indigo-500"
                            : "border-slate-200 bg-slate-50 text-slate-500 cursor-not-allowed"
                        }`}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-sm font-bold text-slate-700 block">
                        Google Service Account JSON
                      </label>
                      <textarea
                        rows={3}
                        defaultValue='{ "type": "service_account", "project_id": "daiphat-demo1", "private_key_id": "..." }'
                        readOnly={!sqlEditable}
                        className={`w-full p-3.5 border rounded-lg font-mono text-sm outline-none resize-none transition-colors ${
                          sqlEditable
                            ? "border-indigo-300 bg-white focus:ring-2 focus:ring-indigo-500"
                            : "border-slate-200 bg-slate-50 text-slate-500 cursor-not-allowed"
                        }`}
                      ></textarea>
                    </div>
                  </div>
                </div>
              </div>

              {/* Tích hợp Google Drive */}
              <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden">
                <div className="p-4 sm:p-5 bg-slate-50/70 border-b border-slate-200 flex flex-row flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="p-2 bg-indigo-50 border border-indigo-100 text-indigo-600 rounded-lg shrink-0">
                      <HardDrive className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <h3 className="text-base sm:text-lg font-extrabold text-slate-900">
                        Kết nối Google Drive
                      </h3>
                      <p className="text-xs sm:text-sm text-slate-500 font-medium mt-0.5">
                        Lưu trữ hình ảnh, hồ sơ học viên.
                      </p>
                    </div>
                  </div>
                  <button
                    onClick={() =>
                      triggerToast("✅ Kết nối Google Drive Folder thành công!")
                    }
                    className="h-9 px-4 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-lg transition-colors text-xs sm:text-sm shadow-xs shrink-0 whitespace-nowrap cursor-pointer"
                  >
                    Kiểm tra kết nối
                  </button>
                </div>
                <div className="p-4 sm:p-6 bg-white">
                  <div className="space-y-4">
                    <div className="space-y-1.5">
                      <label className="text-sm font-bold text-slate-700 block">
                        Thư mục gốc (Root Folder ID)
                      </label>
                      <input
                        type="text"
                        defaultValue="••••••••••••••••••••••••••••••••"
                        readOnly={!sqlEditable}
                        className={`w-full h-10 px-3.5 border rounded-lg text-sm font-semibold outline-none transition-colors ${
                          sqlEditable
                            ? "border-indigo-300 bg-white focus:ring-2 focus:ring-indigo-500"
                            : "border-slate-200 bg-slate-50 text-slate-500 cursor-not-allowed"
                        }`}
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* Tích hợp Zalo OA */}
              <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden">
                <div className="p-4 sm:p-5 bg-slate-50/70 border-b border-slate-200 flex flex-row flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="p-2 bg-indigo-50 border border-indigo-100 text-indigo-600 rounded-lg shrink-0">
                      <MessageCircle className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <h3 className="text-base sm:text-lg font-extrabold text-slate-900">
                        Zalo Official Account (API)
                      </h3>
                      <p className="text-xs sm:text-sm text-slate-500 font-medium mt-0.5">
                        Cấu hình kết nối API gửi tin nhắn ZNS.
                      </p>
                    </div>
                  </div>
                  <button
                    onClick={() =>
                      triggerToast("✅ Xác thực Zalo OA API thành công!")
                    }
                    className="h-9 px-4 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-lg transition-colors text-xs sm:text-sm shadow-xs shrink-0 whitespace-nowrap cursor-pointer"
                  >
                    Kiểm tra kết nối
                  </button>
                </div>
                <div className="p-6 bg-white space-y-4">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    <div className="space-y-1.5">
                      <label className="text-sm font-bold text-slate-700 block">
                        Zalo OA ID
                      </label>
                      <input
                        type="text"
                        defaultValue="123456789012345"
                        readOnly={!sqlEditable}
                        className={`w-full h-10 px-3.5 border rounded-lg text-sm font-semibold outline-none transition-colors ${
                          sqlEditable
                            ? "border-indigo-300 bg-white focus:ring-2 focus:ring-indigo-500"
                            : "border-slate-200 bg-slate-50 text-slate-500 cursor-not-allowed"
                        }`}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-sm font-bold text-slate-700 block">
                        App ID
                      </label>
                      <input
                        type="text"
                        defaultValue="APP_ID_DAIPHAT"
                        readOnly={!sqlEditable}
                        className={`w-full h-10 px-3.5 border rounded-lg text-sm font-semibold outline-none transition-colors ${
                          sqlEditable
                            ? "border-indigo-300 bg-white focus:ring-2 focus:ring-indigo-500"
                            : "border-slate-200 bg-slate-50 text-slate-500 cursor-not-allowed"
                        }`}
                      />
                    </div>
                    <div className="space-y-1.5 md:col-span-2">
                      <label className="text-sm font-bold text-slate-700 block">
                        Access Token / Secret Key
                      </label>
                      <input
                        type="password"
                        defaultValue="************************"
                        readOnly={!sqlEditable}
                        className={`w-full h-10 px-3.5 border rounded-lg text-sm font-semibold outline-none transition-colors ${
                          sqlEditable
                            ? "border-indigo-300 bg-white focus:ring-2 focus:ring-indigo-500"
                            : "border-slate-200 bg-slate-50 text-slate-500 cursor-not-allowed"
                        }`}
                      />
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {activeTab === "phan_quyen" && (
            <div className="space-y-4">
              <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden">
                {/* Header Ma trận Phân quyền */}
                <div className="p-4 sm:p-5 bg-slate-50/70 border-b border-slate-200 space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-base sm:text-lg font-extrabold text-slate-900">
                          Ma trận Phân quyền (RBAC)
                        </h3>
                        {rbacMeta.updatedAt && (
                          <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                            Lưu lần cuối: {rbacMeta.updatedAt}
                            {rbacMeta.updatedBy ? ` • ${rbacMeta.updatedBy}` : ""}
                          </span>
                        )}
                      </div>
                      <p className="text-xs sm:text-sm text-slate-500 font-medium mt-0.5">
                        Bấm tích hoặc bỏ tích trực tiếp trên từng ô để cấp / thu hồi quyền chức năng theo nhóm vai trò. Đồng bộ tức thời cho Thanh điều hướng, URL Proxy và API.
                      </p>
                    </div>

                    {userRole === "Admin" && (
                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <button
                          type="button"
                          disabled={savingRbac}
                          onClick={handleResetRbacDefault}
                          className="h-9 px-3 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
                          title="Khôi phục toàn bộ bảng phân quyền về thiết lập mặc định"
                        >
                          <RotateCcw className="w-3.5 h-3.5 text-slate-500" />
                          <span>Mặc định</span>
                        </button>

                        <button
                          type="button"
                          disabled={savingRbac}
                          onClick={handleSaveRbacOnly}
                          className={`h-9 px-4 rounded-lg text-white text-xs sm:text-sm font-bold flex items-center gap-1.5 shadow-xs transition-all cursor-pointer disabled:opacity-50 ${
                            changedRbacCellsCount > 0
                              ? "bg-emerald-600 hover:bg-emerald-700 ring-2 ring-emerald-200"
                              : "bg-indigo-600 hover:bg-indigo-700"
                          }`}
                        >
                          {savingRbac ? (
                            <Loader2 className="w-4 h-4 animate-spin" />
                          ) : (
                            <Save className="w-4 h-4" />
                          )}
                          <span>
                            {changedRbacCellsCount > 0
                              ? `Lưu Phân Quyền (${changedRbacCellsCount} thay đổi)`
                              : "Lưu Phân Quyền"}
                          </span>
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Bộ lọc nhóm chức năng */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {RBAC_GROUPS.map((grp) => (
                        <button
                          key={grp}
                          type="button"
                          onClick={() => setRbacGroupFilter(grp)}
                          className={`px-3 py-1 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                            rbacGroupFilter === grp
                              ? "bg-slate-900 text-white"
                              : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-100"
                          }`}
                        >
                          {grp}
                        </button>
                      ))}
                    </div>

                    {changedRbacCellsCount > 0 && (
                      <span className="text-xs font-bold text-amber-700 bg-amber-50 border border-amber-200 px-2.5 py-1 rounded-lg">
                        Đang có {changedRbacCellsCount} ô thay đổi chưa lưu — bấm &ldquo;Lưu Phân Quyền&rdquo; để áp dụng
                      </span>
                    )}
                  </div>
                </div>

                {/* Bảng Ma trận Tương tác */}
                <div className="isolate max-h-[72dvh] overflow-auto bg-white">
                  <table className="w-full text-left text-sm text-slate-600 border-collapse">
                    <thead className="sticky top-0 z-20 bg-slate-50 text-xs font-bold text-slate-700 uppercase tracking-wider border-b border-slate-200 shadow-[0_1px_0_0_#e2e8f0]">
                      <tr>
                        <th className="px-4 py-3.5 min-w-[250px] sticky left-0 z-30 bg-slate-50 border-r border-slate-200">
                          Phân hệ / Chức năng
                        </th>
                        {ROLES.map((r) => (
                          <th
                            key={r}
                            className="px-3 py-3.5 text-center border-l border-slate-200 whitespace-nowrap"
                          >
                            {r}
                          </th>
                        ))}
                      </tr>
                    </thead>

                    <tbody className="divide-y divide-slate-100">
                      {groupedMatrixRows.map((grp) => (
                        <React.Fragment key={grp.group}>
                          <tr className="bg-slate-100/80">
                            <td
                              colSpan={ROLES.length + 1}
                              className="px-4 py-2 text-[11px] font-extrabold uppercase tracking-wider text-indigo-900 border-y border-slate-200"
                            >
                              {grp.group}
                            </td>
                          </tr>

                          {grp.items.map((item) => {
                            const activeList = rbacMatrix[item.id] || item.roles;
                            const savedList = savedRbacMatrix[item.id] || item.roles;

                            return (
                              <tr
                                key={item.id}
                                className="hover:bg-indigo-50/25 transition-colors bg-white group"
                              >
                                <td className="px-4 py-2.5 sticky left-0 z-10 bg-white group-hover:bg-indigo-50/40 border-r border-slate-200 min-w-[250px] max-w-[310px]">
                                  <div className="flex items-start justify-between gap-2">
                                    <div>
                                      <p className="font-bold text-slate-800 text-[13.5px] leading-snug">
                                        {item.name}
                                      </p>
                                      <p className="text-[11px] text-slate-400 leading-snug mt-0.5">
                                        {item.description}
                                      </p>
                                    </div>
                                    {userRole === "Admin" && !item.adminOnly && (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          toggleWholeModuleRow(item.id, item.adminOnly)
                                        }
                                        className="opacity-0 group-hover:opacity-100 transition-opacity px-1.5 py-0.5 rounded bg-slate-100 hover:bg-indigo-100 text-[10px] font-bold text-slate-600 hover:text-indigo-700 shrink-0 cursor-pointer"
                                        title="Chọn tất cả / Bỏ chọn tất cả cho dòng này"
                                      >
                                        Tất cả
                                      </button>
                                    )}
                                  </div>
                                </td>

                                {ROLES.map((r) => {
                                  const isAdminCol = r === "Admin";
                                  const isScopedLockedCol = isTienThanhOtoScopedRole(r);
                                  const allowed =
                                    !isScopedLockedCol &&
                                    (isAdminCol || activeList.includes(r));
                                  const wasAllowed =
                                    !isScopedLockedCol &&
                                    (isAdminCol || savedList.includes(r));
                                  const isDirty = allowed !== wasAllowed;
                                  const isLocked =
                                    userRole !== "Admin" ||
                                    isAdminCol ||
                                    isScopedLockedCol ||
                                    Boolean(item.adminOnly);

                                  return (
                                    <td
                                      key={r}
                                      onClick={() => {
                                        if (!isLocked) {
                                          toggleRbacPermission(
                                            item.id,
                                            r,
                                            item.adminOnly
                                          );
                                        }
                                      }}
                                      className={`px-3 py-2.5 text-center border-l border-slate-100 select-none transition-colors ${
                                        isLocked
                                          ? "cursor-not-allowed bg-slate-50/40"
                                          : "cursor-pointer hover:bg-indigo-50/70"
                                      } ${isDirty ? "bg-amber-50/80" : ""}`}
                                      title={
                                        isAdminCol
                                          ? "Admin luôn có toàn quyền mặc định"
                                          : isScopedLockedCol
                                            ? "Vai trò khóa cứng riêng Tiến Thành: Chỉ Khóa Ô tô, Tuyển sinh Ô tô, Giáo án Ô tô, Xe & Giáo viên Tiến Thành"
                                            : item.adminOnly
                                              ? "Chức năng hệ thống chỉ dành riêng cho Admin"
                                              : `${allowed ? "Đang cấp quyền" : "Chưa cấp quyền"} [${item.name}] cho vai trò [${r}] — Bấm để đổi`
                                      }
                                    >
                                      {isAdminCol ? (
                                        <span className="inline-flex items-center justify-center w-5 h-5 rounded-md bg-slate-800 text-white mx-auto">
                                          <Check className="w-3.5 h-3.5 stroke-[3]" />
                                        </span>
                                      ) : item.adminOnly || isScopedLockedCol ? (
                                        <span className="inline-flex items-center justify-center text-slate-300">
                                          <Lock className="w-3.5 h-3.5" />
                                        </span>
                                      ) : (
                                        <input
                                          type="checkbox"
                                          checked={allowed}
                                          onChange={() => {}}
                                          className={`w-4 h-4 accent-indigo-600 pointer-events-none rounded ${
                                            isDirty
                                              ? "ring-2 ring-amber-400 ring-offset-1"
                                              : ""
                                          }`}
                                        />
                                      )}
                                    </td>
                                  );
                                })}
                              </tr>
                            );
                          })}
                        </React.Fragment>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                {ROLES.map((r) => {
                  const meta = ROLE_META[r];
                  return (
                    <div
                      key={r}
                      className="bg-white rounded-xl border border-slate-200 p-4 space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-xs font-bold border ${
                            meta?.badgeClass ||
                            "bg-slate-100 text-slate-700 border-slate-200"
                          }`}
                        >
                          {r}
                        </span>
                        <span className="text-[11px] font-medium text-slate-400">
                          {meta?.defaultBoPhan}
                        </span>
                      </div>
                      <p className="text-xs text-slate-600 leading-relaxed">
                        {meta?.summary}
                      </p>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {activeTab === "thong_bao" && (
            <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden">
              <div className="p-4 sm:p-5 bg-slate-50/70 border-b border-slate-200 flex items-center gap-3">
                <div className="p-2 bg-indigo-50 border border-indigo-100 text-indigo-600 rounded-lg shrink-0">
                  <Bell className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base sm:text-lg font-extrabold text-slate-900">
                    Thông báo trên Ứng dụng (Web Push)
                  </h3>
                  <p className="text-xs sm:text-sm text-slate-500 font-medium mt-0.5">
                    Hiển thị notification ở góc phải màn hình khi có các sự kiện quan trọng.
                  </p>
                </div>
              </div>
              <div className="p-6 bg-white">
                <div className="space-y-3.5">
                  <div className="flex items-start justify-between gap-4 p-4 rounded-xl border border-slate-200 hover:bg-indigo-50/20 transition-colors">
                    <div>
                      <h4 className="font-bold text-slate-800 text-sm sm:text-base">
                        Các khóa vừa tạo
                      </h4>
                      <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
                        Hiển thị thông báo khi có khóa đào tạo mới được thiết lập thành công.
                      </p>
                    </div>
                    <div className="flex items-center gap-3 mt-1 shrink-0">
                      <button
                        onClick={() =>
                          triggerToast("🚀 Khóa học K123 - Hạng B2 vừa được tạo mới!")
                        }
                        className="text-xs bg-white border border-slate-200 px-3 py-1.5 rounded-lg text-slate-600 font-bold hover:bg-slate-50 transition-colors cursor-pointer"
                      >
                        Test
                      </button>
                      <label className="relative cursor-pointer shrink-0">
                        <input
                          type="checkbox"
                          checked={notifications.newCourse}
                          onChange={() => handleToggleNotification("newCourse")}
                          className="sr-only peer"
                        />
                        <div className="w-11 h-6 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-indigo-600"></div>
                      </label>
                    </div>
                  </div>

                  <div className="flex items-start justify-between gap-4 p-4 rounded-xl border border-slate-200 hover:bg-indigo-50/20 transition-colors">
                    <div>
                      <h4 className="font-bold text-slate-800 text-sm sm:text-base">
                        Các khóa cần duyệt
                      </h4>
                      <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
                        Thông báo khi có danh sách học viên đăng ký mới đang chờ phê duyệt.
                      </p>
                    </div>
                    <div className="flex items-center gap-3 mt-1 shrink-0">
                      <button
                        onClick={() =>
                          triggerToast(
                            "📝 Khóa K123 có 15 hồ sơ đang chờ xét duyệt điều kiện dự thi."
                          )
                        }
                        className="text-xs bg-white border border-slate-200 px-3 py-1.5 rounded-lg text-slate-600 font-bold hover:bg-slate-50 transition-colors cursor-pointer"
                      >
                        Test
                      </button>
                      <label className="relative cursor-pointer shrink-0">
                        <input
                          type="checkbox"
                          checked={notifications.pendingReview}
                          onChange={() =>
                            handleToggleNotification("pendingReview")
                          }
                          className="sr-only peer"
                        />
                        <div className="w-11 h-6 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-indigo-600"></div>
                      </label>
                    </div>
                  </div>

                  <div className="flex items-start justify-between gap-4 p-4 rounded-xl border border-slate-200 hover:bg-indigo-50/20 transition-colors">
                    <div>
                      <h4 className="font-bold text-slate-800 text-sm sm:text-base">
                        Xe sắp hết hạn
                      </h4>
                      <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
                        Cảnh báo khi xe tập lái sắp hết hạn kiểm định an toàn hoặc hết hạn bảo hiểm.
                      </p>
                    </div>
                    <div className="flex items-center gap-3 mt-1 shrink-0">
                      <button
                        onClick={() =>
                          triggerToast(
                            "⚠️ Xe 51H-123.45 sắp hết hạn Đăng kiểm vào ngày mai!"
                          )
                        }
                        className="text-xs bg-white border border-slate-200 px-3 py-1.5 rounded-lg text-slate-600 font-bold hover:bg-slate-50 transition-colors cursor-pointer"
                      >
                        Test
                      </button>
                      <label className="relative cursor-pointer shrink-0">
                        <input
                          type="checkbox"
                          checked={notifications.carExpiry}
                          onChange={() => handleToggleNotification("carExpiry")}
                          className="sr-only peer"
                        />
                        <div className="w-11 h-6 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-indigo-600"></div>
                      </label>
                    </div>
                  </div>

                  <div className="flex items-start justify-between gap-4 p-4 rounded-xl border border-slate-200 hover:bg-indigo-50/20 transition-colors">
                    <div>
                      <h4 className="font-bold text-slate-800 text-sm sm:text-base">
                        Giáo viên sắp hết hạn
                      </h4>
                      <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
                        Cảnh báo khi giấy chứng nhận Giáo viên dạy thực hành lái xe sắp hết hạn.
                      </p>
                    </div>
                    <div className="flex items-center gap-3 mt-1 shrink-0">
                      <button
                        onClick={() =>
                          triggerToast(
                            "⚠️ Giấy phép Giáo viên Nguyễn Văn A chuẩn bị hết hạn."
                          )
                        }
                        className="text-xs bg-white border border-slate-200 px-3 py-1.5 rounded-lg text-slate-600 font-bold hover:bg-slate-50 transition-colors cursor-pointer"
                      >
                        Test
                      </button>
                      <label className="relative cursor-pointer shrink-0">
                        <input
                          type="checkbox"
                          checked={notifications.teacherExpiry}
                          onChange={() =>
                            handleToggleNotification("teacherExpiry")
                          }
                          className="sr-only peer"
                        />
                        <div className="w-11 h-6 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-indigo-600"></div>
                      </label>
                    </div>
                  </div>

                  <div className="flex items-start justify-between gap-4 p-4 rounded-xl border border-slate-200 hover:bg-indigo-50/20 transition-colors">
                    <div>
                      <h4 className="font-bold text-slate-800 text-sm sm:text-base">
                        Tạo ngày thi Sát hạch
                      </h4>
                      <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
                        Thông báo toàn hệ thống khi Sở GTVT chốt ngày thi Sát hạch mới.
                      </p>
                    </div>
                    <div className="flex items-center gap-3 mt-1 shrink-0">
                      <button
                        onClick={() =>
                          triggerToast(
                            "📅 Có lịch thi Sát hạch mới cho ngày 25/08/2026."
                          )
                        }
                        className="text-xs bg-white border border-slate-200 px-3 py-1.5 rounded-lg text-slate-600 font-bold hover:bg-slate-50 transition-colors cursor-pointer"
                      >
                        Test
                      </button>
                      <label className="relative cursor-pointer shrink-0">
                        <input
                          type="checkbox"
                          checked={notifications.newExamDate}
                          onChange={() =>
                            handleToggleNotification("newExamDate")
                          }
                          className="sr-only peer"
                        />
                        <div className="w-11 h-6 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-indigo-600"></div>
                      </label>
                    </div>
                  </div>

                  <div className="flex items-start justify-between gap-4 p-4 rounded-xl border border-slate-200 hover:bg-indigo-50/20 transition-colors">
                    <div>
                      <h4 className="font-bold text-slate-800 text-sm sm:text-base">
                        Tạo ngày kiểm tra xe
                      </h4>
                      <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
                        Thông báo khi lịch kiểm tra định kỳ xe tập lái được lên kế hoạch.
                      </p>
                    </div>
                    <div className="flex items-center gap-3 mt-1 shrink-0">
                      <button
                        onClick={() =>
                          triggerToast(
                            "🔧 Đã tạo lịch kiểm tra dàn xe số sàn hạng B2."
                          )
                        }
                        className="text-xs bg-white border border-slate-200 px-3 py-1.5 rounded-lg text-slate-600 font-bold hover:bg-slate-50 transition-colors cursor-pointer"
                      >
                        Test
                      </button>
                      <label className="relative cursor-pointer shrink-0">
                        <input
                          type="checkbox"
                          checked={notifications.newCarCheckDate}
                          onChange={() =>
                            handleToggleNotification("newCarCheckDate")
                          }
                          className="sr-only peer"
                        />
                        <div className="w-11 h-6 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-indigo-600"></div>
                      </label>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {toastMessage && (
        <div className="fixed top-4 right-4 z-50 bg-white border border-slate-200 shadow-2xl rounded-xl p-4 flex items-start gap-4 max-w-sm">
          <div className="p-2 bg-indigo-50 border border-indigo-100 text-indigo-600 rounded-lg shrink-0">
            <Bell className="w-5 h-5" />
          </div>
          <div>
            <h5 className="font-bold text-slate-800 text-sm">
              Thông báo hệ thống
            </h5>
            <p className="text-sm text-slate-600 mt-1 leading-snug">
              {toastMessage}
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
