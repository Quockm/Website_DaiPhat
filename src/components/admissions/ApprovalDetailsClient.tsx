"use client";

import { useState, useTransition } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { ArrowLeft, CheckCircle2, Car, Users, UserSquare2, Loader2, AlertCircle } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { updateSubApproval, approveCourse } from "@/actions/admissions";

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

  const handleSubApprove = (type: 'XE' | 'GV' | 'HOSO') => {
    if (!confirm("Xác nhận duyệt danh sách này?")) return;
    
    startTransition(async () => {
      setError("");
      const res = await updateSubApproval(course.id, type);
      if (!res.success) {
        setError(res.error || "Có lỗi xảy ra");
      } else {
        const newData = { ...data };
        if (type === 'XE') newData.course.duyetXe = 1;
        if (type === 'GV') newData.course.duyetGV = 1;
        if (type === 'HOSO') newData.course.duyetHoSo = 1;
        if (onDataChange) onDataChange(newData);
      }
    });
  };

  const handleApproveCourse = () => {
    if (!confirm("Bạn có chắc chắn duyệt mở khóa này?")) return;
    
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
  const canApproveCourse = isMoto ? true : (course.duyetXe && course.duyetGV);

  const getCardStyle = (isApproved: boolean) => {
    return isApproved 
      ? "border-green-500 bg-green-50" 
      : "border-slate-200 bg-white";
  };

  const getHeaderStyle = (isApproved: boolean) => {
    return isApproved 
      ? "bg-green-500 border-green-600 text-white" 
      : "bg-slate-50 border-slate-200 text-slate-800";
  };

  return (
    <div className="p-6 w-full space-y-6 bg-slate-50/50 min-h-[500px]">
      <div className="flex items-center justify-between">
        <div className="flex items-start gap-4">
          <button onClick={onClose} className="mt-1 flex-shrink-0 p-2 hover:bg-slate-200 rounded-full transition-colors text-slate-600">
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div>
            <p className="text-lg font-bold tracking-tight text-slate-900">{course.name}</p>
            <p className="text-slate-600 mt-1 text-sm font-medium">
              Mã khóa: {course.id} | Hạng: {course.hangXe} | Khai giảng: {course.khaiGiang}
            </p>
          </div>
        </div>
        
        <Button 
          size="lg"
          onClick={handleApproveCourse}
          disabled={!canApproveCourse || isPending}
          className={`gap-2 text-white font-bold ${canApproveCourse ? 'bg-indigo-600 hover:bg-indigo-700' : 'bg-slate-400 cursor-not-allowed'}`}
        >
          {isPending ? <Loader2 className="w-5 h-5 animate-spin" /> : <CheckCircle2 className="w-5 h-5" />}
          DUYỆT MỞ KHÓA
        </Button>
      </div>

      {!canApproveCourse && (
        <div className="p-3.5 bg-amber-50 text-amber-800 rounded-xl flex items-center justify-between gap-3 border border-amber-200 text-sm">
          <div className="flex items-center gap-2.5 font-medium">
            <AlertCircle className="w-5 h-5 text-amber-600 shrink-0" />
            <span>
              Vui lòng bấm <strong>&ldquo;Duyệt Xe&rdquo;</strong> và <strong>&ldquo;Duyệt GV&rdquo;</strong> ở 2 danh sách bên dưới trước khi bấm <strong>DUYỆT MỞ KHÓA</strong>.
            </span>
          </div>
        </div>
      )}

      {error && (
        <div className="p-4 bg-red-50 text-red-600 rounded-lg flex items-center gap-3 border border-red-200">
          <AlertCircle className="w-5 h-5" />
          {error}
        </div>
      )}

      <div className={`grid grid-cols-1 ${isMoto ? 'md:grid-cols-1 w-full' : 'md:grid-cols-2'} gap-6`}>
        
        {/* CARS LIST */}
        {!isMoto && (
          <Card className={`shadow-sm transition-all ${getCardStyle(course.duyetXe)}`}>
            <div className={`border-b p-4 flex flex-col xl:flex-row items-start xl:items-center justify-between gap-3 rounded-t-xl ${getHeaderStyle(course.duyetXe)}`}>
              <div className="flex items-center gap-2">
                <Car className="w-5 h-5" />
                <CardTitle className="text-lg m-0">Danh sách Xe ({cars.length})</CardTitle>
              </div>
            {course.duyetXe ? (
              <CheckCircle2 className="w-6 h-6 text-white" />
            ) : (
              <Button size="sm" variant="outline" className="w-full xl:w-auto" onClick={() => handleSubApprove('XE')} disabled={isPending}>
                Duyệt Xe
              </Button>
            )}
          </div>
          <CardContent className="pt-4 h-[500px] overflow-y-auto">
            {cars.length === 0 ? (
              <p className="text-sm text-slate-500 italic">Chưa phân công xe nào.</p>
            ) : (
              <ul className="space-y-2">
                {cars.map((c: any, idx: number) => (
                  <li key={idx} className="p-3 bg-white border border-slate-100 rounded-md shadow-sm">
                    <div className="font-bold text-slate-900 text-base">{c.bienSo}</div>
                    <div className="text-xs text-slate-500 mt-2 grid grid-cols-2 gap-y-1.5">
                      <div><span className="font-medium text-slate-600">Loại:</span> {c.loaiXe || c.hangXe}</div>
                      <div className="truncate pr-2" title={c.chuXe}><span className="font-medium text-slate-600">Chủ xe:</span> {c.chuXe || '-'}</div>
                      <div><span className="font-medium text-slate-600">Hạn ĐK:</span> <span className="font-medium text-amber-700 bg-amber-50 px-1 rounded">{c.hanDangKiem ? new Date(c.hanDangKiem).toLocaleDateString('vi-VN') : '-'}</span></div>
                      <div><span className="font-medium text-slate-600">Hạn GTL:</span> <span className="font-medium text-amber-700 bg-amber-50 px-1 rounded">{c.hanGPTL ? new Date(c.hanGPTL).toLocaleDateString('vi-VN') : '-'}</span></div>
                      <div className="col-span-2"><span className="font-medium text-slate-600">Hạn phí DAT:</span> <span className="font-medium text-amber-700 bg-amber-50 px-1 rounded">{c.hanPhiDAT ? new Date(c.hanPhiDAT).toLocaleDateString('vi-VN') : '-'}</span></div>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
        )}

        {/* TEACHERS LIST */}
        {!isMoto && (
          <Card className={`shadow-sm transition-all ${getCardStyle(course.duyetGV)}`}>
            <div className={`border-b p-4 flex flex-col xl:flex-row items-start xl:items-center justify-between gap-3 rounded-t-xl ${getHeaderStyle(course.duyetGV)}`}>
              <div className="flex items-center gap-2">
                <UserSquare2 className="w-5 h-5" />
                <CardTitle className="text-lg m-0">Danh sách Giáo viên ({teachers.length})</CardTitle>
              </div>
            {course.duyetGV ? (
              <CheckCircle2 className="w-6 h-6 text-white" />
            ) : (
              <Button size="sm" variant="outline" className="w-full xl:w-auto" onClick={() => handleSubApprove('GV')} disabled={isPending}>
                Duyệt GV
              </Button>
            )}
          </div>
          <CardContent className="pt-4 h-[500px] overflow-y-auto">
            {teachers.length === 0 ? (
              <p className="text-sm text-slate-500 italic">Chưa phân công giáo viên nào.</p>
            ) : (
              <ul className="space-y-2">
                {teachers.map((t: any, idx: number) => (
                  <li key={idx} className="p-3 bg-white border border-slate-100 rounded-md shadow-sm">
                    <div className="font-bold text-slate-900 text-base">{t.hoTen}</div>
                    <div className="text-xs text-slate-500 mt-2 grid grid-cols-2 gap-y-1.5">
                      <div><span className="font-medium text-slate-600">Ngày sinh:</span> {t.ngaySinh ? new Date(t.ngaySinh).toLocaleDateString('vi-VN') : '-'}</div>
                      <div><span className="font-medium text-slate-600">SĐT:</span> {t.sdt || '-'}</div>
                      <div><span className="font-medium text-slate-600">CCCD:</span> {t.cccd || '-'}</div>
                      <div><span className="font-medium text-slate-600">Hạng GVTH:</span> {t.hangGVTH || '-'}</div>
                      <div><span className="font-medium text-slate-600">Hạng GPLX:</span> {t.hangGPLX || '-'}</div>
                      <div><span className="font-medium text-slate-600">Hạn GPLX:</span> <span className="font-medium text-amber-700 bg-amber-50 px-1 rounded">{t.hanGPLX ? new Date(t.hanGPLX).toLocaleDateString('vi-VN') : '-'}</span></div>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
        )}



      </div>

      {/* STUDENTS LIST */}
      <Card className="shadow-sm border-slate-200 bg-white">
        <CardHeader className="bg-slate-50 border-b border-slate-200 py-3.5 px-4">
          <CardTitle className="text-base font-bold text-slate-800 flex items-center gap-2">
            <Users className="w-5 h-5 text-indigo-600" />
            Danh sách Học viên trong khóa ({students?.length || 0} HV)
          </CardTitle>
        </CardHeader>
        <CardContent className="p-0 max-h-[320px] overflow-y-auto">
          {!students || students.length === 0 ? (
            <p className="p-4 text-sm text-slate-500 italic">Chưa có học viên nào được nhập trong khóa này.</p>
          ) : (
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 text-slate-600 border-b border-slate-200 sticky top-0">
                <tr>
                  <th className="px-4 py-2.5 font-semibold">STT</th>
                  <th className="px-4 py-2.5 font-semibold">Họ và Tên</th>
                  <th className="px-4 py-2.5 font-semibold">Ngày sinh</th>
                  <th className="px-4 py-2.5 font-semibold">CCCD</th>
                  <th className="px-4 py-2.5 font-semibold">SĐT</th>
                  <th className="px-4 py-2.5 font-semibold">Đầu mối / Xe</th>
                  <th className="px-4 py-2.5 font-semibold">Giáo viên</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {students.map((s: any, idx: number) => (
                  <tr key={s.id || idx} className="hover:bg-slate-50">
                    <td className="px-4 py-2 text-slate-500">{idx + 1}</td>
                    <td className="px-4 py-2 font-semibold text-slate-800">{s.hoTen}</td>
                    <td className="px-4 py-2 text-slate-600">{s.ngaySinh || '-'}</td>
                    <td className="px-4 py-2 font-mono text-xs text-slate-600">{s.cccd || '-'}</td>
                    <td className="px-4 py-2 text-slate-600">{s.soDienThoai || '-'}</td>
                    <td className="px-4 py-2 text-xs text-slate-600">{s.dauMoi || s.nguoiNop || '-'}</td>
                    <td className="px-4 py-2 text-xs text-indigo-700 font-medium">{s.giaoVien || '-'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
