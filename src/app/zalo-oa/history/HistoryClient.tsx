"use client";

import { useState, useMemo } from "react";
import { CheckCircle2, XCircle, Download, Search, History } from "lucide-react";
import * as XLSX from 'xlsx';

export default function HistoryClient({ initialHistory }: { initialHistory: any[] }) {
  const [filterType, setFilterType] = useState('ALL');
  const [filterStatus, setFilterStatus] = useState('ALL');
  const [search, setSearch] = useState('');

  const filteredHistory = useMemo(() => {
    return initialHistory.filter(h => {
      if (filterType !== 'ALL' && h.CampaignType !== filterType) return false;
      if (filterStatus !== 'ALL' && h.Status !== filterStatus) return false;
      if (search) {
        const s = search.toLowerCase();
        if (
          !h.StudentName?.toLowerCase().includes(s) &&
          !h.Phone?.includes(s) &&
          !h.CourseName?.toLowerCase().includes(s) &&
          !h.TeacherName?.toLowerCase().includes(s)
        ) {
          return false;
        }
      }
      return true;
    });
  }, [initialHistory, filterType, filterStatus, search]);

  const handleExport = () => {
    if (filteredHistory.length === 0) {
      alert("Không có dữ liệu để xuất.");
      return;
    }
    const ws = XLSX.utils.json_to_sheet(filteredHistory.map(h => ({
      "Thời gian gửi": new Date(h.SentTime).toLocaleString('vi-VN'),
      "Họ Tên": h.StudentName,
      "SĐT": h.Phone,
      "Loại": h.CampaignType,
      "Khóa Học": h.CourseName,
      "Giáo Viên": h.TeacherName,
      "Trạng Thái": h.Status,
      "Lỗi Chi Tiết": h.ErrorDetail
    })));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "LichSuZalo");
    XLSX.writeFile(wb, `LichSu_ZaloZNS_${new Date().getTime()}.xlsx`);
  };

  return (
    <div className="space-y-5 w-full min-w-0">
      <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden">
        <div className="p-4 sm:p-5 bg-slate-50/70 border-b border-slate-200">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="flex items-center gap-2.5">
              <div className="p-1.5 rounded-lg bg-indigo-600 text-white shadow-xs shrink-0">
                <History className="w-5 h-5" />
              </div>
              <h2 className="text-lg font-extrabold text-slate-900">Tất cả lịch sử ({filteredHistory.length})</h2>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <select 
                value={filterType} 
                onChange={e => setFilterType(e.target.value)}
                className="h-9 px-3 border border-slate-200 rounded-lg text-xs sm:text-sm bg-white text-slate-700 font-medium focus:outline-none focus:ring-2 focus:ring-indigo-500"
              >
                <option value="ALL">Tất cả chiến dịch</option>
                <option value="MOTO">Mô Tô</option>
                <option value="OTO">Ô Tô</option>
              </select>
              <select 
                value={filterStatus} 
                onChange={e => setFilterStatus(e.target.value)}
                className="h-9 px-3 border border-slate-200 rounded-lg text-xs sm:text-sm bg-white text-slate-700 font-medium focus:outline-none focus:ring-2 focus:ring-indigo-500"
              >
                <option value="ALL">Tất cả trạng thái</option>
                <option value="Thành công">Thành công</option>
                <option value="Thất bại">Thất bại</option>
              </select>
              <div className="relative w-full sm:w-60">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input 
                  type="text" 
                  placeholder="Tìm tên, SĐT, khóa..." 
                  value={search}
                  onChange={e => setSearch(e.target.value)}
                  className="w-full h-9 pl-9 pr-4 border border-slate-200 rounded-lg bg-white text-xs sm:text-sm font-medium focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
              <button 
                onClick={handleExport}
                className="h-9 px-4 bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-bold rounded-lg flex items-center gap-2 transition-colors shadow-xs whitespace-nowrap"
              >
                <Download className="w-4 h-4" /> Xuất Excel
              </button>
            </div>
          </div>
        </div>
        <div className="p-0 bg-white">
          <div className="overflow-x-auto overflow-y-hidden bg-white">
            <table className="w-full text-sm text-left text-slate-600">
              <thead className="bg-slate-50 text-xs font-bold text-slate-600 uppercase tracking-wider border-b border-slate-200">
                <tr>
                  <th className="px-4 py-3.5 whitespace-nowrap">Thời gian</th>
                  <th className="px-4 py-3.5 whitespace-nowrap">Chiến dịch</th>
                  <th className="px-4 py-3.5">Khóa Học</th>
                  <th className="px-4 py-3.5">Họ và Tên</th>
                  <th className="px-4 py-3.5 whitespace-nowrap">SĐT</th>
                  <th className="px-4 py-3.5">Giáo Viên</th>
                  <th className="px-4 py-3.5 whitespace-nowrap">Trạng thái</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredHistory.map((h, i) => (
                  <tr key={i} className="hover:bg-indigo-50/25 transition-colors bg-white">
                    <td className="px-4 py-3 font-medium text-slate-600 whitespace-nowrap">
                      {new Date(h.SentTime).toLocaleString('vi-VN')}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <span className="inline-flex px-2.5 py-0.5 rounded-md text-xs font-bold bg-indigo-50 text-indigo-700 border border-indigo-100 whitespace-nowrap">
                        {h.CampaignType}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-slate-700 font-medium max-w-[200px] truncate" title={h.CourseName}>{h.CourseName}</td>
                    <td className="px-4 py-3 font-bold text-slate-900">{h.StudentName}</td>
                    <td className="px-4 py-3 font-mono text-slate-600 whitespace-nowrap">{h.Phone}</td>
                    <td className="px-4 py-3 text-slate-600">{h.TeacherName}</td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <div className="flex flex-col gap-1">
                        <div className="flex items-center gap-1.5 font-bold whitespace-nowrap">
                          {h.Status === 'Thành công' ? <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" /> : <XCircle className="w-4 h-4 text-rose-500 shrink-0" />}
                          <span className={h.Status === 'Thành công' ? 'text-emerald-600' : 'text-rose-600'}>
                            {h.Status}
                          </span>
                        </div>
                        {h.ErrorDetail && <div className="text-xs text-rose-500 max-w-[250px] truncate" title={h.ErrorDetail}>{h.ErrorDetail}</div>}
                      </div>
                    </td>
                  </tr>
                ))}
                {filteredHistory.length === 0 && (
                  <tr>
                    <td colSpan={7} className="p-12 text-center text-slate-500 font-medium">
                      Không tìm thấy lịch sử gửi tin nào.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
