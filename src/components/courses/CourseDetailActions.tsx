"use client";

import React, { useState } from "react";
import Link from "next/link";
import { CalendarDays, Car, ClipboardCheck, Edit, FileText, Share2 } from "lucide-react";
import EditCourseModal, {
  type EditableCourseValues,
} from "@/components/courses/EditCourseModal";
import CourseDecisionExportModal from "@/components/courses/CourseDecisionExportModal";
import CourseShareModal from "@/components/courses/CourseShareModal";
import { ActionMenu } from "@/components/ui/action-menu";

export interface CourseDetailScheduleData {
  MaKH: string;
  TenKH: string;
  HangXe: string;
  LuuLuong: number;
  TrungTam: string;
  TinhTrang: string;
  GhiChu?: string;
  KhaiGiang: string;
  BeGiang: string;
  TotNghiep?: string;
  SatHach: string;
  TongNgay?: string;
  LtBD?: string;
  LtKT?: string;
  ShBD?: string;
  ShKT?: string;
  CbBD?: string;
  CbKT?: string;
  DatBD?: string;
  DatKT?: string;
}

function mapDetailToEditable(c: CourseDetailScheduleData): EditableCourseValues {
  return {
    id: c.MaKH,
    name: c.TenKH || c.MaKH,
    hangXe: c.HangXe || "B-SS",
    hv: Number(c.LuuLuong) || 0,
    trungTam: c.TrungTam || "Đại Phát",
    rawStatus: c.TinhTrang || "Đang đào tạo",
    ghiChu: c.GhiChu || "",
    khaiGiang: c.KhaiGiang || "",
    beGiang: c.BeGiang || "",
    totNghiep: c.TotNghiep || "",
    satHach: c.SatHach || "",
    tongNgay: c.TongNgay || "",
    lt: { bd: c.LtBD || "", kt: c.LtKT || "" },
    sh: { bd: c.ShBD || "", kt: c.ShKT || "" },
    cb: { bd: c.CbBD || "", kt: c.CbKT || "" },
    dat: { bd: c.DatBD || "", kt: c.DatKT || "" },
  };
}

export default function CourseDetailActions({
  course,
  compact = false,
}: {
  course: CourseDetailScheduleData;
  compact?: boolean;
}) {
  const [editing, setEditing] = useState<EditableCourseValues | null>(null);
  const [openDecisionModal, setOpenDecisionModal] = useState(false);
  const [openShareModal, setOpenShareModal] = useState(false);

  if (compact) {
    return (
      <>
        <button
          type="button"
          onClick={() => setEditing(mapDetailToEditable(course))}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200/80 text-xs font-bold transition-colors cursor-pointer"
        >
          <Edit className="w-3.5 h-3.5" />
          <span>Sửa ngày đào tạo</span>
        </button>
        <EditCourseModal course={editing} onClose={() => setEditing(null)} />
      </>
    );
  }

  return (
    <>
      <div className="flex flex-wrap items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={() => setEditing(mapDetailToEditable(course))}
          className="h-9 inline-flex items-center gap-2 bg-indigo-600 hover:bg-indigo-700 text-white px-4 rounded-lg text-xs sm:text-sm font-bold transition-colors shadow-xs cursor-pointer whitespace-nowrap"
        >
          <CalendarDays className="w-4 h-4 shrink-0" />
          <span>Chỉnh sửa Ngày &amp; Khóa</span>
        </button>

        <Link
          href={`/allocations?courseId=${encodeURIComponent(course.MaKH)}`}
          className="h-9 inline-flex items-center gap-2 bg-white hover:bg-teal-50 text-teal-800 border border-teal-200 hover:border-teal-300 px-3.5 rounded-lg text-xs sm:text-sm font-bold transition-colors shadow-2xs whitespace-nowrap"
        >
          <Car className="w-4 h-4 text-teal-600 shrink-0" />
          <span>Phân công Xe &amp; GV</span>
        </Link>

        <ActionMenu
          label="Thao tác khác"
          size="md"
          items={[
            {
              key: "export-qd",
              label: "Xuất QĐ Mở Khóa (.docx)",
              icon: <FileText className="w-4 h-4 text-emerald-600" />,
              tone: "success",
              onClick: () => setOpenDecisionModal(true),
            },
            {
              key: "share-gv",
              label: "Chia sẻ Link cho Giáo viên",
              icon: <Share2 className="w-4 h-4 text-sky-600" />,
              onClick: () => setOpenShareModal(true),
            },
            {
              key: "records",
              label: "Theo dõi Sổ Sách khóa học",
              icon: <ClipboardCheck className="w-4 h-4 text-indigo-600" />,
              tone: "primary",
              href: `/courses/records-tracking?course=${encodeURIComponent(course.MaKH)}`,
              dividerBefore: true,
            },
          ]}
        />
      </div>

      <EditCourseModal course={editing} onClose={() => setEditing(null)} />
      <CourseDecisionExportModal
        open={openDecisionModal}
        maKhoa={course.MaKH}
        onClose={() => setOpenDecisionModal(false)}
      />
      <CourseShareModal
        open={openShareModal}
        initialCourseSuffix={course.MaKH}
        courses={[
          {
            id: course.MaKH,
            name: course.TenKH || course.MaKH,
            hangXe: course.HangXe,
            trungTam: course.TrungTam,
            khaiGiang: course.KhaiGiang,
            beGiang: course.BeGiang,
            totNghiep: course.TotNghiep,
            satHach: course.SatHach,
            lt: { bd: course.LtBD || "", kt: course.LtKT || "" },
            sh: { bd: course.ShBD || "", kt: course.ShKT || "" },
            cb: { bd: course.CbBD || "", kt: course.CbKT || "" },
            dat: { bd: course.DatBD || "", kt: course.DatKT || "" },
          },
        ]}
        canManageBaseCode
        onClose={() => setOpenShareModal(false)}
      />
    </>
  );
}
