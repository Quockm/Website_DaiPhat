"use client";

import { useState, useTransition } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { CheckCircle2, Car, Users, UserSquare2, Loader2, AlertCircle, FileText } from "lucide-react";
import { updateSubApproval, approveCourse } from "@/actions/admissions";
import CourseDecisionExportModal from "@/components/courses/CourseDecisionExportModal";

function formatDisplayDate(val?: string | null) {
  if (!val || val === '-') return '-';
  return val;
}

export default function ApprovalDetailsClient({ 
  data, 
  onClose,
  onDataChange
}: { 
  data: any, 
  onClose?: () => void,
  onDataChange?: (newData: any) => void
}) {
  const { course, cars, teachers, students } = data;
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState("");
  const [openDecisionModal, setOpenDecisionModal] = useState(false);

  const handleSubApprove = (type: 'XE' | 'GV' | 'HOSO') => {
    if (!confirm("Xác nhận duyệt danh sách này?")) return;
    
    startTransition(async () => {
      setError("");
      const res = await updateSubApproval(course.id, type);
      if (!res.success) {
        setError(res.error || "Có lỗi xảy ra");
      } else {
        const newData = { ...data, course: { ...data.course } };
        if (type === 'XE') newData.course.duyetXe = 1;
        if (type === 'GV') newData.course.duyetGV = 1;
        if (type === 'HOSO') newData.course.duyetHoSo = 1;
        if (onDataChange) onDataChange(newData);
      }
    });
  };

  const hasStudents = (students?.length || 0) > 0;

  const handleApproveCourse = () => {
    const msg = hasStudents
      ? "Xác nhận phê duyệt hồ sơ và chuyển khóa sang trạng thái Đang đào tạo?"
      : "Xác nhận duyệt mở khóa và chuyển sang trạng thái Đang tuyển sinh?";
    if (!confirm(msg)) return;
    
    startTransition(async () => {
      setError("");
      const res = await approveCourse(course.id);
      if (res.success) {
        if (onClose) onClose();
      } else {
        setError(res.error || "Có lỗi xảy ra");
      }
    });
  };

  const isMoto = ['A', 'A1'].includes(course.hangXe);
  const canApproveCourse = isMoto ? true : Boolean(course.duyetXe && course.duyetGV);

  const getCardStyle = (isApproved: boolean) => {
    return isApproved 
      ? "border-emerald-200 bg-emerald-50/20" 
      : "border-slate-200 bg-white";
  };

  const getHeaderStyle = (isApproved: boolean) => {
    return isApproved 
      ? "bg-emerald-50 border-emerald-200 text-emerald-800" 
      : "bg-slate-50/70 border-slate-200 text-slate-800";
  };

  return (
    <div className="w-full flex flex-col max-h-[90vh] overflow-hidden bg-white">
      <div className="bg-slate-50 border-b border-slate-200 px-6 py-4 pr-12 flex items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <div className="p-2 rounded-lg bg-indigo-50 text-indigo-600 border border-indigo-100 shrink-0">
            <CheckCircle2 className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h2 className="text-lg font-bold text-slate-800 truncate">{course.name}</h2>
            <p className="text-slate-500 mt-0.5 text-xs sm:text-sm font-medium flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <span className="whitespace-nowrap">Mã khóa: <strong className="text-slate-700">{course.id}</strong></span>
              <span>•</span>
              <span className="whitespace-nowrap">Trung tâm: <strong className="text-slate-700">{course.trungTam || 'Đại Phát'}</strong></span>
              <span>•</span>
              <span className="whitespace-nowrap">Hạng: <strong className="text-indigo-600">{course.hangXe}</strong></span>
              <span>•</span>
              <span className="whitespace-nowrap">Khai giảng: <strong className="text-slate-700">{course.khaiGiang || '-'}</strong></span>
            </p>
          </div>
        </div>
      </div>

      <div className="p-6 bg-white overflow-y-auto flex-1 min-h-0 space-y-5">
        {!canApproveCourse && (
          <div className="p-3.5 bg-amber-50 text-amber-800 rounded-xl flex items-center justify-between gap-3 border border-amber-200 text-sm">
            <div className="flex items-center gap-2.5 font-medium">
              <AlertCircle className="w-5 h-5 text-amber-600 shrink-0" />
              <span>
                Vui lòng bấm <strong>&ldquo;Duyệt Xe&rdquo;</strong> và <strong>&ldquo;Duyệt GV&rdquo;</strong> ở 2 danh sách bên dưới trước khi phê duyệt khóa.
              </span>
            </div>
          </div>
        )}

        {error && (
          <div className="p-3.5 bg-rose-50 text-rose-700 rounded-xl flex items-center gap-3 border border-rose-200 text-sm font-medium">
            <AlertCircle className="w-5 h-5 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {!isMoto && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {/* CARS LIST */}
            <Card className={`rounded-xl shadow-sm overflow-hidden transition-all border ${getCardStyle(course.duyetXe)}`}>
              <div className={`border-b px-4 py-3.5 flex flex-wrap items-center justify-between gap-3 ${getHeaderStyle(course.duyetXe)}`}>
                <div className="flex items-center gap-2">
                  <Car className="w-5 h-5 shrink-0" />
                  <CardTitle className="text-base font-bold m-0">Danh sách Xe ({cars.length})</CardTitle>
                </div>
                {course.duyetXe ? (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-emerald-100 text-emerald-800 border border-emerald-200 whitespace-nowrap">
                    <CheckCircle2 className="w-3.5 h-3.5" /> Đã duyệt Xe
                  </span>
                ) : (
                  <Button size="sm" variant="outline" className="bg-white border-indigo-200 text-indigo-700 hover:bg-indigo-50 font-bold whitespace-nowrap" onClick={() => handleSubApprove('XE')} disabled={isPending}>
                    Duyệt Xe
                  </Button>
                )}
              </div>
              <CardContent className="p-4 max-h-[380px] overflow-y-auto custom-scrollbar">
                {cars.length === 0 ? (
                  <p className="text-sm text-slate-500 italic">Chưa phân công xe nào.</p>
                ) : (
                  <ul className="space-y-2.5">
                    {cars.map((c: any, idx: number) => (
                      <li key={idx} className="p-3 bg-white border border-slate-200 rounded-lg shadow-2xs">
                        <div className="font-bold text-slate-900 text-sm sm:text-base flex items-center gap-2 whitespace-nowrap">
                          <span>{c.bienSo}</span>
                          {c.nhanHieu && <span className="text-xs font-medium bg-slate-100 text-slate-600 px-2 py-0.5 rounded">{c.nhanHieu}</span>}
                        </div>
                        <div className="text-xs text-slate-500 mt-1.5 grid grid-cols-2 gap-y-1.5 gap-x-2">
                          <div className="whitespace-nowrap"><span className="font-medium text-slate-600">Hạng ĐT:</span> {c.hangXe || c.loaiXe || '-'}</div>
                          <div className="truncate pr-2" title={c.chuXe}><span className="font-medium text-slate-600">Chủ xe:</span> {c.chuXe || '-'}</div>
                          <div className="whitespace-nowrap"><span className="font-medium text-slate-600">Hạn ĐK:</span> <span className="font-semibold text-amber-700 bg-amber-50 px-1.5 py-0.5 rounded whitespace-nowrap">{formatDisplayDate(c.hanDangKiem)}</span></div>
                          <div className="whitespace-nowrap"><span className="font-medium text-slate-600">Hạn GTL:</span> <span className="font-semibold text-amber-700 bg-amber-50 px-1.5 py-0.5 rounded whitespace-nowrap">{formatDisplayDate(c.hanGPTL)}</span></div>
                          <div className="col-span-2 whitespace-nowrap"><span className="font-medium text-slate-600">Hạn phí DAT:</span> <span className="font-semibold text-amber-700 bg-amber-50 px-1.5 py-0.5 rounded whitespace-nowrap">{formatDisplayDate(c.hanPhiDAT)}</span></div>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </CardContent>
            </Card>

            {/* TEACHERS LIST */}
            <Card className={`rounded-xl shadow-sm overflow-hidden transition-all border ${getCardStyle(course.duyetGV)}`}>
              <div className={`border-b px-4 py-3.5 flex flex-wrap items-center justify-between gap-3 ${getHeaderStyle(course.duyetGV)}`}>
                <div className="flex items-center gap-2">
                  <UserSquare2 className="w-5 h-5 shrink-0" />
                  <CardTitle className="text-base font-bold m-0">Danh sách Giáo viên ({teachers.length})</CardTitle>
                </div>
                {course.duyetGV ? (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-emerald-100 text-emerald-800 border border-emerald-200 whitespace-nowrap">
                    <CheckCircle2 className="w-3.5 h-3.5" /> Đã duyệt GV
                  </span>
                ) : (
                  <Button size="sm" variant="outline" className="bg-white border-indigo-200 text-indigo-700 hover:bg-indigo-50 font-bold whitespace-nowrap" onClick={() => handleSubApprove('GV')} disabled={isPending}>
                    Duyệt GV
                  </Button>
                )}
              </div>
              <CardContent className="p-4 max-h-[380px] overflow-y-auto custom-scrollbar">
                {teachers.length === 0 ? (
                  <p className="text-sm text-slate-500 italic">Chưa phân công giáo viên nào.</p>
                ) : (
                  <ul className="space-y-2.5">
                    {teachers.map((t: any, idx: number) => (
                      <li key={idx} className="p-3 bg-white border border-slate-200 rounded-lg shadow-2xs">
                        <div className="font-bold text-slate-900 text-sm sm:text-base">{t.hoTen}</div>
                        <div className="text-xs text-slate-500 mt-1.5 grid grid-cols-2 gap-y-1.5 gap-x-2">
                          <div className="whitespace-nowrap"><span className="font-medium text-slate-600">Ngày sinh:</span> {formatDisplayDate(t.ngaySinh)}</div>
                          <div className="whitespace-nowrap"><span className="font-medium text-slate-600">SĐT:</span> {t.sdt || '-'}</div>
                          <div className="whitespace-nowrap"><span className="font-medium text-slate-600">CCCD:</span> {t.cccd || '-'}</div>
                          <div className="whitespace-nowrap"><span className="font-medium text-slate-600">Hạng GVTH:</span> {t.hangGVTH || '-'}</div>
                          <div className="whitespace-nowrap"><span className="font-medium text-slate-600">Hạng GPLX:</span> {t.hangGPLX || '-'}</div>
                          <div className="whitespace-nowrap"><span className="font-medium text-slate-600">Hạn GPLX:</span> <span className="font-semibold text-amber-700 bg-amber-50 px-1.5 py-0.5 rounded whitespace-nowrap">{formatDisplayDate(t.hanGPLX)}</span></div>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </CardContent>
            </Card>
          </div>
        )}

        {/* STUDENTS LIST */}
        <Card className={`rounded-xl shadow-sm overflow-hidden border ${getCardStyle(Boolean(course.duyetHoSo && hasStudents))}`}>
          <CardHeader className={`border-b py-3.5 px-4 flex flex-row flex-wrap items-center justify-between gap-3 ${getHeaderStyle(Boolean(course.duyetHoSo && hasStudents))}`}>
            <CardTitle className="text-base font-bold flex items-center gap-2 m-0">
              <Users className="w-5 h-5 text-indigo-600 shrink-0" />
              <span>Danh sách Học viên trong khóa ({students?.length || 0} / {course.luuLuong || 0} HV)</span>
            </CardTitle>
            {hasStudents && (
              course.duyetHoSo ? (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-emerald-100 text-emerald-800 border border-emerald-200 whitespace-nowrap">
                  <CheckCircle2 className="w-3.5 h-3.5" /> Đã duyệt Hồ sơ
                </span>
              ) : (
                <Button size="sm" variant="outline" className="bg-white border-indigo-200 text-indigo-700 hover:bg-indigo-50 font-bold whitespace-nowrap" onClick={() => handleSubApprove('HOSO')} disabled={isPending}>
                  Duyệt Hồ sơ
                </Button>
              )
            )}
          </CardHeader>
          <CardContent className="p-0">
            {!students || students.length === 0 ? (
              <p className="p-4 text-sm text-slate-500 italic">Khóa mới tạo chưa nhập học viên — bấm &ldquo;DUYỆT MỞ TUYỂN SINH&rdquo; bên dưới để mở khóa cho bộ phận tuyển sinh nhập hồ sơ.</p>
            ) : (
              <div className="max-h-[70dvh] overflow-auto bg-white">
                <table className="w-full text-sm text-left">
                  <thead className="sticky top-0 z-10 bg-slate-50 text-xs font-bold text-slate-600 uppercase tracking-wider border-b border-slate-200 shadow-[0_1px_0_0_#e2e8f0]">
                    <tr>
                      <th className="px-4 py-2.5 whitespace-nowrap">STT</th>
                      <th className="px-4 py-2.5 whitespace-nowrap">Họ và Tên</th>
                      <th className="px-4 py-2.5 whitespace-nowrap">Ngày sinh</th>
                      <th className="px-4 py-2.5 whitespace-nowrap">CCCD</th>
                      <th className="px-4 py-2.5 whitespace-nowrap">SĐT</th>
                      <th className="px-4 py-2.5 whitespace-nowrap">Đầu mối / Xe</th>
                      <th className="px-4 py-2.5 whitespace-nowrap">Giáo viên</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {students.map((s: any, idx: number) => (
                      <tr key={s.id || idx} className="hover:bg-indigo-50/25 transition-colors">
                        <td className="px-4 py-2.5 text-slate-500 whitespace-nowrap">{idx + 1}</td>
                        <td className="px-4 py-2.5 font-semibold text-slate-800 whitespace-nowrap">{s.hoTen}</td>
                        <td className="px-4 py-2.5 text-slate-600 whitespace-nowrap">{s.ngaySinh || '-'}</td>
                        <td className="px-4 py-2.5 font-mono text-xs text-slate-600 whitespace-nowrap">{s.cccd || '-'}</td>
                        <td className="px-4 py-2.5 text-slate-600 whitespace-nowrap">{s.soDienThoai || s.sdt || '-'}</td>
                        <td className="px-4 py-2.5 text-xs text-slate-600 whitespace-nowrap">{s.dauMoi || s.nguoiNop || '-'}</td>
                        <td className="px-4 py-2.5 text-xs text-indigo-700 font-medium whitespace-nowrap">{s.giaoVien || '-'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      <div className="bg-slate-50 border-t border-slate-200 px-6 py-3.5 flex flex-wrap items-center justify-between gap-2.5 shrink-0">
        <div>
          {(isMoto ? teachers.length > 0 : cars.length > 0 && teachers.length > 0) && (
            <Button
              type="button"
              variant="outline"
              onClick={() => setOpenDecisionModal(true)}
              className="gap-1.5 border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 font-bold"
            >
              <FileText className="w-4 h-4" />
              Xuất QĐ Kế Hoạch Mở Khóa (.docx)
            </Button>
          )}
        </div>
        <div className="flex items-center gap-2.5">
          {onClose && (
            <Button variant="outline" onClick={onClose}>
              Đóng
            </Button>
          )}
          <Button 
            onClick={handleApproveCourse}
            disabled={!canApproveCourse || isPending}
            className={`gap-2 text-white font-bold shadow-xs rounded-lg ${canApproveCourse ? 'bg-indigo-600 hover:bg-indigo-700' : 'bg-slate-400 cursor-not-allowed'}`}
          >
            {isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
            {hasStudents ? "DUYỆT VÀO ĐÀO TẠO" : "DUYỆT MỞ TUYỂN SINH"}
          </Button>
        </div>
      </div>

      <CourseDecisionExportModal
        open={openDecisionModal}
        maKhoa={course?.id || null}
        onClose={() => setOpenDecisionModal(false)}
      />
    </div>
  );
}
