"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, ArrowRight, GraduationCap, Search } from "lucide-react";

export default function ShareCourseLookupLanding({
  baseCode,
  notFoundSuffix,
}: {
  baseCode: string;
  notFoundSuffix?: string;
}) {
  const [courseCode, setCourseCode] = useState(notFoundSuffix || "");
  const router = useRouter();

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = courseCode.trim().replace(/^\/+|\/+$/g, "");
    if (!clean) return;
    router.push(`/s/${encodeURIComponent(baseCode)}/${encodeURIComponent(clean)}`);
  };

  return (
    <div className="min-h-screen bg-slate-100 flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-white rounded-2xl border border-slate-200 shadow-lg overflow-hidden">
        <div className="bg-slate-900 text-white px-6 py-5 flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-indigo-600 flex items-center justify-center shrink-0">
            <GraduationCap className="w-5 h-5 text-white" />
          </div>
          <div>
            <div className="text-[11px] font-bold uppercase tracking-wider text-indigo-300">
              Cổng thông tin dành cho Giáo viên
            </div>
            <h1 className="text-base font-extrabold">
              Tra cứu Tiến độ từng phần của Khóa học
            </h1>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {notFoundSuffix && (
            <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 flex items-start gap-2.5 text-xs text-rose-800">
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <div>
                Không tìm thấy khóa đào tạo nào khớp với mã{" "}
                <b className="font-mono">{notFoundSuffix}</b>. Vui lòng kiểm tra lại hậu tố Mã khóa.
              </div>
            </div>
          )}

          <div className="space-y-1.5">
            <label className="text-xs font-bold text-slate-700 block">
              Nhập Mã khóa (hoặc Tên khóa) cần theo dõi
            </label>
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={courseCode}
                onChange={(e) => setCourseCode(e.target.value)}
                placeholder="VD: 79106K260039 hoặc B1_K24..."
                autoFocus
                className="w-full h-11 pl-10 pr-3.5 rounded-xl border border-slate-300 text-sm font-bold text-slate-900 placeholder:font-normal placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/25 focus:border-indigo-600"
              />
            </div>
            <p className="text-[11px] text-slate-500 leading-relaxed pt-0.5">
              Mẹo nhanh: Bạn cũng có thể gõ trực tiếp hậu tố mã khóa vào đường dẫn dạng{" "}
              <code className="px-1.5 py-0.5 rounded bg-slate-100 text-indigo-700 font-mono font-bold">
                /s/{baseCode}/&lt;Mã_Khóa&gt;
              </code>
            </p>
          </div>

          <button
            type="submit"
            disabled={!courseCode.trim()}
            className="w-full h-11 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-300 text-white text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            <span>Xem thời gian từng phần</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </form>
      </div>
    </div>
  );
}
