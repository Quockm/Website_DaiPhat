"use client";

import { useMemo, useRef, useState } from "react";
import {
  getCourseZaloJourneyData,
  saveCourseZaloJourneyConfig,
  enqueueZaloJourneyStageBatch,
  rescheduleZaloJourneyStage,
  setZaloJourneyStageSkipStatus,
  sendZaloMessage,
} from "@/actions/zalo";
import {
  type CourseScheduleMeta,
  type JourneyCellState,
  type JourneySendMode,
  type JourneyStageConfig,
  type JourneyStageNumber,
  type JourneyStudentRow,
  addDaysToIso,
  buildDefaultJourneyStages,
  buildTemplateDataForJourneyStage,
  computeStageScheduledIso,
  createEmptyStagesRecord,
  formatScheduledDisplay,
  isoToDmyDash,
  parseAnyToIso,
} from "@/lib/zalo-journey-types";
import {
  exportFailedByTeacherExcel,
  normalizePhoneVN,
  parseZaloApprovalFilterFile,
  parseZaloSpreadsheetFile,
  type ZaloImportedStudent,
} from "../components/zalo-file-utils";
import { DateInput } from "@/components/ui/date-input";
import {
  AlertTriangle,
  Ban,
  CalendarClock,
  CheckCircle2,
  ChevronRight,
  Clock,
  Download,
  Filter,
  Play,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Send,
  SlidersHorizontal,
  Sparkles,
  Upload,
  X,
  XCircle,
} from "lucide-react";

function formatVnIsoTimestamp(iso?: string): string {
  if (!iso) return "";
  const dt = new Date(iso);
  if (isNaN(dt.getTime())) return iso;
  const vn = new Date(dt.getTime() + 7 * 60 * 60 * 1000);
  const y = vn.getUTCFullYear();
  const m = String(vn.getUTCMonth() + 1).padStart(2, "0");
  const d = String(vn.getUTCDate()).padStart(2, "0");
  const hh = String(vn.getUTCHours()).padStart(2, "0");
  const mm = String(vn.getUTCMinutes()).padStart(2, "0");
  return `${d}-${m}-${y} ${hh}:${mm}`;
}

