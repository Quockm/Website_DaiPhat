"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import {
  getStudentsForZalo,
  sendZaloMessage,
  saveZaloImportBatch,
  getZaloImportBatches,
  getZaloImportBatchRows,
  getOtoStageTrackingForCourse,
  getZaloQueue,
} from "@/actions/zalo";
import QueueClient from "../oto-queue/QueueClient";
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
} from "./zalo-file-utils";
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
  ArrowRight,
  ListChecks,
} from "lucide-react";

type ZaloCampaignClientProps = {
  campaignType: "MOTO" | "OTO";
  courses: any[];
  config: any;
  initialGd2Queue?: any[];
  embedded?: boolean;
  embeddedInitialTab?: "send" | "gd2_queue";
};

export default function ZaloCampaignClient({
  campaignType,
  courses,
  config,
  initialGd2Queue = [],
  embedded = false,
  embeddedInitialTab,
}: ZaloCampaignClientProps) {
  const isOto = campaignType === "OTO";
  const searchParams = useSearchParams();
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const filterFileRef = useRef<HTMLInputElement>(null);

  const [otoSubTab, setOtoSubTab] = useState<"send" | "gd2_queue">(() => {
    if (embedded && embeddedInitialTab) return embeddedInitialTab;
    return searchParams?.get("tab") === "gd2" ? "gd2_queue" : "send";
  });
  const [gd2QueueList, setGd2QueueList] = useState<any[]>(initialGd2Queue || []);
  const [pendingGd2Count, setPendingGd2Count] = useState<number>(() =>
    (initialGd2Queue || []).filter(
      (q: any) =>
        String(q.Status || "")
          .trim()
          .toLowerCase() !== "sent" &&
        String(q.Status || "")
          .trim()
          .toLowerCase() !== "failed"
    ).length
  );
  const [stageRowFilter, setStageRowFilter] = useState<
    "ALL" | "UNSENT" | "WAITING_GD2" | "DONE_GD2" | "ERROR"
  >("ALL");

  const [selectedCourse, setSelectedCourse] = useState("");
  const [batches, setBatches] = useState<any[]>([]);
  const [selectedBatchId, setSelectedBatchId] = useState("");
  const [students, setStudents] = useState<ZaloImportedStudent[]>([]);
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);

  const [searchQuery, setSearchQuery] = useState("");
  const [teacherFilter, setTeacherFilter] = useState("ALL");

  const defaultStartIso = todayIsoDate();
  const [otoMode, setOtoMode] = useState<
    "GD1_AND_QUEUE_GD2" | "ONLY_GD1" | "ONLY_GD2_NOW"
  >("GD1_AND_QUEUE_GD2");

  const [params, setParams] = useState({
    ten_khoa_hoc: "K07",
    hang: isOto ? "B-TD" : "A1",
    ngay_khai_giang_iso: defaultStartIso,
    ngay_bat_dau_hp2_iso: addDaysIso(defaultStartIso, 7),
    gio_gui_hp2: "08:00",
    ngay_be_giang_iso: addDaysIso(defaultStartIso, 19),
    ngay_cap_gxn_iso: addDaysIso(defaultStartIso, 25),
    dia_diem_hoc:
      "209 Nguyễn Thị Đành, Xã Tân Thới Hiệp, Thành Phố Hồ Chí Minh",
    dia_diem_thi: "1968/10 Lê Quang Đạo, Ấp 10, Hóc Môn, Hồ Chí Minh",
    ten_san_thi: "Trung tâm SHLX Hóc Môn",
    ngay_tap_trung_iso: addDaysIso(defaultStartIso, 25),
    gio_tap_trung: "06:30",
  });

  useEffect(() => {
    getZaloImportBatches(campaignType).then(setBatches);
  }, [campaignType]);

  useEffect(() => {
    if (!isOto) return;
    if (embedded) {
      if (embeddedInitialTab) setOtoSubTab(embeddedInitialTab);
      return;
    }
    const urlTab = searchParams?.get("tab");
    setOtoSubTab(urlTab === "gd2" ? "gd2_queue" : "send");
  }, [isOto, searchParams, embedded, embeddedInitialTab]);

  const switchOtoSubTab = async (nextTab: "send" | "gd2_queue") => {
    setOtoSubTab(nextTab);
    if (isOto) {
      if (!embedded) {
        router.replace(
          nextTab === "gd2_queue" ? "/zalo-oa/oto?tab=gd2" : "/zalo-oa/oto",
          { scroll: false }
        );
      }
      if (nextTab === "gd2_queue") {
        const fresh = await getZaloQueue("OTO_GD2");
        setGd2QueueList(fresh || []);
      }
    }
  };

  const applyOtoTrackingToStudents = async (
    rawList: ZaloImportedStudent[],
    courseLabel?: string
  ): Promise<ZaloImportedStudent[]> => {
    if (!isOto || rawList.length === 0) return rawList;
    const map = await getOtoStageTrackingForCourse(courseLabel);
    return rawList.map((s) => {
      const normP = normalizePhoneVN(s.sdt);
      const hit =
        (s.cccd ? map[`cccd:${s.cccd.trim()}`] : undefined) ||
        (normP ? map[`phone:${normP}`] : undefined);
      if (!hit) return s;

      if (hit.gd2Status === "Sent") {
        return {
          ...s,
          sendStatus: "Đã hoàn tất GĐ1 & GĐ2",
          errorDetail: hit.gd2SentAt
            ? `GĐ2 lúc ${new Date(hit.gd2SentAt).toLocaleString("vi-VN")}`
            : "",
        };
      }
      if (hit.gd2Status === "Pending") {
        return {
          ...s,
          sendStatus: "Đã gửi GĐ1 • Chờ GĐ2",
          errorDetail: hit.gd2ScheduledAt
            ? `Hẹn GĐ2: ${new Date(hit.gd2ScheduledAt).toLocaleString("vi-VN")}`
            : "Đang trong Hàng chờ GĐ2",
        };
      }
      if (hit.gd2Status === "Failed") {
        return {
          ...s,
          sendStatus: "Lỗi gửi GĐ2",
          errorDetail: hit.gd2Error || "Kiểm tra tại tab Hàng chờ GĐ2",
        };
      }
      if (hit.gd1Sent) {
        return {
          ...s,
          sendStatus: "Đã gửi GĐ1",
          errorDetail: hit.gd1SentAt
            ? `GĐ1 lúc ${new Date(hit.gd1SentAt).toLocaleString("vi-VN")}`
            : "",
        };
      }
      if (hit.gd1FailedError) {
        return {
          ...s,
          sendStatus: "Thất bại",
          errorDetail: hit.gd1FailedError,
        };
      }
      return s;
    });
  };

  const handleStartDateChange = (newStartIso: string) => {
    setParams((prev) => ({
      ...prev,
      ngay_khai_giang_iso: newStartIso,
      ngay_bat_dau_hp2_iso: newStartIso
        ? addDaysIso(newStartIso, 7)
        : prev.ngay_bat_dau_hp2_iso,
      ngay_be_giang_iso: newStartIso
        ? addDaysIso(newStartIso, 19)
        : prev.ngay_be_giang_iso,
    }));
  };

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

      const firstWithMeta = parsed.find((x) => x.khoa || x.hang || x.khaiGiang);
      const enriched = await applyOtoTrackingToStudents(
        parsed,
        firstWithMeta?.khoa
      );
      setStudents(enriched);
      setSelectedCourse("");
      setTeacherFilter("ALL");
      setStageRowFilter("ALL");
      if (firstWithMeta) {
        setParams((prev) => ({
          ...prev,
          ten_khoa_hoc: firstWithMeta.khoa || prev.ten_khoa_hoc,
          hang: firstWithMeta.hang || prev.hang,
          ngay_khai_giang_iso: firstWithMeta.khaiGiang
            ? toIsoDateInput(firstWithMeta.khaiGiang) || prev.ngay_khai_giang_iso
            : prev.ngay_khai_giang_iso,
          ngay_be_giang_iso: firstWithMeta.beGiang
            ? toIsoDateInput(firstWithMeta.beGiang) || prev.ngay_be_giang_iso
            : prev.ngay_be_giang_iso,
        }));
      }

      const label = `${new Date().toLocaleString("vi-VN")} — ${file.name} (${
        parsed.length
      } HV)`;
      const saved = await saveZaloImportBatch(campaignType, label, parsed);
      if (saved.success && saved.batch) {
        const freshBatches = await getZaloImportBatches(campaignType);
        setBatches(freshBatches);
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
      alert("Vui lòng tải danh sách học viên trước khi tải file lọc.");
      return;
    }

    try {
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
              errorDetail: "Không có trong DS lọc",
            };
          }
          if (hit.noiDungSh && hit.noiDungSh.toLowerCase().includes("lỗi")) {
            return {
              ...s,
              noiDungSh: hit.noiDungSh,
              sendStatus: "Lỗi: Nội dung SH",
              errorDetail: hit.noiDungSh,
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
    } catch (err: any) {
      alert("Lỗi đọc file lọc: " + err.message);
    }
  };

  const handleSelectBatch = async (batchId: string) => {
    setSelectedBatchId(batchId);
    if (!batchId) return;
    setLoading(true);
    const res = await getZaloImportBatchRows(Number(batchId));
    setLoading(false);
    if (res.success) {
      const sampleCourse = res.rows?.find((x: any) => x.khoa)?.khoa;
      const enriched = await applyOtoTrackingToStudents(res.rows, sampleCourse);
      setStudents(enriched);
      setSelectedCourse("");
      setTeacherFilter("ALL");
      setStageRowFilter("ALL");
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
            rowKey: `${cid}-${idx}-${s.cccd || s.name}`,
            stt: idx + 1,
            name: s.name,
            dob: toDdMmYyyy(s.dob),
            cccd: s.cccd || "",
            sdt: normPhone,
            gv: s.gv || "",
            maHoSo: s.maHoSo || "",
            khoa: data.course.name,
            hang: data.course.hang,
            khaiGiang: toDdMmYyyy(data.course.khaiGiang),
            beGiang: toDdMmYyyy(data.course.beGiang),
            ngayCapGxn: toDdMmYyyy(
              data.course.satHach || data.course.totNghiep
            ),
            sendStatus: normPhone ? "Chờ gửi" : "Lỗi: Thiếu SĐT",
            errorDetail: normPhone ? "" : "Thiếu SĐT",
          };
        }
      );
      const enriched = await applyOtoTrackingToStudents(
        mapped,
        data.course.name || cid
      );
      setStudents(enriched);
      setTeacherFilter("ALL");
      setStageRowFilter("ALL");

      const kgIso = toIsoDateInput(data.course.khaiGiang) || defaultStartIso;
      const bgIso =
        toIsoDateInput(data.course.beGiang) || addDaysIso(kgIso, 19);
      const hp2Iso = toIsoDateInput(data.course.ltKt) || addDaysIso(kgIso, 7);
      const shIso =
        toIsoDateInput(data.course.satHach) || addDaysIso(kgIso, 25);

      setParams((prev) => ({
        ...prev,
        ten_khoa_hoc: data.course.name || cid,
        hang: data.course.hang || prev.hang,
        ngay_khai_giang_iso: kgIso,
        ngay_bat_dau_hp2_iso: hp2Iso,
        ngay_be_giang_iso: bgIso,
        ngay_cap_gxn_iso: shIso,
        ngay_tap_trung_iso: shIso,
      }));
    }
  };

  const handleInlinePhoneEdit = (rowKey: string, rawPhone: string) => {
    setStudents((prev) =>
      prev.map((s) => {
        if (s.rowKey !== rowKey) return s;
        const norm = normalizePhoneVN(rawPhone);
        const canSend = Boolean(norm);
        return {
          ...s,
          sdt: rawPhone,
          sendStatus: canSend ? "Chờ gửi" : "Lỗi: Thiếu SĐT",
          errorDetail: canSend ? "" : "Thiếu SĐT",
        };
      })
    );
  };

  const teacherOptions = useMemo(() => {
    const set = new Set<string>();
    students.forEach((s) => {
      if (s.gv && s.gv.trim()) set.add(s.gv.trim());
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, "vi"));
  }, [students]);

  const stageCounts = useMemo(() => {
    let unsent = 0;
    let waitingGd2 = 0;
    let doneGd2 = 0;
    let err = 0;
    students.forEach((s) => {
      const hasPhone = Boolean(normalizePhoneVN(s.sdt));
      if (
        !hasPhone ||
        s.sendStatus.startsWith("Lỗi") ||
        s.sendStatus === "Thất bại"
      ) {
        err += 1;
      } else if (s.sendStatus.includes("Chờ GĐ2")) {
        waitingGd2 += 1;
      } else if (
        s.sendStatus.startsWith("Đã hoàn tất") ||
        s.sendStatus.startsWith("Đã gửi GĐ1") ||
        s.sendStatus.startsWith("Thành công")
      ) {
        doneGd2 += 1;
      } else {
        unsent += 1;
      }
    });
    return { unsent, waitingGd2, doneGd2, err };
  }, [students]);

  const filteredStudents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return students.filter((s) => {
      if (teacherFilter !== "ALL" && (s.gv || "").trim() !== teacherFilter)
        return false;

      if (isOto && stageRowFilter !== "ALL") {
        const hasPhone = Boolean(normalizePhoneVN(s.sdt));
        const isErr =
          !hasPhone ||
          s.sendStatus.startsWith("Lỗi") ||
          s.sendStatus === "Thất bại";
        const isWaitingGd2 = s.sendStatus.includes("Chờ GĐ2");
        const isDone =
          s.sendStatus.startsWith("Đã hoàn tất") ||
          (s.sendStatus.startsWith("Đã gửi GĐ1") && !isWaitingGd2) ||
          (s.sendStatus.startsWith("Thành công") && !isWaitingGd2);

        if (stageRowFilter === "ERROR" && !isErr) return false;
        if (stageRowFilter === "WAITING_GD2" && !isWaitingGd2) return false;
        if (stageRowFilter === "DONE_GD2" && !isDone) return false;
        if (stageRowFilter === "UNSENT" && (isErr || isWaitingGd2 || isDone))
          return false;
      }

      if (q) {
        return (
          s.name.toLowerCase().includes(q) ||
          (s.cccd || "").toLowerCase().includes(q) ||
          (s.sdt || "").toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [students, teacherFilter, searchQuery, isOto, stageRowFilter]);

  const isEligibleTarget = (s: ZaloImportedStudent) => {
    if (!normalizePhoneVN(s.sdt)) return false;
    if (
      s.sendStatus.startsWith("Lỗi") ||
      s.sendStatus.startsWith("Bỏ qua") ||
      s.sendStatus.startsWith("Thành công")
    ) {
      return false;
    }
    if (isOto) {
      if (otoMode === "ONLY_GD2_NOW") {
        // Bắn GĐ2 ngay: cho phép gửi những HV chưa hoàn tất GĐ2
        return !s.sendStatus.startsWith("Đã hoàn tất");
      }
      // Chế độ gửi GĐ1: tự động bỏ qua HV đã gửi GĐ1 / đang chờ GĐ2 để không gửi trùng
      if (
        s.sendStatus.startsWith("Đã gửi") ||
        s.sendStatus.startsWith("Đã hoàn tất")
      ) {
        return false;
      }
    }
    return true;
  };

  const validCount = filteredStudents.filter(isEligibleTarget).length;
  const missingOrErrCount = filteredStudents.filter(
    (s) =>
      !normalizePhoneVN(s.sdt) ||
      s.sendStatus.startsWith("Lỗi") ||
      s.sendStatus === "Thất bại"
  ).length;

  const startSending = async () => {
    if (!config || (!config.AccessToken && !config.RefreshToken)) {
      alert("Chưa cấu hình Token Zalo OA tại mục Cấu hình API.");
      return;
    }

    const tplGd1 = (config.TemplateID_Oto || "592002").trim();
    const tplGd2 = (config.TemplateID_Oto_Stage2 || "591528").trim();
    const tplMoto = (config.TemplateID_Moto || "591410").trim();

    const activeTemplateId = !isOto
      ? tplMoto
      : otoMode === "ONLY_GD2_NOW"
        ? tplGd2
        : tplGd1;

    if (!activeTemplateId) {
      alert("Chưa cấu hình Template ID cho chiến dịch này.");
      return;
    }

    const targets = filteredStudents.filter(isEligibleTarget);

    if (targets.length === 0) {
      alert("Không có học viên hợp lệ đang chờ gửi.");
      return;
    }

    const ngayKhaiGiangDmy = toDdMmYyyy(params.ngay_khai_giang_iso);
    const ngayHp2Dmy = toDdMmYyyy(params.ngay_bat_dau_hp2_iso);
    const ngayBeGiangDmy = toDdMmYyyy(params.ngay_be_giang_iso);
    const ngayCapGxnDmy = toDdMmYyyy(params.ngay_cap_gxn_iso);
    const ngayTapTrungDmy = toDdMmYyyy(params.ngay_tap_trung_iso);

    const confirmSummary = isOto
      ? `Xác nhận gửi ZNS Ô tô cho ${targets.length} học viên?\n\n` +
        `• Khóa: ${params.ten_khoa_hoc} (${params.hang})\n` +
        `• Khai giảng: ${ngayKhaiGiangDmy} — Bế giảng: ${ngayBeGiangDmy}\n` +
        (otoMode === "GD1_AND_QUEUE_GD2"
          ? `• GĐ1 ngay (${tplGd1}) + Hẹn GĐ2 (${tplGd2}) lúc ${params.gio_gui_hp2} ngày ${ngayHp2Dmy}`
          : otoMode === "ONLY_GD2_NOW"
            ? `• Bắn GĐ2 ngay (${tplGd2}, bắt đầu ${ngayHp2Dmy})`
            : `• Chỉ gửi GĐ1 ngay (${tplGd1})`)
      : `Xác nhận gửi ZNS Mô tô (Mẫu ${tplMoto}) cho ${targets.length} học viên?`;

    if (!confirm(confirmSummary)) return;

    setSending(true);
    for (const std of targets) {
      setStudents((prev) =>
        prev.map((x) =>
          x.rowKey === std.rowKey ? { ...x, sendStatus: "Đang gửi..." } : x
        )
      );

      const effectivePhone = normalizePhoneVN(std.sdt);
      const effectiveCourse = std.khoa || params.ten_khoa_hoc;
      const effectiveHang = std.hang || params.hang;
      const effectiveKg = std.khaiGiang || ngayKhaiGiangDmy;
      const effectiveBg = std.beGiang || ngayBeGiangDmy;
      const effectiveGxn = std.ngayCapGxn || ngayCapGxnDmy;

      const immediateStart =
        isOto && otoMode === "ONLY_GD2_NOW"
          ? ngayHp2Dmy || effectiveKg
          : effectiveKg;

      const templateData: Record<string, any> = {
        ten_hoc_vien: std.name,
        cccd: std.cccd,
        ngay_sinh: std.dob,
        hang: effectiveHang,
        hang_dao_tao: effectiveHang,
        hang_gplx: effectiveHang,
        ten_khoa_hoc: effectiveCourse,
        ngay_bat_dau: immediateStart,
        ngay_ket_thuc: effectiveBg,
        ngay_khai_giang: effectiveKg,
        ngay_be_giang: effectiveBg,
        ngay_cap_gxn: effectiveGxn,
        ngay_thi_sat_hach: ngayTapTrungDmy,
        dia_diem_hoc: params.dia_diem_hoc,
        dia_diem_thi: params.dia_diem_thi,
        ten_san_thi: params.ten_san_thi,
        thoi_gian_tap_trung: `${params.gio_tap_trung} ${ngayTapTrungDmy}`.trim(),
      };

      const shouldQueueStage2 =
        isOto &&
        otoMode === "GD1_AND_QUEUE_GD2" &&
        Boolean(params.ngay_bat_dau_hp2_iso);

      const stage2ScheduleIso = shouldQueueStage2
        ? `${params.ngay_bat_dau_hp2_iso}T${params.gio_gui_hp2 || "08:00"}:00`
        : undefined;

      const stage2TemplateData = shouldQueueStage2
        ? {
            ten_hoc_vien: std.name,
            cccd: std.cccd,
            hang: effectiveHang,
            ten_khoa_hoc: effectiveCourse,
            ngay_bat_dau: ngayHp2Dmy || effectiveKg,
            ngay_ket_thuc: effectiveBg,
          }
        : undefined;

      const res = await sendZaloMessage({
        phone: effectivePhone,
        template_id: activeTemplateId,
        template_data: templateData,
        campaignType: isOto
          ? otoMode === "ONLY_GD2_NOW"
            ? "OTO_GD2"
            : "OTO"
          : "MOTO",
        studentName: std.name,
        cccd: std.cccd,
        courseName: effectiveCourse,
        teacherName: std.gv,
        scheduleStage2Date: stage2ScheduleIso,
        stage2TemplateId: tplGd2,
        stage2TemplateData,
        courseType: effectiveHang,
      });

      setStudents((prev) =>
        prev.map((x) =>
          x.rowKey === std.rowKey
            ? {
                ...x,
                sdt: effectivePhone,
                sendStatus: res.success
                  ? shouldQueueStage2
                    ? "Đã gửi GĐ1 • Chờ GĐ2"
                    : "Thành công"
                  : "Thất bại",
                errorDetail: res.success
                  ? shouldQueueStage2
                    ? `Hẹn GĐ2: ${params.gio_gui_hp2 || "08:00"} ${ngayHp2Dmy}`
                    : ""
                  : res.error || res.message || "",
              }
            : x
        )
      );
    }

    setSending(false);
    if (isOto) {
      const freshQ = await getZaloQueue("OTO_GD2");
      setGd2QueueList(freshQ || []);
    }
    alert("Hoàn tất gửi ZNS!");
  };

  return (
    <div className="space-y-4 w-full min-w-0">
      {/* Thanh chuyển Tab cho Học Online Ô tô: Gửi GĐ1 <-> Hàng chờ GĐ2 */}
      {isOto && (
        <div className="bg-white rounded-xl border border-slate-200/85 shadow-2xs p-2 flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex flex-wrap items-center gap-1.5 bg-slate-100 p-1 rounded-xl">
            <button
              type="button"
              onClick={() => switchOtoSubTab("send")}
              className={`h-9 px-4 rounded-lg text-xs sm:text-sm font-bold inline-flex items-center gap-2 transition-all cursor-pointer ${
                otoSubTab === "send"
                  ? "bg-white text-indigo-700 shadow-2xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <Send className="w-4 h-4 shrink-0" />
              Gửi tin GĐ1 &amp; Xếp lịch GĐ2
            </button>

            <button
              type="button"
              onClick={() => switchOtoSubTab("gd2_queue")}
              className={`h-9 px-4 rounded-lg text-xs sm:text-sm font-bold inline-flex items-center gap-2 transition-all cursor-pointer ${
                otoSubTab === "gd2_queue"
                  ? "bg-indigo-600 text-white shadow-2xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <ListChecks className="w-4 h-4 shrink-0" />
              <span>Hàng chờ GĐ2 (Đã gửi GĐ1 → Chờ GĐ2)</span>
              <span
                className={`px-2 py-0.5 rounded-full text-xs font-extrabold tabular-nums ${
                  otoSubTab === "gd2_queue"
                    ? "bg-amber-400 text-slate-950"
                    : pendingGd2Count > 0
                    ? "bg-amber-100 text-amber-800"
                    : "bg-slate-200 text-slate-600"
                }`}
              >
                {pendingGd2Count}
              </span>
            </button>
          </div>

          {otoSubTab === "send" && pendingGd2Count > 0 && (
            <button
              type="button"
              onClick={() => switchOtoSubTab("gd2_queue")}
              className="text-xs font-semibold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200/80 px-3 py-1.5 rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
            >
              Đang có <b>{pendingGd2Count}</b> học viên đã gửi GĐ1 chờ gửi GĐ2
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      )}

      {isOto && otoSubTab === "gd2_queue" ? (
        <QueueClient
          initialQueue={gd2QueueList}
          stage2Only={true}
          onPendingGd2CountChange={(cnt) => setPendingGd2Count(cnt)}
        />
      ) : (
        <>
      {/* KHỐI 1: THANH NẠP DỮ LIỆU & THÔNG SỐ CHIẾN DỊCH */}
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

        {/* Thanh công cụ nguồn dữ liệu + Nút thao tác chính */}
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

            {!isOto && (
              <button
                type="button"
                onClick={() => filterFileRef.current?.click()}
                className="h-9 px-3 bg-amber-500 hover:bg-amber-600 text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 shadow-2xs cursor-pointer whitespace-nowrap shrink-0"
              >
                <Filter className="w-3.5 h-3.5 shrink-0" />
                File lọc
              </button>
            )}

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
                    `Loi_ZNS_${campaignType}_${params.ten_khoa_hoc}`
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
              onClick={startSending}
              disabled={sending || validCount === 0}
              className="h-9 px-4 bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-300 text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 shadow-2xs cursor-pointer disabled:cursor-not-allowed whitespace-nowrap shrink-0"
            >
              <Send className={`w-3.5 h-3.5 shrink-0 ${sending ? "animate-pulse" : ""}`} />
              {sending ? "Đang gửi..." : `Phát hành (${validCount})`}
            </button>
          </div>
        </div>

        {/* Lưới thông số khóa học */}
        {isOto ? (
          <div className="p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-3">
            <div className="space-y-1 min-w-0">
              <label className="text-xs font-medium text-slate-600 block truncate">
                Tên khóa học
              </label>
              <input
                value={params.ten_khoa_hoc}
                onChange={(e) =>
                  setParams({ ...params, ten_khoa_hoc: e.target.value })
                }
                className="w-full h-9 px-3 border border-slate-200 rounded-lg text-sm font-semibold"
              />
            </div>

            <div className="space-y-1 min-w-0">
              <label className="text-xs font-medium text-slate-600 block truncate">
                Hạng
              </label>
              <select
                value={params.hang}
                onChange={(e) => setParams({ ...params, hang: e.target.value })}
                className="w-full h-9 px-2.5 border border-slate-200 rounded-lg text-sm font-semibold bg-white"
              >
                {["B-TD", "B-SS", "C1", "C", "D2", "D"].map((h) => (
                  <option key={h} value={h}>
                    Hạng {h}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1 min-w-0">
              <label className="text-xs font-medium text-slate-600 block truncate">
                Ngày khai giảng
              </label>
              <DateInput
                value={params.ngay_khai_giang_iso}
                onChange={(e) => handleStartDateChange(e.target.value)}
                className="h-9 text-xs sm:text-sm"
              />
            </div>

            <div className="space-y-1 min-w-0">
              <label className="text-xs font-medium text-indigo-700 block truncate">
                Bắt đầu Học phần 2
              </label>
              <div className="flex gap-1.5">
                <div className="flex-1 min-w-0">
                  <DateInput
                    value={params.ngay_bat_dau_hp2_iso}
                    onChange={(e) =>
                      setParams({ ...params, ngay_bat_dau_hp2_iso: e.target.value })
                    }
                    className="h-9 border-indigo-200 bg-indigo-50/30 text-xs"
                  />
                </div>
                <input
                  type="time"
                  value={params.gio_gui_hp2}
                  onChange={(e) =>
                    setParams({ ...params, gio_gui_hp2: e.target.value })
                  }
                  className="w-20 shrink-0 h-9 px-1.5 border border-indigo-200 bg-indigo-50/30 rounded-lg text-xs"
                />
              </div>
            </div>

            <div className="space-y-1 min-w-0">
              <label className="text-xs font-medium text-slate-600 block truncate">
                Ngày bế giảng
              </label>
              <DateInput
                value={params.ngay_be_giang_iso}
                onChange={(e) =>
                  setParams({ ...params, ngay_be_giang_iso: e.target.value })
                }
                className="h-9 text-xs sm:text-sm"
              />
            </div>

            <div className="space-y-1 min-w-0">
              <label className="text-xs font-medium text-slate-600 block truncate">
                Chế độ gửi
              </label>
              <select
                value={otoMode}
                onChange={(e) => setOtoMode(e.target.value as any)}
                className="w-full h-9 px-2.5 border border-slate-200 rounded-lg text-xs font-semibold bg-white"
              >
                <option value="GD1_AND_QUEUE_GD2">GĐ1 ngay + Hẹn GĐ2</option>
                <option value="ONLY_GD1">Chỉ gửi GĐ1 ngay</option>
                <option value="ONLY_GD2_NOW">Bắn GĐ2 ngay</option>
              </select>
            </div>
          </div>
        ) : (
          <div className="p-4 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-3">
              <div className="space-y-1 min-w-0">
                <label className="text-xs font-medium text-slate-600 block truncate">
                  Tên khóa học
                </label>
                <input
                  value={params.ten_khoa_hoc}
                  onChange={(e) =>
                    setParams({ ...params, ten_khoa_hoc: e.target.value })
                  }
                  className="w-full h-9 px-3 border border-slate-200 rounded-lg text-sm font-semibold"
                />
              </div>

              <div className="space-y-1 min-w-0">
                <label className="text-xs font-medium text-slate-600 block truncate">
                  Hạng
                </label>
                <select
                  value={params.hang}
                  onChange={(e) => setParams({ ...params, hang: e.target.value })}
                  className="w-full h-9 px-2.5 border border-slate-200 rounded-lg text-sm font-semibold bg-white"
                >
                  {["A1", "A"].map((h) => (
                    <option key={h} value={h}>
                      Hạng {h}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1 min-w-0">
                <label className="text-xs font-medium text-slate-600 block truncate">
                  Khai giảng
                </label>
                <DateInput
                  value={params.ngay_khai_giang_iso}
                  onChange={(e) => handleStartDateChange(e.target.value)}
                  className="h-9 text-xs sm:text-sm"
                />
              </div>

              <div className="space-y-1 min-w-0">
                <label className="text-xs font-medium text-slate-600 block truncate">
                  Bế giảng
                </label>
                <DateInput
                  value={params.ngay_be_giang_iso}
                  onChange={(e) =>
                    setParams({ ...params, ngay_be_giang_iso: e.target.value })
                  }
                  className="h-9 text-xs sm:text-sm"
                />
              </div>

              <div className="space-y-1 min-w-0">
                <label className="text-xs font-medium text-slate-600 block truncate">
                  Ngày cấp GXN
                </label>
                <DateInput
                  value={params.ngay_cap_gxn_iso}
                  onChange={(e) =>
                    setParams({ ...params, ngay_cap_gxn_iso: e.target.value })
                  }
                  className="h-9 text-xs sm:text-sm"
                />
              </div>

              <div className="space-y-1 min-w-0">
                <label className="text-xs font-medium text-slate-600 block truncate">
                  Tập trung &amp; Ngày thi
                </label>
                <div className="flex gap-1.5">
                  <input
                    type="time"
                    value={params.gio_tap_trung}
                    onChange={(e) =>
                      setParams({ ...params, gio_tap_trung: e.target.value })
                    }
                    className="w-20 shrink-0 h-9 px-1.5 border border-slate-200 rounded-lg text-xs"
                  />
                  <div className="flex-1 min-w-0">
                    <DateInput
                      value={params.ngay_tap_trung_iso}
                      onChange={(e) =>
                        setParams({ ...params, ngay_tap_trung_iso: e.target.value })
                      }
                      className="h-9 text-xs"
                    />
                  </div>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div className="space-y-1 min-w-0">
                <label className="text-xs font-medium text-slate-600 block truncate">
                  Tên sân thi
                </label>
                <input
                  value={params.ten_san_thi}
                  onChange={(e) =>
                    setParams({ ...params, ten_san_thi: e.target.value })
                  }
                  className="w-full h-9 px-3 border border-slate-200 rounded-lg text-xs"
                />
              </div>
              <div className="space-y-1 min-w-0">
                <label className="text-xs font-medium text-slate-600 block truncate">
                  Địa chỉ sân thi
                </label>
                <input
                  value={params.dia_diem_thi}
                  onChange={(e) =>
                    setParams({ ...params, dia_diem_thi: e.target.value })
                  }
                  className="w-full h-9 px-3 border border-slate-200 rounded-lg text-xs"
                />
              </div>
              <div className="space-y-1 min-w-0">
                <label className="text-xs font-medium text-slate-600 block truncate">
                  Địa điểm học
                </label>
                <input
                  value={params.dia_diem_hoc}
                  onChange={(e) =>
                    setParams({ ...params, dia_diem_hoc: e.target.value })
                  }
                  className="w-full h-9 px-3 border border-slate-200 rounded-lg text-xs"
                />
              </div>
            </div>
          </div>
        )}
      </div>

      {/* KHỐI 2: BẢNG DANH SÁCH HỌC VIÊN FULL-WIDTH */}
      <div className="bg-white rounded-xl border border-slate-200/85 shadow-2xs overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200/80 flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <span className="text-sm font-semibold text-slate-900 whitespace-nowrap">
              Danh sách học viên ({filteredStudents.length})
            </span>
            <span className="text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200/80 px-2 py-0.5 rounded-md tabular-nums whitespace-nowrap">
              Cần gửi: {validCount}
            </span>
            {isOto && stageCounts.waitingGd2 > 0 && (
              <button
                type="button"
                onClick={() =>
                  setStageRowFilter((prev) =>
                    prev === "WAITING_GD2" ? "ALL" : "WAITING_GD2"
                  )
                }
                className={`text-xs font-semibold px-2 py-0.5 rounded-md border tabular-nums whitespace-nowrap cursor-pointer ${
                  stageRowFilter === "WAITING_GD2"
                    ? "bg-indigo-600 text-white border-indigo-600"
                    : "bg-indigo-50 text-indigo-700 border-indigo-200/80 hover:bg-indigo-100"
                }`}
              >
                Đã gửi GĐ1 • Chờ GĐ2: {stageCounts.waitingGd2}
              </button>
            )}
            {isOto && stageCounts.doneGd2 > 0 && (
              <button
                type="button"
                onClick={() =>
                  setStageRowFilter((prev) =>
                    prev === "DONE_GD2" ? "ALL" : "DONE_GD2"
                  )
                }
                className={`text-xs font-semibold px-2 py-0.5 rounded-md border tabular-nums whitespace-nowrap cursor-pointer ${
                  stageRowFilter === "DONE_GD2"
                    ? "bg-emerald-600 text-white border-emerald-600"
                    : "bg-emerald-50 text-emerald-700 border-emerald-200/80 hover:bg-emerald-100"
                }`}
              >
                Đã gửi xong: {stageCounts.doneGd2}
              </button>
            )}
            {missingOrErrCount > 0 && (
              <button
                type="button"
                onClick={() =>
                  setStageRowFilter((prev) =>
                    prev === "ERROR" ? "ALL" : "ERROR"
                  )
                }
                className={`text-xs font-semibold px-2 py-0.5 rounded-md border tabular-nums whitespace-nowrap cursor-pointer ${
                  stageRowFilter === "ERROR"
                    ? "bg-rose-600 text-white border-rose-600"
                    : "bg-rose-50 text-rose-700 border-rose-200/80 hover:bg-rose-100"
                }`}
              >
                Lỗi / Thiếu SĐT: {missingOrErrCount}
              </button>
            )}
            {isOto && stageRowFilter !== "ALL" && (
              <button
                type="button"
                onClick={() => setStageRowFilter("ALL")}
                className="text-xs font-semibold text-slate-600 underline cursor-pointer"
              >
                Hiện tất cả
              </button>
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
                  const hasValidPhone = Boolean(normalizePhoneVN(s.sdt));
                  return (
                    <tr
                      key={s.rowKey}
                      className={`hover:bg-slate-50/80 transition-colors ${
                        !hasValidPhone ? "bg-rose-50/25" : "bg-white"
                      }`}
                    >
                      <td className="px-3.5 py-2 text-center font-medium text-slate-400 tabular-nums">
                        {s.stt}
                      </td>
                      <td className="px-3.5 py-2 font-semibold text-slate-900">
                        {s.name}
                      </td>
                      <td className="px-3.5 py-2 whitespace-nowrap tabular-nums text-slate-600">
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
                            hasValidPhone
                              ? "border-slate-200 bg-slate-50/60 text-slate-800 focus:bg-white"
                              : "border-rose-300 bg-rose-50 text-rose-800 placeholder:text-rose-400"
                          }`}
                        />
                      </td>
                      <td className="px-3.5 py-2 whitespace-nowrap">
                        <div className="flex items-center gap-1.5 font-semibold text-xs">
                          {(s.sendStatus.startsWith("Thành công") ||
                            s.sendStatus.startsWith("Đã gửi") ||
                            s.sendStatus.startsWith("Đã hoàn tất")) && (
                            <CheckCircle2
                              className={`w-3.5 h-3.5 shrink-0 ${
                                s.sendStatus.includes("Chờ GĐ2")
                                  ? "text-indigo-600"
                                  : "text-emerald-500"
                              }`}
                            />
                          )}
                          {(s.sendStatus === "Thất bại" ||
                            s.sendStatus.startsWith("Lỗi") ||
                            s.sendStatus.startsWith("Bỏ qua")) && (
                            <XCircle className="w-3.5 h-3.5 text-rose-500 shrink-0" />
                          )}
                          {(s.sendStatus === "Chờ gửi" ||
                            s.sendStatus === "Đang gửi...") && (
                            <Clock
                              className={`w-3.5 h-3.5 text-amber-500 shrink-0 ${
                                s.sendStatus === "Đang gửi..."
                                  ? "animate-spin"
                                  : ""
                              }`}
                            />
                          )}
                          <span
                            className={
                              s.sendStatus.includes("Chờ GĐ2")
                                ? "text-indigo-700"
                                : s.sendStatus.startsWith("Thành công") ||
                                  s.sendStatus.startsWith("Đã gửi") ||
                                  s.sendStatus.startsWith("Đã hoàn tất")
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
                        {s.errorDetail && (
                          <div
                            className={`text-[11px] mt-0.5 max-w-[230px] truncate ${
                              s.sendStatus === "Thất bại" ||
                              s.sendStatus.startsWith("Lỗi")
                                ? "text-rose-500"
                                : "text-slate-500"
                            }`}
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
      </>
      )}
    </div>
  );
}
