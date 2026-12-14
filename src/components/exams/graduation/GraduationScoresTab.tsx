"use client";

import React, { useState, useEffect, useMemo, useRef } from "react";
import { useSearchParams } from "next/navigation";
import * as XLSX from "xlsx";
import {
  Edit3,
  Save,
  CheckCircle2,
  Search,
  RefreshCw,
  X,
  Upload,
  Download,
  Send,
  AlertCircle,
  UserX,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  getGraduationStudents,
  updateScores,
  batchImportGraduationScores,
  handoffGraduationResults,
  markGraduationAbsentFromCheckin,
} from "@/actions/graduation/graduation.actions";
import { toDmyDash } from "@/lib/date-utils";
import {
  evaluateAutoGraduationOutcome,
  evaluateGraduationEligibility,
  getGraduationThresholds,
} from "@/lib/graduation-logic";
import { useToast } from "@/components/ui/toast";
import { GraduationWorkflowBar } from "./GraduationWorkflowBar";

export function GraduationScoresTab() {
  const searchParams = useSearchParams();
  const initialUrlDate = searchParams?.get("date") || "";
  const { toast } = useToast();

  const [students, setStudents] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [importingExcel, setImportingExcel] = useState(false);
  const [syncingHandoff, setSyncingHandoff] = useState(false);
  const [markingAbsent, setMarkingAbsent] = useState(false);
  const [checkinCccdSet, setCheckinCccdSet] = useState<Set<string>>(new Set());

  const [editingCccd, setEditingCccd] = useState<string | null>(null);
  const [editForm, setEditForm] = useState<any>({});

  const [searchTerm, setSearchTerm] = useState("");
  const [filterHang, setFilterHang] = useState("");
  const [filterDate, setFilterDate] = useState(initialUrlDate);
  const [filterResult, setFilterResult] = useState("ALL");

  const excelInputRef = useRef<HTMLInputElement>(null);

  const loadData = async () => {
    setLoading(true);
    const res = await getGraduationStudents();
    if (res.success) {
      setStudents(res.data || []);
    } else {
      toast({
        type: "error",
        title: "Lỗi tải danh sách chấm điểm",
        description: res.error,
      });
    }
    setLoading(false);
  };

  useEffect(() => {
    loadData();
  }, []);

  // QUAN TRỌNG: Bảng nhập điểm thi chỉ lấy các học viên ĐÃ ĐƯỢC XẾP LỊCH THI (có exam_date)
  const scheduledStudents = useMemo(
    () => students.filter((s) => Boolean(s.exam_date && String(s.exam_date).trim())),
    [students]
  );

  const examDates = useMemo(
    () =>
      Array.from(new Set(scheduledStudents.map((s) => s.exam_date))).sort((a, b) =>
        String(b).localeCompare(String(a), "vi")
      ),
    [scheduledStudents]
  );

  useEffect(() => {
    if (!filterDate && examDates.length > 0 && !initialUrlDate) {
      setFilterDate(examDates[0]);
    }
  }, [examDates, filterDate, initialUrlDate]);

  useEffect(() => {
    if (!filterDate) {
      setCheckinCccdSet(new Set());
      return;
    }
    let cancelled = false;
    fetch(`/api/graduation/checkin?examDate=${encodeURIComponent(filterDate)}`, {
      cache: "no-store",
    })
      .then((r) => r.json())
      .then((json) => {
        if (cancelled || json?.status !== "success") return;
        const set = new Set<string>();
        for (const st of json.students || []) {
          if (st.checkedIn) set.add(String(st.cccd));
        }
        setCheckinCccdSet(set);
      })
      .catch(() => {
        // ignore
      });
    return () => {
      cancelled = true;
    };
  }, [filterDate]);

  const hangOptions = useMemo(() => {
    const defaults = ["B01", "B-TD", "B", "B-SS", "C1", "C"];
    const dynamic = scheduledStudents
      .filter((s) => s.hang)
      .map((s) => String(s.hang).trim());
    return Array.from(new Set([...defaults, ...dynamic]));
  }, [scheduledStudents]);

  const filteredStudents = useMemo(() => {
    const lower = searchTerm.trim().toLowerCase();
    const list = scheduledStudents.filter((s) => {
      if (filterDate && s.exam_date !== filterDate) return false;
      if (filterHang && s.hang !== filterHang) return false;
      if (filterResult === "PASSED" && s.kq_final !== "ĐẠT") return false;
      if (filterResult === "FAILED" && s.kq_final !== "RỚT") return false;
      if (filterResult === "ABSENT" && s.kq_final !== "VẮNG") return false;
      if (filterResult === "PENDING" && Boolean(s.kq_final)) return false;

      if (lower) {
        if (
          String(s.stt || "").toLowerCase() !== lower &&
          !s.name?.toLowerCase().includes(lower) &&
          !s.cccd?.toLowerCase().includes(lower) &&
          !s.ma_dk?.toLowerCase().includes(lower) &&
          !s.sbd?.toLowerCase().includes(lower) &&
          !s.khoa?.toLowerCase().includes(lower) &&
          !s.ten_khoa?.toLowerCase().includes(lower) &&
          !s.nguoi_phu_trach?.toLowerCase().includes(lower)
        ) {
          return false;
        }
      }
      return true;
    });
    return [...list].sort((a, b) => {
      const sa = parseInt(String(a.stt || "").replace(/\D/g, ""), 10);
      const sb = parseInt(String(b.stt || "").replace(/\D/g, ""), 10);
      if (Number.isFinite(sa) && Number.isFinite(sb) && sa !== sb) {
        return sa - sb;
      }
      if (Number.isFinite(sa) && !Number.isFinite(sb)) return -1;
      if (!Number.isFinite(sa) && Number.isFinite(sb)) return 1;
      return String(a.name || "").localeCompare(String(b.name || ""), "vi");
    });
  }, [scheduledStudents, filterDate, filterHang, filterResult, searchTerm]);

  const handleMarkAbsentFromCheckin = async () => {
    if (!filterDate) {
      toast({
        type: "error",
        title: "Hãy chọn 1 kỳ thi cụ thể để gán VẮNG theo dữ liệu Check-in",
      });
      return;
    }
    if (
      !window.confirm(
        `Tự động gán kết quả "VẮNG" cho các học viên chưa quét CCCD Check-in (và chưa có điểm) của kỳ thi ${toDmyDash(filterDate) || filterDate}?`
      )
    ) {
      return;
    }
    setMarkingAbsent(true);
    const res = await markGraduationAbsentFromCheckin(filterDate);
    setMarkingAbsent(false);
    if (res.success) {
      toast({
        type: "success",
        title:
          res.message ||
          `Đã gán VẮNG cho ${res.count || 0} học viên không Check-in`,
      });
      await loadData();
    } else {
      toast({
        type: "error",
        title: "Không thể gán VẮNG từ Check-in",
        description: res.error,
      });
    }
  };

  const handleEditClick = (st: any) => {
    setEditingCccd(st.cccd);
    setEditForm({
      hang: st.hang || "",
      khoa: st.khoa || "",
      diem_luat: st.diem_luat || "",
      diem_mo_phong: st.diem_mo_phong || "",
      diem_hinh: st.diem_hinh || "",
      diem_duong: st.diem_duong || "",
      kq_final: st.kq_final || "",
      manualOverride: false,
    });
  };

  const handleScoreChange = (field: string, value: string) => {
    setEditForm((prev: any) => {
      const next = { ...prev, [field]: value };
      if (!prev.manualOverride) {
        const autoKq = evaluateAutoGraduationOutcome({
          hang: prev.hang,
          khoa: prev.khoa,
          diem_luat: next.diem_luat,
          diem_mo_phong: next.diem_mo_phong,
          diem_hinh: next.diem_hinh,
          diem_duong: next.diem_duong,
        });
        if (autoKq) {
          next.kq_final = autoKq;
        }
      }
      return next;
    });
  };

  const handleSaveClick = async (cccd: string) => {
    const res = await updateScores(cccd, editForm);
    if (res.success) {
      setStudents((prev) =>
        prev.map((item) =>
          item.cccd === cccd
            ? {
                ...item,
                diem_luat: editForm.diem_luat,
                diem_mo_phong: editForm.diem_mo_phong,
                diem_hinh: editForm.diem_hinh,
                diem_duong: editForm.diem_duong,
                kq_final: res.kq_final ?? editForm.kq_final,
              }
            : item
        )
      );
      setEditingCccd(null);
      toast({
        type: "success",
        title: "Đã lưu điểm thi tốt nghiệp",
        description:
          (res.kq_final || editForm.kq_final) === "ĐẠT"
            ? "Kết quả ĐẠT đã tự động đồng bộ sang Sát hạch & hồ sơ học viên."
            : undefined,
      });
    } else {
      toast({
        type: "error",
        title: "Lỗi lưu điểm",
        description: res.error,
      });
    }
  };

  const handleExportScoresExcel = () => {
    if (filteredStudents.length === 0) return;
    const rows = filteredStudents.map((st, idx) => ({
      STT: Number(st.stt) || idx + 1,
      SBD: st.sbd || "",
      "Mã đăng ký": st.ma_dk || "",
      CCCD: st.cccd || "",
      "Họ và tên": st.name || "",
      "Nơi cư trú": st.dia_chi || "",
      "Mã khóa": st.khoa || "",
      Khóa: st.ten_khoa || st.khoa || "",
      Hạng: st.hang || "",
      "Hạng GPLX đã có": st.hang_gplx_da_co || "",
      "Người phụ trách": st.nguoi_phu_trach || "",
      "Số HĐ": st.so_hop_dong || "",
      "Ngày ký HĐ": st.ngay_ky_hd || "",
      "Số TLHĐ": st.so_tlhd || "",
      "Ngày ký TLHĐ": st.ngay_ky_tlhd || "",
      "Ngày thi": toDmyDash(st.exam_date) || st.exam_date || "",
      "Điểm Luật": st.diem_luat || "",
      "Điểm Mô phỏng": st.diem_mo_phong || "",
      "Điểm Hình": st.diem_hinh || "",
      "Điểm Đường": st.diem_duong || "",
      "Kết quả": st.kq_final || "",
    }));
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "BangDiem_TotNghiep");
    XLSX.writeFile(
      wb,
      `Bang_Diem_Tot_Nghiep_${toDmyDash(filterDate) || filterDate || "TatCa"}.xlsx`
    );
  };

  const handleImportScoresExcel = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setImportingExcel(true);
    try {
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(buf);
      const ws = wb.Sheets[wb.SheetNames[0]];
      const jsonData = XLSX.utils.sheet_to_json(ws, { header: 1 });

      let headerIdx = 0;
      for (let i = 0; i < Math.min(12, jsonData.length); i++) {
        const row = jsonData[i] as any[];
        if (
          row?.some(
            (c) =>
              typeof c === "string" &&
              (c.toLowerCase().includes("cccd") || c.toLowerCase().includes("cmnd"))
          )
        ) {
          headerIdx = i;
          break;
        }
      }

      const headers = ((jsonData[headerIdx] as any[]) || []).map((h) =>
        typeof h === "string" ? h.toLowerCase().trim() : ""
      );
      const cccdIdx = headers.findIndex(
        (h) => h.includes("cccd") || h.includes("cmnd")
      );
      const sbdIdx = headers.findIndex((h) => h.includes("sbd"));
      const luatIdx = headers.findIndex(
        (h) => h.includes("luật") || h.includes("lý thuyết") || h === "lt"
      );
      const mpIdx = headers.findIndex(
        (h) => h.includes("mô phỏng") || h === "mp"
      );
      const hinhIdx = headers.findIndex((h) => h.includes("hình"));
      const duongIdx = headers.findIndex((h) => h.includes("đường"));
      const kqIdx = headers.findIndex(
        (h) => h.includes("kết quả") || h === "kq"
      );

      if (cccdIdx === -1) {
        throw new Error(
          "Không tìm thấy cột CCCD trong file Excel bảng điểm. Bạn có thể bấm 'Xuất Excel / Mẫu điểm' để lấy mẫu chuẩn!"
        );
      }

      const payload: any[] = [];
      for (let i = headerIdx + 1; i < jsonData.length; i++) {
        const row = jsonData[i] as any[];
        if (!row || !row[cccdIdx]) continue;
        payload.push({
          cccd: String(row[cccdIdx]).trim(),
          sbd: sbdIdx !== -1 ? String(row[sbdIdx] ?? "").trim() : undefined,
          diem_luat:
            luatIdx !== -1 ? String(row[luatIdx] ?? "").trim() : "",
          diem_mo_phong:
            mpIdx !== -1 ? String(row[mpIdx] ?? "").trim() : "",
          diem_hinh:
            hinhIdx !== -1 ? String(row[hinhIdx] ?? "").trim() : "",
          diem_duong:
            duongIdx !== -1 ? String(row[duongIdx] ?? "").trim() : "",
          kq_final: kqIdx !== -1 ? String(row[kqIdx] ?? "").trim() : "",
        });
      }

      const res = await batchImportGraduationScores(payload);
      if (res.success) {
        toast({
          type: "success",
          title: "Import bảng điểm thành công!",
          description: res.message,
        });
        await loadData();
      } else {
        toast({
          type: "error",
          title: "Lỗi import bảng điểm",
          description: res.error,
        });
      }
    } catch (err: any) {
      toast({
        type: "error",
        title: "Không thể đọc file Excel",
        description: err.message,
      });
    } finally {
      setImportingExcel(false);
      if (e.target) e.target.value = "";
    }
  };

  const handleHandoff = async () => {
    setSyncingHandoff(true);
    const res = await handoffGraduationResults(filterDate || undefined);
    setSyncingHandoff(false);

    if (res.success) {
      toast({
        type: "success",
        title: "Đã liên thông kết quả Tốt nghiệp!",
        description: res.message,
      });
    } else {
      toast({
        type: "error",
        title: "Lỗi liên thông kết quả",
        description: res.error,
      });
    }
  };

  return (
    <div className="space-y-4 w-full min-w-0">
      <GraduationWorkflowBar />

      <input
        ref={excelInputRef}
        type="file"
        accept=".xlsx,.xls"
        className="hidden"
        onChange={handleImportScoresExcel}
      />

      <div className="bg-white rounded-xl shadow-2xs border border-slate-200/85 overflow-hidden min-w-0">
        <div className="p-4 sm:p-5 border-b border-slate-200/85 bg-slate-50/70 space-y-3.5">
          <div className="flex flex-wrap items-center justify-between gap-3 min-w-0">
            <div>
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="p-1.5 rounded-lg bg-indigo-600 text-white shadow-2xs shrink-0">
                  <Edit3 className="w-4 h-4 sm:w-5 sm:h-5" />
                </div>
                <h2 className="text-base sm:text-lg font-extrabold text-slate-900 truncate">
                  Nhập Điểm Thi &amp; Tự Động Xét Kết Quả Tốt Nghiệp
                </h2>
              </div>
              <p className="text-xs text-slate-500 mt-1">
                Tự động tính <strong>ĐẠT / RỚT / VẮNG</strong> theo chuẩn từng hạng (B/B01: Luật ≥27, MP ≥35, Hình ≥80, Đường ≥80 • C1: Luật ≥32 • A1: Luật ≥21, Hình ≥80)
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {filterDate && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={markingAbsent}
                  onClick={handleMarkAbsentFromCheckin}
                  className="bg-white border-amber-300 text-amber-800 hover:bg-amber-50 font-bold"
                  title="Tự động gán VẮNG cho các học viên chưa quét CCCD tại bàn Checkin Tốt nghiệp"
                >
                  <UserX className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    {markingAbsent ? "Đang gán Vắng..." : "Gán VẮNG theo Check-in"}
                  </span>
                </Button>
              )}

              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={importingExcel}
                onClick={() => excelInputRef.current?.click()}
                className="bg-white border-indigo-200 text-indigo-700 hover:bg-indigo-50 font-bold"
              >
                <Upload className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {importingExcel ? "Đang nạp điểm..." : "Import Excel Điểm"}
                </span>
              </Button>

              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={filteredStudents.length === 0}
                onClick={handleExportScoresExcel}
                className="bg-white border-emerald-200 text-emerald-700 hover:bg-emerald-50 font-bold"
              >
                <Download className="w-3.5 h-3.5 shrink-0" />
                <span>Xuất Excel / Mẫu điểm</span>
              </Button>

              <Button
                type="button"
                size="sm"
                disabled={syncingHandoff}
                onClick={handleHandoff}
                className="bg-indigo-600 hover:bg-indigo-700 text-white font-bold"
                title="Đẩy học viên ĐẠT sang Sát hạch và đưa học viên RỚT / VẮNG vào Kho VR TN"
              >
                <Send className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {syncingHandoff
                    ? "Đang đồng bộ..."
                    : "Chuyển Đạt → SH & Rớt → VR"}
                </span>
              </Button>

              <Button
                onClick={loadData}
                variant="outline"
                size="sm"
                disabled={loading}
                className="bg-white"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 shrink-0 ${loading ? "animate-spin" : ""}`}
                />
              </Button>
            </div>
          </div>

          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5 pt-3 border-t border-slate-200/75 min-w-0">
            <div className="flex flex-wrap items-center gap-2 flex-1 min-w-0">
              <div className="relative flex-1 min-w-[160px] sm:max-w-xs">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  placeholder="Dò STT đầu hồ sơ, tên, CCCD, khóa..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="h-9 pl-9 pr-3 rounded-lg border border-slate-200/90 bg-white w-full text-xs sm:text-sm font-medium text-slate-800 focus:outline-none focus:border-indigo-500"
                />
              </div>

              <select
                aria-label="Lọc ngày thi"
                className="h-9 px-3 rounded-lg border border-slate-200/90 bg-white w-full sm:w-48 text-xs sm:text-sm font-semibold text-slate-800 focus:outline-none focus:border-indigo-500"
                value={filterDate}
                onChange={(e) => setFilterDate(e.target.value)}
              >
                <option value="">Tất cả kỳ thi ({scheduledStudents.length})</option>
                {examDates.map((date) => (
                  <option key={date} value={date}>
                    Kỳ thi: {toDmyDash(date) || date}
                  </option>
                ))}
              </select>

              <select
                aria-label="Lọc hạng"
                className="h-9 px-3 rounded-lg border border-slate-200/90 bg-white w-full sm:w-32 text-xs sm:text-sm font-medium text-slate-700 focus:outline-none focus:border-indigo-500"
                value={filterHang}
                onChange={(e) => setFilterHang(e.target.value)}
              >
                <option value="">Mọi hạng</option>
                {hangOptions.map((h) => (
                  <option key={h} value={h}>
                    Hạng {h}
                  </option>
                ))}
              </select>

              <select
                aria-label="Lọc kết quả"
                className="h-9 px-3 rounded-lg border border-slate-200/90 bg-white w-full sm:w-36 text-xs sm:text-sm font-medium text-slate-700 focus:outline-none focus:border-indigo-500"
                value={filterResult}
                onChange={(e) => setFilterResult(e.target.value)}
              >
                <option value="ALL">Mọi kết quả</option>
                <option value="PENDING">Chưa có điểm</option>
                <option value="PASSED">ĐẠT</option>
                <option value="FAILED">RỚT</option>
                <option value="ABSENT">VẮNG</option>
              </select>
            </div>

            <span className="text-xs font-semibold text-slate-600 bg-white px-2.5 py-1.5 rounded-lg border border-slate-200/90 whitespace-nowrap shrink-0 tabular-nums">
              Hiển thị: <strong className="text-slate-900">{filteredStudents.length}</strong> thí sinh
            </span>
          </div>
        </div>

        <div className="max-h-[72dvh] overflow-auto bg-white">
          <table className="w-full text-sm text-left">
            <thead className="sticky top-0 z-10 bg-slate-50 text-xs font-bold text-slate-600 uppercase tracking-wider border-b border-slate-200/85 shadow-[0_1px_0_0_#e2e8f0]">
              <tr>
                <th className="px-3 py-3.5 w-14 text-center whitespace-nowrap">
                  STT
                </th>
                <th className="px-4 py-3.5">Thí sinh / Khóa / Hạng</th>
                <th className="px-3 py-3.5 text-center whitespace-nowrap">
                  Điểm Luật
                </th>
                <th className="px-3 py-3.5 text-center whitespace-nowrap">
                  Mô phỏng
                </th>
                <th className="px-3 py-3.5 text-center whitespace-nowrap">
                  Sa hình
                </th>
                <th className="px-3 py-3.5 text-center whitespace-nowrap">
                  Đường trường
                </th>
                <th className="px-3 py-3.5 text-center whitespace-nowrap">
                  Kết quả chung
                </th>
                <th className="px-4 py-3.5 text-center whitespace-nowrap w-32">
                  Thao tác
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td
                    colSpan={8}
                    className="text-center py-10 text-slate-400 text-xs font-medium"
                  >
                    Đang tải danh sách thí sinh...
                  </td>
                </tr>
              ) : filteredStudents.length === 0 ? (
                <tr>
                  <td
                    colSpan={8}
                    className="text-center py-10 text-slate-400 text-sm"
                  >
                    Chưa có thí sinh nào được xếp lịch thi trong kỳ đang chọn
                  </td>
                </tr>
              ) : (
                filteredStudents.map((st, i) => {
                  const isEditing = editingCccd === st.cccd;
                  const elig = evaluateGraduationEligibility(st);
                  const thresholds = getGraduationThresholds(st.hang, st.khoa);

                  return (
                    <tr
                      key={st.cccd}
                      className={`hover:bg-indigo-50/25 transition-colors ${
                        !elig.isEligible ? "bg-slate-50/60" : ""
                      }`}
                    >
                      <td className="px-3 py-3 text-center whitespace-nowrap tabular-nums">
                        <span className="inline-flex items-center justify-center min-w-[32px] px-1.5 py-0.5 rounded bg-slate-900 text-amber-300 font-mono font-extrabold text-xs">
                          {st.stt || i + 1}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-bold text-slate-800 flex flex-wrap items-center gap-1.5">
                          <span>{st.name}</span>
                          {filterDate &&
                            (checkinCccdSet.has(st.cccd) ? (
                              <span className="text-[10.5px] bg-emerald-50 text-emerald-700 border border-emerald-200 px-1.5 py-0.5 rounded font-extrabold">
                                ✓ Đã Check-in
                              </span>
                            ) : (
                              <span className="text-[10.5px] bg-slate-100 text-slate-500 border border-slate-200 px-1.5 py-0.5 rounded font-semibold">
                                Chưa Check-in
                              </span>
                            ))}
                          {!elig.isEligible ? (
                            <span
                              title={`Thiếu: ${elig.missingReasons.join(", ")}`}
                              className="text-[11px] bg-rose-50 text-rose-700 border border-rose-200/80 px-1.5 py-0.5 rounded font-bold inline-flex items-center gap-0.5 whitespace-nowrap"
                            >
                              <AlertCircle className="w-3 h-3" /> Chưa đủ ĐK
                            </span>
                          ) : (
                            <span title="Đủ điều kiện" className="shrink-0">
                              <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-slate-500 mt-0.5 flex flex-wrap items-center gap-1.5 tabular-nums">
                          {st.sbd && (
                            <span className="font-bold text-indigo-700">
                              SBD: {st.sbd} •
                            </span>
                          )}
                          <span className="font-mono whitespace-nowrap">
                            {st.cccd}
                          </span>
                          {st.ma_dk && (
                            <>
                              <span>&bull;</span>
                              <span className="font-mono whitespace-nowrap text-slate-600">
                                {st.ma_dk}
                              </span>
                            </>
                          )}
                          <span>&bull;</span>
                          <span className="whitespace-nowrap">
                            Khóa: {st.ten_khoa || st.khoa || "N/A"}
                          </span>
                          {st.nguoi_phu_trach && (
                            <>
                              <span>&bull;</span>
                              <span className="whitespace-nowrap">
                                GV: {st.nguoi_phu_trach}
                              </span>
                            </>
                          )}
                          <span>&bull;</span>
                          <span className="font-semibold text-indigo-700 whitespace-nowrap">
                            Hạng {st.hang || "-"}
                          </span>
                          <span>&bull;</span>
                          <span className="whitespace-nowrap">
                            Thi: {toDmyDash(st.exam_date) || st.exam_date}
                          </span>
                        </div>
                      </td>

                      {/* Luật */}
                      <td className="px-3 py-3 text-center whitespace-nowrap tabular-nums">
                        {isEditing ? (
                          <Input
                            placeholder={`≥${thresholds.luatMin}`}
                            className="w-18 h-8 text-center mx-auto font-semibold"
                            value={editForm.diem_luat}
                            onChange={(e) =>
                              handleScoreChange("diem_luat", e.target.value)
                            }
                            onKeyDown={(e) => {
                              if (e.key === "Enter") handleSaveClick(st.cccd);
                            }}
                          />
                        ) : (
                          <span className="font-semibold text-slate-700">
                            {st.diem_luat || "-"}
                          </span>
                        )}
                      </td>

                      {/* Mô phỏng */}
                      <td className="px-3 py-3 text-center whitespace-nowrap tabular-nums">
                        {thresholds.isMoto ? (
                          <span className="text-[11px] text-slate-400">Miễn</span>
                        ) : isEditing ? (
                          <Input
                            placeholder={`≥${thresholds.moPhongMin}`}
                            className="w-18 h-8 text-center mx-auto font-semibold"
                            value={editForm.diem_mo_phong}
                            onChange={(e) =>
                              handleScoreChange("diem_mo_phong", e.target.value)
                            }
                            onKeyDown={(e) => {
                              if (e.key === "Enter") handleSaveClick(st.cccd);
                            }}
                          />
                        ) : (
                          <span className="font-semibold text-slate-700">
                            {st.diem_mo_phong || "-"}
                          </span>
                        )}
                      </td>

                      {/* Hình */}
                      <td className="px-3 py-3 text-center whitespace-nowrap tabular-nums">
                        {isEditing ? (
                          <Input
                            placeholder={`≥${thresholds.hinhMin}`}
                            className="w-18 h-8 text-center mx-auto font-semibold"
                            value={editForm.diem_hinh}
                            onChange={(e) =>
                              handleScoreChange("diem_hinh", e.target.value)
                            }
                            onKeyDown={(e) => {
                              if (e.key === "Enter") handleSaveClick(st.cccd);
                            }}
                          />
                        ) : (
                          <span className="font-semibold text-slate-700">
                            {st.diem_hinh || "-"}
                          </span>
                        )}
                      </td>

                      {/* Đường */}
                      <td className="px-3 py-3 text-center whitespace-nowrap tabular-nums">
                        {thresholds.isMoto ? (
                          <span className="text-[11px] text-slate-400">Miễn</span>
                        ) : isEditing ? (
                          <Input
                            placeholder={`≥${thresholds.duongMin}`}
                            className="w-18 h-8 text-center mx-auto font-semibold"
                            value={editForm.diem_duong}
                            onChange={(e) =>
                              handleScoreChange("diem_duong", e.target.value)
                            }
                            onKeyDown={(e) => {
                              if (e.key === "Enter") handleSaveClick(st.cccd);
                            }}
                          />
                        ) : (
                          <span className="font-semibold text-slate-700">
                            {st.diem_duong || "-"}
                          </span>
                        )}
                      </td>

                      {/* Kết quả */}
                      <td className="px-3 py-3 text-center whitespace-nowrap">
                        {isEditing ? (
                          <select
                            aria-label="Kết quả chung"
                            className="w-24 h-8 px-2 text-xs font-bold rounded-lg border border-slate-200 bg-white focus:outline-none focus:border-indigo-500"
                            value={editForm.kq_final}
                            onChange={(e) =>
                              setEditForm((prev: any) => ({
                                ...prev,
                                kq_final: e.target.value,
                                manualOverride: Boolean(e.target.value),
                              }))
                            }
                          >
                            <option value="">Tự tính</option>
                            <option value="ĐẠT">ĐẠT</option>
                            <option value="RỚT">RỚT</option>
                            <option value="VẮNG">VẮNG</option>
                          </select>
                        ) : (
                          <span
                            className={`inline-flex items-center px-2.5 py-0.5 rounded-md text-xs font-bold whitespace-nowrap ${
                              st.kq_final === "ĐẠT"
                                ? "bg-emerald-50 text-emerald-700 border border-emerald-200/80"
                                : st.kq_final === "RỚT"
                                  ? "bg-rose-50 text-rose-700 border border-rose-200/80"
                                  : st.kq_final === "VẮNG"
                                    ? "bg-amber-50 text-amber-700 border border-amber-200/80"
                                    : "bg-slate-100 text-slate-500"
                            }`}
                          >
                            {st.kq_final || "Chưa chấm"}
                          </span>
                        )}
                      </td>

                      <td className="px-4 py-3 text-center whitespace-nowrap">
                        {isEditing ? (
                          <div className="inline-flex items-center justify-center gap-1">
                            <Button
                              size="sm"
                              onClick={() => handleSaveClick(st.cccd)}
                              className="bg-emerald-600 hover:bg-emerald-700 text-white px-2.5"
                            >
                              <Save className="w-3.5 h-3.5 shrink-0" />
                              <span>Lưu</span>
                            </Button>
                            <button
                              type="button"
                              onClick={() => setEditingCccd(null)}
                              className="h-8 w-8 inline-flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors shrink-0 cursor-pointer"
                              title="Huỷ sửa"
                            >
                              <X className="w-4 h-4" />
                            </button>
                          </div>
                        ) : (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => handleEditClick(st)}
                            className="bg-white px-3"
                          >
                            <Edit3 className="w-3.5 h-3.5 shrink-0" />
                            <span>Chấm điểm</span>
                          </Button>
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
    </div>
  );
}
