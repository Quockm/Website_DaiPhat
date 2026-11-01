import CalendarView from "@/components/CalendarView";
import { getCourses } from "@/actions/courses";
import { getExamSchedules } from "@/actions/exam-schedules.actions";
import { getDats } from "@/actions/cars";

export default async function CalendarPage({ searchParams }: { searchParams: Promise<{ center?: string }> }) {
  const params = await searchParams;
  const selectedCenter = params.center || 'Đại Phát';

  const initialCourses = await getCourses(selectedCenter);
  const schedulesRes = await getExamSchedules();
  const initialSchedules = schedulesRes.success ? (schedulesRes.data || []) : [];
  
  const datRes = await getDats(1, 1000);
  const initialDats = datRes.data || [];
  
  const { getCurrentCapacity } = await import('@/actions/courses');
  const currentCapacity = await getCurrentCapacity(selectedCenter);
  const currentMotoCapacity = await getCurrentCapacity(selectedCenter, 'MOTO');

  return (
    <CalendarView 
      initialCourses={initialCourses} 
      initialSchedules={initialSchedules} 
      initialDats={initialDats} 
      selectedCenter={selectedCenter}
      currentCapacity={currentCapacity}
      currentMotoCapacity={currentMotoCapacity}
    />
  );
}
