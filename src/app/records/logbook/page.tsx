"use client";

import React, { useState, useEffect } from "react";
import { Trash2, AlertCircle, Search, History, X } from "lucide-react";

function formatDate(dateStr: string) {
  if (!dateStr) return "";
  const d = new Date(dateStr);
  const hh = d.getHours().toString().padStart(2, '0');
  const mm = d.getMinutes().toString().padStart(2, '0');
  const dd = d.getDate().toString().padStart(2, '0');
  const MM = (d.getMonth() + 1).toString().padStart(2, '0');
  const yyyy = d.getFullYear();
  return `${hh}:${mm} ${dd}/${MM}/${yyyy}`;
}

interface PrintLog {
  id: number;
  entity_type: string;
  entity_id: string;
  entity_name: string;
  document_type: string;
  document_name: string;
  printed_by: string;
  printed_at: string;
}

export default function LogbookPage() {
  const [logs, setLogs] = useState<PrintLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState("");
  const [password, setPassword] = useState("");
  const [selectedLogId, setSelectedLogId] = useState<number | null>(null);

  const fetchLogs = async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/logs/prints");
      const data = await res.json();
      if (data.success) {
        setLogs(data.data);
      } else {
        alert("Lỗi khi tải lịch sử in");
      }
    } catch (err) {
      alert("Lỗi kết nối máy chủ");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchLogs();
  }, []);

  const handleReset = async () => {
    if (!password) {
      alert("Vui lòng nhập mật khẩu quản trị!");
      return;
    }
    if (!selectedLogId) return;

    try {
      const res = await fetch("/api/logs/prints/reset", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: selectedLogId, password })
      });
      const data = await res.json();
      
      if (data.success) {
        alert(data.message);
        setSelectedLogId(null);
        setPassword("");
        fetchLogs();
      } else {
        alert(data.error || "Mật khẩu không đúng");
      }
    } catch (err) {
      alert("Lỗi khi thực hiện reset");
    }
  };

  const filteredLogs = logs.filter(log => 
    log.entity_name?.toLowerCase().includes(searchTerm.toLowerCase()) || 
    log.entity_id?.toLowerCase().includes(searchTerm.toLowerCase()) ||
    log.document_name?.toLowerCase().includes(searchTerm.toLowerCase())
  );

  return (
    <div className="w-full min-w-0 space-y-5">
      <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-slate-200 bg-slate-50/70 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <div className="p-1.5 rounded-lg bg-indigo-600 text-white shadow-xs shrink-0">
              <History className="w-5 h-5" />
            </div>
            <h2 className="text-lg font-extrabold text-slate-900">Nhật ký In ấn Biểu mẫu ({filteredLogs.length})</h2>
          </div>

          <div className="relative w-full sm:w-72">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input 
              type="text" 
              placeholder="Tìm theo tên/CCCD/Loại..." 
              className="w-full h-9 pl-9 pr-4 border border-slate-200 rounded-lg bg-white text-xs sm:text-sm font-medium focus:outline-none focus:ring-2 focus:ring-indigo-500"
              value={searchTerm}
              onChange={e => setSearchTerm(e.target.value)}
            />
          </div>
        </div>

        <div className="overflow-x-auto overflow-y-hidden bg-white">
          <table className="w-full text-sm text-left text-slate-600">
            <thead className="bg-slate-50 text-xs font-bold text-slate-600 uppercase tracking-wider border-b border-slate-200">
              <tr>
                <th className="px-6 py-3.5">Tên tài liệu</th>
                <th className="px-6 py-3.5 whitespace-nowrap">Loại</th>
                <th className="px-6 py-3.5">Đối tượng</th>
                <th className="px-6 py-3.5 whitespace-nowrap">Thời gian in</th>
                <th className="px-6 py-3.5 text-center whitespace-nowrap">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr><td colSpan={5} className="text-center py-10 text-slate-500">Đang tải lịch sử...</td></tr>
              ) : filteredLogs.length === 0 ? (
                <tr><td colSpan={5} className="text-center py-10 text-slate-500">Không tìm thấy bản ghi nào</td></tr>
              ) : (
                filteredLogs.map(log => (
                  <tr key={log.id} className="hover:bg-indigo-50/25 transition-colors bg-white">
                    <td className="px-6 py-3.5">
                      <div className="font-bold text-slate-800">{log.document_name}</div>
                    </td>
                    <td className="px-6 py-3.5 whitespace-nowrap">
                      <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold bg-indigo-50 text-indigo-700 border border-indigo-100 whitespace-nowrap">
                        {log.document_type}
                      </span>
                    </td>
                    <td className="px-6 py-3.5">
                      <div className="font-semibold text-slate-800">{log.entity_name}</div>
                      <div className="text-xs text-slate-500 mt-0.5 whitespace-nowrap">{log.entity_id}</div>
                    </td>
                    <td className="px-6 py-3.5 text-slate-600 font-medium whitespace-nowrap">
                      {formatDate(log.printed_at)}
                    </td>
                    <td className="px-6 py-3.5 text-center whitespace-nowrap">
                      <button 
                        onClick={() => setSelectedLogId(log.id)}
                        className="p-1.5 text-rose-500 hover:bg-rose-50 hover:text-rose-600 rounded-lg transition-colors"
                        title="Reset trạng thái in (Xóa lịch sử)"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Reset Modal */}
      {selectedLogId && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden">
            <div className="bg-slate-50 border-b border-slate-200 px-6 py-4 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="p-2 rounded-lg bg-rose-50 text-rose-600 border border-rose-100 shrink-0">
                  <AlertCircle className="w-5 h-5" />
                </div>
                <h3 className="text-lg font-bold text-slate-800">Xác nhận Reset Trạng Thái In</h3>
              </div>
              <button
                onClick={() => setSelectedLogId(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700 transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            
            <div className="p-6 bg-white space-y-4">
              <p className="text-slate-600 text-sm leading-relaxed">
                Nếu bạn reset lịch sử in này, học viên/khóa học sẽ được phép <strong>in lại biểu mẫu này một lần nữa</strong>. 
                Vui lòng nhập mật khẩu quản trị để tiếp tục.
              </p>
              
              <div className="space-y-1.5">
                <label className="text-sm font-semibold text-slate-700 block">Mật khẩu quản trị</label>
                <input 
                  type="password" 
                  className="w-full h-10 border border-slate-300 rounded-lg px-3 text-sm outline-none focus:ring-2 focus:ring-rose-500 bg-white"
                  placeholder="Nhập mật khẩu..."
                  value={password}
                  onChange={e => setPassword(e.target.value)}
                  onKeyDown={e => e.key === 'Enter' && handleReset()}
                  autoFocus
                />
              </div>
            </div>
            
            <div className="bg-slate-50 border-t border-slate-200 px-6 py-3.5 flex items-center justify-end gap-2.5">
              <button 
                onClick={() => setSelectedLogId(null)}
                className="px-4 py-2 text-sm text-slate-600 font-semibold hover:bg-slate-200/70 rounded-lg transition-colors"
              >
                Hủy bỏ
              </button>
              <button 
                onClick={handleReset}
                className="px-4 py-2 text-sm bg-rose-600 text-white font-bold hover:bg-rose-700 rounded-lg transition-colors shadow-xs"
              >
                Xác nhận Reset
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
