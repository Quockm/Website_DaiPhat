"use client";

import React, { useState } from "react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Card, CardContent } from "@/components/ui/card";
import { GraduationUploadTab } from "./GraduationUploadTab";
import { GraduationEligibilityTab } from "./GraduationEligibilityTab";
import { GraduationStudentsTab } from "./GraduationStudentsTab";
import { GraduationScoresTab } from "./GraduationScoresTab";
import { GraduationStatsTab } from "./GraduationStatsTab";
export default function GraduationDashboard() {
  const [activeTab, setActiveTab] = useState("data");

  return (
    <div className="p-6 w-full">
      <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
        <TabsList className="flex gap-2 justify-start bg-transparent mb-6 h-auto p-1 bg-slate-200/50 rounded-xl inline-flex">
          <TabsTrigger value="data" className="data-[state=active]:bg-white data-[state=active]:text-blue-600 data-[state=active]:shadow-sm text-slate-600 rounded-lg px-6 py-2.5 font-semibold transition-all">Dữ liệu & Cấu hình</TabsTrigger>
          <TabsTrigger value="eligibility" className="data-[state=active]:bg-white data-[state=active]:text-blue-600 data-[state=active]:shadow-sm text-slate-600 rounded-lg px-6 py-2.5 font-semibold transition-all">Xét Điều Kiện</TabsTrigger>
          <TabsTrigger value="scores" className="data-[state=active]:bg-white data-[state=active]:text-blue-600 data-[state=active]:shadow-sm text-slate-600 rounded-lg px-6 py-2.5 font-semibold transition-all">Điểm thi & Kết quả</TabsTrigger>
          <TabsTrigger value="reports" className="data-[state=active]:bg-white data-[state=active]:text-blue-600 data-[state=active]:shadow-sm text-slate-600 rounded-lg px-6 py-2.5 font-semibold transition-all">Thống kê & Báo cáo</TabsTrigger>
        </TabsList>

        <Card className="border-0 shadow-xl bg-white/70 backdrop-blur-xl ring-1 ring-slate-900/5 rounded-2xl overflow-hidden min-h-[600px]">
          <CardContent className="p-6">
            <TabsContent value="data" className="mt-0 outline-none space-y-12">
              <GraduationUploadTab />
            </TabsContent>
            
            <TabsContent value="eligibility" className="mt-0 outline-none space-y-12">
              <GraduationEligibilityTab />
            </TabsContent>
            
            <TabsContent value="scores" className="mt-0 outline-none space-y-12">
              <GraduationStudentsTab />
              <div className="border-t border-slate-200 pt-8"><GraduationScoresTab /></div>
            </TabsContent>
            
            <TabsContent value="reports" className="mt-0 outline-none space-y-12">
              <GraduationStatsTab />
            </TabsContent>
          </CardContent>
        </Card>
      </Tabs>
    </div>
  );
}
