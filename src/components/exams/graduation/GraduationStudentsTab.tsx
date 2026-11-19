"use client";

import React, { useState, useEffect } from "react";
import { Users, FileSpreadsheet, Trash2, CheckCircle2, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { getGraduationStudents, unassignExamDate } from "@/actions/graduation/graduation.actions";

export function GraduationStudentsTab() {
  const [students, setStudents] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [filterDate, setFilterDate] = useState<string>("");

  const [searchTerm, setSearchTerm] = useState("");
  const [filterHang, setFilterHang] = useState("");

  const loadData = async () => {
    setLoading(true);
    const res = await getGraduationStudents();
    if (res.success) {
      setStudents(res.data || []);
    } else {
      alert("Lỗi: " + res.error);
    }
    setLoading(false);
  };

  const handleUnassign = async (cccd: string) => {
    if (!confirm("Bạn có chắc muốn hủy lịch thi của học viên này? Học viên sẽ được đưa về Phòng chờ Xét duyệt.")) return;
    
    const res = await unassignExamDate(cccd);
    if (res.success) {
      alert("Đã hủy lịch thi thành công!");
      loadData();
    } else {
      alert("Lỗi khi hủy lịch: " + res.error);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  // Only consider students that have an exam_date
  const assignedStudents = students.filter(st => st.exam_date);
  
  // Extract unique exam dates for filter
  const examDates = Array.from(new Set(assignedStudents.map(s => s.exam_date)));
  
  // Default to first exam date if not set and dates exist
  useEffect(() => {
    if (!filterDate && examDates.length > 0) {
      setFilterDate(examDates[0]);
    }
  }, [examDates, filterDate]);

  const filteredStudents = assignedStudents.filter(s => {
    if (filterDate && s.exam_date !== filterDate) return false;
    if (filterHang && s.hang !== filterHang) return false;
    if (searchTerm) {
      const lower = searchTerm.toLowerCase();
      if (!s.name?.toLowerCase().includes(lower) && !s.cccd?.toLowerCase().includes(lower)) return false;
    }
    return true;
  });

  return (
    <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden">
      <div className="p-4 sm:p-5 border-b border-slate-200 bg-slate-50/70 flex flex-col gap-4">
        <div className="flex flex-wrap justify-between items-center gap-3">
          <h2 className="text-lg font-extrabold text-slate-900 flex items-center gap-2.5 min-w-0">
            <div className="p-1.5 rounded-lg bg-indigo-600 text-white shadow-xs shrink-0">
              <Users className="w-5 h-5" />
            </div>
            <span className="break-words">Danh sách Học viên Tốt nghiệp</span>
          </h2>
          <Button onClick={loadData} variant="outline" size="sm" className="bg-white rounded-lg">Tải lại</Button>
        </div>
        
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative w-full sm:w-64">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input 
                type="text" 
                placeholder="Tìm tên, CCCD..." 
                value={searchTerm}
                onChange={e => setSearchTerm(e.target.value)}
                className="h-9 pl-9 pr-3 rounded-lg border border-slate-200 bg-white w-full text-xs sm:text-sm font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
            <select 
              className="h-9 px-3 rounded-lg border border-slate-200 bg-white w-full sm:w-auto sm:min-w-[135px] text-xs sm:text-sm font-medium text-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              value={filterHang}
              onChange={e => setFilterHang(e.target.value)}
            >
              <option value="">Tất cả hạng</option>
              <option value="B-TD">Hạng B-TD</option>
              <option value="B-SS">Hạng B-SS</option>
              <option value="C1">Hạng C1</option>
              <option value="C">Hạng C</option>
              <option value="D2">Hạng D2</option>
              <option value="D">Hạng D</option>
            </select>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <select 
              className="h-9 px-3 rounded-lg border border-slate-200 bg-white w-full sm:w-auto sm:min-w-[180px] text-xs sm:text-sm font-medium text-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              value={filterDate}
              onChange={e => setFilterDate(e.target.value)}
            >
              <option value="">Tất cả ngày thi</option>
              {examDates.map(date => (
                <option key={date} value={date}>{date}</option>
              ))}
            </select>
            <Button className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold shadow-xs rounded-lg flex items-center gap-2 h-9">
              <FileSpreadsheet className="w-4 h-4 shrink-0" /> Xuất Excel
            </Button>
          </div>
        </div>
      </div>

      <div className="overflow-x-auto overflow-y-hidden bg-white">
        <table className="w-full text-sm text-left">
          <thead className="bg-slate-50 text-xs font-bold text-slate-600 uppercase tracking-wider border-b border-slate-200">
            <tr>
              <th className="px-4 py-3.5 w-16 text-center whitespace-nowrap">STT</th>
              <th className="px-4 py-3.5 whitespace-nowrap">CCCD</th>
              <th className="px-4 py-3.5 whitespace-nowrap">Khóa</th>
              <th className="px-4 py-3.5">Họ và tên</th>
              <th className="px-4 py-3.5 whitespace-nowrap">Ngày sinh</th>
              <th className="px-4 py-3.5 whitespace-nowrap">Hạng</th>
              <th className="px-4 py-3.5 text-center whitespace-nowrap">Loại</th>
              <th className="px-4 py-3.5 text-center whitespace-nowrap">Điều kiện</th>
              <th className="px-4 py-3.5 text-center whitespace-nowrap">Hành động</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {loading ? (
              <tr><td colSpan={9} className="text-center py-8 text-slate-500">Đang tải dữ liệu...</td></tr>
            ) : filteredStudents.length === 0 ? (
              <tr><td colSpan={9} className="text-center py-8 text-slate-500">Chưa có dữ liệu học viên</td></tr>
            ) : (
              filteredStudents.map((st, i) => {
                const isDateValid = !st.exam_date || !st.file_completion_date || st.file_completion_date <= st.exam_date;
                const isEligible = st.has_5_pdf_lt && st.has_file_dat && st.has_file_mp && isDateValid;
                return (
                  <tr key={st.cccd} className="hover:bg-indigo-50/25 transition-colors">
                    <td className="px-4 py-3 font-medium text-slate-600 text-center whitespace-nowrap">{st.stt || (i + 1)}</td>
                    <td className="px-4 py-3 font-mono text-xs whitespace-nowrap">{st.cccd}</td>
                    <td className="px-4 py-3 font-semibold text-slate-700 whitespace-nowrap">{st.khoa || '-'}</td>
                    <td className="px-4 py-3 font-bold text-slate-800">{st.name}</td>
                    <td className="px-4 py-3 whitespace-nowrap">{st.dob}</td>
                    <td className="px-4 py-3 font-bold text-indigo-600 whitespace-nowrap">{st.hang}</td>
                    <td className="px-4 py-3 text-center whitespace-nowrap">
                      {st.is_retake ? (
                        <span className="px-2 py-0.5 rounded text-xs font-bold bg-amber-100 text-amber-700 whitespace-nowrap">Thi lại</span>
                      ) : (
                        <span className="px-2 py-0.5 rounded text-xs font-bold bg-indigo-50 text-indigo-700 border border-indigo-100 whitespace-nowrap">Mới</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-center whitespace-nowrap">
                      {isEligible ? (
                        <CheckCircle2 className="w-5 h-5 text-emerald-500 mx-auto" />
                      ) : (
                        <span className="px-2 py-0.5 rounded text-xs font-bold bg-rose-100 text-rose-700 whitespace-nowrap">Chưa đủ</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-center whitespace-nowrap">
                      <Button 
                        variant="ghost" 
                        size="sm" 
                        onClick={() => handleUnassign(st.cccd)}
                        className="text-rose-600 hover:text-rose-700 hover:bg-rose-50 h-8 px-2"
                        title="Hủy lịch thi"
                      >
                        <Trash2 className="w-4 h-4" />
                      </Button>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
