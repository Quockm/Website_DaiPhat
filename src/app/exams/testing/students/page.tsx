import { TestingStudentsTab } from "@/components/exams/testing/TestingStudentsTab";
import { TestingWorkflowBar } from "@/components/exams/testing/TestingWorkflowBar";

export default function TestingStudentsPage() {
  return (
    <div className="w-full min-w-0">
      <TestingWorkflowBar />
      <TestingStudentsTab />
    </div>
  );
}
