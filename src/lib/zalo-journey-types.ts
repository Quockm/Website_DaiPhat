export type JourneyStageNumber = 1 | 2 | 3 | 4 | 5 | 6;

export type JourneyCampaignType =
  | "TUYEN_SINH"
  | "OTO"
  | "OTO_GD2"
  | "HOC_SA_HINH"
  | "NHAC_THI_TN"
  | "NHAC_THI_SH";

export type JourneySendMode = "NOW" | "OFFSET_DAYS" | "CUSTOM_DATETIME";

export interface JourneyStageConfig {
  stage: JourneyStageNumber;
  campaignType: JourneyCampaignType;
  label: string;
  shortLabel: string;
  templateId: string;
  enabled: boolean;
  timeSource: "AUTO_SCHEDULE" | "MANUAL";
  sendMode: JourneySendMode;
  offsetDays: number;
  sendHour: string;
  customDatetime: string;
  startDateIso: string;
  endDateIso: string;
  daysAfterKg?: number;
  gxnDateIso?: string;
  maHoSoMode?: "CCCD" | "KHOA_STT";
  gioTapTrung?: string;
  noiDungTn?: string;
  diaDiemHoc?: string;
  tenSanThi?: string;
  diaDiemThi?: string;
}

export interface CourseScheduleMeta {
  id: string;
  name: string;
  hang: string;
  trungTam: string;
  tinhTrang: string;
  isMoto: boolean;
  studentCount: number;
  khaiGiang: string;
  beGiang: string;
  ltBd: string;
  ltKt: string;
  shBd: string;
  shKt: string;
  datBd: string;
  datKt: string;
  totNghiep: string;
  satHach: string;
  hasBC1: boolean;
  theDaoTaoVerified: boolean;
  hasSavedJourney: boolean;
}

export interface JourneyCellState {
  status: "NONE" | "PENDING" | "SENT" | "FAILED" | "SKIPPED";
  queueId?: number;
  historyId?: number;
  scheduledTime?: string;
  sentTime?: string;
  errorDetail?: string;
}

export interface JourneyStudentRow {
  rowKey: string;
  stt: number;
  maHoSo?: string;
  name: string;
  dob: string;
  cccd: string;
  sdt: string;
  gv: string;
  khoa?: string;
  hang?: string;
  noiDungSh?: string;
  khaiGiang?: string;
  beGiang?: string;
  ngayCapGxn?: string;
  stages: Record<JourneyStageNumber, JourneyCellState>;
}

export function createEmptyStagesRecord(): Record<
  JourneyStageNumber,
  JourneyCellState
> {
  return {
    1: { status: "NONE" },
    2: { status: "NONE" },
    3: { status: "NONE" },
    4: { status: "NONE" },
    5: { status: "NONE" },
    6: { status: "NONE" },
  };
}

export function parseAnyToIso(raw?: string | null): string {
  if (!raw) return "";
  const clean = String(raw).trim().split(/[T\s]/)[0];
  if (!clean || clean === "-") return "";
  if (/^\d{4}-\d{2}-\d{2}$/.test(clean)) return clean;

  const parts = clean.split(/[-/.]+/);
  if (parts.length === 3) {
    if (parts[0].length === 4) {
      const y = parts[0];
      const m = parts[1].padStart(2, "0");
      const d = parts[2].padStart(2, "0");
      return `${y}-${m}-${d}`;
    }
    if (parts[2].length === 4) {
      const d = parts[0].padStart(2, "0");
      const m = parts[1].padStart(2, "0");
      const y = parts[2];
      return `${y}-${m}-${d}`;
    }
  }
  return "";
}

export function isoToDmySlash(iso?: string | null): string {
  if (!iso) return "";
  const norm = parseAnyToIso(iso);
  if (!norm) return "";
  const [y, m, d] = norm.split("-");
  return `${d}/${m}/${y}`;
}

export function isoToDmyDash(iso?: string | null): string {
  if (!iso) return "";
  const norm = parseAnyToIso(iso);
  if (!norm) return "";
  const [y, m, d] = norm.split("-");
  return `${d}-${m}-${y}`;
}

