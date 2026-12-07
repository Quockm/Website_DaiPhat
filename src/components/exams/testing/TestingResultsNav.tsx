"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { BarChart3, FileSpreadsheet, UserMinus } from "lucide-react";
import { Button } from "@/components/ui/button";

export function TestingResultsNav() {
  const pathname = usePathname();
  const isScores = pathname?.startsWith("/exams/testing/scores");
  const isStats = pathname?.startsWith("/exams/testing/stats");

  return (
    <div className="bg-white p-2 rounded-xl border border-slate-200/85 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-2 min-w-0">
      <div className="inline-flex items-center gap-1 bg-slate-100/90 p-1 rounded-lg overflow-x-auto max-w-full">
        <Link
          href="/exams/testing/scores"
          className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-md text-xs sm:text-[13px] font-bold whitespace-nowrap shrink-0 transition-all ${
            isScores
              ? "bg-white text-indigo-700 shadow-2xs"
              : "text-slate-600 hover:text-slate-900"
          }`}
        >
          <FileSpreadsheet className="w-4 h-4 shrink-0" />
          <span>Bảng Kết quả KQSH &amp; Ngày Đạt</span>
        </Link>
        <Link
          href="/exams/testing/stats"
          className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-md text-xs sm:text-[13px] font-bold whitespace-nowrap shrink-0 transition-all ${
            isStats
              ? "bg-white text-indigo-700 shadow-2xs"
              : "text-slate-600 hover:text-slate-900"
          }`}
        >
          <BarChart3 className="w-4 h-4 shrink-0" />
          <span>Thống kê Tỷ lệ &amp; Giáo viên</span>
        </Link>
      </div>

      <Link href="/absent/testing" className="shrink-0">
        <Button
          variant="outline"
          size="sm"
          className="w-full sm:w-auto bg-white text-rose-700 border-rose-200 hover:bg-rose-50 font-semibold"
        >
          <UserMinus className="w-3.5 h-3.5 shrink-0" />
          <span>Mở Kho Vắng Rớt Sát Hạch</span>
        </Button>
      </Link>
    </div>
  );
}
