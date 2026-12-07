import CoursesClient from './CoursesClient';
import { getCourses } from '@/actions/courses';

export const dynamic = 'force-dynamic';

export default async function CoursesPage({
  searchParams,
}: {
  searchParams: Promise<{ center?: string }>;
}) {
  const params = await searchParams;
  const initialCenter =
    params.center === 'Tiến Thành' ? 'Tiến Thành' : 'Đại Phát';
  const courses = await getCourses();

  return (
    <div className="w-full min-w-0">
      <CoursesClient 
        initialCourses={courses}
        initialCenter={initialCenter}
        title="Quản lý Khóa học" 
        description="Danh sách các khóa đào tạo lái xe và tiến độ tổng hợp." 
      />
    </div>
  );
}
