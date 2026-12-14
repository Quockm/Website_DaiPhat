"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  getStudentsForZalo,
  sendZaloMessage,
  enqueueZaloCampaignBatch,
  saveZaloImportBatch,
  getZaloImportBatches,
  getZaloImportBatchRows,
} from "@/actions/zalo";
import {
  ZaloImportedStudent,
  parseZaloSpreadsheetFile,
  exportFailedByTeacherExcel,
  toDdMmYyyy,
  toIsoDateInput,
  addDaysIso,
  normalizePhoneVN,
} from "../components/zalo-file-utils";
import { DateInput } from "@/components/ui/date-input";
import {
  Send,
  CheckCircle2,
  XCircle,
  Clock,
  Upload,
  Download,
  Search,
} from "lucide-react";

export default function SaHinhClient({
  config,
  courses,
  defaultTodayIso,
}: {
  config: any;
  courses: any[];
  defaultTodayIso: string;
}) {
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [students, setStudents] = useState<ZaloImportedStudent[]>([]);
  const [batches, setBatches] = useState<any[]>([]);
  const [selectedBatchId, setSelectedBatchId] = useState("");
  const [selectedCourse, setSelectedCourse] = useState("");

  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);

  const [searchQuery, setSearchQuery] = useState("");
  const [teacherFilter, setTeacherFilter] = useState("ALL");

  const [templateId, setTemplateId] = useState(
    config?.TemplateID_SaHinh || "681215"
  );

  const defaultFromIso = addDaysIso(defaultTodayIso, 1) || defaultTodayIso;
  const defaultToIso = addDaysIso(defaultFromIso, 14) || defaultFromIso;

  const [form, setForm] = useState({
    ten_khoa_hoc: "K07",
    hang_dao_tao: "B-TD",
    tu_ngay_iso: defaultFromIso,
    den_ngay_iso: defaultToIso,
    dia_diem_hoc:
      "209 Nguyễn Thị Đành, Xã Tân Thới Hiệp, Thành Phố Hồ Chí Minh",
    dispatch_mode: "NOW" as "NOW" | "BEFORE_DAYS" | "CUSTOM_TIME",
    days_before: 1,
    send_hour: "08:00",
    custom_datetime: `${defaultTodayIso}T08:00`,
  });

  useEffect(() => {
    getZaloImportBatches("SA_HINH").then(setBatches);
  }, []);

  const handleUploadFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    setLoading(true);
    try {
      const parsed = await parseZaloSpreadsheetFile(file);
      if (parsed.length === 0) {
        alert("Không tìm thấy học viên hợp lệ trong file.");
        setLoading(false);
        return;
      }

      setStudents(parsed);
      setSelectedCourse("");
      setTeacherFilter("ALL");

      const firstMeta = parsed.find(
        (x) => x.khoa || x.hang || x.khaiGiang || x.beGiang
      );
      if (firstMeta) {
        setForm((prev) => ({
          ...prev,
          ten_khoa_hoc: firstMeta.khoa || prev.ten_khoa_hoc,
          hang_dao_tao: firstMeta.hang || prev.hang_dao_tao,
          tu_ngay_iso: firstMeta.khaiGiang
            ? toIsoDateInput(firstMeta.khaiGiang) || prev.tu_ngay_iso
            : prev.tu_ngay_iso,
          den_ngay_iso: firstMeta.beGiang
            ? toIsoDateInput(firstMeta.beGiang) || prev.den_ngay_iso
            : prev.den_ngay_iso,
        }));
      }

      const label = `${new Date().toLocaleString("vi-VN")} — ${file.name} (${
        parsed.length
      } HV)`;
      const saved = await saveZaloImportBatch("SA_HINH", label, parsed);
      if (saved.success && saved.batch) {
        const fresh = await getZaloImportBatches("SA_HINH");
        setBatches(fresh);
        setSelectedBatchId(String(saved.batch.ID));
      }
    } catch (err: any) {
      alert("Lỗi đọc file: " + err.message);
    }
    setLoading(false);
  };

  const handleSelectBatch = async (batchId: string) => {
    setSelectedBatchId(batchId);
    if (!batchId) return;
    setLoading(true);
    const res = await getZaloImportBatchRows(Number(batchId));
    setLoading(false);
    if (res.success) {
      setStudents(res.rows);
      setSelectedCourse("");
      setTeacherFilter("ALL");
    }
  };

  const handleCourseChange = async (e: React.ChangeEvent<HTMLSelectElement>) => {
    const cid = e.target.value;
    setSelectedCourse(cid);
    setSelectedBatchId("");
    if (!cid) {
      setStudents([]);
      return;
    }

    setLoading(true);
    const data = await getStudentsForZalo(cid);
    setLoading(false);

    if (data) {
      const mapped: ZaloImportedStudent[] = data.students.map(
        (s: any, idx: number) => {
          const normPhone = normalizePhoneVN(s.sdt);
          return {
            rowKey: `sh-${cid}-${idx}-${s.cccd || s.name}`,
            stt: idx + 1,
            name: s.name,
            dob: toDdMmYyyy(s.dob),
            cccd: s.cccd || "",
            sdt: normPhone,
            gv: s.gv || "",
            khoa: data.course.name,
            hang: data.course.hang,
            khaiGiang: toDdMmYyyy(data.course.khaiGiang),
            beGiang: toDdMmYyyy(data.course.beGiang),
            sendStatus: normPhone ? "Chờ gửi" : "Lỗi: Thiếu SĐT",
            errorDetail: normPhone ? "" : "Thiếu SĐT",
          };
        }
      );
      setStudents(mapped);
      setTeacherFilter("ALL");
      setForm((prev) => ({
        ...prev,
        ten_khoa_hoc: data.course.name || cid,
        hang_dao_tao: data.course.hang || prev.hang_dao_tao,
        tu_ngay_iso:
          toIsoDateInput(data.course.khaiGiang) || prev.tu_ngay_iso,
        den_ngay_iso:
          toIsoDateInput(data.course.beGiang) || prev.den_ngay_iso,
      }));
    }
  };

  const handleInlinePhoneEdit = (rowKey: string, rawPhone: string) => {
    setStudents((prev) =>
      prev.map((s) => {
        if (s.rowKey !== rowKey) return s;
        const norm = normalizePhoneVN(rawPhone);
        return {
          ...s,
          sdt: rawPhone,
          sendStatus: norm ? "Chờ gửi" : "Lỗi: Thiếu SĐT",
          errorDetail: norm ? "" : "Thiếu SĐT",
        };
      })
    );
  };

  const computedScheduleIso = useMemo(() => {
    if (form.dispatch_mode === "BEFORE_DAYS") {
      const targetDay = addDaysIso(form.tu_ngay_iso, -form.days_before);
      return `${targetDay}T${form.send_hour || "08:00"}:00`;
    }
    if (form.dispatch_mode === "CUSTOM_TIME") {
      return `${form.custom_datetime}:00`;
    }
    return "";
  }, [form]);

  const teacherOptions = useMemo(() => {
    const set = new Set<string>();
    students.forEach((s) => {
      if (s.gv && s.gv.trim()) set.add(s.gv.trim());
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, "vi"));
  }, [students]);

  const filteredStudents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return students.filter((s) => {
      if (teacherFilter !== "ALL" && (s.gv || "").trim() !== teacherFilter)
        return false;
      if (q) {
        return (
          s.name.toLowerCase().includes(q) ||
          (s.cccd || "").toLowerCase().includes(q) ||
          (s.sdt || "").toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [students, teacherFilter, searchQuery]);

  const validCount = filteredStudents.filter(
    (s) =>
      Boolean(normalizePhoneVN(s.sdt)) &&
      !s.sendStatus.startsWith("Lỗi") &&
      !s.sendStatus.startsWith("Thành công") &&
      !s.sendStatus.startsWith("Đã hẹn")
  ).length;
  const errCount = filteredStudents.filter(
    (s) =>
      !normalizePhoneVN(s.sdt) ||
      s.sendStatus.startsWith("Lỗi") ||
      s.sendStatus === "Thất bại"
  ).length;

  const buildStudentTemplateData = (s: ZaloImportedStudent) => {
    const khoa = s.khoa || form.ten_khoa_hoc;
    const hang = s.hang || form.hang_dao_tao;
    const tuNgay = toDdMmYyyy(form.tu_ngay_iso);
    const denNgay = toDdMmYyyy(form.den_ngay_iso);

    return {
      ten_hoc_vien: s.name,
      ten_khoa_hoc: khoa,
      dia_diem_hoc: form.dia_diem_hoc,
      cccd: s.cccd,
      ngay_sinh: s.dob,
      hang_dao_tao: hang,
      tu_ngay: tuNgay,
      den_ngay: denNgay,
    };
  };

  const handleDispatch = async () => {
    if (!config || (!config.AccessToken && !config.RefreshToken)) {
      alert("Chưa cấu hình Token Zalo OA tại mục Cấu hình API.");
      return;
    }
    if (!templateId.trim()) {
      alert("Vui lòng nhập ID Mẫu ZNS.");
      return;
    }

    const targets = filteredStudents.filter(
      (s) =>
        Boolean(normalizePhoneVN(s.sdt)) &&
        !s.sendStatus.startsWith("Lỗi") &&
        !s.sendStatus.startsWith("Thành công") &&
        !s.sendStatus.startsWith("Đã hẹn")
    );

    if (targets.length === 0) {
      alert("Không có học viên hợp lệ để gửi.");
      return;
    }

    const tuNgayDmy = toDdMmYyyy(form.tu_ngay_iso);
    const denNgayDmy = toDdMmYyyy(form.den_ngay_iso);

    if (form.dispatch_mode !== "NOW") {
      if (
        !confirm(
          `Đặt lịch gửi Thông báo Học Sa hình (Mẫu ${templateId}) cho ${
            targets.length
          } học viên lúc ${new Date(computedScheduleIso).toLocaleString("vi-VN")}?`
        )
      ) {
        return;
      }

      setSending(true);
      const res = await enqueueZaloCampaignBatch({
        campaignType: "HOC_SA_HINH",
        templateId,
        scheduledTimeIso: computedScheduleIso,
        items: targets.map((s) => ({
          studentName: s.name,
          cccd: s.cccd,
          phone: normalizePhoneVN(s.sdt),
          courseName: s.khoa || form.ten_khoa_hoc,
          courseType: s.hang || form.hang_dao_tao,
          teacherName: s.gv,
          templateData: buildStudentTemplateData(s),
        })),
      });
      setSending(false);

      if (res.success) {
        const keySet = new Set(targets.map((x) => x.rowKey));
        setStudents((prev) =>
          prev.map((x) =>
            keySet.has(x.rowKey) ? { ...x, sendStatus: "Đã hẹn giờ gửi" } : x
          )
        );
        alert(`Đã đưa ${res.queuedCount} học viên vào Hàng đợi tự động.`);
      } else {
        alert("Lỗi hẹn giờ: " + res.error);
      }
      return;
    }

    if (
      !confirm(
        `Gửi ngay Thông báo Lịch Học Sa Hình (Mẫu ${templateId}) cho ${targets.length} học viên?\n• Khóa: ${form.ten_khoa_hoc} (${form.hang_dao_tao})\n• Thời gian học: ${tuNgayDmy} → ${denNgayDmy}`
      )
    ) {
      return;
    }

    setSending(true);
    for (const s of targets) {
      setStudents((prev) =>
        prev.map((x) =>
          x.rowKey === s.rowKey ? { ...x, sendStatus: "Đang gửi..." } : x
        )
      );

      const khoa = s.khoa || form.ten_khoa_hoc;
      const hang = s.hang || form.hang_dao_tao;
      const phone = normalizePhoneVN(s.sdt);

      const res = await sendZaloMessage({
        phone,
        template_id: templateId,
        template_data: buildStudentTemplateData(s),
        campaignType: "HOC_SA_HINH",
        studentName: s.name,
        cccd: s.cccd,
        courseName: khoa,
        teacherName: s.gv,
        courseType: hang,
      });

      setStudents((prev) =>
        prev.map((x) =>
          x.rowKey === s.rowKey
            ? {
                ...x,
                sdt: phone,
                sendStatus: res.success ? "Thành công" : "Thất bại",
                errorDetail: res.success ? "" : res.error || res.message || "",
              }
            : x
        )
      );
    }

    setSending(false);
    alert("Hoàn tất gửi Thông báo Học Sa hình!");
  };

  return (
    <div className="space-y-4 w-full min-w-0">
      {/* KHỐI 1: NGUỒN DỮ LIỆU & THÔNG SỐ LỊCH HỌC SA HÌNH */}
      <div className="bg-white rounded-xl border border-slate-200/85 shadow-2xs overflow-hidden">
        <input
          ref={fileInputRef}
          type="file"
          accept=".xlsx,.xls,.csv"
          onChange={handleUploadFile}
          className="hidden"
        />

        <div className="px-4 py-3 bg-slate-50/70 border-b border-slate-200/80 flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="h-9 px-3.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 shadow-2xs cursor-pointer whitespace-nowrap shrink-0"
            >
              <Upload className="w-3.5 h-3.5 shrink-0" />
              Tải Excel / CSV
            </button>

            <select
              value={selectedCourse}
              onChange={handleCourseChange}
              className="h-9 px-3 border border-slate-200 rounded-lg bg-white text-xs font-medium text-slate-700 max-w-[220px] min-w-[160px]"
            >
              <option value="">Chọn khóa hệ thống...</option>
              {courses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.khaiGiang || "—"})
                </option>
              ))}
            </select>

            {batches.length > 0 && (
              <select
                value={selectedBatchId}
                onChange={(e) => handleSelectBatch(e.target.value)}
                className="h-9 px-3 border border-slate-200 rounded-lg bg-white text-xs font-medium text-slate-700 max-w-[230px] min-w-[150px]"
              >
                <option value="">Lô file gần đây...</option>
                {batches.map((b) => (
                  <option key={b.ID} value={b.ID}>
                    {b.BatchLabel}
                  </option>
                ))}
              </select>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {students.length > 0 && (
              <button
                type="button"
                onClick={() =>
                  exportFailedByTeacherExcel(
                    students,
                    `Loi_SaHinh_${form.ten_khoa_hoc}`
                  )
                }
                className="h-9 px-3 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
              >
                <Download className="w-3.5 h-3.5 shrink-0" />
                Xuất lỗi GV
              </button>
            )}

            <button
              type="button"
              onClick={handleDispatch}
              disabled={sending || validCount === 0}
              className="h-9 px-4 bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-300 text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 shadow-2xs cursor-pointer disabled:cursor-not-allowed whitespace-nowrap shrink-0"
            >
              <Send className={`w-3.5 h-3.5 shrink-0 ${sending ? "animate-pulse" : ""}`} />
              {sending
                ? "Đang xử lý..."
                : form.dispatch_mode === "NOW"
                  ? `Gửi ngay (${validCount})`
                  : `Hẹn gửi (${validCount})`}
            </button>
          </div>
        </div>

        <div className="p-4 space-y-3">
          {/* Hàng 1: Khóa học, Hạng, Từ ngày, Đến ngày, ID Mẫu */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            <div className="space-y-1 min-w-0">
              <label className="text-xs font-medium text-slate-600 block truncate">
                Tên khóa học
              </label>
              <input
                value={form.ten_khoa_hoc}
                onChange={(e) =>
                  setForm({ ...form, ten_khoa_hoc: e.target.value })
                }
                className="w-full h-9 px-3 border border-slate-200 rounded-lg text-sm font-semibold"
              />
            </div>

            <div className="space-y-1 min-w-0">
              <label className="text-xs font-medium text-slate-600 block truncate">
                Hạng đào tạo
              </label>
              <select
                value={form.hang_dao_tao}
                onChange={(e) =>
                  setForm({ ...form, hang_dao_tao: e.target.value })
                }
                className="w-full h-9 px-2.5 border border-slate-200 rounded-lg text-sm font-semibold bg-white"
              >
                {["A1", "A", "B-TD", "B-SS", "C1", "C", "D2", "D"].map((h) => (
                  <option key={h} value={h}>
                    Hạng {h}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1 min-w-0">
              <label className="text-xs font-medium text-slate-600 block truncate">
                Từ ngày (Sa hình)
              </label>
              <DateInput
                value={form.tu_ngay_iso}
                onChange={(e) =>
                  setForm({ ...form, tu_ngay_iso: e.target.value })
                }
                className="h-9 text-xs sm:text-sm"
              />
            </div>

            <div className="space-y-1 min-w-0">
              <label className="text-xs font-medium text-slate-600 block truncate">
                Đến ngày (Sa hình)
              </label>
              <DateInput
                value={form.den_ngay_iso}
                onChange={(e) =>
                  setForm({ ...form, den_ngay_iso: e.target.value })
                }
                className="h-9 text-xs sm:text-sm"
              />
            </div>

            <div className="space-y-1 min-w-0">
              <label className="text-xs font-medium text-slate-600 block truncate">
                ID Mẫu ZNS
              </label>
              <input
                value={templateId}
                onChange={(e) => setTemplateId(e.target.value)}
                className="w-full h-9 px-3 border border-slate-200 rounded-lg font-mono text-sm"
              />
            </div>
          </div>

          {/* Hàng 2: Địa điểm học & Chế độ hẹn giờ gửi */}
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
            <div className="space-y-1 min-w-0 xl:col-span-2">
              <label className="text-xs font-medium text-slate-600 block truncate">
                Địa điểm học Sa hình
              </label>
              <input
                value={form.dia_diem_hoc}
                maxLength={200}
                onChange={(e) =>
                  setForm({ ...form, dia_diem_hoc: e.target.value })
                }
                className="w-full h-9 px-3 border border-slate-200 rounded-lg text-xs sm:text-sm"
              />
            </div>

            <div className="space-y-1 min-w-0">
              <label className="text-xs font-medium text-slate-600 block truncate">
                Chế độ gửi
              </label>
              <select
                value={form.dispatch_mode}
                onChange={(e) =>
                  setForm({ ...form, dispatch_mode: e.target.value as any })
                }
                className="w-full h-9 px-2.5 border border-slate-200 rounded-lg text-xs font-semibold bg-white"
              >
                <option value="NOW">Gửi ngay lập tức</option>
                <option value="BEFORE_DAYS">Hẹn trước ngày học 1–3 ngày</option>
                <option value="CUSTOM_TIME">Chọn ngày giờ cụ thể</option>
              </select>
            </div>

            <div className="space-y-1 min-w-0">
              <label className="text-xs font-medium text-slate-600 block truncate">
                Thời gian hẹn bắn
              </label>
              {form.dispatch_mode === "BEFORE_DAYS" ? (
                <div className="flex gap-1.5">
                  <select
                    value={form.days_before}
                    onChange={(e) =>
                      setForm({ ...form, days_before: Number(e.target.value) })
                    }
                    className="flex-1 min-w-0 h-9 px-2 border border-indigo-200 bg-indigo-50/30 rounded-lg text-xs font-semibold"
                  >
                    <option value={1}>Trước 1 ngày</option>
                    <option value={2}>Trước 2 ngày</option>
                    <option value={3}>Trước 3 ngày</option>
                  </select>
                  <input
                    type="time"
                    value={form.send_hour}
                    onChange={(e) =>
                      setForm({ ...form, send_hour: e.target.value })
                    }
                    className="w-20 shrink-0 h-9 px-1.5 border border-indigo-200 bg-indigo-50/30 rounded-lg text-xs"
                  />
                </div>
              ) : form.dispatch_mode === "CUSTOM_TIME" ? (
                <input
                  type="datetime-local"
                  value={form.custom_datetime}
                  onChange={(e) =>
                    setForm({ ...form, custom_datetime: e.target.value })
                  }
                  className="w-full h-9 px-2.5 border border-indigo-200 rounded-lg text-xs"
                />
              ) : (
                <div className="h-9 px-3 border border-slate-200/80 bg-slate-50 rounded-lg flex items-center text-xs font-medium text-slate-500">
                  Bắn trực tiếp ngay khi bấm gửi
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* KHỐI 2: DANH SÁCH HỌC VIÊN */}
      <div className="bg-white rounded-xl border border-slate-200/85 shadow-2xs overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200/80 flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <span className="text-sm font-semibold text-slate-900 whitespace-nowrap">
              Danh sách học viên ({filteredStudents.length})
            </span>
            <span className="text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200/80 px-2 py-0.5 rounded-md tabular-nums whitespace-nowrap">
              Hợp lệ: {validCount}
            </span>
            {errCount > 0 && (
              <span className="text-xs font-semibold text-rose-700 bg-rose-50 border border-rose-200/80 px-2 py-0.5 rounded-md tabular-nums whitespace-nowrap">
                Lỗi / Thiếu SĐT: {errCount}
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={teacherFilter}
              onChange={(e) => setTeacherFilter(e.target.value)}
              className="h-8 px-2.5 border border-slate-200 rounded-lg bg-white text-xs font-medium text-slate-700"
            >
              <option value="ALL">Tất cả GV ({teacherOptions.length})</option>
              {teacherOptions.map((gv) => (
                <option key={gv} value={gv}>
                  {gv}
                </option>
              ))}
            </select>

            <div className="relative w-48 sm:w-56">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Tìm tên, CCCD, SĐT..."
                className="w-full h-8 pl-8 pr-2.5 border border-slate-200 rounded-lg bg-white text-xs"
              />
            </div>
          </div>
        </div>

        {loading ? (
          <div className="p-10 text-center text-slate-500 text-sm">
            Đang tải dữ liệu...
          </div>
        ) : filteredStudents.length === 0 ? (
          <div className="p-10 text-center text-slate-400 text-sm">
            Chưa có dữ liệu học viên
          </div>
        ) : (
          <div className="overflow-x-auto max-h-[560px] overflow-y-auto">
            <table className="w-full text-xs sm:text-sm text-left text-slate-600">
              <thead className="sticky top-0 z-10 bg-slate-50 text-[11px] font-semibold text-slate-500 uppercase tracking-wider border-b border-slate-200">
                <tr>
                  <th className="px-3.5 py-2.5 w-12 text-center">STT</th>
                  <th className="px-3.5 py-2.5">Họ và tên</th>
                  <th className="px-3.5 py-2.5 whitespace-nowrap">Ngày sinh</th>
                  <th className="px-3.5 py-2.5 whitespace-nowrap">CCCD</th>
                  <th className="px-3.5 py-2.5">Giáo viên</th>
                  <th className="px-3.5 py-2.5 whitespace-nowrap">Số điện thoại</th>
                  <th className="px-3.5 py-2.5 whitespace-nowrap">Trạng thái</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredStudents.map((s) => {
                  const hasPhone = Boolean(normalizePhoneVN(s.sdt));
                  return (
                    <tr
                      key={s.rowKey}
                      className={`hover:bg-slate-50/80 transition-colors ${
                        !hasPhone ? "bg-rose-50/25" : "bg-white"
                      }`}
                    >
                      <td className="px-3.5 py-2 text-center font-medium text-slate-400 tabular-nums">
                        {s.stt}
                      </td>
                      <td className="px-3.5 py-2 font-semibold text-slate-900">
                        {s.name}
                      </td>
                      <td className="px-3.5 py-2 whitespace-nowrap tabular-nums">
                        {s.dob || "—"}
                      </td>
                      <td className="px-3.5 py-2 whitespace-nowrap font-mono text-xs text-slate-600">
                        {s.cccd || "—"}
                      </td>
                      <td className="px-3.5 py-2 text-slate-700">
                        {s.gv || "—"}
                      </td>
                      <td className="px-3.5 py-2 whitespace-nowrap">
                        <input
                          type="text"
                          value={s.sdt}
                          onChange={(e) =>
                            handleInlinePhoneEdit(s.rowKey, e.target.value)
                          }
                          placeholder="Nhập SĐT..."
                          className={`w-32 h-7 px-2 rounded-md border text-xs font-mono ${
                            hasPhone
                              ? "border-slate-200 bg-slate-50/60 text-slate-800 focus:bg-white"
                              : "border-rose-300 bg-rose-50 text-rose-800 placeholder:text-rose-400"
                          }`}
                        />
                      </td>
                      <td className="px-3.5 py-2 whitespace-nowrap">
                        <div className="flex items-center gap-1.5 font-semibold text-xs">
                          {(s.sendStatus === "Thành công" ||
                            s.sendStatus === "Đã hẹn giờ gửi") && (
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                          )}
                          {(s.sendStatus === "Thất bại" ||
                            s.sendStatus.startsWith("Lỗi")) && (
                            <XCircle className="w-3.5 h-3.5 text-rose-500 shrink-0" />
                          )}
                          {(s.sendStatus === "Chờ gửi" ||
                            s.sendStatus === "Đang gửi...") && (
                            <Clock className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                          )}
                          <span
                            className={
                              s.sendStatus === "Thành công" ||
                              s.sendStatus === "Đã hẹn giờ gửi"
                                ? "text-emerald-600"
                                : s.sendStatus === "Thất bại" ||
                                    s.sendStatus.startsWith("Lỗi")
                                  ? "text-rose-600"
                                  : "text-amber-600"
                            }
                          >
                            {s.sendStatus}
                          </span>
                        </div>
                        {s.errorDetail && s.sendStatus === "Thất bại" && (
                          <div
                            className="text-[11px] text-rose-500 mt-0.5 max-w-[220px] truncate"
                            title={s.errorDetail}
                          >
                            {s.errorDetail}
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
