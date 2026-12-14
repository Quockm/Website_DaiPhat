import CalendarView from "@/components/CalendarView";
import { getCourses, getCurrentCapacity } from "@/actions/courses";
import { getExamSchedules } from "@/actions/exam-schedules.actions";
import { getDats } from "@/actions/cars";
import { getAllPracticeDays } from "@/actions/testing/practice-days.actions";

export const dynamic = "force-dynamic";

export default async function CalendarPage({
  searchParams,
}: {
  searchParams: Promise<{ center?: string }>;
}) {
  const params = await searchParams;
  const selectedCenter =
    params.center === "Đại Phát"
      ? "Đại Phát"
      : params.center === "Tiến Thành"
        ? "Tiến Thành"
        : "Tất cả";

  const initialTodayIso = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Ho_Chi_Minh",
  }).format(new Date());

  const [
    initialCourses,
    schedulesRes,
    datRes,
    practiceDaysRes,
    dpOto,
    ttOto,
    dpMoto,
    ttMoto,
  ] = await Promise.all([
    getCourses(),
    getExamSchedules(),
    getDats(1, 1000),
    getAllPracticeDays(),
    getCurrentCapacity("Đại Phát"),
    getCurrentCapacity("Tiến Thành"),
    getCurrentCapacity("Đại Phát", "MOTO"),
    getCurrentCapacity("Tiến Thành", "MOTO"),
  ]);

  const initialSchedules = schedulesRes.success ? schedulesRes.data || [] : [];
  const initialDats = datRes.data || [];
  const initialPracticeDays = practiceDaysRes.success
    ? practiceDaysRes.data || []
    : [];

  return (
    <CalendarView
      initialCourses={initialCourses}
      initialSchedules={initialSchedules}
      initialDats={initialDats}
      initialPracticeDays={initialPracticeDays}
      selectedCenter={selectedCenter}
      initialTodayIso={initialTodayIso}
      capacitySummary={{
        dpOto,
        ttOto,
        dpMoto,
        ttMoto,
      }}
    />
  );
}
