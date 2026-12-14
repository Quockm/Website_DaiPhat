"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  sendZaloMessage,
  enqueueZaloCampaignBatch,
  saveZaloImportBatch,
  getZaloImportBatches,
  getZaloImportBatchRows,
  getExamCandidatesWithPhoneForZalo,
} from "@/actions/zalo";
import {
  ZaloImportedStudent,
  parseZaloSpreadsheetFile,
  parseZaloApprovalFilterFile,
  exportFailedByTeacherExcel,
  toDdMmYyyy,
  toIsoDateInput,
  addDaysIso,
  todayIsoDate,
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
  Filter,
} from "lucide-react";

export default function ExamReminderClient({
  config,
  schedules,
}: {
  config: any;
  schedules: any[];
}) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const filterFileRef = useRef<HTMLInputElement>(null);

  const [students, setStudents] = useState<ZaloImportedStudent[]>([]);
  const [batches, setBatches] = useState<any[]>([]);
  const [selectedBatchId, setSelectedBatchId] = useState("");
  const [selectedScheduleId, setSelectedScheduleId] = useState("");

  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);

  const [searchQuery, setSearchQuery] = useState("");
  const [teacherFilter, setTeacherFilter] = useState("ALL");

  const defaultExamIso = addDaysIso(todayIsoDate(), 3);

  const [examType, setExamType] = useState<"SH" | "TN">("SH");
  const [templateId, setTemplateId] = useState(
    config?.TemplateID_Exam_SH || "591410"
  );

  const [form, setForm] = useState({
    ten_khoa_hoc: "K07",
    hang_dao_tao: "B-TD",
    ngay_khai_giang_iso: addDaysIso(todayIsoDate(), -60),
    ngay_be_giang_iso: addDaysIso(todayIsoDate(), -7),
    ngay_cap_gxn_iso: addDaysIso(todayIsoDate(), -3),
    ngay_thi_iso: defaultExamIso,
    gio_tap_trung: "06:30",
    noi_dung_tn: "Lý thuyết & Thực hành",
    ten_san_thi: "Trung tâm SHLX Hóc Môn",
    dia_diem_thi: "1968/10 Lê Quang Đạo, Ấp 10, Hóc Môn, Hồ Chí Minh",
    dia_diem_hoc:
      "209 Nguyễn Thị Đành, Xã Tân Thới Hiệp, Thành Phố Hồ Chí Minh",
    dispatch_mode: "BEFORE_DAYS" as "NOW" | "BEFORE_DAYS" | "CUSTOM_TIME",
    days_before: 2,
    send_hour: "08:00",
    custom_datetime: `${addDaysIso(defaultExamIso, -2)}T08:00`,
  });

  useEffect(() => {
    getZaloImportBatches("EXAM").then(setBatches);
  }, []);

  useEffect(() => {
    if (examType === "SH") {
      setTemplateId(config?.TemplateID_Exam_SH || "591410");
    } else {
      setTemplateId(config?.TemplateID_Exam_TN || "681200");
    }
  }, [examType, config]);

  const handleUploadFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    setLoading(true);
    try {
      const parsed = await parseZaloSpreadsheetFile(file);
      if (parsed.length === 0) {
        alert("Không tìm thấy thí sinh hợp lệ trong file.");
        setLoading(false);
        return;
      }

      setStudents(parsed);
      setSelectedScheduleId("");
      setTeacherFilter("ALL");

      const firstMeta = parsed.find((x) => x.khoa || x.hang || x.khaiGiang);
      if (firstMeta) {
        setForm((prev) => ({
          ...prev,
          ten_khoa_hoc: firstMeta.khoa || prev.ten_khoa_hoc,
          hang_dao_tao: firstMeta.hang || prev.hang_dao_tao,
          ngay_khai_giang_iso: firstMeta.khaiGiang
            ? toIsoDateInput(firstMeta.khaiGiang) || prev.ngay_khai_giang_iso
            : prev.ngay_khai_giang_iso,
          ngay_be_giang_iso: firstMeta.beGiang
            ? toIsoDateInput(firstMeta.beGiang) || prev.ngay_be_giang_iso
            : prev.ngay_be_giang_iso,
        }));
      }

      const label = `${new Date().toLocaleString("vi-VN")} — ${file.name} (${
        parsed.length
      } HV)`;
      const saved = await saveZaloImportBatch("EXAM", label, parsed);
      if (saved.success && saved.batch) {
        const fresh = await getZaloImportBatches("EXAM");
        setBatches(fresh);
        setSelectedBatchId(String(saved.batch.ID));
      }
    } catch (err: any) {
      alert("Lỗi đọc file: " + err.message);
    }
    setLoading(false);
  };

  const handleUploadFilterFile = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || students.length === 0) {
      alert("Vui lòng tải danh sách thí sinh trước khi tải file lọc.");
      return;
    }

    const filterMap = await parseZaloApprovalFilterFile(file);
    if (filterMap.size === 0) {
      alert("Không tìm thấy cột CCCD hợp lệ trong file lọc.");
      return;
    }

    setStudents((prev) =>
      prev.map((s) => {
        const hit = filterMap.get(s.cccd);
        if (!hit) {
          return {
            ...s,
            sendStatus: "Bỏ qua",
            errorDetail: "Không có trong DS duyệt thi",
          };
        }
        return {
          ...s,
          noiDungSh: hit.noiDungSh || s.noiDungSh,
          sendStatus: s.sdt ? "Chờ gửi" : "Lỗi: Thiếu SĐT",
          errorDetail: s.sdt ? "" : "Thiếu SĐT",
        };
      })
    );
  };

  const handleSelectBatch = async (batchId: string) => {
    setSelectedBatchId(batchId);
    if (!batchId) return;
    setLoading(true);
    const res = await getZaloImportBatchRows(Number(batchId));
    setLoading(false);
    if (res.success) {
      setStudents(res.rows);
      setSelectedScheduleId("");
      setTeacherFilter("ALL");
    }
  };

  const handleScheduleSelect = async (sid: string) => {
    setSelectedScheduleId(sid);
    setSelectedBatchId("");
    if (!sid) {
      setStudents([]);
      return;
    }

    setLoading(true);
    const data = await getExamCandidatesWithPhoneForZalo(Number(sid));
    setLoading(false);

    if (data) {
      setExamType(data.schedule.type === "TN" ? "TN" : "SH");
      const examIso =
        toIsoDateInput(data.schedule.exam_date) || form.ngay_thi_iso;

      setForm((prev) => ({
        ...prev,
        ten_khoa_hoc: data.schedule.title || prev.ten_khoa_hoc,
        ngay_thi_iso: examIso,
        ten_san_thi: data.schedule.location || prev.ten_san_thi,
      }));

      const mapped: ZaloImportedStudent[] = data.students.map(
        (s: any, idx: number) => {
          const normPhone = normalizePhoneVN(s.sdt);
          return {
            rowKey: `sch-${sid}-${idx}-${s.cccd || s.name}`,
            stt: Number(s.stt) || idx + 1,
            name: s.name || "",
            dob: toDdMmYyyy(s.dob),
            cccd: s.cccd || "",
            sdt: normPhone,
            gv: s.gv || "",
            sbd: s.sbd || "",
            khoa: s.khoa || data.schedule.title || "",
            hang: s.hang || "",
            khaiGiang: toDdMmYyyy(s.khaiGiang),
            beGiang: toDdMmYyyy(s.beGiang),
            ngayCapGxn: toDdMmYyyy(s.ngayCapGxn),
            sendStatus: normPhone ? "Chờ gửi" : "Lỗi: Thiếu SĐT",
            errorDetail: normPhone ? "" : "Thiếu SĐT",
          };
        }
      );
      setStudents(mapped);
      setTeacherFilter("ALL");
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
      const targetDay = addDaysIso(form.ngay_thi_iso, -form.days_before);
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
      !s.sendStatus.startsWith("Bỏ qua") &&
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
    const ngayThiDmy = toDdMmYyyy(form.ngay_thi_iso);
    const kgDmy = s.khaiGiang || toDdMmYyyy(form.ngay_khai_giang_iso);
    const bgDmy = s.beGiang || toDdMmYyyy(form.ngay_be_giang_iso);
    const gxnDmy = s.ngayCapGxn || toDdMmYyyy(form.ngay_cap_gxn_iso);
    const khoa = s.khoa || form.ten_khoa_hoc;
    const hang = s.hang || form.hang_dao_tao;

    return {
      ten_hoc_vien: s.name,
      ho_ten: s.name,
      cccd: s.cccd,
      ngay_sinh: s.dob,
      ten_khoa_hoc: khoa,
      khoa_hoc: khoa,
      hang_dao_tao: hang,
      hang_gplx: hang,
      hang: hang,
      so_bao_danh: s.sbd || String(s.stt),
      sbd: s.sbd || String(s.stt),
      ngay_khai_giang: kgDmy,
      ngay_be_giang: bgDmy,
      ngay_cap_gxn: gxnDmy,
      ngay_thi_sat_hach: ngayThiDmy,
      ngay_thi: ngayThiDmy,
      ky_sat_hach: ngayThiDmy,
      gio_tap_trung: form.gio_tap_trung,
      noi_dung_tn: (
        s.noiDungSh ||
        form.noi_dung_tn ||
        "Lý thuyết & Thực hành"
      ).slice(0, 30),
      thoi_gian_tap_trung: `${form.gio_tap_trung} ${ngayThiDmy}`.trim(),
      ten_san_thi: form.ten_san_thi,
      dia_diem_thi: form.dia_diem_thi,
      dia_diem_hoc: form.dia_diem_hoc,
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
        !s.sendStatus.startsWith("Bỏ qua") &&
        !s.sendStatus.startsWith("Thành công") &&
        !s.sendStatus.startsWith("Đã hẹn")
    );

    if (targets.length === 0) {
      alert("Không có thí sinh hợp lệ để gửi.");
      return;
    }

    const campaignCode = examType === "TN" ? "NHAC_THI_TN" : "NHAC_THI_SH";

    if (form.dispatch_mode !== "NOW") {
      if (
        !confirm(
          `Đặt lịch nhắc thi ${
            examType === "TN" ? "Tốt nghiệp" : "Sát hạch"
          } (Mẫu ${templateId}) cho ${targets.length} thí sinh lúc ${new Date(
            computedScheduleIso
          ).toLocaleString("vi-VN")}?`
        )
      ) {
        return;
      }

      setSending(true);
      const res = await enqueueZaloCampaignBatch({
        campaignType: campaignCode,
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
        const keys = new Set(targets.map((x) => x.rowKey));
        setStudents((prev) =>
          prev.map((x) =>
            keys.has(x.rowKey) ? { ...x, sendStatus: "Đã hẹn giờ nhắc thi" } : x
          )
        );
        alert(`Đã xếp lịch nhắc thi cho ${res.queuedCount} thí sinh.`);
      } else {
        alert("Lỗi xếp lịch: " + res.error);
      }
      return;
    }

    if (
      !confirm(
        `Gửi ngay ZNS Nhắc thi ${
          examType === "TN" ? "Tốt nghiệp" : "Sát hạch"
        } (Mẫu ${templateId}) cho ${targets.length} thí sinh?`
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

      const phone = normalizePhoneVN(s.sdt);
      const res = await sendZaloMessage({
        phone,
        template_id: templateId,
        template_data: buildStudentTemplateData(s),
        campaignType: campaignCode,
        studentName: s.name,
        cccd: s.cccd,
        courseName: s.khoa || form.ten_khoa_hoc,
        teacherName: s.gv,
        courseType: s.hang || form.hang_dao_tao,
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
    alert("Hoàn tất gửi ZNS nhắc lịch thi!");
  };

  return (
    <div className="space-y-4 w-full min-w-0">
      {/* KHỐI 1: NGUỒN DỮ LIỆU & THÔNG SỐ KỲ THI */}
      <div className="bg-white rounded-xl border border-slate-200/85 shadow-2xs overflow-hidden">
        <input
          ref={fileInputRef}
          type="file"
          accept=".xlsx,.xls,.csv"
          onChange={handleUploadFile}
          className="hidden"
        />
        <input
          ref={filterFileRef}
          type="file"
          accept=".xlsx,.xls,.csv"
          onChange={handleUploadFilterFile}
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

            <button
              type="button"
              onClick={() => filterFileRef.current?.click()}
              className="h-9 px-3 bg-amber-500 hover:bg-amber-600 text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 shadow-2xs cursor-pointer whitespace-nowrap shrink-0"
            >
              <Filter className="w-3.5 h-3.5 shrink-0" />
              File lọc
            </button>

            {schedules.length > 0 && (
              <select
                value={selectedScheduleId}
                onChange={(e) => handleScheduleSelect(e.target.value)}
                className="h-9 px-3 border border-slate-200 rounded-lg bg-white text-xs font-medium text-slate-700 max-w-[230px] min-w-[160px]"
              >
                <option value="">Chọn lịch thi hệ thống...</option>
                {schedules.map((sch) => (
                  <option key={sch.id} value={sch.id}>
                    [{sch.type}] {sch.title} ({sch.exam_date})
                  </option>
                ))}
              </select>
            )}

            {batches.length > 0 && (
              <select
                value={selectedBatchId}
                onChange={(e) => handleSelectBatch(e.target.value)}
                className="h-9 px-3 border border-slate-200 rounded-lg bg-white text-xs font-medium text-slate-700 max-w-[220px] min-w-[150px]"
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
                    `Loi_NhacThi_${examType}_${form.ten_khoa_hoc}`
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
                  : `Hẹn nhắc thi (${validCount})`}
            </button>
          </div>
        </div>

        <div className="p-4 space-y-3">
          {/* Hàng 1: Kỳ thi, Khóa, Hạng, Các mốc ngày */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-3">
            <div className="space-y-1 min-w-0">
              <label className="text-xs font-medium text-slate-600 block truncate">
                Loại kỳ thi &amp; Mẫu
              </label>
              <div className="flex gap-1.5">
                <select
                  value={examType}
                  onChange={(e) => setExamType(e.target.value as "SH" | "TN")}
                  className="flex-1 min-w-0 h-9 px-2 border border-slate-200 rounded-lg text-xs font-semibold bg-white"
                >
                  <option value="SH">Sát hạch</option>
                  <option value="TN">Tốt nghiệp</option>
                </select>
                <input
                  value={templateId}
                  onChange={(e) => setTemplateId(e.target.value)}
                  placeholder="ID Mẫu"
                  className="w-24 shrink-0 h-9 px-2 border border-slate-200 rounded-lg font-mono text-xs"
                />
              </div>
            </div>

            <div className="space-y-1 min-w-0">
              <label className="text-xs font-medium text-slate-600 block truncate">
                Khóa học &amp; Hạng
              </label>
              <div className="flex gap-1.5">
                <input
                  value={form.ten_khoa_hoc}
                  onChange={(e) =>
                    setForm({ ...form, ten_khoa_hoc: e.target.value })
                  }
                  className="flex-1 min-w-0 h-9 px-2.5 border border-slate-200 rounded-lg text-xs font-semibold"
                />
                <select
                  value={form.hang_dao_tao}
                  onChange={(e) =>
                    setForm({ ...form, hang_dao_tao: e.target.value })
                  }
                  className="w-24 shrink-0 h-9 px-1.5 border border-slate-200 rounded-lg text-xs font-semibold bg-white"
                >
                  {["A1", "A", "B-TD", "B-SS", "C1", "C", "D2", "D"].map((h) => (
                    <option key={h} value={h}>
                      {h}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="space-y-1 min-w-0">
              <label className="text-xs font-medium text-slate-600 block truncate">
                Khai giảng
              </label>
              <DateInput
                value={form.ngay_khai_giang_iso}
                onChange={(e) =>
                  setForm({ ...form, ngay_khai_giang_iso: e.target.value })
                }
                className="h-9 text-xs"
              />
            </div>

            <div className="space-y-1 min-w-0">
              <label className="text-xs font-medium text-slate-600 block truncate">
                Bế giảng
              </label>
              <DateInput
                value={form.ngay_be_giang_iso}
                onChange={(e) =>
                  setForm({ ...form, ngay_be_giang_iso: e.target.value })
                }
                className="h-9 text-xs"
              />
            </div>

            <div className="space-y-1 min-w-0">
              <label className="text-xs font-medium text-slate-600 block truncate">
                Ngày cấp GXN
              </label>
              <DateInput
                value={form.ngay_cap_gxn_iso}
                onChange={(e) =>
                  setForm({ ...form, ngay_cap_gxn_iso: e.target.value })
                }
                className="h-9 text-xs"
              />
            </div>

            <div className="space-y-1 min-w-0">
              <label className="text-xs font-medium text-rose-700 block truncate">
                Ngày thi &amp; Giờ tập trung
              </label>
              <div className="flex gap-1.5">
                <div className="flex-1 min-w-0">
                  <DateInput
                    value={form.ngay_thi_iso}
                    onChange={(e) =>
                      setForm({ ...form, ngay_thi_iso: e.target.value })
                    }
                    className="h-9 border-rose-200 bg-rose-50/30 text-xs font-semibold"
                  />
                </div>
                <input
                  type="time"
                  value={form.gio_tap_trung}
                  onChange={(e) =>
                    setForm({ ...form, gio_tap_trung: e.target.value })
                  }
                  className="w-20 shrink-0 h-9 px-1.5 border border-rose-200 bg-rose-50/30 rounded-lg text-xs"
                />
              </div>
            </div>
          </div>

          {/* Hàng 2: Sân thi / Nội dung TN, Địa điểm & Hẹn giờ gửi */}
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
            {examType === "TN" ? (
              <div className="space-y-1 min-w-0">
                <label className="text-xs font-medium text-slate-600 block truncate">
                  Nội dung thi Tốt nghiệp
                </label>
                <input
                  value={form.noi_dung_tn}
                  maxLength={30}
                  onChange={(e) =>
                    setForm({ ...form, noi_dung_tn: e.target.value })
                  }
                  placeholder="Lý thuyết & Thực hành"
                  className="w-full h-9 px-3 border border-slate-200 rounded-lg text-xs"
                />
              </div>
            ) : (
              <div className="space-y-1 min-w-0">
                <label className="text-xs font-medium text-slate-600 block truncate">
                  Tên sân thi
                </label>
                <input
                  value={form.ten_san_thi}
                  onChange={(e) =>
                    setForm({ ...form, ten_san_thi: e.target.value })
                  }
                  className="w-full h-9 px-3 border border-slate-200 rounded-lg text-xs"
                />
              </div>
            )}

            <div className="space-y-1 min-w-0">
              <label className="text-xs font-medium text-slate-600 block truncate">
                Địa chỉ sân thi
              </label>
              <input
                value={form.dia_diem_thi}
                onChange={(e) =>
                  setForm({ ...form, dia_diem_thi: e.target.value })
                }
                className="w-full h-9 px-3 border border-slate-200 rounded-lg text-xs"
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
                <option value="BEFORE_DAYS">Hẹn trước ngày thi 1–3 ngày</option>
                <option value="NOW">Gửi ngay lập tức</option>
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

      {/* KHỐI 2: BẢNG THÍ SINH */}
      <div className="bg-white rounded-xl border border-slate-200/85 shadow-2xs overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200/80 flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <span className="text-sm font-semibold text-slate-900 whitespace-nowrap">
              Danh sách thí sinh ({filteredStudents.length})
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
            Chưa có dữ liệu thí sinh
          </div>
        ) : (
          <div className="overflow-x-auto max-h-[560px] overflow-y-auto">
            <table className="w-full text-xs sm:text-sm text-left text-slate-600">
              <thead className="sticky top-0 z-10 bg-slate-50 text-[11px] font-semibold text-slate-500 uppercase tracking-wider border-b border-slate-200">
                <tr>
                  <th className="px-3.5 py-2.5 w-12 text-center">STT</th>
                  <th className="px-3.5 py-2.5">Thí sinh</th>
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
                            s.sendStatus === "Đã hẹn giờ nhắc thi") && (
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                          )}
                          {(s.sendStatus === "Thất bại" ||
                            s.sendStatus.startsWith("Lỗi") ||
                            s.sendStatus.startsWith("Bỏ qua")) && (
                            <XCircle className="w-3.5 h-3.5 text-rose-500 shrink-0" />
                          )}
                          {(s.sendStatus === "Chờ gửi" ||
                            s.sendStatus === "Đang gửi...") && (
                            <Clock className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                          )}
                          <span
                            className={
                              s.sendStatus === "Thành công" ||
                              s.sendStatus === "Đã hẹn giờ nhắc thi"
                                ? "text-emerald-600"
                                : s.sendStatus === "Thất bại" ||
                                    s.sendStatus.startsWith("Lỗi") ||
                                    s.sendStatus.startsWith("Bỏ qua")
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