export function addDaysToIso(iso: string, days: number): string {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return "";
  const [y, m, d] = iso.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  if (isNaN(dt.getTime())) return "";
  const ny = dt.getUTCFullYear();
  const nm = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const nd = String(dt.getUTCDate()).padStart(2, "0");
  return `${ny}-${nm}-${nd}`;
}

export const DEFAULT_STUDY_ADDRESS =
  "209 Nguyễn Thị Đành, Xã Tân Thới Hiệp, Thành Phố Hồ Chí Minh";
export const DEFAULT_EXAM_YARD = "Trung tâm SHLX Hóc Môn";
export const DEFAULT_EXAM_ADDRESS =
  "1968/10 Lê Quang Đạo, Ấp 10, Hóc Môn, Hồ Chí Minh";

export function buildDefaultJourneyStages(
  course: CourseScheduleMeta | null,
  tplConfig: any,
  todayIso: string,
  preset?: "OTO_FULL" | "MOTO_BASIC"
): JourneyStageConfig[] {
  const isMoto = preset ? preset === "MOTO_BASIC" : Boolean(course?.isMoto);
  const kgIso = parseAnyToIso(course?.khaiGiang);
  const bgIso = parseAnyToIso(course?.beGiang);
  const ltBdIso = parseAnyToIso(course?.ltBd);
  const ltKtIso = parseAnyToIso(course?.ltKt);
  const shBdIso = parseAnyToIso(course?.shBd);
  const shKtIso = parseAnyToIso(course?.shKt);
  const tnIso = parseAnyToIso(course?.totNghiep);
  const shExamIso = parseAnyToIso(course?.satHach);

  const gd1Ready = course ? course.hasBC1 || course.theDaoTaoVerified : true;
  const gd3StartIso = kgIso ? addDaysToIso(kgIso, 19) : "";
  const fallbackHour = "08:00";

  return [
    {
      stage: 1,
      campaignType: "TUYEN_SINH",
      label: "1. Thông báo Trúng tuyển",
      shortLabel: "1. Trúng tuyển",
      templateId: String(tplConfig?.TemplateID_Admission || "631653"),
      enabled: gd1Ready,
      timeSource: "AUTO_SCHEDULE",
      sendMode: "OFFSET_DAYS",
      offsetDays: -1,
      sendHour: fallbackHour,
      customDatetime: `${kgIso ? addDaysToIso(kgIso, -1) : todayIso}T${fallbackHour}`,
      startDateIso: kgIso,
      endDateIso: "",
      maHoSoMode: "CCCD",
    },
    {
      stage: 2,
      campaignType: "OTO",
      label: "2. Học Online v1 (HP1)",
      shortLabel: "2. Online v1",
      templateId: String(tplConfig?.TemplateID_Oto || "592002"),
      enabled: !isMoto,
      timeSource: "AUTO_SCHEDULE",
      sendMode: "OFFSET_DAYS",
      offsetDays: 0,
      sendHour: fallbackHour,
      customDatetime: `${ltBdIso || kgIso || todayIso}T${fallbackHour}`,
      startDateIso: ltBdIso || kgIso,
      endDateIso: ltKtIso || (kgIso ? addDaysToIso(kgIso, 19) : "") || bgIso,
    },
    {
      stage: 3,
      campaignType: "OTO_GD2",
      label: "3. Học Online v2 (HP2)",
      shortLabel: "3. Online v2",
      templateId: String(tplConfig?.TemplateID_Oto_Stage2 || "591528"),
      enabled: !isMoto,
      timeSource: "AUTO_SCHEDULE",
      sendMode: "OFFSET_DAYS",
      offsetDays: 0,
      sendHour: fallbackHour,
      customDatetime: `${gd3StartIso || todayIso}T${fallbackHour}`,
      startDateIso: gd3StartIso,
      endDateIso: bgIso,
      daysAfterKg: 19,
    },
    {
      stage: 4,
      campaignType: "HOC_SA_HINH",
      label: "4. Thông báo Học Sa hình",
      shortLabel: "4. Học Sa hình",
      templateId: String(tplConfig?.TemplateID_SaHinh || "681215"),
      enabled: !isMoto && Boolean(shBdIso),
      timeSource: "AUTO_SCHEDULE",
      sendMode: "OFFSET_DAYS",
      offsetDays: -1,
      sendHour: fallbackHour,
      customDatetime: `${shBdIso ? addDaysToIso(shBdIso, -1) : todayIso}T${fallbackHour}`,
      startDateIso: shBdIso,
      endDateIso: shKtIso,
      diaDiemHoc: DEFAULT_STUDY_ADDRESS,
    },
    {
      stage: 5,
      campaignType: "NHAC_THI_TN",
      label: "5. Thông báo Thi Tốt nghiệp",
      shortLabel: "5. Thi Tốt nghiệp",
      templateId: String(tplConfig?.TemplateID_Exam_TN || "681200"),
      enabled: !isMoto && Boolean(tnIso),
      timeSource: "AUTO_SCHEDULE",
      sendMode: "OFFSET_DAYS",
      offsetDays: -2,
      sendHour: fallbackHour,
      customDatetime: `${tnIso ? addDaysToIso(tnIso, -2) : todayIso}T${fallbackHour}`,
      startDateIso: tnIso,
      endDateIso: "",
      gioTapTrung: "06:30",
      noiDungTn: "Lý thuyết & Thực hành",
      diaDiemThi: DEFAULT_EXAM_ADDRESS,
    },
    {
      stage: 6,
      campaignType: "NHAC_THI_SH",
      label: "6. Thông báo Thi Sát hạch v2",
      shortLabel: "6. Thi Sát hạch",
      templateId: String(tplConfig?.TemplateID_Exam_SH || "591410"),
      enabled: Boolean(shExamIso),
      timeSource: "AUTO_SCHEDULE",
      sendMode: "OFFSET_DAYS",
      offsetDays: -2,
      sendHour: fallbackHour,
      customDatetime: `${shExamIso ? addDaysToIso(shExamIso, -2) : todayIso}T${fallbackHour}`,
      startDateIso: shExamIso,
      endDateIso: bgIso,
      gxnDateIso: tnIso,
      gioTapTrung: "06:30",
      diaDiemHoc: DEFAULT_STUDY_ADDRESS,
      tenSanThi: DEFAULT_EXAM_YARD,
      diaDiemThi: DEFAULT_EXAM_ADDRESS,
    },
  ];
}

