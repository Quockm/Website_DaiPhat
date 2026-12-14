import { Suspense } from "react";
import { requireModulePermission } from "@/lib/auth";
import { getGraduationCheckinSnapshot } from "@/lib/graduation-checkin-live";
import { getDaiPhatOtoCoursesForRoster } from "@/actions/graduation/checkin-roster.actions";
import { GraduationCheckinRosterClient } from "@/components/exams/graduation/checkin/GraduationCheckinRosterClient";

export const dynamic = "force-dynamic";

export default async function GraduationCheckinRosterPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  await requireModulePermission(["checkin_tot_nghiep", "tot_nghiep"]);
  const sp = await searchParams;
  const examDateParam =
    typeof sp?.examDate === "string" ? sp.examDate : undefined;

  const [initialSnapshot, coursesRes] = await Promise.all([
    getGraduationCheckinSnapshot({ examDate: examDateParam }),
    getDaiPhatOtoCoursesForRoster().catch(() => ({ success: false, courses: [] })),
  ]);

  return (
    <Suspense
      fallback={
        <div className="p-8 text-center text-sm font-semibold text-slate-500">
          Đang tải Danh sách Thi Tốt Nghiệp...
        </div>
      }
    >
      <GraduationCheckinRosterClient
        initialSnapshot={initialSnapshot}
        courses={coursesRes.courses || []}
      />
    </Suspense>
  );
}