export default function ZaloJourneyClient({
  config,
  courses: initialCourses,
  defaultTodayIso,
}: {
  config: any;
  courses: CourseScheduleMeta[];
  defaultTodayIso: string;
}) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const filterFileRef = useRef<HTMLInputElement>(null);

  const [courses, setCourses] = useState<CourseScheduleMeta[]>(
    initialCourses || []
  );
  const [selectedCourseId, setSelectedCourseId] = useState<string>("");
  const [selectedCourseMeta, setSelectedCourseMeta] =
    useState<CourseScheduleMeta | null>(null);
  const [adHocCourseName, setAdHocCourseName] = useState("K07");
  const [adHocHang, setAdHocHang] = useState("B-TD");

  const [presetType, setPresetType] = useState<"OTO_FULL" | "MOTO_BASIC">(
    "OTO_FULL"
  );
  const [stages, setStages] = useState<JourneyStageConfig[]>(() =>
    buildDefaultJourneyStages(null, config, defaultTodayIso, "OTO_FULL")
  );
  const [activeStageNum, setActiveStageNum] = useState<JourneyStageNumber>(1);
  const [showScheduleTable, setShowScheduleTable] = useState(false);

  const [manualBC1, setManualBC1] = useState(false);
  const [manualCards, setManualCards] = useState(false);

  const [students, setStudents] = useState<JourneyStudentRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [savingConfig, setSavingConfig] = useState(false);
  const [runningAction, setRunningAction] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState("");
  const [teacherFilter, setTeacherFilter] = useState("ALL");
  const [statusChip, setStatusChip] = useState<"ALL" | "MISSING_PHONE" | "HAS_ERR">("ALL");

  const [inspectCell, setInspectCell] = useState<{
    student: JourneyStudentRow;
    stageNum: JourneyStageNumber;
  } | null>(null);

  const [banner, setBanner] = useState<{
    type: "success" | "error" | "info";
    text: string;
  } | null>(null);

  const activeStage = useMemo(
    () => stages.find((s) => s.stage === activeStageNum) || stages[0],
    [stages, activeStageNum]
  );

  const effectiveCourseKey = selectedCourseId || adHocCourseName.trim() || "AD_HOC";
  const effectiveCourseName =
    selectedCourseMeta?.name || adHocCourseName.trim() || "Khóa học";
  const effectiveHang = selectedCourseMeta?.hang || adHocHang.trim() || "B-TD";

  const refreshSelectedCourseData = async (cid: string, preserveStages = false) => {
    setLoading(true);
    const data = await getCourseZaloJourneyData(cid);
    setLoading(false);
    setSelectedCourseMeta(data.course);
    setStudents(data.students);
    setTeacherFilter("ALL");

    if (data.course) {
      setAdHocCourseName(data.course.name);
      setAdHocHang(data.course.hang || (data.course.isMoto ? "A1" : "B-TD"));
    }

    const bc1Ready = data.savedStages
      ? data.manualBC1Verified
      : Boolean(data.course?.hasBC1);
    const cardsReady = data.savedStages
      ? data.manualCardsVerified
      : Boolean(data.course?.theDaoTaoVerified);
    setManualBC1(bc1Ready);
    setManualCards(cardsReady);

    if (!preserveStages) {
      const nextPreset: "OTO_FULL" | "MOTO_BASIC" =
        data.presetType || (data.course?.isMoto ? "MOTO_BASIC" : "OTO_FULL");
      setPresetType(nextPreset);
      if (data.savedStages && data.savedStages.length === 6) {
        setStages(data.savedStages);
      } else {
        setStages(
          buildDefaultJourneyStages(
            data.course,
            config,
            defaultTodayIso,
            nextPreset
          )
        );
      }
    }
  };

  const handleSelectCourse = async (cid: string) => {
    setSelectedCourseId(cid);
    setBanner(null);
    if (!cid) {
      setSelectedCourseMeta(null);
      setStudents([]);
      setManualBC1(false);
      setManualCards(false);
      setStages(
        buildDefaultJourneyStages(null, config, defaultTodayIso, presetType)
      );
      return;
    }
    await refreshSelectedCourseData(cid, false);
  };

  const handleSyncFromCourseProgress = () => {
    if (!selectedCourseMeta) {
      setBanner({
        type: "info",
        text: "Đang ở chế độ danh sách Excel. Chọn một khóa từ Tiến độ đào tạo để đồng bộ mốc ngày tự động.",
      });
      return;
    }
    const fresh = buildDefaultJourneyStages(
      selectedCourseMeta,
      config,
      defaultTodayIso,
      presetType
    );
    // Tôn trọng tick Đã in BC1 / Thẻ ĐT hiện tại trên màn hình
    const readyGd1 = manualBC1 || manualCards;
    fresh[0] = { ...fresh[0], enabled: readyGd1 };
    setStages(fresh);
    setBanner({
      type: "success",
      text: `Đã đồng bộ lại toàn bộ mốc ngày từ Tiến độ đào tạo của khóa ${selectedCourseMeta.name} (GĐ3 = KG + 19 ngày).`,
    });
  };

  const handleSwitchPreset = (nextPreset: "OTO_FULL" | "MOTO_BASIC") => {
    setPresetType(nextPreset);
    setStages((prev) =>
      prev.map((s) => {
        if (nextPreset === "MOTO_BASIC") {
          return { ...s, enabled: s.stage === 1 || s.stage === 6 };
        }
        return {
          ...s,
          enabled: s.stage === 1 ? manualBC1 || manualCards || s.enabled : true,
        };
      })
    );
  };

  const handleToggleReadyFlag = (kind: "BC1" | "CARDS") => {
    const nextBc1 = kind === "BC1" ? !manualBC1 : manualBC1;
    const nextCards = kind === "CARDS" ? !manualCards : manualCards;
    setManualBC1(nextBc1);
    setManualCards(nextCards);
    const anyReady = nextBc1 || nextCards;
    setStages((prev) =>
      prev.map((s) => (s.stage === 1 ? { ...s, enabled: anyReady } : s))
    );
  };

  const updateStage = (
    stageNum: JourneyStageNumber,
    patch: Partial<JourneyStageConfig>,
    markManual = true
  ) => {
    setStages((prev) =>
      prev.map((s) => {
        if (s.stage !== stageNum) return s;
        return {
          ...s,
          ...patch,
          timeSource: markManual ? "MANUAL" : s.timeSource,
        };
      })
    );
  };

  const handleStage3DaysAfterKgChange = (daysVal: number) => {
    const safeDays = Number.isFinite(daysVal) ? daysVal : 19;
    const gd1 = stages.find((s) => s.stage === 1);
    const kgIso =
      parseAnyToIso(gd1?.startDateIso) ||
      parseAnyToIso(selectedCourseMeta?.khaiGiang);
    const newStart = kgIso ? addDaysToIso(kgIso, safeDays) : "";
    updateStage(3, {
      daysAfterKg: safeDays,
      startDateIso: newStart || stages[2]?.startDateIso || "",
    });
  };

  const handleUploadExcel = async (e: React.ChangeEvent<HTMLInputElement>) => {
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

      const firstMeta = parsed.find((x) => x.khoa || x.hang || x.khaiGiang);
      if (firstMeta?.khoa && !selectedCourseId) {
        setAdHocCourseName(firstMeta.khoa);
      }
      if (firstMeta?.hang && !selectedCourseId) {
        setAdHocHang(firstMeta.hang);
      }

      // Nếu đang chọn khóa hệ thống -> ghép theo CCCD/SĐT để giữ trạng thái 6 giai đoạn; ngược lại nạp danh sách mới
      if (students.length > 0 && selectedCourseId) {
        const byCccd = new Map(
          students
            .filter((s) => s.cccd)
            .map((s) => [s.cccd.replace(/\D/g, ""), s])
        );
        const merged: JourneyStudentRow[] = parsed.map((p, idx) => {
          const hit = p.cccd ? byCccd.get(p.cccd.replace(/\D/g, "")) : undefined;
          return {
            ...p,
            rowKey: hit?.rowKey || `ex-${idx}-${p.cccd || p.name}`,
            stages: hit?.stages || createEmptyStagesRecord(),
          };
        });
        setStudents(merged);
      } else {
        setStudents(
          parsed.map((p) => ({
            ...p,
            stages: createEmptyStagesRecord(),
          }))
        );
      }
      setBanner({
        type: "success",
        text: `Đã nạp ${parsed.length} học viên từ file ${file.name}.`,
      });
    } catch (err: any) {
      alert("Lỗi đọc file: " + err.message);
    }
    setLoading(false);
  };

  const handleUploadApprovalFilter = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || students.length === 0) {
      alert("Vui lòng chọn khóa hoặc nạp danh sách học viên trước.");
      return;
    }
    if (activeStageNum !== 5 && activeStageNum !== 6) {
      alert("Chức năng lọc danh sách duyệt thi áp dụng cho Giai đoạn 5 (Thi TN) hoặc Giai đoạn 6 (Thi SH).");
      return;
    }

    const filterMap = await parseZaloApprovalFilterFile(file);
    if (filterMap.size === 0) {
      alert("Không tìm thấy cột CCCD hợp lệ trong file lọc.");
      return;
    }

    const unmatched = students.filter((s) => {
      const c = s.cccd.replace(/\D/g, "");
      return !c || !filterMap.has(c);
    });
    const matched = students.filter((s) => {
      const c = s.cccd.replace(/\D/g, "");
      return Boolean(c && filterMap.has(c));
    });

    if (
      !confirm(
        `File lọc khớp ${matched.length}/${students.length} học viên.\n` +
          `Có ${unmatched.length} học viên không nằm trong danh sách duyệt thi → hệ thống sẽ đánh dấu "Bỏ qua" ở GĐ ${activeStageNum} (${activeStage.shortLabel}) và hủy lịch chờ nếu có?`
      )
    ) {
      return;
    }

    setRunningAction(`filter-${activeStageNum}`);
    if (unmatched.length > 0) {
      await setZaloJourneyStageSkipStatus({
        journeyKey: effectiveCourseKey,
        courseName: effectiveCourseName,
        stage: activeStageNum,
        campaignType: activeStage.campaignType,
        skip: true,
        reason: "Không có trong DS duyệt thi",
        students: unmatched.map((s) => ({
          studentName: s.name,
          cccd: s.cccd,
          phone: s.sdt,
          courseType: s.hang || effectiveHang,
          teacherName: s.gv,
        })),
      });
    }
    if (matched.length > 0) {
      await setZaloJourneyStageSkipStatus({
        journeyKey: effectiveCourseKey,
        courseName: effectiveCourseName,
        stage: activeStageNum,
        campaignType: activeStage.campaignType,
        skip: false,
        students: matched.map((s) => ({
          studentName: s.name,
          cccd: s.cccd,
          phone: s.sdt,
          courseType: s.hang || effectiveHang,
          teacherName: s.gv,
        })),
      });
    }
    // Cập nhật noiDungSh từ file lọc nếu có
    setStudents((prev) =>
      prev.map((s) => {
        const hit = filterMap.get(s.cccd.replace(/\D/g, ""));
        if (hit) {
          return {
            ...s,
            noiDungSh: hit.noiDungSh || s.noiDungSh,
            stages: {
              ...s.stages,
              [activeStageNum]:
                s.stages[activeStageNum]?.status === "SKIPPED"
                  ? { status: "NONE" }
                  : s.stages[activeStageNum],
            },
          };
        }
        return {
          ...s,
          stages: {
            ...s.stages,
            [activeStageNum]: {
              status: "SKIPPED",
              errorDetail: "Không có trong DS duyệt thi",
            },
          },
        };
      })
    );
    setRunningAction(null);
    setBanner({
      type: "success",
      text: `Đã lọc GĐ ${activeStageNum}: giữ ${matched.length} HV đủ điều kiện, chuyển ${unmatched.length} HV sang Bỏ qua.`,
    });
  };

  const handleSaveJourneyConfig = async (silent = false) => {
    setSavingConfig(true);
    const res = await saveCourseZaloJourneyConfig({
      courseKey: effectiveCourseKey,
      courseName: effectiveCourseName,
      hang: effectiveHang,
      presetType,
      stages,
      manualBC1Verified: manualBC1,
      manualCardsVerified: manualCards,
    });
    setSavingConfig(false);
    if (res.success) {
      setCourses((prev) =>
        prev.map((c) =>
          c.id === effectiveCourseKey ? { ...c, hasSavedJourney: true } : c
        )
      );
      if (!silent) {
        setBanner({
          type: "success",
          text: `Đã lưu cấu hình Lộ trình 6 Giai đoạn cho khóa ${effectiveCourseName}.`,
        });
      }
    } else if (!silent) {
      setBanner({ type: "error", text: "Lỗi lưu cấu hình: " + res.error });
    }
  };

  const runStages = async (targetStageNums: JourneyStageNumber[]) => {
    if (!config || (!config.AccessToken && !config.RefreshToken)) {
      alert("Chưa cấu hình Token Zalo OA tại mục Cấu hình API.");
      return;
    }
    if (students.length === 0) {
      alert("Chưa có danh sách học viên để chạy lộ trình.");
      return;
    }

    const stagesToRun = stages.filter(
      (s) => targetStageNums.includes(s.stage) && s.enabled
    );
    if (stagesToRun.length === 0) {
      alert("Không có giai đoạn nào đang được bật trong lựa chọn này.");
      return;
    }

    // Kiểm tra các giai đoạn hẹn giờ có thiếu mốc ngày không
    const missingDates = stagesToRun.filter(
      (s) => s.sendMode !== "NOW" && !computeStageScheduledIso(s)
    );
    if (missingDates.length > 0) {
      alert(
        `Các giai đoạn sau đang thiếu mốc ngày hẹn giờ: ${missingDates
          .map((s) => s.label)
          .join(", ")}.\nVui lòng nhập ngày trong Bảng chỉnh nhanh hoặc tắt giai đoạn đó.`
      );
      return;
    }

    const validStudents = students.filter((s) => Boolean(normalizePhoneVN(s.sdt)));
    if (validStudents.length === 0) {
      alert("Không có học viên nào có số điện thoại hợp lệ.");
      return;
    }

    const planSummary = stagesToRun
      .map((s) => {
        const sched = computeStageScheduledIso(s);
        return `• ${s.label} (Mẫu ${s.templateId}): ${
          s.sendMode === "NOW" ? "Gửi NGAY" : `Hẹn ${formatScheduledDisplay(sched)}`
        }`;
      })
      .join("\n");

    if (
      !confirm(
        `Kích hoạt Lộ trình ZNS cho ${validStudents.length} học viên có SĐT (Khóa ${effectiveCourseName})?\n\n${planSummary}\n\n(Hệ thống tự động bỏ qua các học viên Đã gửi thành công hoặc đã đánh dấu Bỏ qua.)`
      )
    ) {
      return;
    }

    setRunningAction(
      targetStageNums.length === 1 ? `stage-${targetStageNums[0]}` : "all"
    );
    await handleSaveJourneyConfig(true);

    const summaryLogs: string[] = [];

    for (const st of stagesToRun) {
      if (st.sendMode === "NOW") {
        let ok = 0;
        let fail = 0;
        let skip = 0;
        for (const std of validStudents) {
          const curStatus = std.stages[st.stage]?.status;
          if (curStatus === "SENT" || curStatus === "SKIPPED") {
            skip += 1;
            continue;
          }
          const phone = normalizePhoneVN(std.sdt);
          const tplData = buildTemplateDataForJourneyStage(
            st,
            std,
            effectiveCourseName,
            effectiveHang,
            stages
          );
          const res = await sendZaloMessage({
            phone,
            template_id: st.templateId,
            template_data: tplData,
            campaignType: st.campaignType,
            studentName: std.name,
            cccd: std.cccd,
            courseName: effectiveCourseName,
            teacherName: std.gv,
            courseType: std.hang || effectiveHang,
          });
          if (res.success) ok += 1;
          else fail += 1;
        }
        summaryLogs.push(
          `${st.shortLabel}: gửi ngay ${ok} OK${fail > 0 ? `, ${fail} lỗi` : ""}${
            skip > 0 ? `, bỏ qua ${skip} đã xong` : ""
          }`
        );
      } else {
        const schedIso = computeStageScheduledIso(st);
        const res = await enqueueZaloJourneyStageBatch({
          journeyKey: effectiveCourseKey,
          stage: st.stage,
          campaignType: st.campaignType,
          templateId: st.templateId,
          scheduledTimeIso: schedIso,
          items: validStudents.map((std) => ({
            studentName: std.name,
            cccd: std.cccd,
            phone: normalizePhoneVN(std.sdt),
            courseName: effectiveCourseName,
            courseType: std.hang || effectiveHang,
            teacherName: std.gv,
            templateData: buildTemplateDataForJourneyStage(
              st,
              std,
              effectiveCourseName,
              effectiveHang,
              stages
            ),
          })),
        });
        if (res.success) {
          summaryLogs.push(
            `${st.shortLabel}: xếp ${res.queuedCount} mới, cập nhật ${res.updatedCount} lịch (${formatScheduledDisplay(
              schedIso
            )})`
          );
        } else {
          summaryLogs.push(`${st.shortLabel}: LỖI (${res.error})`);
        }
      }
    }

    if (selectedCourseId) {
      await refreshSelectedCourseData(selectedCourseId, true);
    }
    setRunningAction(null);
    setBanner({
      type: "success",
      text: summaryLogs.join("  •  "),
    });
  };

  const handleRescheduleStage = async (st: JourneyStageConfig) => {
    const schedIso = computeStageScheduledIso(st);
    if (!schedIso) {
      alert(
        "Giai đoạn đang đặt chế độ Gửi ngay hoặc chưa nhập đủ ngày để dời lịch."
      );
      return;
    }
    if (
      !confirm(
        `Dời toàn bộ tin ĐANG CHỜ (Pending) của ${st.label} sang lúc ${formatScheduledDisplay(
          schedIso
        )} và cập nhật lại biến ngày mới?`
      )
    ) {
      return;
    }

    setRunningAction(`resched-${st.stage}`);
    await handleSaveJourneyConfig(true);
    const sampleOverride = buildTemplateDataForJourneyStage(
      st,
      {
        rowKey: "",
        stt: 1,
        name: "",
        dob: "",
        cccd: "",
        sdt: "",
        gv: "",
        stages: createEmptyStagesRecord(),
      },
      effectiveCourseName,
      effectiveHang,
      stages
    );
    // Chỉ giữ các field khóa/ngày chung, không ghi đè biến cá nhân của học viên
    delete sampleOverride.ten_hoc_vien;
    delete sampleOverride.cccd;
    delete sampleOverride.ngay_sinh;
    delete sampleOverride.ma_ho_so;

    const res = await rescheduleZaloJourneyStage({
      journeyKey: effectiveCourseKey,
      courseName: effectiveCourseName,
      campaignType: st.campaignType,
      templateId: st.templateId,
      newScheduledTimeIso: schedIso,
      overridePayloadFields: sampleOverride,
    });
    if (selectedCourseId) {
      await refreshSelectedCourseData(selectedCourseId, true);
    }
    setRunningAction(null);
    if (res.success) {
      setBanner({
        type: "success",
        text: `Đã cập nhật lịch mới (${formatScheduledDisplay(schedIso)}) cho ${
          res.updatedCount
        } học viên đang chờ ở ${st.shortLabel}.`,
      });
    } else {
      setBanner({ type: "error", text: "Lỗi dời lịch: " + res.error });
    }
  };

  const handleCellAction = async (
    action: "SEND_NOW" | "TOGGLE_SKIP"
  ) => {
    if (!inspectCell) return;
    const { student, stageNum } = inspectCell;
    const st = stages.find((x) => x.stage === stageNum);
    if (!st) return;

    const cleanPhone = normalizePhoneVN(student.sdt);
    setRunningAction("cell");

    if (action === "SEND_NOW") {
      if (!cleanPhone) {
        alert("Học viên chưa có số điện thoại hợp lệ.");
        setRunningAction(null);
        return;
      }
      const res = await sendZaloMessage({
        phone: cleanPhone,
        template_id: st.templateId,
        template_data: buildTemplateDataForJourneyStage(
          st,
          student,
          effectiveCourseName,
          effectiveHang,
          stages
        ),
        campaignType: st.campaignType,
        studentName: student.name,
        cccd: student.cccd,
        courseName: effectiveCourseName,
        teacherName: student.gv,
        courseType: student.hang || effectiveHang,
      });
      if (selectedCourseId) {
        await refreshSelectedCourseData(selectedCourseId, true);
      } else {
        setStudents((prev) =>
          prev.map((x) =>
            x.rowKey === student.rowKey
              ? {
                  ...x,
                  stages: {
                    ...x.stages,
                    [stageNum]: res.success
                      ? { status: "SENT" }
                      : { status: "FAILED", errorDetail: res.error || "Thất bại" },
                  },
                }
              : x
          )
        );
      }
      setRunningAction(null);
      setInspectCell(null);
      setBanner({
        type: res.success ? "success" : "error",
        text: res.success
          ? `Đã gửi thành công ${st.shortLabel} cho ${student.name}.`
          : `Gửi thất bại cho ${student.name}: ${res.error}`,
      });
      return;
    }

    const isCurrentlySkipped = student.stages[stageNum]?.status === "SKIPPED";
    await setZaloJourneyStageSkipStatus({
      journeyKey: effectiveCourseKey,
      courseName: effectiveCourseName,
      stage: stageNum,
      campaignType: st.campaignType,
      skip: !isCurrentlySkipped,
      reason: "Điều chỉnh thủ công từng học viên",
      students: [
        {
          studentName: student.name,
          cccd: student.cccd,
          phone: cleanPhone || student.sdt,
          courseType: student.hang || effectiveHang,
          teacherName: student.gv,
        },
      ],
    });
    if (selectedCourseId) {
      await refreshSelectedCourseData(selectedCourseId, true);
    } else {
      setStudents((prev) =>
        prev.map((x) =>
          x.rowKey === student.rowKey
            ? {
                ...x,
                stages: {
                  ...x.stages,
                  [stageNum]: isCurrentlySkipped
                    ? { status: "NONE" }
                    : { status: "SKIPPED", errorDetail: "Bỏ qua thủ công" },
                },
              }
            : x
        )
      );
    }
    setRunningAction(null);
    setInspectCell(null);
  };

  const handleInlinePhoneEdit = (rowKey: string, rawPhone: string) => {
    setStudents((prev) =>
      prev.map((s) => (s.rowKey === rowKey ? { ...s, sdt: rawPhone } : s))
    );
  };

  const handleExportFailedExcel = () => {
    const adapted: ZaloImportedStudent[] = students
      .filter((s) => {
        const noPhone = !normalizePhoneVN(s.sdt);
        const hasFailed = Object.values(s.stages).some(
          (c) => c.status === "FAILED"
        );
        return noPhone || hasFailed;
      })
      .map((s) => {
        const failedStage = stages.find(
          (st) => s.stages[st.stage]?.status === "FAILED"
        );
        return {
          rowKey: s.rowKey,
          stt: s.stt,
          name: s.name,
          dob: s.dob,
          cccd: s.cccd,
          sdt: s.sdt,
          gv: s.gv,
          sendStatus: !normalizePhoneVN(s.sdt) ? "Lỗi: Thiếu SĐT" : "Thất bại",
          errorDetail: !normalizePhoneVN(s.sdt)
            ? "Thiếu SĐT"
            : `${failedStage?.shortLabel || "ZNS"}: ${
                s.stages[failedStage?.stage || 1]?.errorDetail || "Lỗi gửi"
              }`,
        };
      });

    exportFailedByTeacherExcel(adapted, `Loi_LoTrinh_${effectiveCourseKey}`);
  };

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
      if (statusChip === "MISSING_PHONE" && normalizePhoneVN(s.sdt))
        return false;
      if (
        statusChip === "HAS_ERR" &&
        !Object.values(s.stages).some((c) => c.status === "FAILED")
      ) {
        return false;
      }
      if (q) {
        return (
          s.name.toLowerCase().includes(q) ||
          s.cccd.toLowerCase().includes(q) ||
          s.sdt.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [students, teacherFilter, statusChip, searchQuery]);

  const stageStats = useMemo(() => {
    const map: Record<
      JourneyStageNumber,
      { sent: number; pending: number; failed: number; skipped: number }
    > = {
      1: { sent: 0, pending: 0, failed: 0, skipped: 0 },
      2: { sent: 0, pending: 0, failed: 0, skipped: 0 },
      3: { sent: 0, pending: 0, failed: 0, skipped: 0 },
      4: { sent: 0, pending: 0, failed: 0, skipped: 0 },
      5: { sent: 0, pending: 0, failed: 0, skipped: 0 },
      6: { sent: 0, pending: 0, failed: 0, skipped: 0 },
    };
    for (const s of students) {
      ([1, 2, 3, 4, 5, 6] as JourneyStageNumber[]).forEach((num) => {
        const st = s.stages[num]?.status || "NONE";
        if (st === "SENT") map[num].sent += 1;
        else if (st === "PENDING") map[num].pending += 1;
        else if (st === "FAILED") map[num].failed += 1;
        else if (st === "SKIPPED") map[num].skipped += 1;
      });
    }
    return map;
  }, [students]);

  const missingPhoneCount = useMemo(
    () => students.filter((s) => !normalizePhoneVN(s.sdt)).length,
    [students]
  );
  const errorStudentCount = useMemo(
    () =>
      students.filter((s) =>
        Object.values(s.stages).some((c) => c.status === "FAILED")
      ).length,
    [students]
  );

  const renderCellBadge = (cell: JourneyCellState, stageEnabled: boolean) => {
    if (cell.status === "SENT") {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-700 text-[11px] font-bold whitespace-nowrap">
          <CheckCircle2 className="w-3 h-3 shrink-0" />
          Đã gửi
        </span>
      );
    }
    if (cell.status === "PENDING") {
      const shortDt = cell.scheduledTime
        ? formatVnIsoTimestamp(cell.scheduledTime).slice(0, 5)
        : "Chờ";
      return (
        <span
          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-sky-50 border border-sky-200 text-sky-700 text-[11px] font-bold tabular-nums whitespace-nowrap"
          title={`Hẹn gửi lúc ${formatVnIsoTimestamp(cell.scheduledTime)}`}
        >
          <Clock className="w-3 h-3 shrink-0" />
          {shortDt}
        </span>
      );
    }
    if (cell.status === "FAILED") {
      return (
        <span
          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-rose-50 border border-rose-200 text-rose-700 text-[11px] font-bold whitespace-nowrap"
          title={cell.errorDetail || "Gửi thất bại"}
        >
          <XCircle className="w-3 h-3 shrink-0" />
          Lỗi
        </span>
      );
    }
    if (cell.status === "SKIPPED") {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-100 border border-slate-200 text-slate-500 text-[11px] font-semibold whitespace-nowrap">
          Bỏ qua
        </span>
      );
    }
    return (
      <span
        className={`inline-flex items-center px-2 py-0.5 rounded-md border text-[11px] font-medium whitespace-nowrap ${
          stageEnabled
            ? "bg-white border-slate-200 text-slate-400"
            : "bg-slate-50 border-slate-100 text-slate-300"
        }`}
      >
        —
      </span>
    );
  };

  return (
    <div className="space-y-4 w-full min-w-0">
      <input
        ref={fileInputRef}
        type="file"
        accept=".xlsx,.xls,.csv"
        onChange={handleUploadExcel}
        className="hidden"
      />
      <input
        ref={filterFileRef}
        type="file"
        accept=".xlsx,.xls,.csv"
        onChange={handleUploadApprovalFilter}
        className="hidden"
      />

      {banner && (
        <div
          className={`p-3 rounded-xl border text-xs sm:text-sm font-medium flex items-start gap-2.5 ${
            banner.type === "success"
              ? "bg-emerald-50 border-emerald-200 text-emerald-900"
              : banner.type === "error"
                ? "bg-rose-50 border-rose-200 text-rose-900"
                : "bg-indigo-50 border-indigo-200 text-indigo-900"
          }`}
        >
          {banner.type === "success" ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
          ) : (
            <AlertTriangle
              className={`w-4 h-4 shrink-0 mt-0.5 ${
                banner.type === "error" ? "text-rose-600" : "text-indigo-600"
              }`}
            />
          )}
          <div className="flex-1 min-w-0">{banner.text}</div>
          <button
            type="button"
            onClick={() => setBanner(null)}
            className="text-slate-400 hover:text-slate-600 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* KHỐI 1: CHỌN KHÓA + ĐIỀU KIỆN GĐ1 (BC1 / THẺ) + NÚT HÀNH ĐỘNG CHÍNH */}
      <div className="bg-white rounded-xl border border-slate-200/85 shadow-2xs overflow-hidden">
        <div className="px-4 py-3 bg-slate-50/80 border-b border-slate-200/80 flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <select
              value={selectedCourseId}
              onChange={(e) => handleSelectCourse(e.target.value)}
              className="h-9 px-3 border border-slate-200 rounded-lg bg-white text-xs sm:text-sm font-semibold text-slate-800 max-w-[320px] min-w-[210px]"
            >
              <option value="">-- Chọn khóa từ Tiến độ đào tạo --</option>
              {courses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.hang || "?"} • {c.studentCount} HV)
                  {c.hasSavedJourney ? " ✓" : ""}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="h-9 px-3 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <Upload className="w-3.5 h-3.5 text-emerald-600" />
              Nạp Excel
            </button>

            <div className="inline-flex bg-slate-200/70 p-0.5 rounded-lg">
              <button
                type="button"
                onClick={() => handleSwitchPreset("OTO_FULL")}
                className={`px-2.5 py-1 rounded-md text-xs font-semibold cursor-pointer transition-all ${
                  presetType === "OTO_FULL"
                    ? "bg-white text-indigo-700 shadow-2xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                Ô tô (6 GĐ)
              </button>
              <button
                type="button"
                onClick={() => handleSwitchPreset("MOTO_BASIC")}
                className={`px-2.5 py-1 rounded-md text-xs font-semibold cursor-pointer transition-all ${
                  presetType === "MOTO_BASIC"
                    ? "bg-white text-indigo-700 shadow-2xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                Mô tô (TT &amp; SH)
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setShowScheduleTable((v) => !v)}
              className={`h-9 px-3 border text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors ${
                showScheduleTable
                  ? "bg-violet-600 border-violet-600 text-white"
                  : "bg-white border-slate-200 text-slate-700 hover:bg-slate-50"
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              Chỉnh tay 6 mốc thời gian
            </button>

            <button
              type="button"
              onClick={handleSyncFromCourseProgress}
              className="h-9 px-3 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              title="Kéo lại toàn bộ ngày Khai giảng, Bế giảng, Sa hình, Tốt nghiệp, Sát hạch từ Tiến độ đào tạo"
            >
              <RefreshCw className="w-3.5 h-3.5 text-sky-600" />
              Đồng bộ Tiến độ ĐT
            </button>

            <button
              type="button"
              onClick={() => handleSaveJourneyConfig(false)}
              disabled={savingConfig}
              className="h-9 px-3 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap disabled:opacity-50"
            >
              <Save className="w-3.5 h-3.5 text-indigo-600" />
              {savingConfig ? "Đang lưu..." : "Lưu cấu hình"}
            </button>

            <button
              type="button"
              onClick={() => runStages([1, 2, 3, 4, 5, 6])}
              disabled={runningAction !== null || students.length === 0}
              className="h-9 px-4 bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-300 text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 shadow-2xs cursor-pointer disabled:cursor-not-allowed whitespace-nowrap"
            >
              <Sparkles className="w-3.5 h-3.5" />
              {runningAction === "all"
                ? "Đang kích hoạt..."
                : "Kích hoạt Lộ trình liên tục"}
            </button>
          </div>
        </div>

        {/* Thanh điều kiện Trúng tuyển (GĐ1) & thông số khóa học */}
        <div className="px-4 py-2.5 bg-white flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold text-slate-600">
              Điều kiện GĐ1 (Trúng tuyển trước KG):
            </span>
            <button
              type="button"
              onClick={() => handleToggleReadyFlag("BC1")}
              className={`px-2.5 py-1 rounded-lg border font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                manualBC1
                  ? "bg-emerald-50 border-emerald-300 text-emerald-800"
                  : "bg-slate-50 border-slate-200 text-slate-500 hover:bg-slate-100"
              }`}
            >
              <span
                className={`w-2 h-2 rounded-full ${
                  manualBC1 ? "bg-emerald-500" : "bg-slate-300"
                }`}
              />
              {manualBC1 ? "✓ Đã in BC1" : "Chưa in BC1"}
            </button>

            <button
              type="button"
              onClick={() => handleToggleReadyFlag("CARDS")}
              className={`px-2.5 py-1 rounded-lg border font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                manualCards
                  ? "bg-emerald-50 border-emerald-300 text-emerald-800"
                  : "bg-slate-50 border-slate-200 text-slate-500 hover:bg-slate-100"
              }`}
            >
              <span
                className={`w-2 h-2 rounded-full ${
                  manualCards ? "bg-emerald-500" : "bg-slate-300"
                }`}
              />
              {manualCards ? "✓ Đã in Thẻ ĐT" : "Chưa in Thẻ ĐT"}
            </button>

            {!manualBC1 && !manualCards && (
              <span className="text-[11px] font-medium text-amber-700 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-md">
                GĐ1 đang tạm tắt — chỉ bật khi đã tick In BC1 hoặc In Thẻ ĐT (có thể tick tay ngay trên nút)
              </span>
            )}
          </div>

          {!selectedCourseId ? (
            <div className="flex items-center gap-2">
              <span className="text-slate-500 font-medium">Khóa / Hạng Excel:</span>
              <input
                value={adHocCourseName}
                onChange={(e) => setAdHocCourseName(e.target.value)}
                className="w-28 h-7 px-2 border border-slate-200 rounded-md font-semibold text-xs"
                placeholder="Tên khóa"
              />
              <input
                value={adHocHang}
                onChange={(e) => setAdHocHang(e.target.value)}
                className="w-20 h-7 px-2 border border-slate-200 rounded-md font-semibold text-xs"
                placeholder="Hạng"
              />
            </div>
          ) : selectedCourseMeta ? (
            <div className="flex flex-wrap items-center gap-3 text-[11.5px] text-slate-500 tabular-nums">
              <span>
                KG: <b className="text-slate-800">{isoToDmyDash(parseAnyToIso(selectedCourseMeta.khaiGiang)) || "—"}</b>
              </span>
              <span>
                BG: <b className="text-slate-800">{isoToDmyDash(parseAnyToIso(selectedCourseMeta.beGiang)) || "—"}</b>
              </span>
              <span>
                Sa hình: <b className="text-slate-800">{isoToDmyDash(parseAnyToIso(selectedCourseMeta.shBd)) || "—"}</b>
              </span>
              <span>
                TN: <b className="text-slate-800">{isoToDmyDash(parseAnyToIso(selectedCourseMeta.totNghiep)) || "—"}</b>
              </span>
              <span>
                SH: <b className="text-slate-800">{isoToDmyDash(parseAnyToIso(selectedCourseMeta.satHach)) || "—"}</b>
              </span>
            </div>
          ) : null}
        </div>
      </div>

      {/* KHỐI 2: TIMELINE STEPPER 6 GIAI ĐOẠN LIÊN TỤC (1 -> 6) */}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-2.5">
        {stages.map((st) => {
          const isSelected = st.stage === activeStageNum;
          const schedIso = computeStageScheduledIso(st);
          const stat = stageStats[st.stage];
          const totalSt = Math.max(students.length, 1);
          const pctSent = Math.round((stat.sent / totalSt) * 100);
          const missingDate = st.enabled && st.sendMode !== "NOW" && !schedIso;

          return (
            <div
              key={st.stage}
              onClick={() => setActiveStageNum(st.stage)}
              className={`relative rounded-xl border p-3 transition-all cursor-pointer select-none flex flex-col justify-between gap-2 ${
                isSelected
                  ? "bg-white border-indigo-500 ring-2 ring-indigo-500/20 shadow-sm"
                  : st.enabled
                    ? "bg-white border-slate-200/90 hover:border-indigo-300"
                    : "bg-slate-50/70 border-slate-200/70 opacity-75 hover:opacity-100"
              }`}
            >
              <div className="flex items-start justify-between gap-1.5">
                <div className="flex items-center gap-1.5 min-w-0">
                  <span
                    className={`w-5 h-5 rounded-full text-[11px] font-extrabold inline-flex items-center justify-center shrink-0 ${
                      isSelected
                        ? "bg-indigo-600 text-white"
                        : st.enabled
                          ? "bg-slate-900 text-white"
                          : "bg-slate-300 text-slate-600"
                    }`}
                  >
                    {st.stage}
                  </span>
                  <span className="text-[11px] font-mono text-slate-400">
                    #{st.templateId}
                  </span>
                </div>

                <input
                  type="checkbox"
                  checked={st.enabled}
                  onClick={(e) => e.stopPropagation()}
                  onChange={(e) =>
                    updateStage(st.stage, { enabled: e.target.checked }, false)
                  }
                  className="w-4 h-4 accent-indigo-600 rounded cursor-pointer shrink-0"
                  title="Bật / Tắt giai đoạn này trong lộ trình"
                />
              </div>

              <div>
                <p className="text-xs font-bold text-slate-900 leading-snug truncate">
                  {st.shortLabel.replace(/^\d+\.\s*/, "")}
                </p>
                <div className="mt-1 flex flex-wrap items-center gap-1">
                  <span
                    className={`px-1.5 py-0.2 rounded text-[10px] font-bold ${
                      st.timeSource === "MANUAL"
                        ? "bg-violet-50 text-violet-700 border border-violet-200"
                        : "bg-emerald-50 text-emerald-700 border border-emerald-200"
                    }`}
                  >
                    {st.timeSource === "MANUAL" ? "Nhập tay" : "Tiến độ ĐT"}
                  </span>
                  {st.stage === 3 && (
                    <span className="px-1.5 py-0.2 rounded text-[10px] font-bold bg-sky-50 text-sky-700 border border-sky-200 tabular-nums">
                      KG+{st.daysAfterKg ?? 19}n
                    </span>
                  )}
                </div>
              </div>

              <div className="space-y-1.5">
                <p
                  className={`text-[11px] font-semibold tabular-nums truncate ${
                    !st.enabled
                      ? "text-slate-400"
                      : missingDate
                        ? "text-rose-600"
                        : "text-indigo-700"
                  }`}
                >
                  {!st.enabled
                    ? st.stage === 1 && !manualBC1 && !manualCards
                      ? "Chờ In BC1 / Thẻ"
                      : "Đang tắt"
                    : st.sendMode === "NOW"
                      ? "Bắn ngay lập tức"
                      : missingDate
                        ? "Thiếu mốc ngày!"
                        : `Hẹn ${formatScheduledDisplay(schedIso)}`}
                </p>

                <div className="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-emerald-500 transition-all"
                    style={{ width: `${pctSent}%` }}
                  />
                </div>

                <div className="flex items-center justify-between text-[10.5px] font-semibold tabular-nums text-slate-500">
                  <span className="text-emerald-700">{stat.sent} gửi</span>
                  <span className="text-sky-700">{stat.pending} chờ</span>
                  {stat.failed > 0 && (
                    <span className="text-rose-600">{stat.failed} lỗi</span>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* KHỐI 2.5: BẢNG CHỈNH NHANH 6 MỐC THỜI GIAN (KHI TIẾN ĐỘ ĐÀO TẠO CHƯA CHÍNH XÁC) */}
      {showScheduleTable && (
        <div className="bg-white rounded-xl border border-violet-200 shadow-2xs overflow-hidden">
          <div className="px-4 py-2.5 bg-violet-50/70 border-b border-violet-200/80 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <SlidersHorizontal className="w-4 h-4 text-violet-700" />
              <span className="text-xs sm:text-sm font-bold text-violet-950">
                Bảng chỉnh nhanh 6 mốc thời gian (ghi đè riêng không làm hỏng Tiến độ đào tạo)
              </span>
            </div>
            <button
              type="button"
              onClick={() => setShowScheduleTable(false)}
              className="text-xs font-semibold text-violet-700 hover:text-violet-950 cursor-pointer"
            >
              Thu gọn
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 text-[11px] font-semibold text-slate-500 uppercase border-b border-slate-200">
                <tr>
                  <th className="px-3 py-2.5 w-10 text-center">Bật</th>
                  <th className="px-3 py-2.5 min-w-[220px]">Giai đoạn</th>
                  <th className="px-3 py-2.5 w-[144px]">Mốc bắt đầu / Thi</th>
                  <th className="px-3 py-2.5 w-[144px]">Đến ngày / BG</th>
                  <th className="px-3 py-2.5 min-w-[360px]">Quy tắc &amp; Giờ bắn</th>
                  <th className="px-3 py-2.5 whitespace-nowrap">Dự kiến gửi</th>
                  <th className="px-3 py-2.5 text-center whitespace-nowrap">Nguồn</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {stages.map((st) => {
                  const schedIso = computeStageScheduledIso(st);
                  return (
                    <tr
                      key={st.stage}
                      className={`align-middle transition-colors ${
                        st.enabled
                          ? "bg-white hover:bg-slate-50/75"
                          : "bg-slate-50/60 text-slate-400 hover:bg-slate-50"
                      }`}
                    >
                      <td className="px-3 py-2 text-center align-middle">
                        <input
                          type="checkbox"
                          checked={st.enabled}
                          onChange={(e) =>
                            updateStage(
                              st.stage,
                              { enabled: e.target.checked },
                              false
                            )
                          }
                          className="w-4 h-4 accent-indigo-600 cursor-pointer align-middle"
                        />
                      </td>
                      <td className="px-3 py-2 align-middle whitespace-nowrap">
                        <div className="flex items-center gap-1.5">
                          <span
                            className={`font-bold ${
                              st.enabled ? "text-slate-800" : "text-slate-500"
                            }`}
                          >
                            {st.label}
                          </span>
                          <span className="px-1.5 py-0.5 rounded bg-slate-100 border border-slate-200/80 text-[10.5px] font-mono text-slate-500">
                            {st.templateId}
                          </span>
                        </div>
                      </td>
                      <td className="px-3 py-2 w-[144px] min-w-[144px] align-middle">
                        <DateInput
                          value={st.startDateIso}
                          onChange={(e) =>
                            updateStage(st.stage, {
                              startDateIso: e.target.value,
                            })
                          }
                          className="h-8 text-xs"
                        />
                      </td>
                      <td className="px-3 py-2 w-[144px] min-w-[144px] align-middle">
                        {st.stage === 2 ||
                        st.stage === 3 ||
                        st.stage === 4 ||
                        st.stage === 6 ? (
                          <DateInput
                            value={st.endDateIso}
                            onChange={(e) =>
                              updateStage(st.stage, {
                                endDateIso: e.target.value,
                              })
                            }
                            className="h-8 text-xs"
                          />
                        ) : (
                          <span className="text-slate-300 px-1">—</span>
                        )}
                      </td>
                      <td className="px-3 py-2 align-middle">
                        <div className="flex items-center gap-1.5 whitespace-nowrap">
                          <select
                            value={st.sendMode}
                            onChange={(e) =>
                              updateStage(st.stage, {
                                sendMode: e.target.value as JourneySendMode,
                              })
                            }
                            className="w-[126px] shrink-0 h-8 px-2 border border-slate-200 rounded-md bg-white text-xs font-semibold text-slate-800"
                          >
                            <option value="OFFSET_DAYS">Theo mốc ngày</option>
                            <option value="CUSTOM_DATETIME">Chọn giờ riêng</option>
                            <option value="NOW">Gửi ngay</option>
                          </select>

                          {st.sendMode === "OFFSET_DAYS" ? (
                            <>
                              <input
                                type="number"
                                value={st.offsetDays}
                                onChange={(e) =>
                                  updateStage(st.stage, {
                                    offsetDays: Number(e.target.value),
                                  })
                                }
                                title="Số ngày lệch so với mốc chính (-1 = trước 1 ngày, 0 = đúng ngày)"
                                className="w-14 shrink-0 h-8 px-1.5 border border-slate-200 rounded-md bg-white text-center font-bold text-slate-800 tabular-nums"
                              />
                              <input
                                type="time"
                                value={st.sendHour}
                                onChange={(e) =>
                                  updateStage(st.stage, {
                                    sendHour: e.target.value,
                                  })
                                }
                                className="w-[90px] shrink-0 h-8 px-1.5 border border-slate-200 rounded-md bg-white text-xs font-medium text-slate-800"
                              />
                            </>
                          ) : st.sendMode === "CUSTOM_DATETIME" ? (
                            <input
                              type="datetime-local"
                              value={st.customDatetime}
                              onChange={(e) =>
                                updateStage(st.stage, {
                                  customDatetime: e.target.value,
                                })
                              }
                              className="w-[162px] shrink-0 h-8 px-2 border border-indigo-200 bg-white rounded-md text-xs text-slate-800"
                            />
                          ) : (
                            <span className="inline-flex items-center h-8 px-2.5 rounded-md bg-emerald-50 border border-emerald-200/80 text-[11px] font-medium text-emerald-700 shrink-0">
                              Bắn ngay
                            </span>
                          )}

                          {st.stage === 3 && (
                            <label
                              className="inline-flex items-center gap-1 h-8 bg-sky-50 border border-sky-200 rounded-md px-2 text-[11px] font-semibold text-sky-800 shrink-0"
                              title="Số ngày cộng thêm sau ngày Khai giảng để tự tính ngày bắt đầu GĐ2"
                            >
                              <span>KG+</span>
                              <input
                                type="number"
                                value={st.daysAfterKg ?? 19}
                                onChange={(e) =>
                                  handleStage3DaysAfterKgChange(
                                    Number(e.target.value)
                                  )
                                }
                                className="w-11 h-6 px-1 bg-white border border-sky-200 rounded text-center font-bold tabular-nums"
                              />
                              <span>ngày</span>
                            </label>
                          )}
                        </div>
                      </td>
                      <td className="px-3 py-2 font-semibold tabular-nums whitespace-nowrap align-middle">
                        {st.sendMode === "NOW" ? (
                          <span className="text-emerald-700">Gửi ngay</span>
                        ) : schedIso ? (
                          <span className="text-indigo-700">
                            {formatScheduledDisplay(schedIso)}
                          </span>
                        ) : (
                          <span className="text-rose-600">Chưa đủ ngày</span>
                        )}
                      </td>
                      <td className="px-3 py-2 text-center whitespace-nowrap align-middle">
                        <span
                          className={`inline-block px-2 py-0.5 rounded text-[10.5px] font-bold ${
                            st.timeSource === "MANUAL"
                              ? "bg-violet-100 text-violet-800"
                              : "bg-emerald-100 text-emerald-800"
                          }`}
                        >
                          {st.timeSource === "MANUAL" ? "Nhập tay" : "Tự động"}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* KHỐI 3: CHI TIẾT & HÀNH ĐỘNG CỦA GIAI ĐOẠN ĐANG CHỌN */}
      {activeStage && (
        <div className="bg-white rounded-xl border border-slate-200/85 shadow-2xs overflow-hidden">
          <div className="px-4 py-2.5 bg-slate-50/70 border-b border-slate-200/80 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="w-6 h-6 rounded-full bg-indigo-600 text-white text-xs font-extrabold inline-flex items-center justify-center">
                {activeStage.stage}
              </span>
              <span className="text-sm font-bold text-slate-900">
                {activeStage.label}
              </span>
              <span className="px-2 py-0.5 rounded bg-slate-200/70 text-slate-700 text-[11px] font-mono font-semibold">
                Template {activeStage.templateId}
              </span>
              <ChevronRight className="w-3.5 h-3.5 text-slate-300 hidden sm:inline" />
              <span className="text-xs font-semibold text-indigo-700 tabular-nums">
                {activeStage.sendMode === "NOW"
                  ? "Bắn ngay khi kích hoạt"
                  : computeStageScheduledIso(activeStage)
                    ? `Hẹn bắn: ${formatScheduledDisplay(
                        computeStageScheduledIso(activeStage)
                      )}`
                    : "Chưa có ngày hẹn"}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {(activeStage.stage === 5 || activeStage.stage === 6) && (
                <button
                  type="button"
                  onClick={() => filterFileRef.current?.click()}
                  className="h-8 px-3 bg-amber-500 hover:bg-amber-600 text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <Filter className="w-3.5 h-3.5" />
                  Lọc DS duyệt thi (Excel)
                </button>
              )}

              <button
                type="button"
                onClick={() => handleRescheduleStage(activeStage)}
                disabled={runningAction !== null || activeStage.sendMode === "NOW"}
                className="h-8 px-3 bg-white hover:bg-slate-50 disabled:opacity-50 text-slate-700 border border-slate-200 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                title="Cập nhật ngày giờ gửi mới và biến ngày mới cho toàn bộ tin đang chờ ở giai đoạn này"
              >
                <CalendarClock className="w-3.5 h-3.5 text-violet-600" />
                Dời lịch tin đang chờ GĐ {activeStage.stage}
              </button>

              <button
                type="button"
                onClick={() => runStages([activeStage.stage])}
                disabled={
                  runningAction !== null ||
                  !activeStage.enabled ||
                  students.length === 0
                }
                className="h-8 px-3.5 bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-300 text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Play className="w-3.5 h-3.5" />
                Chạy riêng GĐ {activeStage.stage}
              </button>
            </div>
          </div>

          <div className="p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-6 gap-3">
            {/* Mốc ngày chính của giai đoạn */}
            <div className="space-y-1 min-w-0">
              <label className="text-xs font-medium text-slate-600 block truncate">
                {activeStage.stage === 1
                  ? "Ngày khai giảng"
                  : activeStage.stage === 2
                    ? "Bắt đầu HP1"
                    : activeStage.stage === 3
                      ? "Ngày bắt đầu GĐ2"
                      : activeStage.stage === 4
                        ? "Từ ngày Sa hình"
                        : activeStage.stage === 5
                          ? "Ngày thi Tốt nghiệp"
                          : "Ngày thi Sát hạch"}
              </label>
              <DateInput
                value={activeStage.startDateIso}
                onChange={(e) =>
                  updateStage(activeStage.stage, {
                    startDateIso: e.target.value,
                  })
                }
                className="h-9 text-xs sm:text-sm"
              />
            </div>

            {/* GĐ3: Cho phép nhập tay số ngày sau Khai giảng (mặc định 19 ngày) */}
            {activeStage.stage === 3 && (
              <div className="space-y-1 min-w-0">
                <label className="text-xs font-medium text-sky-700 block truncate">
                  Sau Khai giảng (ngày)
                </label>
                <input
                  type="number"
                  value={activeStage.daysAfterKg ?? 19}
                  onChange={(e) =>
                    handleStage3DaysAfterKgChange(Number(e.target.value))
                  }
                  className="w-full h-9 px-3 border border-sky-200 bg-sky-50/40 rounded-lg text-sm font-bold text-sky-900 tabular-nums"
                />
              </div>
            )}

            {/* Ngày kết thúc cho GĐ2, GĐ3, GĐ4, GĐ6 */}
            {(activeStage.stage === 2 ||
              activeStage.stage === 3 ||
              activeStage.stage === 4 ||
              activeStage.stage === 6) && (
              <div className="space-y-1 min-w-0">
                <label className="text-xs font-medium text-slate-600 block truncate">
                  {activeStage.stage === 2
                    ? "Kết thúc HP1"
                    : activeStage.stage === 4
                      ? "Đến ngày Sa hình"
                      : "Ngày bế giảng"}
                </label>
                <DateInput
                  value={activeStage.endDateIso}
                  onChange={(e) =>
                    updateStage(activeStage.stage, {
                      endDateIso: e.target.value,
                    })
                  }
                  className="h-9 text-xs sm:text-sm"
                />
              </div>
            )}

            {/* GĐ1: Mã hồ sơ */}
            {activeStage.stage === 1 && (
              <div className="space-y-1 min-w-0">
                <label className="text-xs font-medium text-slate-600 block truncate">
                  Mã hồ sơ (Trúng tuyển)
                </label>
                <select
                  value={activeStage.maHoSoMode || "CCCD"}
                  onChange={(e) =>
                    updateStage(1, {
                      maHoSoMode: e.target.value as "CCCD" | "KHOA_STT",
                    })
                  }
                  className="w-full h-9 px-2.5 border border-slate-200 rounded-lg text-xs font-semibold bg-white"
                >
                  <option value="CCCD">Lấy theo CCCD</option>
                  <option value="KHOA_STT">Ghép [Khóa]-[STT]</option>
                </select>
              </div>
            )}

            {/* GĐ4 & GĐ6: Địa điểm học */}
            {(activeStage.stage === 4 || activeStage.stage === 6) && (
              <div className="space-y-1 min-w-0 sm:col-span-2">
                <label className="text-xs font-medium text-slate-600 block truncate">
                  Địa điểm học
                </label>
                <input
                  value={activeStage.diaDiemHoc || ""}
                  maxLength={200}
                  onChange={(e) =>
                    updateStage(activeStage.stage, {
                      diaDiemHoc: e.target.value,
                    })
                  }
                  className="w-full h-9 px-3 border border-slate-200 rounded-lg text-xs"
                />
              </div>
            )}

            {/* GĐ5 & GĐ6: Giờ tập trung & Địa điểm thi */}
            {(activeStage.stage === 5 || activeStage.stage === 6) && (
              <>
                <div className="space-y-1 min-w-0">
                  <label className="text-xs font-medium text-slate-600 block truncate">
                    Giờ tập trung
                  </label>
                  <input
                    type="time"
                    value={activeStage.gioTapTrung || "06:30"}
                    onChange={(e) =>
                      updateStage(activeStage.stage, {
                        gioTapTrung: e.target.value,
                      })
                    }
                    className="w-full h-9 px-2.5 border border-slate-200 rounded-lg text-xs font-semibold"
                  />
                </div>

                {activeStage.stage === 5 ? (
                  <div className="space-y-1 min-w-0">
                    <label className="text-xs font-medium text-slate-600 block truncate">
                      Nội dung thi TN
                    </label>
                    <input
                      value={activeStage.noiDungTn || ""}
                      maxLength={30}
                      onChange={(e) =>
                        updateStage(5, { noiDungTn: e.target.value })
                      }
                      className="w-full h-9 px-3 border border-slate-200 rounded-lg text-xs"
                    />
                  </div>
                ) : (
                  <>
                    <div className="space-y-1 min-w-0">
                      <label className="text-xs font-medium text-slate-600 block truncate">
                        Ngày cấp GXN
                      </label>
                      <DateInput
                        value={activeStage.gxnDateIso || ""}
                        onChange={(e) =>
                          updateStage(6, { gxnDateIso: e.target.value })
                        }
                        className="h-9 text-xs sm:text-sm"
                      />
                    </div>
                    <div className="space-y-1 min-w-0">
                      <label className="text-xs font-medium text-slate-600 block truncate">
                        Tên sân thi
                      </label>
                      <input
                        value={activeStage.tenSanThi || ""}
                        maxLength={30}
                        onChange={(e) =>
                          updateStage(6, { tenSanThi: e.target.value })
                        }
                        className="w-full h-9 px-3 border border-slate-200 rounded-lg text-xs"
                      />
                    </div>
                  </>
                )}

                <div className="space-y-1 min-w-0 sm:col-span-2">
                  <label className="text-xs font-medium text-slate-600 block truncate">
                    Địa điểm thi
                  </label>
                  <input
                    value={activeStage.diaDiemThi || ""}
                    maxLength={200}
                    onChange={(e) =>
                      updateStage(activeStage.stage, {
                        diaDiemThi: e.target.value,
                      })
                    }
                    className="w-full h-9 px-3 border border-slate-200 rounded-lg text-xs"
                  />
                </div>
              </>
            )}

            {/* Chế độ gửi & lịch bắn */}
            <div className="space-y-1 min-w-0">
              <label className="text-xs font-medium text-slate-600 block truncate">
                Chế độ gửi
              </label>
              <select
                value={activeStage.sendMode}
                onChange={(e) =>
                  updateStage(activeStage.stage, {
                    sendMode: e.target.value as JourneySendMode,
                  })
                }
                className="w-full h-9 px-2.5 border border-slate-200 rounded-lg text-xs font-semibold bg-white"
              >
                <option value="OFFSET_DAYS">Hẹn tự động theo mốc ngày</option>
                <option value="CUSTOM_DATETIME">Chọn ngày giờ cụ thể</option>
                <option value="NOW">Gửi ngay lập tức</option>
              </select>
            </div>

            {activeStage.sendMode === "OFFSET_DAYS" && (
              <div className="space-y-1 min-w-0">
                <label className="text-xs font-medium text-slate-600 block truncate">
                  Độ lệch (ngày) &amp; Giờ bắn
                </label>
                <div className="flex gap-1.5">
                  <input
                    type="number"
                    value={activeStage.offsetDays}
                    onChange={(e) =>
                      updateStage(activeStage.stage, {
                        offsetDays: Number(e.target.value),
                      })
                    }
                    className="w-16 h-9 px-2 border border-indigo-200 bg-indigo-50/30 rounded-lg text-xs font-bold text-center tabular-nums"
                  />
                  <input
                    type="time"
                    value={activeStage.sendHour}
                    onChange={(e) =>
                      updateStage(activeStage.stage, {
                        sendHour: e.target.value,
                      })
                    }
                    className="flex-1 min-w-0 h-9 px-2 border border-indigo-200 bg-indigo-50/30 rounded-lg text-xs font-semibold"
                  />
                </div>
              </div>
            )}

            {activeStage.sendMode === "CUSTOM_DATETIME" && (
              <div className="space-y-1 min-w-0">
                <label className="text-xs font-medium text-slate-600 block truncate">
                  Ngày giờ gửi cụ thể
                </label>
                <input
                  type="datetime-local"
                  value={activeStage.customDatetime}
                  onChange={(e) =>
                    updateStage(activeStage.stage, {
                      customDatetime: e.target.value,
                    })
                  }
                  className="w-full h-9 px-2.5 border border-indigo-200 rounded-lg text-xs"
                />
              </div>
            )}

            <div className="space-y-1 min-w-0">
              <label className="text-xs font-medium text-slate-600 block truncate">
                ID Mẫu ZNS
              </label>
              <input
                value={activeStage.templateId}
                onChange={(e) =>
                  updateStage(activeStage.stage, { templateId: e.target.value })
                }
                className="w-full h-9 px-3 border border-slate-200 rounded-lg font-mono text-xs sm:text-sm"
              />
            </div>
          </div>
        </div>
      )}

      {/* KHỐI 4: BẢNG MA TRẬN HỌC VIÊN x 6 GIAI ĐOẠN */}
      <div className="bg-white rounded-xl border border-slate-200/85 shadow-2xs overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200/80 flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-sm font-bold text-slate-900 mr-1">
              Ma trận Học viên ({filteredStudents.length})
            </span>

            <button
              type="button"
              onClick={() => setStatusChip("ALL")}
              className={`px-2.5 py-1 rounded-lg border text-xs font-semibold cursor-pointer ${
                statusChip === "ALL"
                  ? "bg-slate-900 text-white border-slate-900"
                  : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
              }`}
            >
              Tất cả ({students.length})
            </button>
            <button
              type="button"
              onClick={() => setStatusChip("MISSING_PHONE")}
              className={`px-2.5 py-1 rounded-lg border text-xs font-semibold cursor-pointer ${
                statusChip === "MISSING_PHONE"
                  ? "bg-amber-600 text-white border-amber-600"
                  : "bg-white text-amber-700 border-amber-200 hover:bg-amber-50"
              }`}
            >
              Thiếu SĐT ({missingPhoneCount})
            </button>
            <button
              type="button"
              onClick={() => setStatusChip("HAS_ERR")}
              className={`px-2.5 py-1 rounded-lg border text-xs font-semibold cursor-pointer ${
                statusChip === "HAS_ERR"
                  ? "bg-rose-600 text-white border-rose-600"
                  : "bg-white text-rose-700 border-rose-200 hover:bg-rose-50"
              }`}
            >
              Có lỗi gửi ({errorStudentCount})
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {students.length > 0 && (
              <button
                type="button"
                onClick={handleExportFailedExcel}
                className="h-8 px-3 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                Xuất lỗi GV
              </button>
            )}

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
            Đang tải dữ liệu khóa học &amp; ma trận ZNS...
          </div>
        ) : filteredStudents.length === 0 ? (
          <div className="p-10 text-center text-slate-400 text-sm">
            Chọn một khóa học hoặc nạp file Excel để bắt đầu quản lý lộ trình 6 giai đoạn.
          </div>
        ) : (
          <div className="overflow-x-auto max-h-[580px] overflow-y-auto">
            <table className="w-full text-xs text-left text-slate-600">
              <thead className="sticky top-0 z-10 bg-slate-50 text-[11px] font-semibold text-slate-500 uppercase border-b border-slate-200">
                <tr>
                  <th className="px-3 py-2.5 w-10 text-center">STT</th>
                  <th className="px-3 py-2.5 min-w-[160px]">Học viên</th>
                  <th className="px-3 py-2.5 whitespace-nowrap">Số điện thoại</th>
                  <th className="px-3 py-2.5 min-w-[120px]">Giáo viên</th>
                  {stages.map((st) => (
                    <th
                      key={st.stage}
                      onClick={() => setActiveStageNum(st.stage)}
                      className={`px-2 py-2.5 text-center whitespace-nowrap cursor-pointer transition-colors ${
                        st.stage === activeStageNum
                          ? "bg-indigo-50 text-indigo-800"
                          : "hover:bg-slate-100"
                      }`}
                    >
                      {st.stage}.{" "}
                      {st.stage === 1
                        ? "TT"
                        : st.stage === 2
                          ? "OL1"
                          : st.stage === 3
                            ? "OL2"
                            : st.stage === 4
                              ? "SHình"
                              : st.stage === 5
                                ? "Thi TN"
                                : "Thi SH"}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredStudents.map((s) => {
                  const hasPhone = Boolean(normalizePhoneVN(s.sdt));
                  return (
                    <tr
                      key={s.rowKey}
                      className={`hover:bg-slate-50/80 transition-colors ${
                        !hasPhone ? "bg-rose-50/20" : "bg-white"
                      }`}
                    >
                      <td className="px-3 py-2 text-center font-medium text-slate-400 tabular-nums">
                        {s.stt}
                      </td>
                      <td className="px-3 py-2">
                        <div className="font-semibold text-slate-900 leading-tight">
                          {s.name}
                        </div>
                        <div className="text-[11px] font-mono text-slate-400">
                          {s.cccd || "—"} {s.dob ? `• ${s.dob}` : ""}
                        </div>
                      </td>
                      <td className="px-3 py-2 whitespace-nowrap">
                        <input
                          type="text"
                          value={s.sdt}
                          onChange={(e) =>
                            handleInlinePhoneEdit(s.rowKey, e.target.value)
                          }
                          placeholder="Nhập SĐT..."
                          className={`w-28 h-7 px-2 rounded-md border text-xs font-mono ${
                            hasPhone
                              ? "border-slate-200 bg-slate-50/60 text-slate-800 focus:bg-white"
                              : "border-rose-300 bg-rose-50 text-rose-800 placeholder:text-rose-400"
                          }`}
                        />
                      </td>
                      <td className="px-3 py-2 text-slate-700 truncate max-w-[140px]">
                        {s.gv || "—"}
                      </td>
                      {stages.map((st) => {
                        const cell = s.stages[st.stage] || { status: "NONE" };
                        return (
                          <td key={st.stage} className="px-2 py-2 text-center">
                            <button
                              type="button"
                              onClick={() =>
                                setInspectCell({ student: s, stageNum: st.stage })
                              }
                              className="cursor-pointer hover:scale-105 transition-transform"
                              title="Bấm để xem chi tiết / gửi ngay / bỏ qua giai đoạn này"
                            >
                              {renderCellBadge(cell, st.enabled)}
                            </button>
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* MODAL XỬ LÝ NHANH 1 Ô GIAI ĐOẠN CỦA 1 HỌC VIÊN */}
      {inspectCell && (
        <div
          className="fixed inset-0 bg-slate-950/45 backdrop-blur-[1px] z-50 flex items-center justify-center p-4"
          onClick={() => setInspectCell(null)}
        >
          <div
            className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 bg-slate-900 text-white flex items-center justify-between">
              <div className="min-w-0">
                <p className="text-xs font-semibold text-indigo-300">
                  {stages.find((s) => s.stage === inspectCell.stageNum)?.label}
                </p>
                <h3 className="text-sm font-bold truncate">
                  {inspectCell.student.name}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setInspectCell(null)}
                className="p-1 text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 space-y-3 text-xs sm:text-sm">
              <div className="grid grid-cols-2 gap-2 text-xs bg-slate-50 p-3 rounded-xl border border-slate-200/80">
                <div>
                  <span className="text-slate-400 block">CCCD</span>
                  <span className="font-mono font-semibold text-slate-800">
                    {inspectCell.student.cccd || "—"}
                  </span>
                </div>
                <div>
                  <span className="text-slate-400 block">Số điện thoại</span>
                  <span className="font-mono font-semibold text-slate-800">
                    {inspectCell.student.sdt || "Thiếu SĐT"}
                  </span>
                </div>
              </div>

              {(() => {
                const cell =
                  inspectCell.student.stages[inspectCell.stageNum] || {
                    status: "NONE",
                  };
                return (
                  <div className="space-y-1 text-xs">
                    <p className="font-semibold text-slate-700">
                      Trạng thái:{" "}
                      <span className="text-indigo-700">{cell.status}</span>
                    </p>
                    {cell.scheduledTime && (
                      <p className="text-slate-600 tabular-nums">
                        Lịch hẹn:{" "}
                        <b>{formatVnIsoTimestamp(cell.scheduledTime)}</b>
                      </p>
                    )}
                    {cell.sentTime && (
                      <p className="text-emerald-700 tabular-nums">
                        Đã gửi lúc:{" "}
                        <b>{formatVnIsoTimestamp(cell.sentTime)}</b>
                      </p>
                    )}
                    {cell.errorDetail && (
                      <p className="text-rose-600 bg-rose-50 border border-rose-200 rounded-lg p-2">
                        {cell.errorDetail}
                      </p>
                    )}
                  </div>
                );
              })()}
            </div>

            <div className="px-4 py-3 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                disabled={runningAction === "cell"}
                onClick={() => handleCellAction("TOGGLE_SKIP")}
                className="h-9 px-3 bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
              >
                {inspectCell.student.stages[inspectCell.stageNum]?.status ===
                "SKIPPED" ? (
                  <>
                    <RotateCcw className="w-3.5 h-3.5 text-emerald-600" />
                    Khôi phục giai đoạn
                  </>
                ) : (
                  <>
                    <Ban className="w-3.5 h-3.5 text-slate-500" />
                    Bỏ qua / Hủy lịch chờ
                  </>
                )}
              </button>

              <button
                type="button"
                disabled={runningAction === "cell"}
                onClick={() => handleCellAction("SEND_NOW")}
                className="h-9 px-3.5 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
                Gửi ngay 1 tin
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
