"use client";

import { useState, useEffect } from "react";
import { Loader2, Plus, UserCircle, CheckCircle2, XCircle, X } from "lucide-react";
import { getUsers, createUser, toggleUserActive } from "@/actions/users";

export default function UsersTab() {
  const [users, setUsers] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const fetchUsers = async () => {
    setLoading(true);
    const data = await getUsers();
    setUsers(data);
    setLoading(false);
  };

  useEffect(() => {
    fetchUsers();
  }, []);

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
    await toggleUserActive(id, !currentStatus);
    fetchUsers();
  };

  return (
    <div className="w-full min-w-0">
      <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden">
        <div className="p-4 sm:p-5 bg-slate-50/70 border-b border-slate-200 flex flex-row flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <h3 className="text-base sm:text-lg font-extrabold text-slate-900">Quản lý Tài khoản</h3>
            <p className="text-xs sm:text-sm text-slate-500 font-medium mt-0.5">
              Thêm mới và phân quyền cho các tài khoản con trên hệ thống.
            </p>
          </div>
          <button 
            onClick={() => setShowModal(true)}
            className="h-9 bg-indigo-600 hover:bg-indigo-700 text-white px-4 rounded-lg text-xs sm:text-sm font-bold flex items-center gap-2 transition-colors shadow-xs shrink-0 whitespace-nowrap"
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
            <div className="overflow-x-auto overflow-y-hidden bg-white">
              <table className="w-full text-left text-sm text-slate-600 whitespace-nowrap">
                <thead className="bg-slate-50 text-xs font-bold text-slate-600 uppercase tracking-wider border-b border-slate-200">
                  <tr>
                    <th className="px-6 py-3.5">Họ và Tên</th>
                    <th className="px-6 py-3.5">Tên đăng nhập</th>
                    <th className="px-6 py-3.5">Quyền</th>
                    <th className="px-6 py-3.5">Trạng thái</th>
                    <th className="px-6 py-3.5 text-center">Thao tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {users.map((u) => (
                    <tr key={u.ID} className="hover:bg-indigo-50/25 transition-colors bg-white">
                      <td className="px-6 py-3.5 font-bold text-slate-800">
                        <div className="flex items-center gap-2.5">
                          <UserCircle className="w-7 h-7 text-slate-400 shrink-0" />
                          <span>{u.FullName}</span>
                        </div>
                      </td>
                      <td className="px-6 py-3.5 text-slate-600 font-medium">{u.Username}</td>
                      <td className="px-6 py-3.5">
                        <span className="px-2.5 py-0.5 bg-indigo-50 text-indigo-700 rounded-full text-xs font-bold border border-indigo-100">
                          {u.Role}
                        </span>
                      </td>
                      <td className="px-6 py-3.5">
                        {u.IsActive ? (
                          <span className="inline-flex items-center gap-1 text-emerald-600 font-bold text-xs">
                            <CheckCircle2 className="w-4 h-4 shrink-0" /> Đang hoạt động
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-rose-600 font-bold text-xs">
                            <XCircle className="w-4 h-4 shrink-0" /> Bị khóa
                          </span>
                        )}
                      </td>
                      <td className="px-6 py-3.5 text-center">
                        <button 
                          onClick={() => handleToggle(u.ID, u.IsActive)}
                          className={`px-3 py-1.5 rounded-lg font-bold text-xs transition-colors ${
                            u.IsActive 
                              ? "bg-rose-50 text-rose-600 border border-rose-100 hover:bg-rose-100" 
                              : "bg-emerald-50 text-emerald-600 border border-emerald-100 hover:bg-emerald-100"
                          }`}
                        >
                          {u.IsActive ? "Khóa" : "Mở khóa"}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm">
          <div className="bg-white rounded-xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden">
            <div className="bg-slate-50 border-b border-slate-200 px-6 py-4 flex justify-between items-center">
              <div className="flex items-center gap-3">
                <div className="p-2 rounded-lg bg-indigo-50 text-indigo-600 border border-indigo-100 shrink-0">
                  <UserCircle className="w-5 h-5" />
                </div>
                <h3 className="font-bold text-lg text-slate-800">Tạo Tài khoản mới</h3>
              </div>
              <button type="button" onClick={() => setShowModal(false)} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700 transition-colors">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleCreate}>
              <div className="p-6 bg-white space-y-4">
                {error && (
                  <div className="p-3 bg-rose-50 text-rose-600 rounded-lg text-sm font-semibold border border-rose-100 text-center">
                    {error}
                  </div>
                )}
                <div>
                  <label className="block text-sm font-semibold text-slate-700 mb-1">Họ và Tên</label>
                  <input name="fullName" required className="w-full h-10 px-3.5 border border-slate-200 rounded-lg text-sm font-medium focus:ring-2 focus:ring-indigo-500 outline-none bg-white" placeholder="Nguyễn Văn A" />
                </div>
                <div>
                  <label className="block text-sm font-semibold text-slate-700 mb-1">Tên đăng nhập</label>
                  <input name="username" required className="w-full h-10 px-3.5 border border-slate-200 rounded-lg text-sm font-medium focus:ring-2 focus:ring-indigo-500 outline-none bg-white" placeholder="ketoan_01" />
                </div>
                <div>
                  <label className="block text-sm font-semibold text-slate-700 mb-1">Mật khẩu</label>
                  <input name="password" type="password" required className="w-full h-10 px-3.5 border border-slate-200 rounded-lg text-sm font-medium focus:ring-2 focus:ring-indigo-500 outline-none bg-white" placeholder="••••••••" />
                </div>
                <div>
                  <label className="block text-sm font-semibold text-slate-700 mb-1">Phân quyền</label>
                  <select name="role" className="w-full h-10 px-3.5 border border-slate-200 rounded-lg text-sm font-medium focus:ring-2 focus:ring-indigo-500 outline-none bg-white">
                    <option value="Admin">Admin</option>
                    <option value="Kế toán">Kế toán</option>
                    <option value="Đào tạo">Đào tạo</option>
                    <option value="Tuyển Sinh">Tuyển Sinh</option>
                    <option value="Lưu trữ">Lưu trữ</option>
                    <option value="Tư vấn">Tư vấn</option>
                  </select>
                </div>
              </div>
              <div className="bg-slate-50 border-t border-slate-200 px-6 py-3.5 flex items-center justify-end gap-2.5">
                <button type="button" onClick={() => setShowModal(false)} className="px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-200/70 rounded-lg transition-colors">
                  Hủy
                </button>
                <button type="submit" disabled={saving} className="px-4 py-2 text-sm font-bold text-white bg-indigo-600 hover:bg-indigo-700 disabled:bg-indigo-400 rounded-lg transition-colors shadow-xs flex justify-center items-center gap-2">
                  {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : "Lưu Tài khoản"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
