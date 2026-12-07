import { getCourseRecordsTrackingData } from "@/actions/course-records-tracking";
import CourseRecordsTrackingClient from "./CourseRecordsTrackingClient";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Theo dõi Sổ Sách Khóa Học | Đại Phát",
};

export default async function CourseRecordsTrackingPage({
  searchParams,
}: {
  searchParams: Promise<{ course?: string; center?: string; filter?: string }>;
}) {
  const [rows, sp] = await Promise.all([
    getCourseRecordsTrackingData(),
    searchParams,
  ]);

  return (
    <CourseRecordsTrackingClient
      initialRows={rows}
      initialCourseCode={sp?.course || ""}
      initialCenter={sp?.center || "ALL"}
      initialMissingFilter={sp?.filter || "ALL"}
    />
  );
}
