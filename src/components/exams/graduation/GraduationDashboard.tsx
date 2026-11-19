"use client";

import React, { useState } from "react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { GraduationUploadTab } from "./GraduationUploadTab";
import { GraduationEligibilityTab } from "./GraduationEligibilityTab";
import { GraduationStudentsTab } from "./GraduationStudentsTab";
import { GraduationScoresTab } from "./GraduationScoresTab";
import { GraduationStatsTab } from "./GraduationStatsTab";

export default function GraduationDashboard() {
  const [activeTab, setActiveTab] = useState("data");

  return (
    <div className="w-full space-y-4">
      <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full space-y-4">
        <div className="bg-white p-2 rounded-xl border border-slate-200 shadow-xs inline-flex max-w-full">
          <TabsList className="bg-slate-100 p-1 rounded-lg gap-1">
            <TabsTrigger value="data" className="px-4 py-2 text-xs sm:text-sm font-bold">
              Dữ liệu &amp; Cấu hình
            </TabsTrigger>
            <TabsTrigger value="eligibility" className="px-4 py-2 text-xs sm:text-sm font-bold">
              Xét Điều Kiện
            </TabsTrigger>
            <TabsTrigger value="scores" className="px-4 py-2 text-xs sm:text-sm font-bold">
              Điểm thi &amp; Kết quả
            </TabsTrigger>
            <TabsTrigger value="reports" className="px-4 py-2 text-xs sm:text-sm font-bold">
              Thống kê &amp; Báo cáo
            </TabsTrigger>
          </TabsList>
        </div>

        <TabsContent value="data" className="mt-0 outline-none">
          <GraduationUploadTab />
        </TabsContent>

        <TabsContent value="eligibility" className="mt-0 outline-none">
          <GraduationEligibilityTab />
        </TabsContent>

        <TabsContent value="scores" className="mt-0 outline-none space-y-5">
          <GraduationStudentsTab />
          <GraduationScoresTab />
        </TabsContent>

        <TabsContent value="reports" className="mt-0 outline-none">
          <GraduationStatsTab />
        </TabsContent>
      </Tabs>
    </div>
  );
}
