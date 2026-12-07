import DecisionsClient from "./DecisionsClient";
import { getDecisionCourses } from "@/actions/records";

export const dynamic = "force-dynamic";

export default async function DecisionsPage({
  searchParams,
}: {
  searchParams: Promise<{ course?: string }>;
}) {
  const [courses, sp] = await Promise.all([getDecisionCourses(), searchParams]);
  return (
    <DecisionsClient
      courses={courses}
      initialCourse={sp?.course || ""}
    />
  );
}
