export interface DecisionTemplateMeta {
  id: string;
  stage: "1. Mở khóa" | "2. Tổ chức thi" | "3. Xét tốt nghiệp";
  name: string;
}

export const DECISION_TEMPLATES: DecisionTemplateMeta[] = [
  { id: "Bao_Cao_Mo_Khoa", stage: "1. Mở khóa", name: "Báo cáo mở khóa đào tạo" },
  { id: "Quyet_Dinh_Mo_Khoa", stage: "1. Mở khóa", name: "Quyết định mở khóa" },
  { id: "Thong_Bao_Chieu_Sinh", stage: "1. Mở khóa", name: "Thông báo chiêu sinh" },
  { id: "11_0_Bia_Quyet_Dinh", stage: "2. Tổ chức thi", name: "11.0 Bìa Quyết định" },
  { id: "11_1_QD_Thanh_Lap_Hoi_Dong", stage: "2. Tổ chức thi", name: "11.1 QĐ thành lập Hội đồng xét HTKH" },
  { id: "11_2_QD_Ban_Chuc_Nang", stage: "2. Tổ chức thi", name: "11.2 QĐ Ban chức năng, phân công" },
  { id: "11_4_QD_Cong_Nhan_Du_DK", stage: "2. Tổ chức thi", name: "11.4 QĐ công nhận đủ điều kiện thi" },
  { id: "11_5_TB_Ky_Tot_Nghiep", stage: "2. Tổ chức thi", name: "11.5 Thông báo kỳ tốt nghiệp" },
  { id: "11_3_BB_Hop_Hoi_Dong_Lan_1", stage: "3. Xét tốt nghiệp", name: "11.3 Biên bản họp Hội đồng lần 1" },
  { id: "11_6_BB_Hop_Hoi_Dong_Lan_2", stage: "3. Xét tốt nghiệp", name: "11.6 Biên bản họp Hội đồng lần 2" },
  { id: "11_7_BB_Tong_Hop_Ket_Qua", stage: "3. Xét tốt nghiệp", name: "11.7 Biên bản tổng hợp kết quả" },
  { id: "11_9_QD_Cong_Nhan_Va_Cap_Giay", stage: "3. Xét tốt nghiệp", name: "11.8/11.9 QĐ công nhận KQ & cấp giấy" },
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
