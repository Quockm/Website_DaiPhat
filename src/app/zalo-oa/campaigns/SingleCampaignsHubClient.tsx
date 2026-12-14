"use client";

import { useMemo, useState } from "react";
import AdmissionNoticeClient from "../admission-notice/AdmissionNoticeClient";
import ZaloCampaignClient from "../components/ZaloCampaignClient";
import SaHinhClient from "../sa-hinh/SaHinhClient";
import ExamReminderClient from "../exam-reminder/ExamReminderClient";
import {
  Bike,
  CalendarClock,
  Car,
  GraduationCap,
  Layers,
  MapPin,
} from "lucide-react";

export type SingleCampaignTab =
  | "admission"
  | "oto"
  | "oto-gd2"
  | "sa-hinh"
  | "exam"
  | "moto";

export default function SingleCampaignsHubClient({
  initialTab,
  config,
  allCourses,
  otoCourses,
  motoCourses,
  gd2Queue,
  schedules,
  defaultTodayIso,
}: {
  initialTab: SingleCampaignTab;
  config: any;
  allCourses: any[];
  otoCourses: any[];
  motoCourses: any[];
  gd2Queue: any[];
  schedules: any[];
  defaultTodayIso: string;
}) {
  const [activeTab, setActiveTab] = useState<SingleCampaignTab>(initialTab);

  const pendingGd2Count = useMemo(
    () =>
      (gd2Queue || []).filter((q: any) => {
        const s = String(q.Status || "").trim().toLowerCase();
        return s !== "sent" && s !== "failed" && s !== "skipped";
      }).length,
    [gd2Queue]
  );

  const tabs: Array<{
    id: SingleCampaignTab;
    label: string;
    templateHint: string;
    icon: any;
    badge?: number;
  }> = [
    {
      id: "admission",
      label: "1. Trúng tuyển",
      templateHint: config?.TemplateID_Admission || "631653",
      icon: GraduationCap,
    },
    {
      id: "oto",
      label: "2. Học Online GĐ1",
      templateHint: config?.TemplateID_Oto || "592002",
      icon: Car,
    },
    {
      id: "oto-gd2",
      label: "3. Học Online GĐ2",
      templateHint: config?.TemplateID_Oto_Stage2 || "591528",
      icon: Layers,
      badge: pendingGd2Count > 0 ? pendingGd2Count : undefined,
    },
    {
      id: "sa-hinh",
      label: "4. Học Sa hình",
      templateHint: config?.TemplateID_SaHinh || "681215",
      icon: MapPin,
    },
    {
      id: "exam",
      label: "5. Nhắc thi TN & SH",
      templateHint: `${config?.TemplateID_Exam_TN || "681200"} / ${
        config?.TemplateID_Exam_SH || "591410"
      }`,
      icon: CalendarClock,
    },
    {
      id: "moto",
      label: "6. Chiến dịch Mô tô",
      templateHint: config?.TemplateID_Moto || "591410",
      icon: Bike,
    },
  ];

  const handleSelectTab = (nextTab: SingleCampaignTab) => {
    setActiveTab(nextTab);
    if (typeof window !== "undefined") {
      window.history.replaceState(
        null,
        "",
        `/zalo-oa/campaigns?tab=${encodeURIComponent(nextTab)}`
      );
    }
  };

  return (
    <div className="space-y-4 w-full min-w-0">
      {/* Thanh chuyển tab các chiến dịch đơn lẻ */}
      <div className="bg-white rounded-xl border border-slate-200/85 shadow-2xs p-2.5">
        <div className="flex flex-wrap items-center gap-1.5">
          {tabs.map((t) => {
            const Icon = t.icon;
            const active = activeTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => handleSelectTab(t.id)}
                className={`inline-flex items-center gap-2 px-3 py-2 rounded-lg border text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
                  active
                    ? "bg-indigo-600 text-white border-indigo-600 shadow-xs"
                    : "bg-slate-50/70 text-slate-700 border-slate-200/80 hover:bg-slate-100 hover:text-slate-900"
                }`}
              >
                <Icon
                  className={`w-3.5 h-3.5 shrink-0 ${
                    active ? "text-indigo-100" : "text-slate-400"
                  }`}
                />
                <span>{t.label}</span>
                <span
                  className={`px-1.5 py-0.2 rounded text-[10px] font-mono ${
                    active
                      ? "bg-indigo-500/80 text-white"
                      : "bg-white text-slate-500 border border-slate-200/80"
                  }`}
                >
                  {t.templateHint}
                </span>
                {t.badge !== undefined && (
                  <span
                    className={`px-1.5 py-0.2 rounded-full text-[10px] font-extrabold tabular-nums ${
                      active
                        ? "bg-amber-400 text-slate-950"
                        : "bg-amber-100 text-amber-800"
                    }`}
                  >
                    {t.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Nội dung chiến dịch tương ứng */}
      {activeTab === "admission" && (
        <AdmissionNoticeClient config={config} courses={allCourses} />
      )}
      {activeTab === "oto" && (
        <ZaloCampaignClient
          key="oto-send"
          campaignType="OTO"
          courses={otoCourses}
          config={config}
          initialGd2Queue={gd2Queue}
          embedded
          embeddedInitialTab="send"
        />
      )}
      {activeTab === "oto-gd2" && (
        <ZaloCampaignClient
          key="oto-gd2"
          campaignType="OTO"
          courses={otoCourses}
          config={config}
          initialGd2Queue={gd2Queue}
          embedded
          embeddedInitialTab="gd2_queue"
        />
      )}
      {activeTab === "sa-hinh" && (
        <SaHinhClient
          config={config}
          courses={allCourses}
          defaultTodayIso={defaultTodayIso}
        />
      )}
      {activeTab === "exam" && (
        <ExamReminderClient config={config} schedules={schedules} />
      )}
      {activeTab === "moto" && (
        <ZaloCampaignClient
          key="moto"
          campaignType="MOTO"
          courses={motoCourses}
          config={config}
          embedded
        />
      )}
    </div>
  );
}
