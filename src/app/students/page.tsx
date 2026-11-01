import { Plus, Download } from "lucide-react";
import StudentsClient from "./StudentsClient";
import { getStudents, getCourseList } from "@/actions/students";

export default async function StudentsPage() {
  const [initialData, courseList] = await Promise.all([
    getStudents(1, 50, "", "", "B"),
    getCourseList(),
  ]);

  return (
    <div className="space-y-6">
      <StudentsClient 
        initialStudents={initialData.data} 
        initialTotal={initialData.totalRecords}
        initialCompleted={initialData.completedRecords}
        initialIncomplete={initialData.incompleteRecords}
        initialPages={initialData.totalPages}
        courseList={courseList}
      />
    </div>
  );
}
