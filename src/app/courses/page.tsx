import CoursesClient from './CoursesClient';
import { getCourses } from '@/actions/courses';

export const dynamic = 'force-dynamic';

export default async function CoursesPage() {
  const courses = await getCourses();

  return (
    <div className="w-full min-w-0">
      <CoursesClient 
        initialCourses={courses} 
        title="Quản lý Khóa học" 
        description="Danh sách các khóa đào tạo lái xe và tiến độ tổng hợp." 
      />
    </div>
  );
}
