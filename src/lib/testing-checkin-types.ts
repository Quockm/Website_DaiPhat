import type {
  CheckinItem,
  CheckinStatusEntry,
  SupervisionStudent,
} from "@/lib/testing-utils";
import type {
  TestingCatalogItem,
  TestingExamDateOption,
  TestingStudentQrItem,
} from "@/lib/testing-minutes-config";

export type CheckinBoardMode =
  | "oto-daiphat"
  | "oto-tienthanh"
  | "oto-all"
  | "moto"
  | "moto-a1";

export type GateStationMode = "LT" | "TH";
export type GateStationDirection = "UP" | "DOWN";

export interface CheckinModeOption {
  id: CheckinBoardMode;
  label: string;
  shortLabel: string;
  col1Title: string;
  col2Title: string;
  description: string;
}

export const CHECKIN_BOARD_MODES: CheckinModeOption[] = [
  {
    id: "oto-daiphat",
    label: "Ô tô • Đại Phát",
    shortLabel: "Ô tô ĐP",
    col1Title: "MỚI & LẠI 3 MÔN",
    col2Title: "SH LẠI (1–2 MÔN)",
    description: "Ô tô Đại Phát (chia Hồ sơ mới/3 môn & SH lại 1–2 môn)",
  },
  {
    id: "oto-tienthanh",
    label: "Ô tô • Tiến Thành",
    shortLabel: "Ô tô TT",
    col1Title: "MỚI & LẠI 3 MÔN",
    col2Title: "SH LẠI (1–2 MÔN)",
    description: "Ô tô Tiến Thành / Đơn vị liên kết (chia Mới & SH lại)",
  },
  {
    id: "oto-all",
    label: "Ô tô • Đa Đơn Vị",
    shortLabel: "Ô tô Tổng",
    col1Title: "ĐẠI PHÁT",
    col2Title: "TIẾN THÀNH & ĐV KHÁC",
    description: "Ô tô tổng hợp cả Đại Phát và Tiến Thành song song",
  },
  {
    id: "moto",
    label: "Mô tô • A1 & A",
    shortLabel: "Mô tô A1+A",
    col1Title: "HỒ SƠ MỚI",
    col2Title: "VẮNG RỚT (THI LẠI)",
    description: "Mô tô hạng A1 & A (chia Hồ sơ mới & Vắng rớt)",
  },
  {
    id: "moto-a1",
    label: "Mô tô • Chỉ A1",
    shortLabel: "Chỉ A1",
    col1Title: "HỒ SƠ MỚI (A1)",
    col2Title: "VẮNG RỚT (A1)",
    description: "Chỉ hiển thị thí sinh Mô tô hạng A1",
  },
];

export interface LiveCheckinStudentDto extends SupervisionStudent {
  shortSchool: string;
  hasPortrait: boolean;
  qrReady: boolean;
  qrItems: TestingStudentQrItem[];
}

export interface LiveCheckinBoardDto {
  lt_pending: CheckinItem[];
  lt_done: CheckinItem[];
  lt_error: CheckinItem[];
  th_pending: CheckinItem[];
  th_done: CheckinItem[];
  th_error: CheckinItem[];
  stats: {
    hs: number;
    scan: number;
    done: number;
    vang: number;
  };
}

export interface LiveCheckinSnapshotDto {
  status: "success" | "error";
  message?: string;
  engineMode: "SQL_DIRECT";
  dbConnected: boolean;
  activeExamDate: string; // Display DD-MM-YYYY
  activeExamDateIso: string; // Canonical YYYY-MM-DD
  updatedAt: string;
  students: LiveCheckinStudentDto[];
  checkin: LiveCheckinBoardDto;
  status_map: Record<string, Record<string, CheckinStatusEntry>>;
  donViItems: TestingCatalogItem[];
  examDateOptions: TestingExamDateOption[];
}

export type GateScanOutcome =
  | "SUCCESS"
  | "ALREADY_SCANNED"
  | "CROSS_STATION_BLOCKED"
  | "AMBIGUOUS"
  | "NOT_FOUND";

export interface GateScanResponseDto {
  status: "success" | "error";
  outcome: GateScanOutcome;
  message: string;
  student?: LiveCheckinStudentDto;
  item?: CheckinItem;
  candidates?: Array<{
    cccd: string;
    stt: string;
    sbd: string;
    name: string;
    dob: string;
    hang: string;
  }>;
}
