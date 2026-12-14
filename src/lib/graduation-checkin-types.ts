export type GraduationPaperWidth = "K80" | "K58";
export type GraduationPaymentMethod = "CASH" | "TRANSFER" | "EXEMPT";
export type GraduationApproveStatus = "NONE" | "PENDING" | "APPROVED" | "ERROR";
export type GraduationParallelPart = "LUAT" | "HINH";
export type GraduationCandidateType = "NEW" | "ABSENT" | "FAILED";

export interface GraduationRankFeeMap {
  B01: number;
  B: number;
  C1: number;
  C: number;
  D_E: number;
}

export interface GraduationFeeConfig {
  newAndAbsentFee: number;
  failedRetakeFee: number;
  newExamFees: GraduationRankFeeMap;
  retakeExamFees: GraduationRankFeeMap;
  paperWidth: GraduationPaperWidth;
  defaultPaymentMethod: "CASH" | "TRANSFER";
  receiptTitle: string;
  receiptFooterNote: string;
  bankBin: string;
  bankName: string;
  bankAccountNo: string;
  bankAccountName: string;
}

export const DEFAULT_GRADUATION_FEE_CONFIG: GraduationFeeConfig = {
  newAndAbsentFee: 100000,
  failedRetakeFee: 0,
  newExamFees: {
    B01: 100000,
    B: 100000,
    C1: 100000,
    C: 100000,
    D_E: 100000,
  },
  retakeExamFees: {
    B01: 0,
    B: 0,
    C1: 0,
    C: 0,
    D_E: 0,
  },
  paperWidth: "K80",
  defaultPaymentMethod: "CASH",
  receiptTitle: "BIÊN LAI DỰ THI TỐT NGHIỆP",
  receiptFooterNote:
    "Học viên giữ biên lai này để nộp hồ sơ & dự thi song song Luật / Hình.",
  bankBin: "970418",
  bankName: "BIDV - CN Hóc Môn",
  bankAccountNo: "8838367880",
  bankAccountName: "NGUYEN THI THANH DANG",
};

export interface GraduationExamDateOption {
  isoDate: string; // YYYY-MM-DD
  displayDate: string; // DD-MM-YYYY
  title: string;
  studentCount: number;
  checkedInCount: number;
}

export interface GraduationCheckinStudentDto {
  cccd: string;
  stt: number;
  sttPadded: string;
  sbd: string;
  maDk: string;
  name: string;
  dob: string;
  hang: string;
  displayHang: string;
  maKhoa: string;
  tenKhoa: string;
  gv: string;
  isRetake: boolean;
  candidateType: GraduationCandidateType;
  prevVrResult: string;
  examDateIso: string;
  examDateDisplay: string;
  // 4 điều kiện hồ sơ Tốt nghiệp Ô tô
  has5PdfLt: boolean;
  hasFileDat: boolean;
  hasFileMp: boolean;
  hasXangDau: boolean;
  isEligible: boolean;
  missingReasons: string[];
  // Ảnh chân dung 3x4
  hasPhoto: boolean;
  photoUrl: string | null;
  // Kết quả chấm điểm (nếu đã chấm)
  kqFinal: string;
  // Trạng thái Check-in & Duyệt hồ sơ trên Máy Admin
  checkedIn: boolean;
  checkinTime: string;
  approveStatus: GraduationApproveStatus;
  approveTime: string;
  approvedBy: string;
  errorNote: string;
  // Trạng thái thi song song Hình & Luật (không chặn chéo thứ tự)
  luatChecked: boolean;
  luatTime: string;
  hinhChecked: boolean;
  hinhTime: string;
  // Biên lai nhiệt (Bill nhỏ) & Tính tiền ngày thi Tốt nghiệp
  billNo: string;
  feeAmount: number;
  suggestedFeeAmount: number;
  paymentMethod: GraduationPaymentMethod;
  billNote: string;
  billPrintedCount: number;
  billPrintedAt: string;
  cashierBy: string;
  billCancelled: boolean;
}

export interface GraduationCheckinStatsDto {
  totalStudents: number;
  checkedInCount: number;
  pendingApproveCount: number;
  approvedCount: number;
  errorCount: number;
  absentCount: number;
  luatCount: number;
  hinhCount: number;
  bothParallelCount: number;
  activeBillsCount: number;
  cancelledBillsCount: number;
  totalRevenue: number;
  cashRevenue: number;
  transferRevenue: number;
  exemptCount: number;
}

export interface GraduationCheckinLogDto {
  id: number;
  examDateIso: string;
  cccd: string;
  stt: number;
  studentName: string;
  actionType: string;
  detail: string;
  feeDelta: number;
  actor: string;
  createdAtDisplay: string;
}

export interface GraduationCheckinSnapshotDto {
  status: "success" | "error";
  message?: string;
  activeExamDateIso: string;
  activeExamDateDisplay: string;
  updatedAt: string;
  feeConfig: GraduationFeeConfig;
  examDateOptions: GraduationExamDateOption[];
  students: GraduationCheckinStudentDto[];
  stats: GraduationCheckinStatsDto;
  recentLogs: GraduationCheckinLogDto[];
}

export type GraduationScanOutcome =
  | "NEW_CHECKIN"
  | "ALREADY_CHECKED_IN"
  | "AMBIGUOUS"
  | "NOT_FOUND";

export interface GraduationScanCandidateDto {
  cccd: string;
  stt: number;
  name: string;
  dob: string;
  hang: string;
  maKhoa: string;
  checkedIn: boolean;
}

export interface GraduationScanResponseDto {
  status: "success" | "error";
  outcome: GraduationScanOutcome;
  message: string;
  shouldAutoPrintBill: boolean;
  student?: GraduationCheckinStudentDto;
  candidates?: GraduationScanCandidateDto[];
}
