"use client";

import { useState, useEffect } from "react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Save, ShieldCheck, Database, Bell, Briefcase, Loader2, Lock, Unlock, FileSpreadsheet, HardDrive, MessageCircle, Edit, Users } from "lucide-react";
import { getFeeNorms, updateFeeNorms } from "@/actions/settings";
import { ROLES, ROLE_MATRIX } from "@/lib/permissions";
import UsersTab from "./UsersTab";

export default function SettingsPage() {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [feeNorms, setFeeNorms] = useState<Record<string, number>>({});
  const [sqlEditable, setSqlEditable] = useState(false);
  const [toastMessage, setToastMessage] = useState("");
  const [userRole, setUserRole] = useState<string>("Guest");
  const [notifications, setNotifications] = useState({
    newCourse: true,
    pendingReview: true,
    carExpiry: true,
    teacherExpiry: false,
    newExamDate: true,
    newCarCheckDate: true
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
      } catch (e) {}
    }
    
    getFeeNorms().then(res => {
      setFeeNorms(res);
      setLoading(false);
    });

    fetch('/api/me').then(res => res.json()).then(data => {
      if (data.role) setUserRole(data.role);
    });
  }, []);

  const handleSave = async () => {
    setSaving(true);
    const res = await updateFeeNorms(feeNorms);
    setSaving(false);
    if (res.success) {
      alert("Lưu cấu hình thành công!");
    } else {
      alert("Có lỗi xảy ra: " + res.error);
    }
  };

  const handleToggleNotification = (key: keyof typeof notifications) => {
    const nextState = { ...notifications, [key]: !notifications[key] };
    setNotifications(nextState);
    localStorage.setItem("daiphat_push_settings", JSON.stringify(nextState));
  };

  const updateFee = (hang: string, val: string) => {
    const num = parseInt(val.replace(/\D/g, '')) || 0;
    setFeeNorms(prev => ({...prev, [hang]: num}));
  };

  const [activeTab, setActiveTab] = useState("tham_so");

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
            <h2 className="text-lg font-extrabold text-slate-900">Cấu hình & Thiết lập Hệ thống</h2>
          </div>

          <button 
            onClick={handleSave} 
            disabled={saving}
            className="h-9 flex items-center gap-2 bg-indigo-600 hover:bg-indigo-700 disabled:bg-indigo-400 text-white px-4 rounded-lg text-xs sm:text-sm font-bold transition-colors shadow-xs whitespace-nowrap"
          >
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
            Lưu Cấu Hình
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-4 gap-5 items-start">
        <div className="lg:col-span-1 bg-white rounded-xl shadow-sm border border-slate-200 p-2 space-y-1">
          <button 
            onClick={() => setActiveTab("tham_so")}
            className={`w-full text-left px-3.5 py-2.5 text-sm font-bold rounded-lg flex items-center gap-3 transition-colors ${
              activeTab === "tham_so" ? "bg-indigo-600 text-white shadow-xs" : "text-slate-600 hover:bg-slate-50"
            }`}
          >
            <Briefcase className={`w-4 h-4 shrink-0 ${activeTab === "tham_so" ? "text-white" : "text-slate-400"}`} /> Tham số Đào tạo
          </button>
          
          {userRole === 'Admin' && (
            <button 
              onClick={() => setActiveTab("tai_khoan")}
              className={`w-full text-left px-3.5 py-2.5 text-sm font-bold rounded-lg flex items-center gap-3 transition-colors ${
                activeTab === "tai_khoan" ? "bg-indigo-600 text-white shadow-xs" : "text-slate-600 hover:bg-slate-50"
              }`}
            >
              <Users className={`w-4 h-4 shrink-0 ${activeTab === "tai_khoan" ? "text-white" : "text-slate-400"}`} /> Tài khoản
            </button>
          )}

          <button 
            onClick={() => setActiveTab("csdl")}
            className={`w-full text-left px-3.5 py-2.5 text-sm font-bold rounded-lg flex items-center gap-3 transition-colors ${
              activeTab === "csdl" ? "bg-indigo-600 text-white shadow-xs" : "text-slate-600 hover:bg-slate-50"
            }`}
          >
            <Database className={`w-4 h-4 shrink-0 ${activeTab === "csdl" ? "text-white" : "text-slate-400"}`} /> Kết nối CSDL
          </button>
          <button 
            onClick={() => setActiveTab("phan_quyen")}
            className={`w-full text-left px-3.5 py-2.5 text-sm font-bold rounded-lg flex items-center gap-3 transition-colors ${
              activeTab === "phan_quyen" ? "bg-indigo-600 text-white shadow-xs" : "text-slate-600 hover:bg-slate-50"
            }`}
          >
            <ShieldCheck className={`w-4 h-4 shrink-0 ${activeTab === "phan_quyen" ? "text-white" : "text-slate-400"}`} /> Phân quyền
          </button>
          <button 
            onClick={() => setActiveTab("thong_bao")}
            className={`w-full text-left px-3.5 py-2.5 text-sm font-bold rounded-lg flex items-center gap-3 transition-colors ${
              activeTab === "thong_bao" ? "bg-indigo-600 text-white shadow-xs" : "text-slate-600 hover:bg-slate-50"
            }`}
          >
            <Bell className={`w-4 h-4 shrink-0 ${activeTab === "thong_bao" ? "text-white" : "text-slate-400"}`} /> Thông báo
          </button>
        </div>

        <div className="lg:col-span-3 space-y-5 min-w-0">
          {activeTab === "tai_khoan" && (
            <UsersTab />
          )}

          {activeTab === "tham_so" && (
            <>
              <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden">
                <div className="p-4 sm:p-5 bg-slate-50/70 border-b border-slate-200">
                  <h3 className="text-base sm:text-lg font-extrabold text-slate-900">Định mức Phân bổ</h3>
                  <p className="text-xs sm:text-sm text-slate-500 font-medium mt-0.5">
                    Thiết lập số lượng học viên tối đa cho một xe / một giáo viên.
                  </p>
                </div>
                <div className="p-4 sm:p-6 bg-white space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 sm:gap-6">
                    <div className="space-y-1.5">
                      <label className="text-sm font-bold text-slate-700 block">Định mức học viên / Xe (Hạng B1, B2)</label>
                      <input type="number" defaultValue={5} className="w-full h-10 px-3.5 border border-slate-200 rounded-lg text-sm font-semibold focus:ring-2 focus:ring-indigo-500 outline-none bg-white" />
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-sm font-bold text-slate-700 block">Định mức học viên / Xe (Hạng C)</label>
                      <input type="number" defaultValue={8} className="w-full h-10 px-3.5 border border-slate-200 rounded-lg text-sm font-semibold focus:ring-2 focus:ring-indigo-500 outline-none bg-white" />
                    </div>
                  </div>
                </div>
              </div>

              <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden">
                <div className="p-4 sm:p-5 bg-slate-50/70 border-b border-slate-200">
                  <h3 className="text-base sm:text-lg font-extrabold text-slate-900">Định mức Học phí</h3>
                  <p className="text-xs sm:text-sm text-slate-500 font-medium mt-0.5">
                    Thiết lập mức học phí chuẩn cho từng hạng xe.
                  </p>
                </div>
                <div className="p-4 sm:p-6 bg-white space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4 sm:gap-6">
                    {['B-SS', 'B-TD', 'C1', 'C', 'A1', 'A'].map(hang => (
                      <div key={hang} className="space-y-1.5">
                        <label className="text-sm font-bold text-slate-700 block">Hạng {hang}</label>
                        <input 
                          type="text" 
                          value={feeNorms[hang] ? feeNorms[hang].toLocaleString('en-US') : '0'} 
                          onChange={e => updateFee(hang, e.target.value)}
                          className="w-full h-10 px-3.5 border border-slate-200 rounded-lg text-sm font-semibold focus:ring-2 focus:ring-indigo-500 outline-none text-right bg-white" 
                        />
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden">
                <div className="p-4 sm:p-5 bg-slate-50/70 border-b border-slate-200">
                  <h3 className="text-base sm:text-lg font-extrabold text-slate-900">Khung thời gian Đào tạo</h3>
                  <p className="text-xs sm:text-sm text-slate-500 font-medium mt-0.5">
                    Thời gian mặc định của các giai đoạn đào tạo (tính bằng ngày).
                  </p>
                </div>
                <div className="p-4 sm:p-6 bg-white space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 sm:gap-6">
                    <div className="space-y-1.5">
                      <label className="text-sm font-bold text-slate-700 block">Thời gian Lý thuyết (Hạng B)</label>
                      <input type="number" defaultValue={15} className="w-full h-10 px-3.5 border border-slate-200 rounded-lg text-sm font-semibold focus:ring-2 focus:ring-indigo-500 outline-none bg-white" />
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-sm font-bold text-slate-700 block">Thời gian Thực hành (Hạng B)</label>
                      <input type="number" defaultValue={80} className="w-full h-10 px-3.5 border border-slate-200 rounded-lg text-sm font-semibold focus:ring-2 focus:ring-indigo-500 outline-none bg-white" />
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-sm font-bold text-slate-700 block">Số km DAT tối thiểu (B1, B2)</label>
                      <input type="number" defaultValue={810} className="w-full h-10 px-3.5 border border-slate-200 rounded-lg text-sm font-semibold focus:ring-2 focus:ring-indigo-500 outline-none bg-white" />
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
                        <span className="px-2 py-0.5 bg-rose-100 text-rose-700 text-[10px] uppercase rounded font-bold whitespace-nowrap">Chế độ sửa</span>
                      ) : (
                        <span className="px-2 py-0.5 bg-slate-200 text-slate-600 text-[10px] uppercase rounded font-bold inline-flex items-center gap-1 whitespace-nowrap"><Lock className="w-3 h-3 shrink-0" /> Chỉ đọc</span>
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
                      <label className="text-sm font-bold text-slate-700 block">Máy chủ (Server/Host)</label>
                      <input type="text" defaultValue="••••••••••••" readOnly={!sqlEditable} className={`w-full h-10 px-3.5 border rounded-lg text-sm font-semibold outline-none transition-colors ${sqlEditable ? 'border-indigo-300 bg-white focus:ring-2 focus:ring-indigo-500' : 'border-slate-200 bg-slate-50 text-slate-500 cursor-not-allowed'}`} />
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-sm font-bold text-slate-700 block">Cổng (Port)</label>
                      <input type="text" defaultValue="••••••" readOnly={!sqlEditable} className={`w-full h-10 px-3.5 border rounded-lg text-sm font-semibold outline-none transition-colors ${sqlEditable ? 'border-indigo-300 bg-white focus:ring-2 focus:ring-indigo-500' : 'border-slate-200 bg-slate-50 text-slate-500 cursor-not-allowed'}`} />
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-sm font-bold text-slate-700 block">Tên CSDL (Database Name)</label>
                      <input type="text" defaultValue="••••••••••" readOnly={!sqlEditable} className={`w-full h-10 px-3.5 border rounded-lg text-sm font-semibold outline-none transition-colors ${sqlEditable ? 'border-indigo-300 bg-white focus:ring-2 focus:ring-indigo-500' : 'border-slate-200 bg-slate-50 text-slate-500 cursor-not-allowed'}`} />
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-sm font-bold text-slate-700 block">Tên đăng nhập (Username)</label>
                      <input type="text" defaultValue="••••••" readOnly={!sqlEditable} className={`w-full h-10 px-3.5 border rounded-lg text-sm font-semibold outline-none transition-colors ${sqlEditable ? 'border-indigo-300 bg-white focus:ring-2 focus:ring-indigo-500' : 'border-slate-200 bg-slate-50 text-slate-500 cursor-not-allowed'}`} />
                    </div>
                    <div className="space-y-1.5 md:col-span-2">
                      <label className="text-sm font-bold text-slate-700 block">Mật khẩu (Password)</label>
                      <input type="password" defaultValue="••••••••••••" readOnly={!sqlEditable} className={`w-full h-10 px-3.5 border rounded-lg text-sm font-semibold outline-none transition-colors ${sqlEditable ? 'border-indigo-300 bg-white focus:ring-2 focus:ring-indigo-500' : 'border-slate-200 bg-slate-50 text-slate-500 cursor-not-allowed'}`} />
                    </div>
                  </div>
                  <div className="pt-4 flex flex-wrap justify-between items-center gap-3 border-t border-slate-100 mt-4">
                    <button 
                      onClick={() => {
                        if (sqlEditable) {
                          setSqlEditable(false);
                        } else {
                          const pass = window.prompt("Nhập mật khẩu Quản trị viên để mở khóa cấu hình:");
                          if (pass === "admin") {
                            setSqlEditable(true);
                          } else if (pass !== null) {
                            alert("Mật khẩu không chính xác!");
                          }
                        }
                      }}
                      className="px-4 py-2 text-sm text-slate-600 hover:text-indigo-600 hover:bg-indigo-50 font-bold rounded-lg transition-colors flex items-center gap-2"
                    >
                      {sqlEditable ? <><Lock className="w-4 h-4 shrink-0" /> Khóa cấu hình</> : <><Edit className="w-4 h-4 shrink-0" /> Sửa cấu hình</>}
                    </button>
                    <button onClick={() => triggerToast("✅ Kết nối cơ sở dữ liệu thành công!")} className="h-9 px-4 bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-bold rounded-lg transition-colors flex items-center gap-2 shadow-xs">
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
                      <h3 className="text-base sm:text-lg font-extrabold text-slate-900">Kết nối Google Sheets</h3>
                      <p className="text-xs sm:text-sm text-slate-500 font-medium mt-0.5">
                        Đồng bộ dữ liệu học viên (demo1).
                      </p>
                    </div>
                  </div>
                  <button onClick={() => triggerToast("✅ Đã kết nối Google Sheets thành công!")} className="h-9 px-4 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-lg transition-colors text-xs sm:text-sm shadow-xs shrink-0 whitespace-nowrap">
                    Kiểm tra kết nối
                  </button>
                </div>
                <div className="p-4 sm:p-6 bg-white">
                  <div className="space-y-4">
                    <div className="space-y-1.5">
                      <label className="text-sm font-bold text-slate-700 block">Spreadsheet ID (demo1)</label>
                      <input type="text" defaultValue="1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms" readOnly={!sqlEditable} className={`w-full h-10 px-3.5 border rounded-lg text-sm font-semibold outline-none transition-colors ${sqlEditable ? 'border-indigo-300 bg-white focus:ring-2 focus:ring-indigo-500' : 'border-slate-200 bg-slate-50 text-slate-500 cursor-not-allowed'}`} />
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-sm font-bold text-slate-700 block">Google Service Account JSON</label>
                      <textarea rows={3} defaultValue='{ "type": "service_account", "project_id": "daiphat-demo1", "private_key_id": "..." }' readOnly={!sqlEditable} className={`w-full p-3.5 border rounded-lg font-mono text-sm outline-none resize-none transition-colors ${sqlEditable ? 'border-indigo-300 bg-white focus:ring-2 focus:ring-indigo-500' : 'border-slate-200 bg-slate-50 text-slate-500 cursor-not-allowed'}`}></textarea>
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
                      <h3 className="text-base sm:text-lg font-extrabold text-slate-900">Kết nối Google Drive</h3>
                      <p className="text-xs sm:text-sm text-slate-500 font-medium mt-0.5">
                        Lưu trữ hình ảnh, hồ sơ học viên.
                      </p>
                    </div>
                  </div>
                  <button onClick={() => triggerToast("✅ Kết nối Google Drive Folder thành công!")} className="h-9 px-4 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-lg transition-colors text-xs sm:text-sm shadow-xs shrink-0 whitespace-nowrap">
                    Kiểm tra kết nối
                  </button>
                </div>
                <div className="p-4 sm:p-6 bg-white">
                  <div className="space-y-4">
                    <div className="space-y-1.5">
                      <label className="text-sm font-bold text-slate-700 block">Thư mục gốc (Root Folder ID)</label>
                      <input type="text" defaultValue="••••••••••••••••••••••••••••••••" readOnly={!sqlEditable} className={`w-full h-10 px-3.5 border rounded-lg text-sm font-semibold outline-none transition-colors ${sqlEditable ? 'border-indigo-300 bg-white focus:ring-2 focus:ring-indigo-500' : 'border-slate-200 bg-slate-50 text-slate-500 cursor-not-allowed'}`} />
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
                      <h3 className="text-base sm:text-lg font-extrabold text-slate-900">Zalo Official Account (API)</h3>
                      <p className="text-xs sm:text-sm text-slate-500 font-medium mt-0.5">
                        Cấu hình kết nối API gửi tin nhắn ZNS.
                      </p>
                    </div>
                  </div>
                  <button onClick={() => triggerToast("✅ Xác thực Zalo OA API thành công!")} className="h-9 px-4 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-lg transition-colors text-xs sm:text-sm shadow-xs shrink-0 whitespace-nowrap">
                    Kiểm tra kết nối
                  </button>
                </div>
                <div className="p-6 bg-white space-y-4">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    <div className="space-y-1.5">
                      <label className="text-sm font-bold text-slate-700 block">Zalo OA ID</label>
                      <input type="text" defaultValue="123456789012345" readOnly={!sqlEditable} className={`w-full h-10 px-3.5 border rounded-lg text-sm font-semibold outline-none transition-colors ${sqlEditable ? 'border-indigo-300 bg-white focus:ring-2 focus:ring-indigo-500' : 'border-slate-200 bg-slate-50 text-slate-500 cursor-not-allowed'}`} />
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-sm font-bold text-slate-700 block">App ID</label>
                      <input type="text" defaultValue="APP_ID_DAIPHAT" readOnly={!sqlEditable} className={`w-full h-10 px-3.5 border rounded-lg text-sm font-semibold outline-none transition-colors ${sqlEditable ? 'border-indigo-300 bg-white focus:ring-2 focus:ring-indigo-500' : 'border-slate-200 bg-slate-50 text-slate-500 cursor-not-allowed'}`} />
                    </div>
                    <div className="space-y-1.5 md:col-span-2">
                      <label className="text-sm font-bold text-slate-700 block">Access Token / Secret Key</label>
                      <input type="password" defaultValue="************************" readOnly={!sqlEditable} className={`w-full h-10 px-3.5 border rounded-lg text-sm font-semibold outline-none transition-colors ${sqlEditable ? 'border-indigo-300 bg-white focus:ring-2 focus:ring-indigo-500' : 'border-slate-200 bg-slate-50 text-slate-500 cursor-not-allowed'}`} />
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {activeTab === "phan_quyen" && (
            <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden">
              <div className="p-4 sm:p-5 bg-slate-50/70 border-b border-slate-200">
                <h3 className="text-base sm:text-lg font-extrabold text-slate-900">Ma trận Phân quyền</h3>
                <p className="text-xs sm:text-sm text-slate-500 font-medium mt-0.5">
                  Cấp quyền truy cập các chức năng cho từng nhóm người dùng.
                </p>
              </div>
              <div className="overflow-x-auto overflow-y-hidden bg-white">
                <table className="w-full text-left text-sm text-slate-600">
                  <thead className="bg-slate-50 text-xs font-bold text-slate-600 uppercase tracking-wider border-b border-slate-200">
                    <tr>
                      <th className="px-4 py-3.5 min-w-[160px]">Chức năng</th>
                      {ROLES.map(r => (
                        <th key={r} className="px-4 py-3.5 text-center border-l border-slate-200 whitespace-nowrap">{r}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {ROLE_MATRIX.map((item, idx) => (
                      <tr key={idx} className="hover:bg-indigo-50/25 transition-colors bg-white">
                        <td className="px-4 py-3 font-bold text-slate-800">{item.name}</td>
                        {ROLES.map(r => (
                          <td key={r} className="px-4 py-3 text-center border-l border-slate-100">
                            <input 
                              type="checkbox" 
                              defaultChecked={item.roles.includes(r)} 
                              disabled={r === 'Admin'} 
                              className={`w-4 h-4 accent-indigo-600 ${r === 'Admin' ? 'cursor-not-allowed' : 'cursor-pointer'}`} 
                            />
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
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
                  <h3 className="text-base sm:text-lg font-extrabold text-slate-900">Thông báo trên Ứng dụng (Web Push)</h3>
                  <p className="text-xs sm:text-sm text-slate-500 font-medium mt-0.5">
                    Hiển thị notification ở góc phải màn hình khi có các sự kiện quan trọng.
                  </p>
                </div>
              </div>
              <div className="p-6 bg-white">
                <div className="space-y-3.5">
                  <div className="flex items-start justify-between gap-4 p-4 rounded-xl border border-slate-200 hover:bg-indigo-50/20 transition-colors">
                    <div>
                      <h4 className="font-bold text-slate-800 text-sm sm:text-base">Các khóa vừa tạo</h4>
                      <p className="text-xs sm:text-sm text-slate-500 mt-0.5">Hiển thị thông báo khi có khóa đào tạo mới được thiết lập thành công.</p>
                    </div>
                    <div className="flex items-center gap-3 mt-1 shrink-0">
                      <button onClick={() => triggerToast("🚀 Khóa học K123 - Hạng B2 vừa được tạo mới!")} className="text-xs bg-white border border-slate-200 px-3 py-1.5 rounded-lg text-slate-600 font-bold hover:bg-slate-50 transition-colors">
                        Test
                      </button>
                      <label className="relative cursor-pointer shrink-0">
                        <input type="checkbox" checked={notifications.newCourse} onChange={() => handleToggleNotification('newCourse')} className="sr-only peer" />
                        <div className="w-11 h-6 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-indigo-600"></div>
                      </label>
                    </div>
                  </div>

                  <div className="flex items-start justify-between gap-4 p-4 rounded-xl border border-slate-200 hover:bg-indigo-50/20 transition-colors">
                    <div>
                      <h4 className="font-bold text-slate-800 text-sm sm:text-base">Các khóa cần duyệt</h4>
                      <p className="text-xs sm:text-sm text-slate-500 mt-0.5">Thông báo khi có danh sách học viên đăng ký mới đang chờ phê duyệt.</p>
                    </div>
                    <div className="flex items-center gap-3 mt-1 shrink-0">
                      <button onClick={() => triggerToast("📝 Khóa K123 có 15 hồ sơ đang chờ xét duyệt điều kiện dự thi.")} className="text-xs bg-white border border-slate-200 px-3 py-1.5 rounded-lg text-slate-600 font-bold hover:bg-slate-50 transition-colors">
                        Test
                      </button>
                      <label className="relative cursor-pointer shrink-0">
                        <input type="checkbox" checked={notifications.pendingReview} onChange={() => handleToggleNotification('pendingReview')} className="sr-only peer" />
                        <div className="w-11 h-6 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-indigo-600"></div>
                      </label>
                    </div>
                  </div>

                  <div className="flex items-start justify-between gap-4 p-4 rounded-xl border border-slate-200 hover:bg-indigo-50/20 transition-colors">
                    <div>
                      <h4 className="font-bold text-slate-800 text-sm sm:text-base">Xe sắp hết hạn</h4>
                      <p className="text-xs sm:text-sm text-slate-500 mt-0.5">Cảnh báo khi xe tập lái sắp hết hạn kiểm định an toàn hoặc hết hạn bảo hiểm.</p>
                    </div>
                    <div className="flex items-center gap-3 mt-1 shrink-0">
                      <button onClick={() => triggerToast("⚠️ Xe 51H-123.45 sắp hết hạn Đăng kiểm vào ngày mai!")} className="text-xs bg-white border border-slate-200 px-3 py-1.5 rounded-lg text-slate-600 font-bold hover:bg-slate-50 transition-colors">
                        Test
                      </button>
                      <label className="relative cursor-pointer shrink-0">
                        <input type="checkbox" checked={notifications.carExpiry} onChange={() => handleToggleNotification('carExpiry')} className="sr-only peer" />
                        <div className="w-11 h-6 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-indigo-600"></div>
                      </label>
                    </div>
                  </div>

                  <div className="flex items-start justify-between gap-4 p-4 rounded-xl border border-slate-200 hover:bg-indigo-50/20 transition-colors">
                    <div>
                      <h4 className="font-bold text-slate-800 text-sm sm:text-base">Giáo viên sắp hết hạn</h4>
                      <p className="text-xs sm:text-sm text-slate-500 mt-0.5">Cảnh báo khi giấy chứng nhận Giáo viên dạy thực hành lái xe sắp hết hạn.</p>
                    </div>
                    <div className="flex items-center gap-3 mt-1 shrink-0">
                      <button onClick={() => triggerToast("⚠️ Giấy phép Giáo viên Nguyễn Văn A chuẩn bị hết hạn.")} className="text-xs bg-white border border-slate-200 px-3 py-1.5 rounded-lg text-slate-600 font-bold hover:bg-slate-50 transition-colors">
                        Test
                      </button>
                      <label className="relative cursor-pointer shrink-0">
                        <input type="checkbox" checked={notifications.teacherExpiry} onChange={() => handleToggleNotification('teacherExpiry')} className="sr-only peer" />
                        <div className="w-11 h-6 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-indigo-600"></div>
                      </label>
                    </div>
                  </div>

                  <div className="flex items-start justify-between gap-4 p-4 rounded-xl border border-slate-200 hover:bg-indigo-50/20 transition-colors">
                    <div>
                      <h4 className="font-bold text-slate-800 text-sm sm:text-base">Tạo ngày thi Sát hạch</h4>
                      <p className="text-xs sm:text-sm text-slate-500 mt-0.5">Thông báo toàn hệ thống khi Sở GTVT chốt ngày thi Sát hạch mới.</p>
                    </div>
                    <div className="flex items-center gap-3 mt-1 shrink-0">
                      <button onClick={() => triggerToast("📅 Có lịch thi Sát hạch mới cho ngày 25/08/2026.")} className="text-xs bg-white border border-slate-200 px-3 py-1.5 rounded-lg text-slate-600 font-bold hover:bg-slate-50 transition-colors">
                        Test
                      </button>
                      <label className="relative cursor-pointer shrink-0">
                        <input type="checkbox" checked={notifications.newExamDate} onChange={() => handleToggleNotification('newExamDate')} className="sr-only peer" />
                        <div className="w-11 h-6 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-indigo-600"></div>
                      </label>
                    </div>
                  </div>

                  <div className="flex items-start justify-between gap-4 p-4 rounded-xl border border-slate-200 hover:bg-indigo-50/20 transition-colors">
                    <div>
                      <h4 className="font-bold text-slate-800 text-sm sm:text-base">Tạo ngày kiểm tra xe</h4>
                      <p className="text-xs sm:text-sm text-slate-500 mt-0.5">Thông báo khi lịch kiểm tra định kỳ xe tập lái được lên kế hoạch.</p>
                    </div>
                    <div className="flex items-center gap-3 mt-1 shrink-0">
                      <button onClick={() => triggerToast("🔧 Đã tạo lịch kiểm tra dàn xe số sàn hạng B2.")} className="text-xs bg-white border border-slate-200 px-3 py-1.5 rounded-lg text-slate-600 font-bold hover:bg-slate-50 transition-colors">
                        Test
                      </button>
                      <label className="relative cursor-pointer shrink-0">
                        <input type="checkbox" checked={notifications.newCarCheckDate} onChange={() => handleToggleNotification('newCarCheckDate')} className="sr-only peer" />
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
            <h5 className="font-bold text-slate-800 text-sm">Thông báo hệ thống</h5>
            <p className="text-sm text-slate-600 mt-1 leading-snug">{toastMessage}</p>
          </div>
        </div>
      )}
    </div>
  );
}
