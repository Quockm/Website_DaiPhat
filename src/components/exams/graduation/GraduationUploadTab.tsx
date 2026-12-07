"use client";

import React, { useRef, useState, useEffect, useMemo } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Upload,
  FileSpreadsheet,
  RefreshCw,
  GraduationCap,
  Download,
  ArrowRight,
  Search,
  FolderArchive,
  CalendarPlus,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import * as XLSX from "xlsx";
import {
  addGraduationStudents,
  getCoursesForGraduationPull,
  pullCourseToGraduationEligibility,
} from "@/actions/graduation/graduation.actions";
import { getExamSchedules } from "@/actions/exam-schedules.actions";
import { toDmyDash } from "@/lib/date-utils";
import { useToast } from "@/components/ui/toast";
import { GraduationWorkflowBar } from "./GraduationWorkflowBar";

export function GraduationUploadTab() {
  const router = useRouter();
  const { toast } = useToast();

  const [loadingNew, setLoadingNew] = useState(false);
  const [loadingRetake, setLoadingRetake] = useState(false);
  const [pullingCourse, setPullingCourse] = useState(false);

  const [schedules, setSchedules] = useState<any[]>([]);
  const [courses, setCourses] = useState<any[]>([]);
  const [courseSearch, setCourseSearch] = useState("");
  const [selectedCourseCode, setSelectedCourseCode] = useState("");
  const [markCourseAllEligible, setMarkCourseAllEligible] = useState(false);

  // Đích đến cho Danh sách Mới: "" = Đưa vào Phòng chờ Xét điều kiện (mặc định đúng quy trình)
  const [newListTargetSchedule, setNewListTargetSchedule] = useState<string>("");
  // Đích đến cho Danh sách Thi lại: bắt buộc chọn Ngày thi TN mới
  const [retakeTargetSchedule, setRetakeTargetSchedule] = useState<string>("");

  const fileInputRef = useRef<HTMLInputElement>(null);
  const retakeFileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    Promise.all([getExamSchedules("TN"), getCoursesForGraduationPull()]).then(
      ([schRes, crsRes]) => {
        if (schRes.success && schRes.data) {
          setSchedules(schRes.data);
          if (schRes.data[0]?.exam_date) {
            setRetakeTargetSchedule(schRes.data[0].exam_date);
          }
        }
        if (crsRes.success && crsRes.courses) {
          setCourses(crsRes.courses);
        }
      }
    );
  }, []);

  const filteredCourses = useMemo(() => {
    const q = courseSearch.trim().toLowerCase();
    if (!q) return courses;
    return courses.filter(
      (c) =>
        c.maKhoa.toLowerCase().includes(q) ||
        c.tenKhoa.toLowerCase().includes(q) ||
        c.hang.toLowerCase().includes(q)
    );
  }, [courses, courseSearch]);

  const handlePullFromCourse = async () => {
    if (!selectedCourseCode) {
      toast({
        type: "warning",
        title: "Chưa chọn khóa đào tạo",
        description: "Vui lòng chọn một khóa học để đưa học viên sang Phòng chờ Xét điều kiện.",
      });
      return;
    }

    setPullingCourse(true);
    const res = await pullCourseToGraduationEligibility(
      selectedCourseCode,
      markCourseAllEligible
    );
    setPullingCourse(false);

    if (!res.success) {
      toast({
        type: "error",
        title: "Không thể nạp học viên từ khóa",
        description: res.error || "Vui lòng kiểm tra lại dữ liệu khóa.",
      });
      return;
    }

    toast({
      type: "success",
      title: "Nạp khóa sang Phòng chờ thành công",
      description: res.message,
    });
    router.push("/exams/graduation/eligibility");
  };

  const handleDownloadSampleExcel = () => {
    const sample = [
      {
        STT: 1,
        SBD: "001",
        CCCD: "079200012345",
        "Họ và tên": "NGUYỄN VĂN A",
        "Ngày sinh": "15-05-2000",
        Hạng: "B",
      },
      {
        STT: 2,
        SBD: "002",
        CCCD: "079201054321",
        "Họ và tên": "TRẦN THỊ B",
        "Ngày sinh": "20-10-2001",
        Hạng: "B01",
      },
    ];
    const ws = XLSX.utils.json_to_sheet(sample);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Mau_DS_TotNghiep");
    XLSX.writeFile(wb, "Mau_Upload_DanhSach_TotNghiep.xlsx");
  };

  const processExcelFile = async (
    e: React.ChangeEvent<HTMLInputElement>,
    isRetake: boolean
  ) => {
    const targetSchedule = isRetake ? retakeTargetSchedule : newListTargetSchedule;

    if (isRetake && !targetSchedule) {
      toast({
        type: "warning",
        title: "Chưa chọn Lịch thi TN cho danh sách thi lại",
        description: "Vui lòng chọn ngày thi tốt nghiệp mới để gán cho học viên thi lại.",
      });
      if (e.target) e.target.value = "";
      return;
    }

    const file = e.target.files?.[0];
    if (!file) return;

    if (isRetake) setLoadingRetake(true);
    else setLoadingNew(true);

    try {
      const data = await file.arrayBuffer();
      const workbook = XLSX.read(data);
      const worksheet = workbook.Sheets[workbook.SheetNames[0]];
      const jsonData = XLSX.utils.sheet_to_json(worksheet, { header: 1 });

      let headerRowIndex = 0;
      for (let i = 0; i < Math.min(12, jsonData.length); i++) {
        const row = jsonData[i] as any[];
        if (
          row?.some(
            (cell) =>
              typeof cell === "string" &&
              (cell.toLowerCase().includes("cccd") ||
                cell.toLowerCase().includes("cmnd") ||
                cell.toLowerCase().includes("căn cước"))
          )
        ) {
          headerRowIndex = i;
          break;
        }
      }

      const headers = ((jsonData[headerRowIndex] as any[]) || []).map((h) =>
        typeof h === "string" ? h.toLowerCase().trim() : ""
      );
      const cccdIdx = headers.findIndex(
        (h) => h.includes("cccd") || h.includes("cmnd") || h.includes("căn cước")
      );
      const sbdIdx = headers.findIndex(
        (h) => h.includes("sbd") || h.includes("báo danh")
      );
      const nameIdx = headers.findIndex(
        (h) => h.includes("họ và tên") || h.includes("họ tên") || h === "tên"
      );
      const dobIdx = headers.findIndex(
        (h) => h.includes("ngày sinh") || h.includes("năm sinh")
      );
      const hangIdx = headers.findIndex((h) => h.includes("hạng"));

      if (cccdIdx === -1) {
        throw new Error(
          "Không tìm thấy cột 'CCCD' (hoặc 'CMND') trong file Excel."
        );
      }

      const parsedStudents: any[] = [];
      for (let i = headerRowIndex + 1; i < jsonData.length; i++) {
        const row = jsonData[i] as any[];
        if (!row || row.length === 0 || !row[cccdIdx]) continue;

        parsedStudents.push({
          cccd: String(row[cccdIdx]).trim(),
          stt: String(parsedStudents.length + 1),
          sbd: sbdIdx !== -1 ? String(row[sbdIdx] || "").trim() : "",
          name: nameIdx !== -1 ? String(row[nameIdx] || "").trim() : "",
          dob: dobIdx !== -1 ? String(row[dobIdx] || "").trim() : "",
          hang: hangIdx !== -1 ? String(row[hangIdx] || "").trim() : "",
          exam_date: targetSchedule,
        });
      }

      if (parsedStudents.length === 0) {
        throw new Error("File Excel không có dòng học viên hợp lệ.");
      }

      const res = await addGraduationStudents(
        parsedStudents,
        isRetake,
        targetSchedule
      );
      if (res.success) {
        toast({
          type: "success",
          title: isRetake
            ? "Đã nạp Danh sách Thi lại thành công"
            : "Đã nạp Danh sách Mới thành công",
          description: res.message,
        });
        if (!targetSchedule) {
          router.push("/exams/graduation/eligibility");
        } else {
          router.push("/exams/graduation/students");
        }
      } else {
        toast({
          type: "error",
          title: "Lỗi xử lý danh sách",
          description: res.error || "Không thể lưu dữ liệu.",
        });
      }
    } catch (error: any) {
      toast({
        type: "error",
        title: "Lỗi đọc file Excel",
        description: error.message,
      });
    } finally {
      if (isRetake) setLoadingRetake(false);
      else setLoadingNew(false);
      if (e.target) e.target.value = "";
    }
  };

  return (
    <div className="space-y-4 w-full min-w-0">
      <GraduationWorkflowBar />

      {/* KHỐI 1: NẠP HỌC VIÊN TRỰC TIẾP TỪ KHÓA ĐÀO TẠO TRONG CSDL */}
      <div className="bg-white rounded-xl border border-slate-200/85 shadow-2xs overflow-hidden">
        <div className="px-4 sm:px-5 py-3.5 bg-slate-50/80 border-b border-slate-200/85 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="p-1.5 rounded-lg bg-indigo-600 text-white shadow-2xs">
              <GraduationCap className="w-4 h-4 sm:w-5 sm:h-5" />
            </div>
            <div>
              <h2 className="text-sm sm:text-base font-extrabold text-slate-900">
                Cách 1 (Chuẩn quy trình): Nạp Học Viên Từ Khóa Đào Tạo Vào Phòng Chờ Xét ĐK
              </h2>
              <p className="text-xs text-slate-500">
                Tự động lấy danh sách học viên của khóa trong CSDL và kế thừa tiến độ 8 môn từ mục Theo dõi HV
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Link
              href="/exams/schedule"
              className="h-8 px-3 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-bold text-slate-700 inline-flex items-center gap-1.5"
            >
              <CalendarPlus className="w-3.5 h-3.5 text-indigo-600" />
              <span>Tạo Lịch Thi TN</span>
            </Link>
            <button
              type="button"
              onClick={handleDownloadSampleExcel}
              className="h-8 px-3 rounded-lg border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-xs font-bold text-emerald-700 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Tải mẫu Excel</span>
            </button>
          </div>
        </div>

        <div className="p-4 sm:p-5 space-y-3">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-end">
            <div className="lg:col-span-4">
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Tìm nhanh khóa đào tạo
              </label>
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={courseSearch}
                  onChange={(e) => setCourseSearch(e.target.value)}
                  placeholder="Gõ tên khóa hoặc mã khóa (VD: B_K23, 79106K...)"
                  className="w-full h-9 pl-8 pr-3 rounded-lg border border-slate-200 text-xs sm:text-sm focus:outline-none focus:border-indigo-500"
                />
              </div>
            </div>

            <div className="lg:col-span-5">
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Chọn Khóa đào tạo cần xét Tốt nghiệp ({filteredCourses.length} khóa)
              </label>
              <select
                value={selectedCourseCode}
                onChange={(e) => setSelectedCourseCode(e.target.value)}
                aria-label="Chọn khóa đào tạo"
                className="w-full h-9 px-3 rounded-lg border border-slate-200 bg-white text-xs sm:text-sm font-semibold text-slate-800 focus:outline-none focus:border-indigo-500"
              >
                <option value="">-- Chọn khóa đào tạo --</option>
                {filteredCourses.map((c) => (
                  <option key={c.maKhoa} value={c.maKhoa}>
                    {c.tenKhoa} [{c.maKhoa}] • Hạng {c.hang} • {c.siSo} HV
                    {c.beGiang ? ` • BG: ${c.beGiang}` : ""}
                  </option>
                ))}
              </select>
            </div>

            <div className="lg:col-span-3">
              <Button
                type="button"
                disabled={pullingCourse || !selectedCourseCode}
                onClick={handlePullFromCourse}
                className="w-full h-9 bg-indigo-600 hover:bg-indigo-700 text-white font-bold"
              >
                {pullingCourse ? (
                  <RefreshCw className="w-4 h-4 animate-spin shrink-0" />
                ) : (
                  <ArrowRight className="w-4 h-4 shrink-0" />
                )}
                <span>Đưa Vào Phòng Chờ Xét ĐK</span>
              </Button>
            </div>
          </div>

          <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-600 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={markCourseAllEligible}
              onChange={(e) => setMarkCourseAllEligible(e.target.checked)}
              className="w-4 h-4 rounded border-slate-300 text-indigo-600 cursor-pointer"
            />
            <span>
              Tự động đánh dấu Đủ 4 điều kiện (5 PDF LT, File DAT, Mô phỏng, Xăng dầu) cho toàn bộ học viên của khóa khi nạp
            </span>
          </label>
        </div>
      </div>

      {/* KHỐI 2 & 3: UPLOAD TỪ FILE EXCEL (DANH SÁCH MỚI & DANH SÁCH THI LẠI) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-5">
        {/* Upload Danh sách Mới */}
        <div className="bg-white rounded-xl border border-slate-200/85 shadow-2xs overflow-hidden flex flex-col">
          <div className="bg-indigo-50/60 border-b border-indigo-100/80 px-4 py-3 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <FileSpreadsheet className="w-4 h-4 text-indigo-600 shrink-0" />
              <h3 className="font-extrabold text-indigo-950 text-sm">
                Cách 2A: Upload Excel Danh Sách Học Viên Mới
              </h3>
            </div>
          </div>

          <div className="p-4 sm:p-5 space-y-4 flex flex-col flex-1">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Đích đến sau khi Upload:
              </label>
              <select
                value={newListTargetSchedule}
                onChange={(e) => setNewListTargetSchedule(e.target.value)}
                aria-label="Chọn đích đến cho danh sách mới"
                className="w-full h-9 px-3 rounded-lg border border-slate-200 bg-white text-xs sm:text-sm font-semibold text-slate-800 focus:outline-none focus:border-indigo-500"
              >
                <option value="">
                  ★ Đưa vào Phòng chờ Xét điều kiện trước (Khuyên dùng)
                </option>
                {schedules.map((sc) => (
                  <option key={sc.id} value={sc.exam_date}>
                    Xếp thẳng vào lịch: {sc.title} (
                    {toDmyDash(sc.exam_date) || sc.exam_date})
                  </option>
                ))}
              </select>
            </div>

            <input
              type="file"
              accept=".xlsx,.xls"
              className="hidden"
              ref={fileInputRef}
              onChange={(e) => processExcelFile(e, false)}
            />

            <div
              onClick={() => fileInputRef.current?.click()}
              className="flex-1 border-2 border-dashed border-indigo-200/90 bg-indigo-50/25 rounded-xl p-6 text-center cursor-pointer hover:bg-indigo-50/60 transition-colors flex flex-col items-center justify-center min-h-[165px]"
            >
              {loadingNew ? (
                <RefreshCw className="w-8 h-8 text-indigo-500 mx-auto mb-2.5 animate-spin" />
              ) : (
                <Upload className="w-8 h-8 text-indigo-500 mx-auto mb-2.5" />
              )}
              <p className="text-slate-800 font-bold text-sm">
                {loadingNew
                  ? "Đang đọc & lưu danh sách..."
                  : "Bấm chọn file Excel Danh Sách Dự Thi Mới"}
              </p>
              <p className="text-xs text-slate-500 mt-1">
                Cột nhận diện tự động: CCCD/CMND, SBD, Họ và tên, Ngày sinh, Hạng
              </p>
            </div>

            <Button
              disabled={loadingNew}
              onClick={() => fileInputRef.current?.click()}
              className="w-full bg-indigo-600 hover:bg-indigo-700 text-white font-bold"
            >
              <Upload className="w-4 h-4 shrink-0" />
              <span>Upload Danh Sách Mới</span>
            </Button>
          </div>
        </div>

        {/* Upload Danh sách Thi lại */}
        <div className="bg-white rounded-xl border border-slate-200/85 shadow-2xs overflow-hidden flex flex-col">
          <div className="bg-amber-50/60 border-b border-amber-100/80 px-4 py-3 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <FileSpreadsheet className="w-4 h-4 text-amber-600 shrink-0" />
              <h3 className="font-extrabold text-amber-950 text-sm">
                Cách 2B: Upload Excel Học Viên Thi Lại (Rớt / Vắng)
              </h3>
            </div>
            <Link
              href="/absent/graduation"
              className="text-[11px] font-bold text-amber-800 hover:underline inline-flex items-center gap-1"
            >
              <FolderArchive className="w-3 h-3" />
              <span>Mở Kho VR TN</span>
            </Link>
          </div>

          <div className="p-4 sm:p-5 space-y-4 flex flex-col flex-1">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Chọn Ngày thi Tốt nghiệp mới (Tự động xóa KQ Rớt/Vắng kỳ trước):
              </label>
              <select
                value={retakeTargetSchedule}
                onChange={(e) => setRetakeTargetSchedule(e.target.value)}
                aria-label="Chọn lịch thi lại"
                className="w-full h-9 px-3 rounded-lg border border-amber-200 bg-white text-xs sm:text-sm font-semibold text-slate-800 focus:outline-none focus:border-amber-500"
              >
                <option value="">-- Chọn lịch thi TN cho đợt thi lại --</option>
                {schedules.map((sc) => (
                  <option key={sc.id} value={sc.exam_date}>
                    {sc.title} ({toDmyDash(sc.exam_date) || sc.exam_date})
                  </option>
                ))}
              </select>
            </div>

            <input
              type="file"
              accept=".xlsx,.xls"
              className="hidden"
              ref={retakeFileInputRef}
              onChange={(e) => processExcelFile(e, true)}
            />

            <div
              onClick={() => retakeFileInputRef.current?.click()}
              className="flex-1 border-2 border-dashed border-amber-200/90 bg-amber-50/25 rounded-xl p-6 text-center cursor-pointer hover:bg-amber-50/60 transition-colors flex flex-col items-center justify-center min-h-[165px]"
            >
              {loadingRetake ? (
                <RefreshCw className="w-8 h-8 text-amber-500 mx-auto mb-2.5 animate-spin" />
              ) : (
                <Upload className="w-8 h-8 text-amber-500 mx-auto mb-2.5" />
              )}
              <p className="text-slate-800 font-bold text-sm">
                {loadingRetake
                  ? "Đang cập nhật lịch thi lại..."
                  : "Bấm chọn file Excel Học Viên Thi Lại"}
              </p>
              <p className="text-xs text-slate-500 mt-1">
                Tự động gán nhãn Thi lại, kế thừa đủ hồ sơ &amp; gán sang Ngày thi mới
              </p>
            </div>

            <Button
              disabled={loadingRetake}
              onClick={() => retakeFileInputRef.current?.click()}
              className="w-full bg-amber-600 hover:bg-amber-700 text-white font-bold"
            >
              <Upload className="w-4 h-4 shrink-0" />
              <span>Upload &amp; Xếp Lịch Thi Lại</span>
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
