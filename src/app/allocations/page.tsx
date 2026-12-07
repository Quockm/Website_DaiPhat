import { Suspense } from "react";
import { getCourses } from "@/actions/courses";
import AllocationsClient from "@/components/allocations/AllocationsClient";

export const dynamic = 'force-dynamic';

export default async function AllocationsPage() {
  const allCourses = await getCourses();
  
  // Keep upcoming ('Chưa khai giảng') and active courses so newly created courses can be allocated
  const courses = allCourses.filter(c => c.status !== 'Đã bế giảng' && c.status !== 'Đã sát hạch');
  
  return (
    <div className="w-full min-w-0">
      <Suspense fallback={<div>Loading...</div>}>
        <AllocationsClient courses={courses} />
      </Suspense>
    </div>
  );
}
