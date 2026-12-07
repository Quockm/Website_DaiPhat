import { redirect } from "next/navigation";

export default function TestingFastPointRedirectPage() {
  redirect("/exams/testing/scores");
}
