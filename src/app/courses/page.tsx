import CoursesClient from './CoursesClient';
import { getCourses } from '@/actions/courses';
import { getSession } from '@/lib/auth';
import { getLiveRbacMatrix } from '@/lib/rbac-server';
import {
  isRoleAllowedForModule,
  isTienThanhOtoScopedRole,
} from '@/lib/permissions';

export const dynamic = 'force-dynamic';

export default async function CoursesPage({
  searchParams,
}: {
  searchParams: Promise<{ center?: string }>;
}) {
  const [params, courses, session, matrix] = await Promise.all([
    searchParams,
    getCourses(),
    getSession(),
    getLiveRbacMatrix(),
  ]);
  const isTienThanhOtoOnly = isTienThanhOtoScopedRole(session?.role);
  const initialCenter =
    isTienThanhOtoOnly || params.center === 'Tiến Thành'
      ? 'Tiến Thành'
      : 'Đại Phát';
  const canManageCourse = session
    ? isTienThanhOtoOnly || isRoleAllowedForModule(session.role, 'dao_tao_khoa', matrix)
    : false;

  return (
    <div className="w-full min-w-0">
      <CoursesClient 
        initialCourses={courses}
        initialCenter={initialCenter}
        canManageCourse={canManageCourse}
        isTienThanhOtoOnly={isTienThanhOtoOnly}
        title="Quản lý Khóa học" 
        description="Danh sách các khóa đào tạo lái xe và tiến độ tổng hợp." 
      />
    </div>
  );
}
