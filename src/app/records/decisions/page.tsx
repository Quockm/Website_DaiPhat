import { redirect } from "next/navigation";

export default async function DecisionsRedirectPage({
  searchParams,
}: {
  searchParams: Promise<{ course?: string }>;
}) {
  const sp = await searchParams;
  const course = (sp?.course || "").trim();
  if (course) {
    redirect(`/records/exam-archive?tab=BC1&course=${encodeURIComponent(course)}`);
  }
  redirect("/records/exam-archive?tab=BC1");
}
