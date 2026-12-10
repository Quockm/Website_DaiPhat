"use server";

import { revalidatePath } from "next/cache";
import { requireModulePermission } from "@/lib/auth";
import {
  getGraduationTheoryMaxConfig,
  listEligibleStudentsForGraduationMinutes,
  saveGraduationTheoryMaxConfigToDb,
  scanNasPortraitsForEligibleGraduationStudents,
  type GraduationMinutesStudentRow,
} from "@/lib/graduation-minutes";
import {
  DEFAULT_THEORY_MAX_SCORES,
  type TheoryMaxScoreConfig,
} from "@/lib/graduation-minutes-config";

export async function getGraduationMinutesCandidates(): Promise<{
  success: boolean;
  error?: string;
  students: GraduationMinutesStudentRow[];
  courses: Array<{ maKhoa: string; tenKhoa: string; count: number }>;
  examDates: Array<{ examDate: string; examDateDmy: string; count: number }>;
  theoryMaxScores: TheoryMaxScoreConfig;
}> {
  try {
    await requireModulePermission(["tot_nghiep", "dao_tao", "so_sach"]);
    const [data, theoryMaxScores] = await Promise.all([
      listEligibleStudentsForGraduationMinutes(),
      getGraduationTheoryMaxConfig(),
    ]);
    return {
      success: true,
      ...data,
      theoryMaxScores,
    };
  } catch (err: any) {
    console.error("[graduation-minutes] getGraduationMinutesCandidates error:", err);
    return {
      success: false,
      error:
        err?.message ||
        "Không thể tải danh sách học viên đủ điều kiện Tốt nghiệp.",
      students: [],
      courses: [],
      examDates: [],
      theoryMaxScores: { ...DEFAULT_THEORY_MAX_SCORES },
    };
  }
}

export async function saveGraduationTheoryMaxConfig(
  rawConfig: Partial<TheoryMaxScoreConfig>
): Promise<{
  success: boolean;
  error?: string;
  theoryMaxScores?: TheoryMaxScoreConfig;
}> {
  try {
    await requireModulePermission(["tot_nghiep", "dao_tao", "so_sach"]);
    const saved = await saveGraduationTheoryMaxConfigToDb(rawConfig);
    revalidatePath("/exams/graduation/minutes");
    return {
      success: true,
      theoryMaxScores: saved,
    };
  } catch (err: any) {
    console.error("[graduation-minutes] saveGraduationTheoryMaxConfig error:", err);
    return {
      success: false,
      error: err?.message || "Không thể lưu cấu hình điểm tối đa Lý thuyết.",
    };
  }
}

export async function syncGraduationMinutesPortraitsFromNas(
  filterCourseCode?: string
): Promise<{
  success: boolean;
  error?: string;
  scannedCourses?: number;
  matchedStudents?: number;
  totalStudents?: number;
  students?: GraduationMinutesStudentRow[];
  courses?: Array<{ maKhoa: string; tenKhoa: string; count: number }>;
  examDates?: Array<{ examDate: string; examDateDmy: string; count: number }>;
}> {
  try {
    await requireModulePermission(["tot_nghiep", "dao_tao", "so_sach"]);
    const summary = await scanNasPortraitsForEligibleGraduationStudents(
      filterCourseCode
    );
    const refreshed = await listEligibleStudentsForGraduationMinutes();
    return {
      success: true,
      ...summary,
      ...refreshed,
    };
  } catch (err: any) {
    console.error("[graduation-minutes] syncGraduationMinutesPortraitsFromNas error:", err);
    return {
      success: false,
      error: err?.message || "Lỗi khi quét ảnh chân dung từ NAS.",
    };
  }
}
