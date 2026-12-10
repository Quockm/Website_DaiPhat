export interface DecisionTemplateMeta {
  id: string;
  stage: "1. Mở khóa" | "2. Đào tạo & BC1";
  name: string;
  template?: string;
  optional?: boolean;
}

export const REQUIRED_DECISION_COUNT = 5;

export const DECISION_TEMPLATES: DecisionTemplateMeta[] = [
  {
    id: "Thong_Bao_Chieu_Sinh",
    stage: "1. Mở khóa",
    name: "1. Thông báo chiêu sinh",
    template: "Thong_Bao_Chieu_Sinh.docx",
  },
  {
    id: "Quyet_Dinh_Mo_Khoa",
    stage: "1. Mở khóa",
    name: "2. Quyết định mở khóa đào tạo",
    template: "Quyet_Dinh_Mo_Khoa.docx",
  },
  {
    id: "Bao_Cao_Mo_Khoa",
    stage: "1. Mở khóa",
    name: "3. Báo cáo mở khóa / Tiếp nhận BC mở khóa",
    template: "Bao_Cao_Mo_Khoa.docx",
  },
  {
    id: "Ke_Hoach_Dao_Tao",
    stage: "2. Đào tạo & BC1",
    name: "4. Kế hoạch & Tiến độ đào tạo khóa",
  },
  {
    id: "BC1_Ho_So_Khoa",
    stage: "2. Đào tạo & BC1",
    name: "5. Báo cáo BC1 / ĐKKH & Danh sách HV nộp Sở",
  },
  {
    id: "KH_Bo_Sung_Dieu_Chinh",
    stage: "2. Đào tạo & BC1",
    name: "6. QĐ / Kế hoạch ĐT bổ sung Xe, GV, DAT (Nếu có)",
    optional: true,
  },
];

export interface CourseChecklistState {
  hasBC1: boolean;
  hasBC2: boolean;
  quyetDinhVerified: boolean;
  giaoAnVerified: boolean;
  soLenLopLT: boolean;
  soThucHanh: boolean;
  soDiemDanh: boolean;
  soCapChungChi: boolean;
  hopDongVerified: boolean;
  theDaoTaoVerified: boolean;
  ghiChu: string;
  updatedBy: string;
  updatedAt: string;
}

export interface CourseChecklistInput {
  maKhoa: string;
  hasBC1: boolean;
  hasBC2: boolean;
  quyetDinhVerified: boolean;
  giaoAnVerified: boolean;
  soLenLopLT: boolean;
  soThucHanh: boolean;
  soDiemDanh: boolean;
  soCapChungChi: boolean;
  hopDongVerified: boolean;
  theDaoTaoVerified: boolean;
  ghiChu: string;
}

export interface CourseRecordsRow {
  maKhoa: string;
  tenKhoa: string;
  hang: string;
  trungTam: string;
  tinhTrang: string;
  phaseState: "UPCOMING" | "ACTIVE" | "GRADUATED";
  isMoto: boolean;
  khaiGiang: string;
  beGiang: string;
  totNghiep: string;
  satHach: string;
  kgTs: number | null;
  bgTs: number | null;
  siSo: number;
  luuLuong: number;
  gvCount: number;
  xeCount: number;
  hasStages: boolean;
  decisionsCount: number;
  uploadedDecisionFiles: number;
  matchedDecisionIds: string[];
  hasBaoCaoMoKhoaFile: boolean;
  hasLessonPlanZip: boolean;
  giaoAnPrintCount: number;
  contractsPrinted: number;
  receiptsPrinted: number;
  liquidationsPrinted: number;
  checklist: CourseChecklistState;
  pillars: {
    decisionsDone: boolean;
    reportsDone: boolean;
    reportsDoneCount: number;
    lessonPlanDone: boolean;
    hasAllocationOk: boolean;
    logbooksDone: boolean;
    logbooksDoneCount: boolean | number;
    contractsDone: boolean;
    cardsDone: boolean;
  };
  completedPillars: number;
  completionPercent: number;
  isComplete: boolean;
  isUrgentMissing: boolean;
  missingItems: string[];
}
