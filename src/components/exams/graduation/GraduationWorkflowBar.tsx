"use client";

import React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Upload,
  FileCheck,
  FileText,
  Users,
  ClipboardCheck,
  Edit3,
  BarChart3,
  ChevronRight,
} from "lucide-react";

const STEPS = [
  {
    step: 1,
    href: "/exams/graduation/upload",
    label: "1. Nạp dữ liệu & Upload",
    shortDesc: "Chỉ hạng Ô tô • Khóa / Excel",
    icon: Upload,
  },
  {
    step: 2,
    href: "/exams/graduation/eligibility",
    label: "2. Phòng chờ Xét ĐK",
    shortDesc: "Duyệt HS & Xếp lịch",
    icon: FileCheck,
  },
  {
    step: 3,
    href: "/exams/graduation/minutes",
    label: "3. Biên bản Tốt nghiệp",
    shortDesc: "Chèn TT & Ảnh 3x4",
    icon: FileText,
  },
  {
    step: 4,
    href: "/exams/graduation/students",
    label: "4. Danh sách dự thi",
    shortDesc: "Chuẩn STT & Nhắc Zalo",
    icon: Users,
  },
  {
    step: 5,
    href: "/exams/graduation/checkin",
    label: "5. Checkin & In Bill TN",
    shortDesc: "Quét CCCD • Bill • Duyệt STT",
    icon: ClipboardCheck,
  },
  {
    step: 6,
    href: "/exams/graduation/scores",
    label: "6. Nhập điểm & Xét KQ",
    shortDesc: "Dò STT • Tự tính Đạt/Rớt",
    icon: Edit3,
  },
  {
    step: 7,
    href: "/exams/graduation/stats",
    label: "7. Thống kê & Chuyển SH",
    shortDesc: "Đẩy Đạt → SH • Rớt → VR",
    icon: BarChart3,
  },
];

export function GraduationWorkflowBar() {
  const pathname = usePathname();

  return (
    <div className="mb-4 bg-white rounded-xl border border-slate-200/85 shadow-2xs p-2 overflow-x-auto">
      <div className="flex items-center gap-1 min-w-max">
        {STEPS.map((item, idx) => {
          const Icon = item.icon;
          const active = pathname?.startsWith(item.href);
          return (
            <React.Fragment key={item.href}>
              <Link
                href={item.href}
                className={`flex items-center gap-2.5 px-3 py-2 rounded-lg transition-all ${
                  active
                    ? "bg-indigo-600 text-white shadow-xs"
                    : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                }`}
              >
                <div
                  className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
                    active
                      ? "bg-white/20 text-white"
                      : "bg-slate-100 text-slate-600"
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                </div>
                <div className="leading-tight">
                  <div className="text-xs font-extrabold whitespace-nowrap">
                    {item.label}
                  </div>
                  <div
                    className={`text-[10.5px] whitespace-nowrap ${
                      active ? "text-indigo-100" : "text-slate-400"
                    }`}
                  >
                    {item.shortDesc}
                  </div>
                </div>
              </Link>
              {idx < STEPS.length - 1 && (
                <ChevronRight className="w-3.5 h-3.5 text-slate-300 shrink-0" />
              )}
            </React.Fragment>
          );
        })}
      </div>
    </div>
  );
}
