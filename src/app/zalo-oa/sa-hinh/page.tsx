import SaHinhClient from "./SaHinhClient";
import { getZaloConfig } from "@/actions/zalo";
import { getCourses } from "@/actions/courses";

export const dynamic = "force-dynamic";

export default async function ZaloSaHinhPage() {
  const [config, courses] = await Promise.all([getZaloConfig(), getCourses()]);
  const nowVn = new Date(Date.now() + 7 * 60 * 60 * 1000);
  const defaultTodayIso = nowVn.toISOString().slice(0, 10);

  return (
    <div className="w-full min-w-0">
      <SaHinhClient
        config={config}
        courses={courses}
        defaultTodayIso={defaultTodayIso}
      />
    </div>
  );
}
