import MotoLessonPlansClient from "./MotoLessonPlansClient";
import { getCoursesWithCategory } from "@/actions/students";

export const dynamic = "force-dynamic";

export default async function MotoLessonPlansPage({
  searchParams,
}: {
  searchParams: Promise<{ course?: string }>;
}) {
  const [courses, sp] = await Promise.all([
    getCoursesWithCategory(),
    searchParams,
  ]);

  return (
    <MotoLessonPlansClient
      courses={courses}
      initialCourse={sp?.course || ""}
    />
  );
}
