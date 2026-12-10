import CoursesClient from './CoursesClient';
import { getCourses } from '@/actions/courses';
import { getSession } from '@/lib/auth';
import { getLiveRbacMatrix } from '@/lib/rbac-server';
import { isRoleAllowedForModule } from '@/lib/permissions';

export const dynamic = 'force-dynamic';

export default async function CoursesPage({
  searchParams,
}: {
  searchParams: Promise<{ center?: string }>;
}) {
  const params = await searchParams;
  const initialCenter =
    params.center === 'Tiến Thành' ? 'Tiến Thành' : 'Đại Phát';
  const [courses, session, matrix] = await Promise.all([
    getCourses(),
    getSession(),
    getLiveRbacMatrix(),
  ]);
  const canManageCourse = session
    ? isRoleAllowedForModule(session.role, 'dao_tao_khoa', matrix)
    : false;

  return (
    <div className="w-full min-w-0">
      <CoursesClient 
        initialCourses={courses}
        initialCenter={initialCenter}
        canManageCourse={canManageCourse}
        title="Quản lý Khóa học" 
        description="Danh sách các khóa đào tạo lái xe và tiến độ tổng hợp." 
      />
    </div>
  );
}
