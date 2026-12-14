import SingleCampaignsHubClient, {
  type SingleCampaignTab,
} from "./SingleCampaignsHubClient";
import {
  getExamSchedulesForZalo,
  getZaloConfig,
  getZaloQueue,
} from "@/actions/zalo";
import { getCourses } from "@/actions/courses";

export const dynamic = "force-dynamic";

const VALID_TABS: SingleCampaignTab[] = [
  "admission",
  "oto",
  "oto-gd2",
  "sa-hinh",
  "exam",
  "moto",
];

export default async function ZaloSingleCampaignsPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  const sp = await searchParams;
  const rawTab = String(sp?.tab || "admission") as SingleCampaignTab;
  const initialTab: SingleCampaignTab = VALID_TABS.includes(rawTab)
    ? rawTab
    : "admission";

  const [config, allCourses, gd2Queue, schedules] = await Promise.all([
    getZaloConfig(),
    getCourses(),
    getZaloQueue("OTO_GD2"),
    getExamSchedulesForZalo(),
  ]);

  const otoCourses = allCourses.filter(
    (c: any) => c.type === "OTO" && c.status !== "Đã bế giảng"
  );
  const motoCourses = allCourses.filter(
    (c: any) => c.type === "MOTO" && c.status !== "Đã bế giảng"
  );

  const nowVn = new Date(Date.now() + 7 * 60 * 60 * 1000);
  const defaultTodayIso = nowVn.toISOString().slice(0, 10);

  return (
    <div className="w-full min-w-0">
      <SingleCampaignsHubClient
        initialTab={initialTab}
        config={config}
        allCourses={allCourses}
        otoCourses={otoCourses}
        motoCourses={motoCourses}
        gd2Queue={gd2Queue}
        schedules={schedules}
        defaultTodayIso={defaultTodayIso}
      />
    </div>
  );
}
