"use client";

import React, { useState, useEffect, useMemo } from "react";
import { BarChart3, Users, Search, Download, FileSpreadsheet, ListOrdered, Trash2, ChevronDown, ChevronUp } from "lucide-react";
import { Button } from "@/components/ui/button";

import * as XLSX from "xlsx";
import { getExamSchedules, saveKqshResults, getKqshResults, deleteKqshResults } from "@/actions/exam-schedules.actions";

const normalizeKq = (s: any) => {
  const rLt = (s.result_lt || "").toString().toLowerCase();
  const rHinh = (s.result_hinh || "").toString().toLowerCase();
  const rDuong = (s.result_duong || "").toString().toLowerCase();
  const final = (s.kq_final || '').toString().trim().toLowerCase();
  
  // Requirement: "học viên vắng là học viên có 1 môn trong 3 môn là vắng"
  if (rLt.includes('vắng') || rHinh.includes('vắng') || rDuong.includes('vắng') || final.includes('vắng')) {
    return 'absent';
  }
  
  if (final.includes('rớt') || final.includes('trượt') || final.includes('không') || final.includes('hỏng')) return 'fail';
  if (final.includes('đạt')) return 'pass';

  const hasFail = rLt.includes("rớt") || rLt.includes("trượt") || rLt.includes("không") || 
                  rHinh.includes("rớt") || rHinh.includes("trượt") || rHinh.includes("không") ||
                  rDuong.includes("rớt") || rDuong.includes("trượt") || rDuong.includes("không");
                  
  const hasPass = (rLt.includes("đạt") && !rLt.includes("không")) || 
                  (rHinh.includes("đạt") && !rHinh.includes("không")) || 
                  (rDuong.includes("đạt") && !rDuong.includes("không"));
                  
  if (hasFail) return 'fail';
  if (hasPass) return 'pass';
  
  if (!rLt && !rHinh && !rDuong && !final) return '';
  return 'fail';
};


// Removed isRequired as user requested to rely on 'x' in result columns instead

