"use client";

import React, { useState } from "react";

// Mock data for the preview
const daysInMonth = Array.from({ length: 30 }, (_, i) => i + 1);

const mockOto = [
  {
    id: "B2-K105",
    name: "Hạng B2 - Khóa 105",
    students: 45,
    cars: 9,
    phases: [
      { start: 1, end: 5, type: "LT", color: "bg-blue-500" }, // Lý thuyết
      { start: 6, end: 15, type: "SH", color: "bg-green-500" }, // Sa hình
      { start: 16, end: 18, type: "CB", color: "bg-orange-500" }, // Cabin
      { start: 19, end: 28, type: "DAT", color: "bg-purple-500" }, // DAT
    ],
  },
  {
    id: "C-K45",
    name: "Hạng C - Khóa 45",
    students: 30,
    cars: 5,
    phases: [
      { start: 5, end: 10, type: "LT", color: "bg-blue-500" },
      { start: 11, end: 20, type: "SH", color: "bg-green-500" },
      { start: 21, end: 25, type: "CB", color: "bg-orange-500" },
      { start: 26, end: 30, type: "DAT", color: "bg-purple-500" },
    ],
  },
  {
    id: "B1-K80",
    name: "Hạng B1 - Khóa 80",
    students: 20,
    cars: 4,
    phases: [
      { start: 1, end: 3, type: "LT", color: "bg-blue-500" },
      { start: 4, end: 12, type: "SH", color: "bg-green-500" },
    ],
  },
];

const mockMoto = [
  {
    id: "A1-K200",
    name: "Hạng A1 - Khóa 200",
    students: 150,
    cars: 0,
    phases: [
      { start: 15, end: 16, type: "LT", color: "bg-blue-500" },
    ],
  },
  {
    id: "A2-K50",
    name: "Hạng A2 - Khóa 50",
    students: 35,
    cars: 0,
    phases: [
      { start: 2, end: 4, type: "LT", color: "bg-blue-500" },
    ],
  },
];

export default function GanttChart() {
  const [activeTab, setActiveTab] = useState("OTO");
  const currentData = activeTab === "OTO" ? mockOto : mockMoto;

  return (
    <div className="w-full bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden">
      {/* Header / Toolbar */}
      <div className="p-4 sm:p-5 border-b border-slate-200 bg-slate-50/70 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="inline-flex flex-wrap bg-slate-200/70 p-1 rounded-xl gap-1 max-w-full">
          <button 
            onClick={() => setActiveTab("OTO")}
            className={`px-4 py-2 rounded-lg font-bold text-xs sm:text-sm transition-all cursor-pointer ${
              activeTab === "OTO"
                ? "bg-indigo-600 text-white shadow-xs"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            🚗 Tiến độ Đào tạo Ô tô
          </button>
          <button 
            onClick={() => setActiveTab("MOTO")}
            className={`px-4 py-2 rounded-lg font-bold text-xs sm:text-sm transition-all cursor-pointer ${
              activeTab === "MOTO"
                ? "bg-indigo-600 text-white shadow-xs"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            🏍️ Tiến độ Đào tạo Mô tô
          </button>
        </div>

        {/* Chú thích màu theo Tab */}
        {activeTab === "OTO" ? (
          <div className="flex flex-wrap items-center gap-4 text-xs sm:text-sm font-semibold text-slate-700">
            <div className="flex items-center gap-1.5"><span className="w-3.5 h-3.5 bg-blue-500 rounded-sm shadow-2xs"></span>Lý thuyết</div>
            <div className="flex items-center gap-1.5"><span className="w-3.5 h-3.5 bg-green-500 rounded-sm shadow-2xs"></span>Sa hình</div>
            <div className="flex items-center gap-1.5"><span className="w-3.5 h-3.5 bg-orange-500 rounded-sm shadow-2xs"></span>Cabin</div>
            <div className="flex items-center gap-1.5"><span className="w-3.5 h-3.5 bg-purple-500 rounded-sm shadow-2xs"></span>DAT</div>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-4 text-xs sm:text-sm font-semibold text-slate-700">
            <div className="flex items-center gap-1.5"><span className="w-3.5 h-3.5 bg-blue-500 rounded-sm shadow-2xs"></span>Đang đào tạo (LT &amp; TH)</div>
          </div>
        )}
      </div>

      <div className="w-full max-h-[70dvh] overflow-auto bg-white">
        <div className="min-w-[800px]">
          <table className="w-full border-collapse text-sm">
            <thead className="sticky top-0 z-10 bg-slate-100 text-xs font-bold text-slate-600 uppercase tracking-wider border-b border-slate-200 shadow-[0_1px_0_0_#e2e8f0]">
              <tr>
                <th className="border-r border-slate-200 px-4 py-3 text-left w-56 whitespace-nowrap">Khóa học</th>
                <th className="border-r border-slate-200 px-3 py-3 text-center w-16 whitespace-nowrap">HV</th>
                <th className="border-r border-slate-200 px-3 py-3 text-center w-16 whitespace-nowrap">Xe</th>
                {daysInMonth.map((day) => (
                  <th key={day} className="border-r border-slate-200 p-1.5 text-center min-w-[32px] font-bold text-slate-700 whitespace-nowrap">
                    {day}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {currentData.map((course) => (
                <tr key={course.id} className="hover:bg-indigo-50/25 transition-colors bg-white">
                  <td className="border-r border-slate-200 px-4 py-3 font-bold text-slate-900 whitespace-nowrap">
                    <div className="truncate w-52 whitespace-nowrap" title={course.name}>
                      <span className="text-indigo-700 mr-1.5 whitespace-nowrap">[{course.id}]</span>
                      {course.name}
                    </div>
                  </td>
                  <td className="border-r border-slate-200 px-3 py-3 text-center text-slate-800 font-bold whitespace-nowrap">
                    {course.students}
                  </td>
                  <td className="border-r border-slate-200 px-3 py-3 text-center text-slate-800 font-bold whitespace-nowrap">
                    {course.cars > 0 ? course.cars : "-"}
                  </td>
                  {daysInMonth.map((day) => {
                    const activePhase = course.phases.find((p) => day >= p.start && day <= p.end);
                    return (
                      <td 
                        key={day} 
                        className="border-r border-slate-100 p-0 relative group"
                      >
                        {activePhase ? (
                          <div className={`w-full h-10 ${activePhase.color} flex items-center justify-center shadow-inner cursor-pointer`}>
                          </div>
                        ) : (
                          <div className="w-full h-10 bg-transparent"></div>
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
