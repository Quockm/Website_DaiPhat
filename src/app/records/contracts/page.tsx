import ContractsClient from "./ContractsClient";
import { getCoursesForContracts } from "@/actions/contracts";

export const dynamic = "force-dynamic";

export default async function ContractsPage({
  searchParams,
}: {
  searchParams: Promise<{ course?: string }>;
}) {
  const [courses, sp] = await Promise.all([
    getCoursesForContracts(),
    searchParams,
  ]);

  return (
    <ContractsClient
      courses={courses}
      initialCourse={sp?.course || ""}
    />
  );
}