export function computeStageScheduledIso(stage: JourneyStageConfig): string {
  if (stage.sendMode === "NOW") return "";
  if (stage.sendMode === "CUSTOM_DATETIME") {
    const raw = (stage.customDatetime || "").trim();
    if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(raw)) return "";
    return `${raw.slice(0, 16)}:00`;
  }
  const anchor = parseAnyToIso(stage.startDateIso);
  if (!anchor) return "";
  const targetDay = addDaysToIso(anchor, Number(stage.offsetDays || 0));
  if (!targetDay) return "";
  const hour = /^\d{2}:\d{2}$/.test(stage.sendHour || "")
    ? stage.sendHour
    : "08:00";
  return `${targetDay}T${hour}:00`;
}

export function formatScheduledDisplay(isoDatetime: string): string {
  if (!isoDatetime) return "";
  const [datePart, timePart] = isoDatetime.split("T");
  if (!datePart) return "";
  const dmy = isoToDmyDash(datePart);
  const hhmm = (timePart || "08:00").slice(0, 5);
  return `${dmy} ${hhmm}`;
}

export function buildTemplateDataForJourneyStage(
  stage: JourneyStageConfig,
  student: JourneyStudentRow,
  courseName: string,
  courseHang: string,
  allStages: JourneyStageConfig[]
): Record<string, any> {
  const effectiveKhoa = (student.khoa || courseName || "").trim();
  const effectiveHang = (student.hang || courseHang || "").trim();
  const gd1 = allStages.find((s) => s.stage === 1);
  const gd3 = allStages.find((s) => s.stage === 3);
  const gd4 = allStages.find((s) => s.stage === 4);
  const gd5 = allStages.find((s) => s.stage === 5);

  const computedMaHoSo = (() => {
    if (student.maHoSo && student.maHoSo.trim()) return student.maHoSo.trim();
    if (stage.maHoSoMode === "CCCD" && student.cccd) return student.cccd;
    return `${effectiveKhoa || "HS"}-${String(student.stt).padStart(3, "0")}`;
  })();

  if (stage.campaignType === "TUYEN_SINH") {
    const kgDmy = isoToDmySlash(stage.startDateIso) || student.khaiGiang || "";
    return {
      ten_hoc_vien: student.name,
      khoa_hoc: effectiveKhoa,
      ten_khoa_hoc: effectiveKhoa,
      hang_gplx: effectiveHang,
      hang: effectiveHang,
      ngay_khai_giang: kgDmy,
      ma_ho_so: computedMaHoSo,
      cccd: student.cccd,
      ngay_sinh: student.dob,
    };
  }

  if (stage.campaignType === "OTO" || stage.campaignType === "OTO_GD2") {
    return {
      ten_hoc_vien: student.name,
      ten_khoa_hoc: effectiveKhoa,
      cccd: student.cccd,
      hang: effectiveHang,
      ngay_bat_dau: isoToDmySlash(stage.startDateIso),
      ngay_ket_thuc: isoToDmySlash(stage.endDateIso),
    };
  }

  if (stage.campaignType === "HOC_SA_HINH") {
    return {
      ten_hoc_vien: student.name,
      ten_khoa_hoc: effectiveKhoa,
      dia_diem_hoc: stage.diaDiemHoc || DEFAULT_STUDY_ADDRESS,
      cccd: student.cccd,
      ngay_sinh: student.dob,
      hang_dao_tao: effectiveHang,
      tu_ngay: isoToDmySlash(stage.startDateIso),
      den_ngay: isoToDmySlash(stage.endDateIso),
    };
  }

  if (stage.campaignType === "NHAC_THI_TN") {
    return {
      ten_hoc_vien: student.name,
      ten_khoa_hoc: effectiveKhoa,
      dia_diem_thi: stage.diaDiemThi || DEFAULT_EXAM_ADDRESS,
      cccd: student.cccd,
      ngay_sinh: student.dob,
      hang_dao_tao: effectiveHang,
      ngay_thi: isoToDmySlash(stage.startDateIso),
      gio_tap_trung: stage.gioTapTrung || "06:30",
      noi_dung_tn: (
        student.noiDungSh ||
        stage.noiDungTn ||
        "Lý thuyết & Thực hành"
      ).slice(0, 30),
    };
  }

  // NHAC_THI_SH (591410)
  const ngayThiDmy = isoToDmySlash(stage.startDateIso);
  const kgDmy = isoToDmySlash(gd1?.startDateIso) || student.khaiGiang || "";
  const bgDmy =
    isoToDmySlash(stage.endDateIso || gd3?.endDateIso) || student.beGiang || "";
  const gxnDmy =
    isoToDmySlash(stage.gxnDateIso || gd5?.startDateIso) ||
    student.ngayCapGxn ||
    "";

  return {
    ten_hoc_vien: student.name,
    ten_khoa_hoc: effectiveKhoa,
    ngay_khai_giang: kgDmy,
    dia_diem_hoc:
      stage.diaDiemHoc || gd4?.diaDiemHoc || DEFAULT_STUDY_ADDRESS,
    hang_dao_tao: effectiveHang,
    ngay_be_giang: bgDmy,
    ngay_cap_gxn: gxnDmy,
    dia_diem_thi: stage.diaDiemThi || DEFAULT_EXAM_ADDRESS,
    thoi_gian_tap_trung: `${stage.gioTapTrung || "06:30"} ${ngayThiDmy}`.trim(),
    ngay_thi_sat_hach: ngayThiDmy,
    ten_san_thi: stage.tenSanThi || DEFAULT_EXAM_YARD,
    cccd: student.cccd,
    ngay_sinh: student.dob,
  };
}
