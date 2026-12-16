import Link from "next/link";
import { ShieldAlert, ArrowLeft } from "lucide-react";
import { getSession } from "@/lib/auth";
import {
  getDefaultHomePathForRole,
  isTienThanhOtoScopedRole,
  ROLE_META,
} from "@/lib/permissions";

export default async function ForbiddenPage({
  searchParams,
}: {
  searchParams: Promise<{ from?: string }>;
}) {
  const [session, params] = await Promise.all([getSession(), searchParams]);
  const role = session?.role || "Nhân sự";
  const roleInfo = ROLE_META[role];

  return (
    <div className="flex min-h-[70dvh] items-center justify-center p-4">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 text-center shadow-xs space-y-4">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-rose-50 text-rose-600 border border-rose-200/70">
          <ShieldAlert className="h-6 w-6" />
        </div>

        <div className="space-y-1.5">
          <h1 className="text-lg font-bold text-slate-900">
            Không có quyền truy cập chức năng này
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 leading-relaxed">
            Tài khoản <strong className="text-slate-800">{session?.username}</strong> đang thuộc nhóm quyền{" "}
            <strong className="text-indigo-700">{roleInfo?.label || role}</strong> nên không được phép mở đường dẫn{" "}
            {params?.from ? (
              <code className="rounded bg-slate-100 px-1.5 py-0.5 text-xs text-slate-700">
                {params.from}
              </code>
            ) : (
              "này"
            )}
            .
          </p>
        </div>

        <div className="pt-2 flex items-center justify-center gap-2.5">
          <Link
            href={getDefaultHomePathForRole(role)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 px-4 py-2 text-xs sm:text-sm font-semibold text-white transition-colors"
          >
            <ArrowLeft className="h-4 w-4" />
            {isTienThanhOtoScopedRole(role)
              ? "Về Tuyển sinh Ô tô Tiến Thành"
              : "Về trang Tổng quan"}
          </Link>
        </div>
      </div>
    </div>
  );
}
