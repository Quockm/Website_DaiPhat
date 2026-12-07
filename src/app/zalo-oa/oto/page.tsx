import ZaloCampaignClient from "../components/ZaloCampaignClient";
import { getZaloConfig, getZaloQueue } from "@/actions/zalo";
import { getCourses } from "@/actions/courses";

export const dynamic = "force-dynamic";

export default async function ZaloOtoPage() {
  const [config, allCourses, gd2Queue] = await Promise.all([
    getZaloConfig(),
    getCourses(),
    getZaloQueue("OTO_GD2"),
  ]);

  const otoCourses = allCourses.filter(
    (c) => c.type === "OTO" && c.status !== "Đã bế giảng"
  );

  return (
    <div className="w-full min-w-0">
      <ZaloCampaignClient
        campaignType="OTO"
        courses={otoCourses}
        config={config}
        initialGd2Queue={gd2Queue}
      />
    </div>
  );
}
