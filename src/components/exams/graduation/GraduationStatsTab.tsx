"use client";

import React, { useState, useEffect } from "react";
import { BarChart3, Users, CheckCircle2, XCircle } from "lucide-react";
import { getGraduationStudents } from "@/actions/graduation/graduation.actions";

export function GraduationStatsTab() {
  const [stats, setStats] = useState({
    total: 0,
    eligible: 0,
    passed: 0,
    failed: 0,
  });

  const loadData = async () => {
    const res = await getGraduationStudents();
    if (res.success && res.data) {
      const students = res.data;
      setStats({
        total: students.length,
        eligible: students.filter((s: any) => s.has_5_pdf_lt && s.has_file_dat && s.has_file_mp).length,
        passed: students.filter((s: any) => s.kq_final === 'ĐẠT').length,
        failed: students.filter((s: any) => s.kq_final === 'RỚT').length,
      });
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  return (
    <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden">
      <div className="p-4 sm:p-5 border-b border-slate-200 bg-slate-50/70 flex items-center gap-2.5">
        <div className="p-1.5 rounded-lg bg-indigo-600 text-white shadow-xs shrink-0">
          <BarChart3 className="w-5 h-5" />
        </div>
        <h2 className="text-lg font-extrabold text-slate-900">Thống kê Tốt nghiệp</h2>
      </div>

      <div className="p-4 sm:p-5 space-y-5 bg-white">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white p-4 sm:p-5 rounded-xl border border-slate-200 shadow-2xs flex items-center gap-3.5 min-w-0">
            <div className="p-3 bg-blue-50 text-blue-600 rounded-xl shrink-0">
              <Users className="w-6 h-6" />
            </div>
            <div className="min-w-0">
              <p className="text-xs sm:text-sm font-bold text-slate-500 leading-snug">Tổng Học Viên</p>
              <h3 className="text-2xl font-extrabold text-slate-800">{stats.total}</h3>
            </div>
          </div>
          
          <div className="bg-white p-4 sm:p-5 rounded-xl border border-slate-200 shadow-2xs flex items-center gap-3.5 min-w-0">
            <div className="p-3 bg-indigo-50 text-indigo-600 rounded-xl shrink-0">
              <CheckCircle2 className="w-6 h-6" />
            </div>
            <div className="min-w-0">
              <p className="text-xs sm:text-sm font-bold text-slate-500 leading-snug">Đủ điều kiện thi</p>
              <h3 className="text-2xl font-extrabold text-slate-800">{stats.eligible}</h3>
            </div>
          </div>

          <div className="bg-white p-4 sm:p-5 rounded-xl border border-slate-200 shadow-2xs flex items-center gap-3.5 min-w-0">
            <div className="p-3 bg-emerald-50 text-emerald-600 rounded-xl shrink-0">
              <CheckCircle2 className="w-6 h-6" />
            </div>
            <div className="min-w-0">
              <p className="text-xs sm:text-sm font-bold text-slate-500 leading-snug">Thi Đạt</p>
              <h3 className="text-2xl font-extrabold text-slate-800">{stats.passed}</h3>
            </div>
          </div>

          <div className="bg-white p-4 sm:p-5 rounded-xl border border-slate-200 shadow-2xs flex items-center gap-3.5 min-w-0">
            <div className="p-3 bg-rose-50 text-rose-600 rounded-xl shrink-0">
              <XCircle className="w-6 h-6" />
            </div>
            <div className="min-w-0">
              <p className="text-xs sm:text-sm font-bold text-slate-500 leading-snug">Thi Rớt</p>
              <h3 className="text-2xl font-extrabold text-slate-800">{stats.failed}</h3>
            </div>
          </div>
        </div>
        
        <div className="bg-slate-50/50 p-6 rounded-xl border border-dashed border-slate-200 h-64 flex items-center justify-center">
          <p className="text-slate-400 font-medium text-sm">Biểu đồ thống kê chi tiết (Chưa có dữ liệu)</p>
        </div>
      </div>
    </div>
  );
}
