import ExamReminderClient from "./ExamReminderClient";
import { getZaloConfig, getExamSchedulesForZalo } from "@/actions/zalo";

export const dynamic = "force-dynamic";

export default async function ZaloExamReminderPage() {
  const [config, schedules] = await Promise.all([
    getZaloConfig(),
    getExamSchedulesForZalo(),
  ]);

  return (
    <div className="w-full min-w-0">
      <ExamReminderClient config={config} schedules={schedules} />
    </div>
  );
}
