"use client";

import React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  FileCheck,
  Users,
  History,
  FileSpreadsheet,
  ChevronRight,
} from "lucide-react";

const STEPS = [
  {
    step: 1,
    href: "/exams/testing/eligibility",
    matchPrefixes: ["/exams/testing/eligibility"],
    label: "1. Xét điều kiện dự thi",
    shortDesc: "Ô tô & Mô tô • Xếp lịch SH",
    icon: FileCheck,
  },
  {
    step: 2,
    href: "/exams/testing/students",
    matchPrefixes: ["/exams/testing/students"],
    label: "2. Danh sách dự thi",
    shortDesc: "Nạp SBD/NDSH • Đẩy DEMO1",
    icon: Users,
  },
  {
    step: 3,
    href: "/exams/testing/supervision",
    matchPrefixes: ["/exams/testing/supervision"],
    label: "3. Lịch sử Check-in",
    shortDesc: "Tự lưu giờ Check-in từ DEMO1",
    icon: History,
  },
  {
    step: 4,
    href: "/exams/testing/scores",
    matchPrefixes: ["/exams/testing/scores", "/exams/testing/stats"],
    label: "4. Kết quả KQSH & Thống kê",
    shortDesc: "File KQSH → Ngày Đạt & Kho VR",
    icon: FileSpreadsheet,
  },
];

export function TestingWorkflowBar() {
  const pathname = usePathname();

  return (
    <div className="mb-4 bg-white rounded-xl border border-slate-200/85 shadow-2xs p-2 overflow-x-auto">
      <div className="flex items-center gap-1 min-w-max">
        {STEPS.map((item, idx) => {
          const Icon = item.icon;
          const active = item.matchPrefixes.some((p) => pathname?.startsWith(p));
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
                <ChevronRight className="w-4 h-4 text-slate-300 shrink-0" />
              )}
            </React.Fragment>
          );
        })}
      </div>
    </div>
  );
}
