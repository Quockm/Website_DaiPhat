"use client";
import React, { useState, useEffect } from "react";
import { getTestingStudents, updateTestingCheck, assignTestingExamDates, syncGraduationToTesting } from "@/actions/testing/students.actions";
import { getExamSchedules } from "@/actions/exam-schedules.actions";
import { Button } from "@/components/ui/button";
import { FileCheck, AlertCircle, Calendar, CheckCircle2, Search } from "lucide-react";

// Helper to parse "DD/MM/YYYY" or "YYYY-MM-DD" into a JS Date
function parseDate(dateStr: string) {
  if (!dateStr) return null;
  if (dateStr.includes('/')) {
    const [d, m, y] = dateStr.split('/');
    return new Date(Number(y), Number(m) - 1, Number(d));
  }
  return new Date(dateStr);
}

export function TestingEligibilityTab() {
  const [students, setStudents] = useState<any[]>([]);
  const [schedules, setSchedules] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  
  // Batch selection states
  const [selectedCccds, setSelectedCccds] = useState<Set<string>>(new Set());
  const [selectedSchedule, setSelectedSchedule] = useState<string>("");
  const [assigning, setAssigning] = useState(false);

  const [searchTerm, setSearchTerm] = useState("");
  const [filterHang, setFilterHang] = useState("");
  const [minDays, setMinDays] = useState(18);

  const loadData = async () => {
    setLoading(true);
    // Tự động đồng bộ các học viên đã ĐẠT Tốt nghiệp sang bảng Sát hạch
    await syncGraduationToTesting();

    const [resStudents, resSchedules] = await Promise.all([
      getTestingStudents(),
      getExamSchedules('SH')
    ]);
    
    if (resStudents.success) {
      setStudents(resStudents.data || []);
    } else {
      alert("Lỗi tải danh sách: " + resStudents.error);
    }
    
    if (resSchedules.success && resSchedules.data) {
      setSchedules(resSchedules.data);
    }
    
    setSelectedCccds(new Set());
    setLoading(false);
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleToggle = async (cccd: string, field: 'is_health_check' | 'is_profile_valid', currentValue: boolean) => {
    setStudents(prev => prev.map(s => s.cccd === cccd ? { ...s, [field]: !currentValue } : s));
    const res = await updateTestingCheck(cccd, field, !currentValue);
    if (!res.success) {
      alert("Lỗi lưu dữ liệu: " + res.error);
      loadData();
    }
  };

  const handleAssign = async () => {
    if (!selectedSchedule) return alert("Vui lòng chọn ngày thi dự kiến trước!");
    if (selectedCccds.size === 0) return alert("Vui lòng chọn ít nhất 1 học viên đủ điều kiện!");
    
    setAssigning(true);
    const res = await assignTestingExamDates(Array.from(selectedCccds), selectedSchedule);
    if (res.success) {
      alert(`Đã xếp lịch thi cho ${selectedCccds.size} học viên thành công!`);
      loadData();
    } else {
      alert("Lỗi xếp lịch: " + res.error);
    }
    setAssigning(false);
  };

  // Tính toán điều kiện của từng học viên
  const checkEligibility = (st: any) => {
    if (!selectedSchedule) return false;
    if (!st.tn_kq_final || st.tn_kq_final.trim().toUpperCase() !== 'ĐẠT') return false;
    
    const scheduleDateObj = parseDate(selectedSchedule);
    const tnDateObj = parseDate(st.tn_exam_date);
    
    if (!scheduleDateObj || !tnDateObj) return false;
    
    const diffTime = scheduleDateObj.getTime() - tnDateObj.getTime();
    const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
    
    const isTimeValid = scheduleDateObj >= tnDateObj && diffDays >= minDays;
    return isTimeValid && st.is_health_check && st.is_profile_valid;
  };

  // Chỉ hiển thị học viên chưa có lịch thi + lọc cơ bản
  // Chỉ hiển thị học viên chưa có lịch thi hoặc RỚT/VẮNG ở lịch thi trước + lọc cơ bản
  const unassignedStudents = students.filter(st => {
    const isFailed = st.kq_final && (
      st.kq_final.toLowerCase().includes('rớt') || 
      st.kq_final.toLowerCase().includes('hỏng') || 
      st.kq_final.toLowerCase().includes('vắng') || 
      st.kq_final.toLowerCase().includes('không đạt')
    );
    // Nếu có lịch thi nhưng KHÔNG bị rớt (tức là chưa thi hoặc đã đậu) -> Ẩn khỏi hàng chờ
    if (st.exam_date && st.exam_date.trim() !== '' && !isFailed) return false;
    
    if (!st.tn_kq_final || st.tn_kq_final.trim().toUpperCase() !== 'ĐẠT') return false; // Chỉ lấy người đã ĐẠT Tốt nghiệp
    if (filterHang && st.hang !== filterHang) return false;
    if (searchTerm) {
      const lower = searchTerm.toLowerCase();
      if (!st.name?.toLowerCase().includes(lower) && !st.cccd?.toLowerCase().includes(lower)) return false;
    }
    return true;
  });

  const toggleSelectAll = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.checked) {
      // Chỉ cho phép chọn những người đủ điều kiện
      const eligibleCccds = unassignedStudents.filter(checkEligibility).map(s => s.cccd);
      setSelectedCccds(new Set(eligibleCccds));
    } else {
      setSelectedCccds(new Set());
    }
  };

  const toggleSelect = (cccd: string, isEligible: boolean) => {
    if (!isEligible) return alert("Học viên này chưa đủ điều kiện!");
    const next = new Set(selectedCccds);
    if (next.has(cccd)) next.delete(cccd);
    else next.add(cccd);
    setSelectedCccds(next);
  };

  return (
    <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden">
      <div className="p-4 sm:p-5 border-b border-slate-200 bg-slate-50/70 flex flex-col gap-4">
        <div className="flex flex-wrap justify-between items-center gap-3">
          <h2 className="text-lg font-extrabold text-slate-900 flex items-center gap-2.5 leading-snug min-w-0">
            <div className="p-1.5 rounded-lg bg-indigo-600 text-white shadow-xs shrink-0">
              <FileCheck className="w-5 h-5" />
            </div>
            <span>Phòng Chờ Xét Duyệt &amp; Xếp Lịch Sát Hạch</span>
          </h2>
          <Button onClick={loadData} variant="outline" size="sm" className="bg-white rounded-lg" disabled={loading}>
            {loading ? "Đang tải..." : "Tải lại"}
          </Button>
        </div>

        <div className="flex flex-wrap items-end gap-3.5 p-3.5 bg-white rounded-xl border border-slate-200 shadow-2xs">
          <div className="space-y-1.5 flex-1 min-w-[200px]">
            <label className="text-xs sm:text-sm font-bold text-slate-700 flex items-center gap-1.5">
              <Calendar className="w-4 h-4 text-indigo-600 shrink-0" /> Ngày dự kiến thi Sát hạch
            </label>
            <select 
              value={selectedSchedule}
              onChange={(e) => {
                setSelectedSchedule(e.target.value);
                setSelectedCccds(new Set()); // reset selection when date changes
              }}
              className="w-full h-9 border border-slate-200 rounded-lg px-3 bg-slate-50 focus:bg-white text-xs sm:text-sm font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            >
              <option value="">-- Chọn ngày thi dự kiến --</option>
              {schedules.map(sch => (
                <option key={sch.id} value={sch.exam_date}>
                  {sch.exam_date} {sch.title ? `- ${sch.title}` : ''}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5 w-32">
            <label className="text-xs sm:text-sm font-bold text-slate-700">Tối thiểu (ngày)</label>
            <input 
              type="number" 
              value={minDays} 
              onChange={e => { setMinDays(Number(e.target.value)); setSelectedCccds(new Set()); }}
              className="w-full h-9 border border-slate-200 rounded-lg px-3 text-center text-xs sm:text-sm font-semibold bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>
          
          <Button 
            onClick={handleAssign} 
            disabled={assigning || selectedCccds.size === 0 || !selectedSchedule}
            className="h-9 bg-indigo-600 hover:bg-indigo-700 text-white font-bold shadow-xs rounded-lg px-5 whitespace-nowrap"
          >
            {assigning ? "Đang xử lý..." : `Xác nhận Xếp lịch (${selectedCccds.size})`}
          </Button>
        </div>

        <div className="flex flex-col sm:flex-row gap-2.5 sm:gap-3">
          <div className="relative flex-1 min-w-0 sm:max-w-sm">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              placeholder="Tìm theo CCCD hoặc Tên..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full h-9 pl-9 pr-3 border border-slate-200 rounded-lg bg-white text-xs sm:text-sm font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>
          <select
            value={filterHang}
            onChange={(e) => setFilterHang(e.target.value)}
            className="h-9 border border-slate-200 rounded-lg px-3 bg-white text-xs sm:text-sm font-medium text-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500 w-full sm:w-48"
          >
            <option value="">Tất cả các hạng</option>
            <option value="B-TD">B-TD</option>
            <option value="B-SS">B-SS</option>
            <option value="C1">C1</option>
            <option value="C">C</option>
            <option value="D2">D2</option>
            <option value="D">D</option>
          </select>
        </div>
      </div>

      <div className="overflow-x-auto overflow-y-hidden bg-white">
        <table className="w-full text-sm text-left">
          <thead className="bg-slate-50 text-xs font-bold text-slate-600 uppercase tracking-wider border-b border-slate-200">
            <tr>
              <th className="px-4 py-3.5 w-12 text-center border-r border-slate-200 whitespace-nowrap">
                <input 
                  type="checkbox" 
                  className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-600 w-4 h-4 cursor-pointer"
                  onChange={toggleSelectAll}
                  checked={unassignedStudents.length > 0 && selectedCccds.size > 0 && selectedCccds.size === unassignedStudents.filter(checkEligibility).length}
                />
              </th>
              <th className="px-4 py-3.5 border-r border-slate-200 whitespace-nowrap">CCCD</th>
              <th className="px-4 py-3.5 border-r border-slate-200">Họ và Tên</th>
              <th className="px-4 py-3.5 text-center border-r border-slate-200 whitespace-nowrap">Hạng</th>
              <th className="px-4 py-3.5 text-center border-r border-slate-200 whitespace-nowrap">Ngày đậu TN</th>
              <th className="px-4 py-3.5 text-center border-r border-slate-200 w-28 whitespace-nowrap">Sức khỏe hợp lệ</th>
              <th className="px-4 py-3.5 text-center border-r border-slate-200 w-28 whitespace-nowrap">Hồ sơ đạt</th>
              <th className="px-4 py-3.5 text-center w-32 whitespace-nowrap">Điều kiện</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {loading ? (
              <tr><td colSpan={8} className="text-center py-8 text-slate-500">Đang tải dữ liệu...</td></tr>
            ) : unassignedStudents.length === 0 ? (
              <tr><td colSpan={8} className="text-center py-8 text-slate-500">Không có học viên nào đang chờ xếp lịch (Đã thi đậu TN).</td></tr>
            ) : (
              unassignedStudents.map((st, i) => {
                const isEligible = checkEligibility(st);
                const isSelected = selectedCccds.has(st.cccd);

                return (
                  <tr key={st.cccd} className={`transition-colors ${isSelected ? 'bg-indigo-50/50' : 'hover:bg-indigo-50/25'}`}>
                    <td className="px-4 py-3 text-center border-r border-slate-100 whitespace-nowrap">
                      <input 
                        type="checkbox" 
                        className={`rounded w-4 h-4 text-indigo-600 focus:ring-indigo-600 ${isEligible ? 'cursor-pointer border-slate-300' : 'cursor-not-allowed border-slate-200 bg-slate-100'}`}
                        checked={isSelected}
                        onChange={() => toggleSelect(st.cccd, isEligible)}
                        disabled={!isEligible}
                      />
                    </td>
                    <td className="px-4 py-3 font-mono text-xs font-medium text-slate-700 border-r border-slate-100 whitespace-nowrap">{st.cccd}</td>
                    <td className="px-4 py-3 border-r border-slate-100">
                      <div className="text-slate-900 font-semibold">{st.name}</div>
                      {st.kq_final && (st.kq_final.toLowerCase().includes('rớt') || st.kq_final.toLowerCase().includes('hỏng') || st.kq_final.toLowerCase().includes('vắng') || st.kq_final.toLowerCase().includes('không đạt')) && (
                        <div className="mt-1 flex flex-col gap-1">
                          <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-bold bg-rose-100 text-rose-700 w-fit whitespace-nowrap">
                            THI LẠI ({st.kq_final})
                          </span>
                          <span className="text-[10px] font-medium text-slate-500 flex flex-wrap gap-1">
                            {st.result_lt?.toLowerCase().includes('rớt') && <span className="bg-slate-100 px-1 rounded border border-slate-200 whitespace-nowrap">Rớt LT</span>}
                            {st.result_hinh?.toLowerCase().includes('rớt') && <span className="bg-slate-100 px-1 rounded border border-slate-200 whitespace-nowrap">Rớt Hình</span>}
                            {st.result_duong?.toLowerCase().includes('rớt') && <span className="bg-slate-100 px-1 rounded border border-slate-200 whitespace-nowrap">Rớt Đường</span>}
                            {st.exam_date && <span className="text-slate-400 font-normal whitespace-nowrap">Ngày thi: {st.exam_date}</span>}
                          </span>
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-center border-r border-slate-100 whitespace-nowrap">
                      <span className="px-2 py-1 bg-indigo-50 text-indigo-700 border border-indigo-100 rounded text-xs font-bold whitespace-nowrap">{st.hang}</span>
                    </td>
                    <td className="px-4 py-3 text-center text-slate-600 font-medium border-r border-slate-100 whitespace-nowrap">
                      {st.tn_exam_date || '-'}
                    </td>
                    <td className="px-4 py-3 text-center border-r border-slate-100 whitespace-nowrap">
                      <button 
                        onClick={() => handleToggle(st.cccd, 'is_health_check', st.is_health_check)}
                        className={`w-6 h-6 rounded-md inline-flex items-center justify-center transition-colors cursor-pointer ${st.is_health_check ? 'bg-emerald-100 text-emerald-600 font-bold' : 'bg-slate-100 text-slate-400 hover:bg-slate-200'}`}
                      >
                        {st.is_health_check ? "✓" : ""}
                      </button>
                    </td>
                    <td className="px-4 py-3 text-center border-r border-slate-100 whitespace-nowrap">
                      <button 
                        onClick={() => handleToggle(st.cccd, 'is_profile_valid', st.is_profile_valid)}
                        className={`w-6 h-6 rounded-md inline-flex items-center justify-center transition-colors cursor-pointer ${st.is_profile_valid ? 'bg-emerald-100 text-emerald-600 font-bold' : 'bg-slate-100 text-slate-400 hover:bg-slate-200'}`}
                      >
                        {st.is_profile_valid ? "✓" : ""}
                      </button>
                    </td>
                    <td className="px-4 py-3 text-center whitespace-nowrap">
                      {!selectedSchedule ? (
                        <span className="text-xs text-slate-400 italic whitespace-nowrap">Chưa chọn ngày thi</span>
                      ) : isEligible ? (
                        <div className="inline-flex items-center justify-center gap-1.5 text-emerald-700 bg-emerald-50 border border-emerald-200/80 px-2.5 py-1 rounded-lg whitespace-nowrap">
                          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                          <span className="text-xs font-bold">Đủ ĐK</span>
                        </div>
                      ) : (
                        <div className="inline-flex items-center justify-center gap-1.5 text-rose-600 bg-rose-50 border border-rose-200/80 px-2.5 py-1 rounded-lg whitespace-nowrap">
                          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                          <span className="text-xs font-semibold">Chưa đủ</span>
                        </div>
                      )}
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
