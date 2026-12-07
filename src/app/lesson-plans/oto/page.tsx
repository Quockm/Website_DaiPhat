import LessonPlansClient from "./LessonPlansClient";
import { getCoursesWithCategory } from "@/actions/students";

export const dynamic = "force-dynamic";

export default async function OtoLessonPlansPage({
  searchParams,
}: {
  searchParams: Promise<{ course?: string }>;
}) {
  const [courses, sp] = await Promise.all([
    getCoursesWithCategory(),
    searchParams,
  ]);

  return (
    <LessonPlansClient
      courses={courses}
      initialCourse={sp?.course || ""}
    />
  );
}
