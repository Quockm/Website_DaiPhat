import CreateCourseForm from '@/components/courses/CreateCourseForm';
import { getSession } from '@/lib/auth';
import { isTienThanhOtoScopedRole } from '@/lib/permissions';

export const dynamic = 'force-dynamic';

export default async function CreateCoursePage() {
  const session = await getSession();
  const isTienThanhOtoOnly = isTienThanhOtoScopedRole(session?.role);

  return (
    <div className="w-full min-w-0">
      <CreateCourseForm isTienThanhOtoOnly={isTienThanhOtoOnly} />
    </div>
  );
}
