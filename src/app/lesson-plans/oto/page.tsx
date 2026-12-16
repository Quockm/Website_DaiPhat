import LessonPlansClient from "./LessonPlansClient";
import { getCoursesWithCategory } from "@/actions/students";
import { getSession } from "@/lib/auth";
import { isTienThanhOtoScopedRole } from "@/lib/permissions";

export const dynamic = "force-dynamic";

export default async function OtoLessonPlansPage({
  searchParams,
}: {
  searchParams: Promise<{ course?: string }>;
}) {
  const [courses, sp, session] = await Promise.all([
    getCoursesWithCategory(),
    searchParams,
    getSession(),
  ]);
  const isTienThanhOtoOnly = isTienThanhOtoScopedRole(session?.role);

  return (
    <LessonPlansClient
      courses={courses}
      initialCourse={sp?.course || ""}
      isTienThanhOtoOnly={isTienThanhOtoOnly}
    />
  );
}
