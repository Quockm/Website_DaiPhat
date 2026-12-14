import ZaloJourneyClient from "./ZaloJourneyClient";
import { getZaloConfig, getCoursesForZaloJourney } from "@/actions/zalo";

export const dynamic = "force-dynamic";

export default async function ZaloJourneyPage() {
  const [config, courses] = await Promise.all([
    getZaloConfig(),
    getCoursesForZaloJourney(),
  ]);
  const nowVn = new Date(Date.now() + 7 * 60 * 60 * 1000);
  const defaultTodayIso = nowVn.toISOString().slice(0, 10);

  return (
    <div className="w-full min-w-0">
      <ZaloJourneyClient
        config={config}
        courses={courses}
        defaultTodayIso={defaultTodayIso}
      />
    </div>
  );
}
