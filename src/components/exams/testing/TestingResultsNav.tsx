"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { BarChart3, Bolt, GraduationCap } from "lucide-react";
import { Button } from "@/components/ui/button";

export function TestingResultsNav() {
  const pathname = usePathname();
  const isScores = pathname?.startsWith("/exams/testing/scores");
  const isStats = pathname?.startsWith("/exams/testing/stats");

  return (
    <div className="bg-white p-2.5 rounded-xl border border-slate-200 shadow-xs flex flex-wrap items-center justify-between gap-2.5 min-w-0">
      <div className="flex flex-wrap items-center gap-1.5 bg-slate-100 p-1 rounded-xl max-w-full">
        <Link
          href="/exams/testing/scores"
          className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs sm:text-sm font-bold leading-snug transition-all ${
            isScores
              ? "bg-white text-indigo-700 shadow-xs"
              : "text-slate-600 hover:text-slate-900"
          }`}
        >
          <GraduationCap className="w-4 h-4 shrink-0" />
          <span>Danh sách & Quản lý Điểm SH</span>
        </Link>
        <Link
          href="/exams/testing/stats"
          className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs sm:text-sm font-bold leading-snug transition-all ${
            isStats
              ? "bg-white text-indigo-700 shadow-xs"
              : "text-slate-600 hover:text-slate-900"
          }`}
        >
          <BarChart3 className="w-4 h-4 shrink-0" />
          <span>Thống kê Kết quả SH</span>
        </Link>
      </div>

      <Link href="/exams/testing/point" className="w-full sm:w-auto">
        <Button size="sm" className="w-full sm:w-auto gap-1.5 bg-indigo-600 hover:bg-indigo-700 text-white font-bold shadow-xs rounded-lg">
          <Bolt className="w-4 h-4 text-amber-300 shrink-0" />
          <span>Mở Bàn Nhập Điểm Nhanh</span>
        </Button>
      </Link>
    </div>
  );
}

