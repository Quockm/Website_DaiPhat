"use client";

import { useState } from "react";
import Link from "next/link";
import { Card, CardContent } from "@/components/ui/card";
import { Search, Plus, CalendarCheck, FileText, CheckCircle2 } from "lucide-react";

const mockExams = [
  { id: "SH-001", date: "20/12/2026", type: "OTO", course: "B2-K105, C-K44", hv: 75, status: "Đã chốt danh sách" },
  { id: "SH-002", date: "25/12/2026", type: "MOTO", course: "A1-K200", hv: 120, status: "Chờ Sở GTVT duyệt" },
  { id: "SH-003", date: "10/01/2027", type: "OTO", course: "B1-K80", hv: 40, status: "Lên kế hoạch" },
];

export default function ExamsPage() {
  const [searchQuery, setSearchQuery] = useState("");
  const filteredExams = mockExams.filter(exam =>
    !searchQuery.trim() ||
    [exam.id, exam.date, exam.type, exam.course, exam.status].some(v =>
      v.toLowerCase().includes(searchQuery.trim().toLowerCase())
    )
  );

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
        <Card className="bg-white rounded-xl shadow-2xs border border-slate-200/85 h-full">
          <CardContent className="p-4 sm:p-5 flex items-center justify-between gap-3.5 h-full">
            <div className="min-w-0">
              <p className="text-xs font-medium text-slate-500">Kỳ thi sắp tới</p>
              <h3 className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">3</h3>
            </div>
            <div className="p-2 bg-slate-100 text-slate-600 rounded-lg shrink-0">
              <CalendarCheck className="w-5 h-5" />
            </div>
          </CardContent>
        </Card>
        <Card className="bg-white rounded-xl shadow-2xs border border-slate-200/85 h-full">
          <CardContent className="p-4 sm:p-5 flex items-center justify-between gap-3.5 h-full">
            <div className="min-w-0">
              <p className="text-xs font-medium text-slate-500">Đã chốt danh sách</p>
              <h3 className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">1</h3>
            </div>
            <div className="p-2 bg-slate-100 text-slate-600 rounded-lg shrink-0">
              <CheckCircle2 className="w-5 h-5" />
            </div>
          </CardContent>
        </Card>
        <Card className="bg-white rounded-xl shadow-2xs border border-slate-200/85 h-full">
          <CardContent className="p-4 sm:p-5 flex items-center justify-between gap-3.5 h-full">
            <div className="min-w-0">
              <p className="text-xs font-medium text-slate-500">Chờ Sở duyệt</p>
              <h3 className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">1</h3>
            </div>
            <div className="p-2 bg-slate-100 text-slate-600 rounded-lg shrink-0">
              <FileText className="w-5 h-5" />
            </div>
          </CardContent>
        </Card>
      </div>

      <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-slate-200 bg-slate-50/70 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h2 className="text-lg font-extrabold text-slate-900 flex items-center gap-2.5">
            <div className="p-1.5 rounded-lg bg-indigo-600 text-white shadow-xs shrink-0">
              <FileText className="h-5 w-5" />
            </div>
            <span>Danh sách Kỳ thi</span>
          </h2>
          <div className="flex flex-wrap items-center gap-2.5 w-full sm:w-auto">
            <div className="relative w-full sm:w-64">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Tìm kỳ thi, ngày..."
                className="h-9 pl-9 pr-4 border border-slate-200 rounded-lg bg-white text-xs sm:text-sm font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500 w-full"
              />
            </div>
            <Link
              href="/exams/schedule"
              className="inline-flex items-center justify-center gap-2 h-9 bg-indigo-600 hover:bg-indigo-700 text-white px-4 rounded-lg text-xs sm:text-sm font-bold transition-colors shadow-xs whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4 shrink-0" />
              <span>Lập Kế hoạch Thi</span>
            </Link>
          </div>
        </div>
        <div className="overflow-x-auto overflow-y-hidden bg-white">
          <table className="w-full text-left text-sm text-slate-600">
            <thead className="bg-slate-50 text-xs font-bold text-slate-600 uppercase tracking-wider border-b border-slate-200">
              <tr>
                <th className="px-6 py-3.5 whitespace-nowrap">Mã Đợt Thi</th>
                <th className="px-6 py-3.5 whitespace-nowrap">Ngày Sát Hạch</th>
                <th className="px-6 py-3.5 text-center whitespace-nowrap">Loại Hình</th>
                <th className="px-6 py-3.5 whitespace-nowrap">Khóa Học Ghép</th>
                <th className="px-6 py-3.5 text-center whitespace-nowrap">Số lượng HV</th>
                <th className="px-6 py-3.5 whitespace-nowrap">Trạng thái</th>
                <th className="px-6 py-3.5 text-right whitespace-nowrap">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredExams.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-6 py-8 text-center text-slate-500 font-medium">
                    Không tìm thấy kỳ thi phù hợp.
                  </td>
                </tr>
              ) : filteredExams.map((exam) => (
                <tr key={exam.id} className="hover:bg-indigo-50/25 transition-colors bg-white group">
                  <td className="px-6 py-3.5 font-bold text-indigo-700 whitespace-nowrap">{exam.id}</td>
                  <td className="px-6 py-3.5 font-extrabold text-rose-600 whitespace-nowrap">{exam.date}</td>
                  <td className="px-6 py-3.5 text-center font-bold text-slate-800 whitespace-nowrap">{exam.type}</td>
                  <td className="px-6 py-3.5 font-medium text-slate-700 whitespace-nowrap">{exam.course}</td>
                  <td className="px-6 py-3.5 text-center font-bold text-slate-800 whitespace-nowrap">{exam.hv}</td>
                  <td className="px-6 py-3.5 whitespace-nowrap">
                    <span className={`px-2.5 py-1 rounded-md text-xs font-bold border whitespace-nowrap ${
                      exam.status === 'Đã chốt danh sách' ? 'bg-emerald-50 text-emerald-700 border-emerald-200' :
                      exam.status === 'Chờ Sở GTVT duyệt' ? 'bg-amber-50 text-amber-700 border-amber-200' :
                      'bg-slate-100 text-slate-700 border-slate-200'
                    }`}>
                      {exam.status}
                    </span>
                  </td>
                  <td className="px-6 py-3.5 text-right whitespace-nowrap">
                    <Link href="/exams/testing/students" className="inline-block text-indigo-700 hover:text-indigo-800 hover:bg-indigo-100 font-bold text-xs uppercase bg-indigo-50 px-3 py-1.5 rounded-lg border border-indigo-200 transition-colors">Chi tiết</Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