export function StatsTab() {

  const [schedules, setSchedules] = React.useState<any[]>([]);
  const [selectedScheduleId, setSelectedScheduleId] = React.useState("");
  const [students, setStudents] = React.useState<any[]>([]);
  const [loading, setLoading] = React.useState(false);
  const [search, setSearch] = React.useState("");
  const [teachers, setTeachers] = React.useState<string[]>([]);
  const [selectedGv, setSelectedGv] = React.useState("");
  const [uploading, setUploading] = React.useState(false);
  const [uploadProgress, setUploadProgress] = React.useState(0);
  const [sortConfig, setSortConfig] = React.useState<{ key: string, direction: 'asc' | 'desc' } | null>(null);
  const [showFailDetails, setShowFailDetails] = React.useState(false);
  const [showTeacherStats, setShowTeacherStats] = React.useState(false);

  const handleSort = (key: string) => {
    let direction: 'asc' | 'desc' = 'desc';
    if (sortConfig && sortConfig.key === key && sortConfig.direction === 'desc') {
      direction = 'asc';
    }
    setSortConfig({ key, direction });
  };

  useEffect(() => {
    async function fetchSchedules() {
      const res = await getExamSchedules("SH");
      if (res.success && res.data) {
        setSchedules(res.data);
        if (res.data.length > 0) {
          setSelectedScheduleId(res.data[0].id.toString());
        }
      }
    }
    fetchSchedules();
  }, []);

  const fetchResults = async () => {
    if (!selectedScheduleId) return;
    setLoading(true);
    const res = await getKqshResults(Number(selectedScheduleId));
    if (res.success && res.data) {
      setStudents(res.data);
      const distinctGV = Array.from(new Set(res.data.map((s: any) => s.gv).filter(Boolean))) as string[];
      setTeachers(distinctGV);
    } else {
      setStudents([]);
      setTeachers([]);
    }
    setLoading(false);
  };

  useEffect(() => {
    fetchResults();
  }, [selectedScheduleId]);

  const handleDeleteResults = async () => {
    if (!selectedScheduleId) return;
    const confirmDelete = confirm("Bạn có chắc chắn muốn xóa toàn bộ dữ liệu Kết Quả Sát Hạch của kỳ này không?");
    if (!confirmDelete) return;

    setLoading(true);
    const res = await deleteKqshResults(Number(selectedScheduleId));
    if (res.success) {
      alert("Đã xóa dữ liệu Kết Quả Sát Hạch thành công!");
      await fetchResults(); // Reload
    } else {
      alert("Xóa thất bại: " + res.error);
      setLoading(false);
    }
  };


  const handleFileUpload = async (e: any) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!selectedScheduleId) {
      alert("Vui lòng chọn một Ngày Sát Hạch (Kỳ SH) trước khi upload!");
      return;
    }

    setUploading(true);
    setUploadProgress(10);

    const reader = new FileReader();
    reader.onload = async (event) => {
      try {
        const data = event.target?.result;
        const workbook = XLSX.read(data, { type: "binary" });
        const firstSheetName = workbook.SheetNames[0];
        const worksheet = workbook.Sheets[firstSheetName];
        
        const rows: any[][] = XLSX.utils.sheet_to_json(worksheet, { header: 1, raw: false, dateNF: "dd-mm-yyyy" });
        
        let headerIdx = -1;
        for (let i = 0; i < Math.min(20, rows.length); i++) {
          if (rows[i] && rows[i].some(c => typeof c === 'string' && c.includes('Số báo danh'))) {
            headerIdx = i;
            break;
          }
        }
        
        if (headerIdx === -1) {
          alert("Không tìm thấy dòng tiêu đề hợp lệ trong file!");
          setUploading(false);
          return;
        }

        const headers = rows[headerIdx].map((h: any) => (h || '').toString().trim());
        const mappedStudents: any[] = [];
        
        const col = (name: string) => headers.findIndex(h => h.includes(name));
        const idxSTT = col('STT');
        const idxMaKy = col('Mã kỳ');
        const idxSBD = col('Số báo danh');
        const idxName = col('Họ và tên');
        const idxCCCD = col('Số chứng minh');
        const idxNgaySinh = col('Ngày sinh');
        const idxGioiTinh = col('Giới tính');
        const idxQuocTich = col('Quốc tịch');
        const idxNoiCuTru = col('Nơi cư trú');
        const idxHang = col('Hạng');
        const idxNdsh = col('Nội dung');
        const idxDiemLT = col('điểm đạt Lý thuyết');
        const idxKqLT = col('Kết quả môn Lý thuyết');
        const idxDiemHinh = col('điểm đạt Hình');
        const idxKqHinh = col('Kết quả môn Hình');
        const idxDiemDuong = col('điểm đạt Đường');
        const idxKqDuong = col('Kết quả môn Đường');
        const idxKqFinal = col('Kết quả sát hạch');
        const idxGV = col('GV');
        const idxNgaySH = col('Ngày SH');
        
        for (let i = headerIdx + 1; i < rows.length; i++) {
          const row = rows[i];
          if (!row || row.length === 0 || !row[idxName]) continue;
          
          const sched = schedules.find(s => s.id.toString() === selectedScheduleId);
          mappedStudents.push({
            ma_ky_sh: row[idxMaKy],
            stt: row[idxSTT],
            sbd: row[idxSBD],
            name: row[idxName],
            cccd: row[idxCCCD],
            ngay_sinh: row[idxNgaySinh],
            gioi_tinh: row[idxGioiTinh],
            quoc_tich: row[idxQuocTich],
            noi_cu_tru: row[idxNoiCuTru],
            hang: row[idxHang],
            ndsh: row[idxNdsh],
            score_lt: row[idxDiemLT],
            result_lt: row[idxKqLT],
            score_hinh: row[idxDiemHinh],
            result_hinh: row[idxKqHinh],
            score_duong: row[idxDiemDuong],
            result_duong: row[idxKqDuong],
            kq_final: row[idxKqFinal],
            exam_date: (idxNgaySH !== -1 && row[idxNgaySH]) ? (row[idxNgaySH].toString().includes('-') || row[idxNgaySH].toString().includes('/') ? row[idxNgaySH].toString().replace(/\//g, '-') : row[idxNgaySH]) : (sched ? sched.exam_date : ""),
            gv: (idxGV !== -1 && row[idxGV]) ? row[idxGV] : ""
          });
        }
        
        setUploadProgress(50);

        // Save to DB
        setUploadProgress(70);
        const res = await saveKqshResults(Number(selectedScheduleId), mappedStudents);
        if (res.success) {
          alert("Lưu kết quả sát hạch thành công!");
          setUploadProgress(100);
          setStudents(mappedStudents);
          const distinctGV = Array.from(new Set(mappedStudents.map(s => s.gv).filter(Boolean)));
          setTeachers(distinctGV);
        } else {
          alert("Lưu kết quả thất bại: " + res.error);
        }
        
      } catch (err) {
        console.error(err);
        alert("Lỗi đọc file Excel.");
      }
      setUploading(false);
      e.target.value = null;
    };
    reader.readAsBinaryString(file);
  };

  const exportTeacherStatsToExcel = () => {
    if (teacherStats.length === 0) return;
    const ws = XLSX.utils.json_to_sheet(teacherStats.map((s: any) => ({
      "Giáo Viên": s.gv,
      "Tổng HV": s.total,
      "Đậu": s.pass,
      "Trượt (Tổng)": s.fail,
      "Rớt LT": s.failLt,
      "Rớt TH": s.failHinh,
      "Rớt Đường": s.failDuong,
      "Vắng": s.absent,
      "Tỷ lệ Đậu (%)": Math.round(s.tRate),
      "Tỷ lệ Rớt (%)": Math.round(s.fRate),
      "Tỷ lệ Vắng (%)": Math.round(s.aRate)
    })));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "ThongKeGV");
    XLSX.writeFile(wb, `Thong_Ke_Giao_Vien_KySH_${selectedScheduleId}.xlsx`);
  };

  const exportStudentStatsToExcel = () => {
    if (filteredStudents.length === 0) return;
    const ws = XLSX.utils.json_to_sheet(filteredStudents.map((s: any, idx: number) => ({
      "STT": s.stt || idx + 1,
      "SBD": s.sbd,
      "Họ Tên": s.name,
      "CCCD": s.cccd,
      "Giáo Viên": s.gv,
      "Hạng": s.hang,
      "Nội dung thi": s.ndsh,
      "Ngày Thi": s.exam_date,
      "Điểm LT": s.score_lt,
      "KQ LT": s.result_lt,
      "Điểm Hình": s.score_hinh,
      "KQ Hình": s.result_hinh,
      "Điểm Đường": s.score_duong,
      "KQ Đường": s.result_duong,
      "Kết Quả Cuối": s.kq_final
    })));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "ChiTietHV");
    XLSX.writeFile(wb, `Chi_Tiet_Hoc_Vien_KySH_${selectedScheduleId}.xlsx`);
  };


  const filteredStudents = useMemo(() => {
    return students.filter(s => {
      const term = search.toLowerCase();
      const matchSearch = term === "" || 
        (s.name && s.name.toLowerCase().includes(term)) ||
        (s.sbd && s.sbd.toString().includes(term));
      const matchGv = selectedGv ? s.gv === selectedGv : true;
      return matchSearch && matchGv;
    });
  }, [students, search, selectedGv]);

  const { total, pass, fail, absent } = useMemo(() => {
    let total = filteredStudents.length;
    let pass = 0;
    let fail = 0;
    let absent = 0;

    filteredStudents.forEach(s => {
      const res = normalizeKq(s);
      if (res === 'pass') pass++;
      else if (res === 'fail') fail++;
      else if (res === 'absent') absent++;
    });

    return { total, pass, fail, absent };
  }, [filteredStudents]);

  const passRate = total > 0 ? Math.round((pass / total) * 100) : 0;
  const failRate = total > 0 ? Math.round((fail / total) * 100) : 0;
  const absentRate = total > 0 ? Math.round((absent / total) * 100) : 0;

  // Teacher statistics aggregation
  const teacherStats = useMemo(() => {
    const stats: Record<string, any> = {};
    
    students.forEach(s => {
      const gv = s.gv || 'Chưa phân bổ';
      if (!stats[gv]) {
        stats[gv] = { gv, total: 0, pass: 0, fail: 0, absent: 0, tRate: 0, fRate: 0, aRate: 0, failLt: 0, failHinh: 0, failDuong: 0 };
      }
      stats[gv].total++;
      const res = normalizeKq(s);
      if (res === 'pass') stats[gv].pass++;
      else if (res === 'fail') {
        stats[gv].fail++;
        const rLt = (s.result_lt || "").toString().toLowerCase();
        const rHinh = (s.result_hinh || "").toString().toLowerCase();
        const rDuong = (s.result_duong || "").toString().toLowerCase();
        
        if (rLt.includes("rớt") || rLt.includes("trượt") || rLt.includes("không")) stats[gv].failLt++;
        if (rHinh.includes("rớt") || rHinh.includes("trượt") || rHinh.includes("không")) stats[gv].failHinh++;
        if (rDuong.includes("rớt") || rDuong.includes("trượt") || rDuong.includes("không")) stats[gv].failDuong++;
      }
      else if (res === 'absent') stats[gv].absent++;
    });

    const result = Object.values(stats).map(stat => {
      stat.tRate = stat.total > 0 ? (stat.pass / stat.total) * 100 : 0;
      stat.fRate = stat.total > 0 ? (stat.fail / stat.total) * 100 : 0;
      stat.aRate = stat.total > 0 ? (stat.absent / stat.total) * 100 : 0;
      return stat;
    });

    if (sortConfig) {
      result.sort((a, b) => {
        let valA = a[sortConfig.key];
        let valB = b[sortConfig.key];
        if (typeof valA === 'string' && typeof valB === 'string') {
          return sortConfig.direction === 'asc' ? valA.localeCompare(valB) : valB.localeCompare(valA);
        }
        return sortConfig.direction === 'asc' ? valA - valB : valB - valA;
      });
    } else {
      result.sort((a, b) => b.total - a.total);
    }

    return result;
  }, [students, sortConfig]);

  const normalizeComponentKq = (text: string) => {
    if (!text) return null;
    const t = text.toLowerCase();
    if (t.includes('rớt') || t.includes('trượt') || t.includes('không') || t.includes('hỏng')) return 'RỚT';
    if (t.includes('vắng')) return 'VẮNG';
    if (t.includes('đạt')) return 'ĐẠT';
    return text; // Return text for things like 'x'
  };

  const renderScoreCell = (student: any, scoreProp: string, resultProp: string) => {
    const score = (student[scoreProp] || '').toString().trim();
    const resultText = (student[resultProp] || '').toString().trim();
    
    const normalizedRes = normalizeComponentKq(resultText);
    if (!score && !resultText) return <div className="text-slate-400 italic text-xs">Chưa có</div>;
    
    let colorClass = "text-slate-600 font-semibold";
    if (normalizedRes === 'ĐẠT') colorClass = "text-emerald-600 font-bold";
    else if (normalizedRes === 'RỚT') colorClass = "text-rose-600 font-bold";
    else if (normalizedRes === 'VẮNG') colorClass = "text-amber-600 font-bold";

    return (
      <div className="flex flex-col items-center justify-center gap-1">
        {normalizedRes ? (
          <span className={colorClass}>{normalizedRes}</span>
        ) : (
          <span className="text-slate-500 font-semibold">{score}</span>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-5 min-w-0">
      <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-extrabold text-slate-900 flex items-center gap-2.5 leading-snug min-w-0">
            <div className="p-1.5 rounded-lg bg-indigo-600 text-white shadow-xs shrink-0">
              <BarChart3 className="w-5 h-5" />
            </div>
            <span>Kết Quả Sát Hạch &amp; Thống Kê</span>
          </h2>
          
          <div className="flex flex-wrap items-center gap-2">
            <select 
              className="h-9 px-3 rounded-lg border border-slate-200 bg-white text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 font-semibold text-slate-700 max-w-full"
              value={selectedScheduleId}
              onChange={(e) => setSelectedScheduleId(e.target.value)}
            >
              {schedules.map(s => (
                <option key={s.id} value={s.id}>{s.title} ({s.exam_date})</option>
              ))}
            </select>
            <Button
              variant="destructive"
              size="sm"
              onClick={handleDeleteResults}
              disabled={loading || uploading || students.length === 0}
              className="gap-1.5 h-9 rounded-lg font-bold"
            >
              <Trash2 className="w-4 h-4 shrink-0" />
              Xóa Dữ Liệu
            </Button>
            <label className={`px-3.5 h-9 rounded-lg text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 transition-colors leading-snug ${
              uploading ? 'bg-slate-100 text-slate-500 cursor-not-allowed' : 'bg-indigo-600 hover:bg-indigo-700 text-white cursor-pointer shadow-xs'
            }`}>
              {uploading ? (
                <>
                  <div className="w-4 h-4 border-2 border-slate-500 border-t-transparent rounded-full animate-spin shrink-0" />
                  <span>Đang xử lý {uploadProgress}%...</span>
                </>
              ) : (
                <>
                  <FileSpreadsheet className="w-4 h-4 shrink-0" />
                  <span>Upload KQSH</span>
                </>
              )}
              <input type="file" className="hidden" accept=".xls,.xlsx" onChange={handleFileUpload} disabled={uploading} />
            </label>
          </div>
        </div>

        <div className="p-4 sm:p-5 bg-white grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-5 gap-3.5">
          <div className="bg-white p-4 rounded-xl border-l-4 border-l-indigo-600 border-y border-r border-slate-200 shadow-2xs min-w-0">
            <h3 className="font-semibold text-slate-600 text-xs sm:text-sm leading-snug">Tổng Học Viên</h3>
            <p className="text-2xl sm:text-3xl font-extrabold text-slate-800 mt-1.5">{total}</p>
          </div>
          <div className="bg-white p-4 rounded-xl border-l-4 border-l-emerald-500 border-y border-r border-slate-200 shadow-2xs min-w-0">
            <h3 className="font-semibold text-slate-600 text-xs sm:text-sm leading-snug">Đậu Sát Hạch</h3>
            <p className="text-2xl sm:text-3xl font-extrabold text-emerald-600 mt-1.5">{pass}</p>
          </div>
          <div className="bg-white p-4 rounded-xl border-l-4 border-l-rose-500 border-y border-r border-slate-200 shadow-2xs min-w-0">
            <h3 className="font-semibold text-slate-600 text-xs sm:text-sm leading-snug">Trượt Sát Hạch</h3>
            <p className="text-2xl sm:text-3xl font-extrabold text-rose-600 mt-1.5">{fail}</p>
          </div>
          <div className="bg-white p-4 rounded-xl border-l-4 border-l-amber-500 border-y border-r border-slate-200 shadow-2xs min-w-0">
            <h3 className="font-semibold text-slate-600 text-xs sm:text-sm leading-snug">Vắng Sát Hạch</h3>
            <p className="text-2xl sm:text-3xl font-extrabold text-amber-600 mt-1.5">{absent}</p>
          </div>
          <div className="col-span-2 sm:col-span-1 bg-white p-4 rounded-xl border-l-4 border-l-indigo-500 border-y border-r border-slate-200 shadow-2xs min-w-0">
            <h3 className="font-semibold text-slate-600 text-xs sm:text-sm leading-snug">Tỷ lệ Đậu</h3>
            <p className="text-2xl sm:text-3xl font-extrabold text-indigo-600 mt-1.5">{passRate}%</p>
          </div>
        </div>
      </div>
      
      <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden">
        <div className={`p-4 sm:p-5 bg-slate-50/70 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${showTeacherStats ? 'border-b border-slate-200' : ''}`}>
          <button 
            type="button"
            className="text-lg font-extrabold text-slate-900 flex items-center gap-2.5 hover:text-indigo-600 transition-colors cursor-pointer text-left"
            onClick={() => setShowTeacherStats(!showTeacherStats)}
          >
            <div className="p-1.5 rounded-lg bg-indigo-600 text-white shadow-xs shrink-0">
              <Users className="w-5 h-5" />
            </div>
            <span>Thống kê theo Giáo viên</span>
            {showTeacherStats ? <ChevronUp className="w-5 h-5 text-slate-400 shrink-0" /> : <ChevronDown className="w-5 h-5 text-slate-400 shrink-0" />}
          </button>
          
          {showTeacherStats && (
            <div className="flex flex-wrap gap-2">
              <Button 
                variant="outline" 
                size="sm" 
                onClick={() => setShowFailDetails(!showFailDetails)}
                className="bg-white text-slate-700 hover:text-indigo-600 h-9 rounded-lg font-semibold"
              >
                {showFailDetails ? "Ẩn chi tiết rớt" : "Hiện chi tiết rớt"}
              </Button>
              <Button 
                variant="outline" 
                size="sm" 
                onClick={exportTeacherStatsToExcel}
                disabled={loading || teacherStats.length === 0}
                className="h-9 bg-white text-emerald-700 hover:text-emerald-800 hover:bg-emerald-50 border-emerald-200 rounded-lg font-bold gap-1.5"
              >
                <Download className="w-4 h-4 shrink-0" />
                Xuất Excel
              </Button>
            </div>
          )}
        </div>
        
        {showTeacherStats && (
          <div className="overflow-x-auto overflow-y-hidden bg-white">
            <table className="w-full text-left text-sm whitespace-nowrap">
              <thead className="bg-slate-50 text-xs font-bold text-slate-600 uppercase tracking-wider border-b border-slate-200">
                <tr>
                  <th className="p-3.5 cursor-pointer hover:bg-slate-100 transition-colors whitespace-nowrap" onClick={() => handleSort('gv')}>Giáo Viên {sortConfig?.key === 'gv' ? (sortConfig.direction === 'asc' ? '↑' : '↓') : ''}</th>
                  <th className="p-3.5 text-center cursor-pointer hover:bg-slate-100 transition-colors whitespace-nowrap" onClick={() => handleSort('total')}>Tổng HV {sortConfig?.key === 'total' ? (sortConfig.direction === 'asc' ? '↑' : '↓') : ''}</th>
                  <th className="p-3.5 text-center text-emerald-600 cursor-pointer hover:bg-emerald-50 transition-colors whitespace-nowrap" onClick={() => handleSort('pass')}>Đậu {sortConfig?.key === 'pass' ? (sortConfig.direction === 'asc' ? '↑' : '↓') : ''}</th>
                  <th className="p-3.5 text-center text-rose-600 cursor-pointer hover:bg-rose-50 transition-colors whitespace-nowrap" onClick={() => handleSort('fail')}>Trượt (Tổng) {sortConfig?.key === 'fail' ? (sortConfig.direction === 'asc' ? '↑' : '↓') : ''}</th>
                  {showFailDetails && (
                    <>
                      <th className="p-3.5 text-center text-rose-500 cursor-pointer hover:bg-rose-50 transition-colors whitespace-nowrap" onClick={() => handleSort('failLt')}>Rớt LT {sortConfig?.key === 'failLt' ? (sortConfig.direction === 'asc' ? '↑' : '↓') : ''}</th>
                      <th className="p-3.5 text-center text-rose-500 cursor-pointer hover:bg-rose-50 transition-colors whitespace-nowrap" onClick={() => handleSort('failHinh')}>Rớt TH {sortConfig?.key === 'failHinh' ? (sortConfig.direction === 'asc' ? '↑' : '↓') : ''}</th>
                      <th className="p-3.5 text-center text-rose-500 cursor-pointer hover:bg-rose-50 transition-colors whitespace-nowrap" onClick={() => handleSort('failDuong')}>Rớt Đường {sortConfig?.key === 'failDuong' ? (sortConfig.direction === 'asc' ? '↑' : '↓') : ''}</th>
                    </>
                  )}
                  <th className="p-3.5 text-center text-amber-600 cursor-pointer hover:bg-amber-50 transition-colors whitespace-nowrap" onClick={() => handleSort('absent')}>Vắng {sortConfig?.key === 'absent' ? (sortConfig.direction === 'asc' ? '↑' : '↓') : ''}</th>
                  <th className="p-3.5 text-center cursor-pointer hover:bg-slate-100 transition-colors whitespace-nowrap" onClick={() => handleSort('tRate')}>Tỷ lệ Đậu {sortConfig?.key === 'tRate' ? (sortConfig.direction === 'asc' ? '↑' : '↓') : ''}</th>
                  <th className="p-3.5 text-center cursor-pointer hover:bg-slate-100 transition-colors whitespace-nowrap" onClick={() => handleSort('fRate')}>Tỷ lệ Rớt {sortConfig?.key === 'fRate' ? (sortConfig.direction === 'asc' ? '↑' : '↓') : ''}</th>
                  <th className="p-3.5 text-center cursor-pointer hover:bg-slate-100 transition-colors whitespace-nowrap" onClick={() => handleSort('aRate')}>Tỷ lệ Vắng {sortConfig?.key === 'aRate' ? (sortConfig.direction === 'asc' ? '↑' : '↓') : ''}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading ? (
                  <tr>
                    <td colSpan={showFailDetails ? 11 : 8} className="p-10 text-center text-slate-400">Đang tải dữ liệu...</td>
                  </tr>
                ) : teacherStats.length === 0 ? (
                  <tr>
                    <td colSpan={showFailDetails ? 11 : 8} className="p-10 text-center text-slate-400">Không có dữ liệu.</td>
                  </tr>
                ) : (
                  teacherStats.map((stat: any, idx: number) => {
                    return (
                      <tr key={idx} className="hover:bg-indigo-50/25 transition-colors">
                        <td className="p-3.5 font-bold text-slate-800 whitespace-nowrap">{stat.gv}</td>
                        <td className="p-3.5 text-center font-semibold whitespace-nowrap">{stat.total}</td>
                        <td className="p-3.5 text-center text-emerald-600 font-bold whitespace-nowrap">{stat.pass}</td>
                        <td className="p-3.5 text-center text-rose-600 font-bold whitespace-nowrap">{stat.fail}</td>
                        {showFailDetails && (
                          <>
                            <td className="p-3.5 text-center text-rose-500 whitespace-nowrap">{stat.failLt}</td>
                            <td className="p-3.5 text-center text-rose-500 whitespace-nowrap">{stat.failHinh}</td>
                            <td className="p-3.5 text-center text-rose-500 whitespace-nowrap">{stat.failDuong}</td>
                          </>
                        )}
                        <td className="p-3.5 text-center text-amber-600 font-bold whitespace-nowrap">{stat.absent}</td>
                        <td className="p-3.5 text-center font-semibold text-slate-700 whitespace-nowrap">{Math.round(stat.tRate)}%</td>
                        <td className="p-3.5 text-center font-semibold text-slate-700 whitespace-nowrap">{Math.round(stat.fRate)}%</td>
                        <td className="p-3.5 text-center font-semibold text-slate-700 whitespace-nowrap">{Math.round(stat.aRate)}%</td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-slate-200 bg-slate-50/70 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h3 className="text-lg font-extrabold text-slate-900 flex items-center gap-2.5">
            <div className="p-1.5 rounded-lg bg-indigo-600 text-white shadow-xs shrink-0">
              <ListOrdered className="w-5 h-5" />
            </div>
            <span>Chi tiết Học Viên</span>
          </h3>
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative flex-1 sm:flex-initial sm:w-64 min-w-[200px]">
              <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
              <input 
                type="text"
                className="w-full pl-9 pr-3 h-9 rounded-lg bg-white border border-slate-200 text-xs sm:text-sm font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500" 
                placeholder="Tìm tên, SBD..." 
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
            <select 
              className="h-9 px-3 rounded-lg border border-slate-200 bg-white text-xs sm:text-sm font-medium text-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              value={selectedGv}
              onChange={(e) => setSelectedGv(e.target.value)}
            >
              <option value="">Tất cả Giáo viên</option>
              {teachers.map(g => <option key={g} value={g}>{g}</option>)}
            </select>
            <Button 
              variant="outline" 
              size="sm" 
              onClick={exportStudentStatsToExcel}
              disabled={loading || filteredStudents.length === 0}
              className="h-9 bg-white text-emerald-700 hover:text-emerald-800 hover:bg-emerald-50 border-emerald-200 rounded-lg font-bold gap-1.5"
            >
              <Download className="w-4 h-4 shrink-0" />
              Xuất Excel
            </Button>
          </div>
        </div>
        <div className="overflow-x-auto overflow-y-hidden bg-white">
          <table className="w-full text-left text-sm whitespace-nowrap">
            <thead className="bg-slate-50 text-xs font-bold text-slate-600 uppercase tracking-wider border-b border-slate-200">
              <tr>
                <th className="p-3.5 whitespace-nowrap">STT</th>
                <th className="p-3.5 whitespace-nowrap">SBD</th>
                <th className="p-3.5 whitespace-nowrap">Họ Tên (CCCD)</th>
                <th className="p-3.5 whitespace-nowrap">Giáo Viên</th>
                <th className="p-3.5 text-center whitespace-nowrap">Hạng</th>
                <th className="p-3.5 text-center whitespace-nowrap">Nội dung thi</th>
                <th className="p-3.5 whitespace-nowrap">Ngày Thi</th>
                <th className="p-3.5 text-center border-l border-slate-200 whitespace-nowrap">Lý Thuyết</th>
                <th className="p-3.5 text-center whitespace-nowrap">Thực Hành</th>
                <th className="p-3.5 text-center border-r border-slate-200 whitespace-nowrap">Đường</th>
                <th className="p-3.5 text-center whitespace-nowrap">Kết Quả Cuối</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={11} className="p-10 text-center text-slate-400">Đang tải dữ liệu...</td>
                </tr>
              ) : filteredStudents.length === 0 ? (
                <tr>
                  <td colSpan={11} className="p-10 text-center text-slate-400">Không tìm thấy dữ liệu.</td>
                </tr>
              ) : (
                filteredStudents.map((student, idx) => (
                  <tr key={student.cccd || idx} className="hover:bg-indigo-50/25 transition-colors">
                    <td className="p-3.5 font-medium text-slate-500 whitespace-nowrap">{student.stt}</td>
                    <td className="p-3.5 font-bold text-indigo-700 whitespace-nowrap">{student.sbd}</td>
                    <td className="p-3.5 whitespace-nowrap">
                      <div className="font-bold text-slate-800">{student.name}</div>
                      <div className="text-slate-500 text-xs font-mono whitespace-nowrap">CCCD: {student.cccd}</div>
                    </td>
                    <td className="p-3.5 whitespace-nowrap">{student.gv || "-"}</td>
                    <td className="p-3.5 text-center font-bold text-indigo-600 whitespace-nowrap">{student.hang || "-"}</td>
                    <td className="p-3.5 text-center text-slate-600 whitespace-nowrap">{student.ndsh || "-"}</td>
                    <td className="p-3.5 text-slate-600 whitespace-nowrap">{student.exam_date || "-"}</td>
                    <td className="p-3.5 text-center border-l border-slate-100 whitespace-nowrap">
                      {renderScoreCell(student, 'score_lt', 'result_lt')}
                    </td>
                    <td className="p-3.5 text-center bg-slate-50/40 whitespace-nowrap">
                      {renderScoreCell(student, 'score_hinh', 'result_hinh')}
                    </td>
                    <td className="p-3.5 text-center border-r border-slate-100 whitespace-nowrap">
                      {renderScoreCell(student, 'score_duong', 'result_duong')}
                    </td>
                    <td className="p-3.5 text-center whitespace-nowrap">
                      {(() => {
                         const res = normalizeKq(student);
                         
                         if (res === 'pass') return <span className="px-2.5 py-1 rounded-md text-xs font-bold bg-emerald-100 text-emerald-700 whitespace-nowrap">ĐẠT</span>;
                         if (res === 'fail') return <span className="px-2.5 py-1 rounded-md text-xs font-bold bg-rose-100 text-rose-700 whitespace-nowrap">RỚT</span>;
                         if (res === 'absent') return <span className="px-2.5 py-1 rounded-md text-xs font-bold bg-amber-100 text-amber-700 whitespace-nowrap">VẮNG</span>;
                         return <span className="text-slate-400 italic text-xs whitespace-nowrap">Đang chờ kết quả...</span>;
                      })()}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
