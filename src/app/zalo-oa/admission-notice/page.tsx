import AdmissionNoticeClient from "./AdmissionNoticeClient";
import { getZaloConfig } from "@/actions/zalo";
import { getCourses } from "@/actions/courses";

export const dynamic = "force-dynamic";

export default async function ZaloAdmissionNoticePage() {
  const [config, courses] = await Promise.all([getZaloConfig(), getCourses()]);

  return (
    <div className="w-full min-w-0">
      <AdmissionNoticeClient config={config} courses={courses} />
    </div>
  );
}
