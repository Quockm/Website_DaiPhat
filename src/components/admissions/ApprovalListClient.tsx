"use client";

import { useState } from "react";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Search, CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useRouter } from "next/navigation";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { approveCourse, getApprovalDetails, getApprovedCourses } from "@/actions/admissions";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import ApprovalDetailsClient from "./ApprovalDetailsClient";

export default function ApprovalListClient({ initialCourses }: { initialCourses: any[] }) {
  const [searchTerm, setSearchTerm] = useState("");
  const [hangFilter, setHangFilter] = useState("ALL");
  const [trungTamFilter, setTrungTamFilter] = useState("ALL");
  const [submitting, setSubmitting] = useState<string | null>(null);
  
  const [selectedCourseData, setSelectedCourseData] = useState<any>(null);
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [loadingDetails, setLoadingDetails] = useState(false);

  const [isApprovedModalOpen, setIsApprovedModalOpen] = useState(false);
  const [approvedCourses, setApprovedCourses] = useState<any[]>([]);
  const [loadingApproved, setLoadingApproved] = useState(false);
  const [approvedCenterFilter, setApprovedCenterFilter] = useState("ALL");

  const router = useRouter();

  const filtered = initialCourses.filter(c => {
    const matchSearch = (c.name || "").toLowerCase().includes(searchTerm.toLowerCase()) ||
                        (c.id || "").toLowerCase().includes(searchTerm.toLowerCase());
    const matchHang = hangFilter === "ALL" || c.hangXe === hangFilter;
    const matchTrungTam = trungTamFilter === "ALL" || c.trungTam === trungTamFilter;
    return matchSearch && matchHang && matchTrungTam;
  });

  const handleApprove = async (course: any) => {
    const hasStudents = (course.soHocVienDaNhap || 0) > 0;
    const msg = hasStudents
      ? `Xác nhận phê duyệt hồ sơ khóa "${course.name}" (${course.soHocVienDaNhap} HV)? Khóa sẽ được chuyển sang trạng thái Đang đào tạo.`
      : `Xác nhận duyệt mở khóa "${course.name}"? Khóa sẽ được chuyển sang trạng thái Đang tuyển sinh để bắt đầu nhập học viên.`;
    if (!confirm(msg)) return;

    setSubmitting(course.id);
    const res = await approveCourse(course.id);
    setSubmitting(null);
    if (res.success) {
      router.refresh();
    } else {
      alert("Lỗi: " + res.error);
    }
  };

  const handleDetailsClick = async (maKhoa: string) => {
    setLoadingDetails(true);
    const data = await getApprovalDetails(maKhoa);
    setSelectedCourseData(data);
    setIsDialogOpen(true);
    setLoadingDetails(false);
  };

  const handleViewApproved = async () => {
    setLoadingApproved(true);
    setIsApprovedModalOpen(true);
    const data = await getApprovedCourses();
    setApprovedCourses(data);
    setLoadingApproved(false);
  };

  const visibleApproved = approvedCourses.filter(
    c => approvedCenterFilter === "ALL" || c.trungTam === approvedCenterFilter
  );

  return (
    <div className="w-full">
      <Card className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden">
        <CardHeader className="p-3.5 sm:p-4 bg-white border-b border-slate-200/80 flex flex-col xl:flex-row gap-3 items-start xl:items-center justify-between">
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="inline-flex bg-slate-100 p-0.5 rounded-lg border border-slate-200/70">
              {[
                { key: "ALL", label: "Tất cả", count: initialCourses.length },
                { key: "Đại Phát", label: "Đại Phát", count: initialCourses.filter(c => c.trungTam === "Đại Phát").length },
                { key: "Tiến Thành", label: "Tiến Thành", count: initialCourses.filter(c => c.trungTam === "Tiến Thành").length },
              ].map(tab => (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setTrungTamFilter(tab.key)}
                  className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-all flex items-center gap-1.5 cursor-pointer tabular-nums ${
                    trungTamFilter === tab.key
                      ? "bg-white text-slate-900 shadow-2xs"
                      : "text-slate-500 hover:text-slate-800"
                  }`}
                >
                  <span>{tab.label}</span>
                  <span className={`text-[11px] font-bold ${trungTamFilter === tab.key ? "text-indigo-600" : "text-slate-400"}`}>
                    {tab.count}
                  </span>
                </button>
              ))}
            </div>
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-800 bg-amber-50 px-2.5 py-1 rounded-full border border-amber-200/80 whitespace-nowrap tabular-nums">
              <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
              Chờ duyệt: {filtered.length} khóa
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2 w-full xl:w-auto">
            <div className="relative w-full sm:w-56">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                placeholder="Tìm mã hoặc tên khóa..."
                className="w-full h-9 pl-9 pr-3 border border-slate-200/90 rounded-lg bg-white text-xs sm:text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition-all"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
              />
            </div>
            <Select value={hangFilter} onValueChange={setHangFilter}>
              <SelectTrigger className="w-full sm:w-36 h-9 bg-white border-slate-200/90">
                <SelectValue placeholder="Hạng xe" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">Tất cả hạng</SelectItem>
                <SelectItem value="A1">Hạng A1</SelectItem>
                <SelectItem value="A">Hạng A</SelectItem>
                <SelectItem value="B-TD">Hạng B-TD</SelectItem>
                <SelectItem value="B-SS">Hạng B-SS</SelectItem>
                <SelectItem value="C1">Hạng C1</SelectItem>
                <SelectItem value="C">Hạng C</SelectItem>
                <SelectItem value="D2">Hạng D2</SelectItem>
                <SelectItem value="D">Hạng D</SelectItem>
              </SelectContent>
            </Select>
            <Button variant="outline" size="sm" onClick={handleViewApproved} disabled={loadingApproved} className="h-9 font-semibold text-slate-700 whitespace-nowrap">
              {loadingApproved ? "Đang tải..." : "Đã duyệt"}
            </Button>
          </div>
        </CardHeader>
        
        <CardContent className="p-0">
          <div className="max-h-[72dvh] overflow-auto bg-white">
            <table className="w-full text-sm text-left">
              <thead className="sticky top-0 z-10 bg-slate-50 text-xs font-bold text-slate-600 uppercase tracking-wider border-b border-slate-200 shadow-[0_1px_0_0_#e2e8f0]">
                <tr>
                  <th className="px-4 py-3 whitespace-nowrap">Mã Khóa</th>
                  <th className="px-4 py-3 whitespace-nowrap">Hạng Xe</th>
                  <th className="px-4 py-3 whitespace-nowrap">Trung tâm</th>
                  <th className="px-4 py-3 whitespace-nowrap">Khai Giảng</th>
                  <th className="px-4 py-3 whitespace-nowrap">Số Hồ Sơ</th>
                  <th className="px-4 py-3 whitespace-nowrap">Tiến độ duyệt</th>
                  <th className="px-4 py-3 text-right whitespace-nowrap">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {filtered.map(c => {
                  const isMoto = ['A', 'A1'].includes(c.hangXe);
                  const hasStudents = (c.soHocVienDaNhap || 0) > 0;
                  const readyToApprove = isMoto || (c.duyetXe && c.duyetGV);

                  return (
                    <tr key={c.id} className="hover:bg-indigo-50/25 transition-colors">
                      <td className="px-4 py-3.5 whitespace-nowrap">
                        <div className="font-bold text-slate-900">{c.name}</div>
                        <div className="text-xs text-slate-500 whitespace-nowrap">{c.id}</div>
                      </td>
                      <td className="px-4 py-3.5 font-bold text-indigo-600 whitespace-nowrap">Hạng {c.hangXe}</td>
                      <td className="px-4 py-3.5 text-slate-700 font-medium whitespace-nowrap">{c.trungTam}</td>
                      <td className="px-4 py-3.5 text-slate-600 whitespace-nowrap">{c.khaiGiang || '-'}</td>
                      <td className="px-4 py-3.5 whitespace-nowrap">
                        <span className="font-bold text-slate-900">{c.soHocVienDaNhap}</span>
                        <span className="text-slate-400"> / {c.luuLuong}</span>
                      </td>
                      <td className="px-4 py-3.5 whitespace-nowrap">
                        <div className="flex flex-wrap gap-1.5 items-center">
                          {isMoto ? (
                            <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 whitespace-nowrap">
                              {hasStudents ? `✓ Mô tô (${c.soHocVienDaNhap} HS chờ chốt)` : '✓ Mô tô (Sẵn sàng mở khóa)'}
                            </span>
                          ) : (
                            <>
                              <span
                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-bold border whitespace-nowrap ${
                                  c.duyetXe
                                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                    : 'bg-amber-50 text-amber-700 border-amber-200'
                                }`}
                              >
                                {c.duyetXe ? '✓ Xe: Đã duyệt' : '⏳ Xe: Chờ duyệt'}
                              </span>
                              <span
                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-bold border whitespace-nowrap ${
                                  c.duyetGV
                                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                    : 'bg-amber-50 text-amber-700 border-amber-200'
                                }`}
                              >
                                {c.duyetGV ? '✓ GV: Đã duyệt' : '⏳ GV: Chờ duyệt'}
                              </span>
                              {hasStudents && (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-bold bg-indigo-50 text-indigo-700 border border-indigo-200 whitespace-nowrap">
                                  📋 Chờ duyệt HS ({c.soHocVienDaNhap})
                                </span>
                              )}
                            </>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-2">
                          {readyToApprove && (
                            <Button
                              size="sm"
                              className="gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold whitespace-nowrap"
                              onClick={() => handleApprove(c)}
                              disabled={submitting === c.id}
                            >
                              <CheckCircle2 className="w-4 h-4" />
                              {hasStudents ? "Duyệt vào Đào tạo" : "Duyệt mở tuyển sinh"}
                            </Button>
                          )}
                          <Button 
                            size="sm" 
                            variant={readyToApprove ? "outline" : "default"}
                            className={`gap-1.5 whitespace-nowrap ${readyToApprove ? "" : "bg-indigo-600 hover:bg-indigo-700 text-white font-bold"}`}
                            onClick={() => handleDetailsClick(c.id)}
                            disabled={loadingDetails}
                          >
                            <CheckCircle2 className="w-4 h-4" />
                            Chi tiết Duyệt
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {filtered.length === 0 && (
                  <tr>
                    <td colSpan={7} className="px-4 py-8 text-center text-slate-500 font-medium">
                      Không có khóa học nào đang chờ duyệt.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
        <DialogContent className="max-w-6xl max-h-[90vh] flex flex-col p-0 overflow-hidden rounded-xl border border-slate-200 shadow-2xl">
          {selectedCourseData && (
            <ApprovalDetailsClient 
              data={selectedCourseData} 
              onClose={() => {
                setIsDialogOpen(false);
                router.refresh();
              }}
              onDataChange={(newData: any) => {
                setSelectedCourseData(newData);
                router.refresh();
              }}
            />
          )}
        </DialogContent>
      </Dialog>

      {/* Modal Danh Sách Đã Duyệt */}
      <Dialog open={isApprovedModalOpen} onOpenChange={setIsApprovedModalOpen}>
        <DialogContent className="max-w-5xl max-h-[85vh] grid grid-rows-[auto_minmax(0,1fr)_auto] p-0 overflow-hidden rounded-xl border border-slate-200 shadow-2xl">
          <div className="bg-slate-50 border-b border-slate-200 px-6 py-4 pr-12 flex flex-wrap items-center justify-between gap-3">
            <DialogHeader>
              <div className="flex items-center gap-3">
                <div className="p-2 rounded-lg bg-indigo-50 text-indigo-600 border border-indigo-100 shrink-0">
                  <CheckCircle2 className="w-5 h-5" />
                </div>
                <DialogTitle className="text-lg font-bold text-slate-800">
                  Danh sách khóa đã duyệt (Đang tuyển sinh &amp; Đang đào tạo)
                </DialogTitle>
              </div>
            </DialogHeader>
            <div className="inline-flex gap-1 bg-slate-200/70 p-1 rounded-xl">
              {["ALL", "Đại Phát", "Tiến Thành"].map(key => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setApprovedCenterFilter(key)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                    approvedCenterFilter === key ? "bg-indigo-600 text-white shadow-xs" : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  {key === "ALL" ? "Tất cả" : key}
                </button>
              ))}
            </div>
          </div>

          <div className="p-6 bg-white overflow-y-auto min-h-0">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {/* OTO Column */}
              <div className="bg-slate-50/70 p-4 rounded-xl border border-slate-200">
                <h3 className="text-base font-bold text-slate-800 mb-3 flex items-center gap-2 border-b border-slate-200 pb-2.5">
                  <div className="w-2 h-5 bg-indigo-600 rounded-full" />
                  Khóa Ô tô ({visibleApproved.filter(c => c.type === 'OTO').length})
                </h3>
                <div className="space-y-2.5">
                  {visibleApproved.filter(c => c.type === 'OTO').map(c => (
                    <div key={c.id} className="bg-white p-3 rounded-lg border border-slate-200 shadow-2xs">
                      <div className="flex items-center justify-between gap-2">
                        <div className="font-bold text-slate-900 truncate">{c.name}</div>
                        <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold border whitespace-nowrap ${
                          c.status === 'Đang đào tạo'
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : 'bg-blue-50 text-blue-700 border-blue-200'
                        }`}>
                          {c.status}
                        </span>
                      </div>
                      <div className="text-xs sm:text-sm text-slate-500 mt-1 flex justify-between gap-2">
                        <span className="font-bold text-indigo-600 whitespace-nowrap">Hạng {c.hangXe}</span>
                        <span className="whitespace-nowrap">{c.trungTam} • {c.soHocVienDaNhap}/{c.luuLuong} HV</span>
                      </div>
                      <div className="text-xs text-slate-400 mt-1 whitespace-nowrap">Khai giảng: {c.khaiGiang || '-'}</div>
                    </div>
                  ))}
                  {visibleApproved.filter(c => c.type === 'OTO').length === 0 && (
                    <div className="text-slate-500 text-sm italic">Không có khóa ô tô nào.</div>
                  )}
                </div>
              </div>

              {/* MOTO Column */}
              <div className="bg-slate-50/70 p-4 rounded-xl border border-slate-200">
                <h3 className="text-base font-bold text-slate-800 mb-3 flex items-center gap-2 border-b border-slate-200 pb-2.5">
                  <div className="w-2 h-5 bg-emerald-600 rounded-full" />
                  Khóa Mô tô ({visibleApproved.filter(c => c.type === 'MOTO').length})
                </h3>
                <div className="space-y-2.5">
                  {visibleApproved.filter(c => c.type === 'MOTO').map(c => (
                    <div key={c.id} className="bg-white p-3 rounded-lg border border-slate-200 shadow-2xs">
                      <div className="flex items-center justify-between gap-2">
                        <div className="font-bold text-slate-900 truncate">{c.name}</div>
                        <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold border whitespace-nowrap ${
                          c.status === 'Đang đào tạo'
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : 'bg-blue-50 text-blue-700 border-blue-200'
                        }`}>
                          {c.status}
                        </span>
                      </div>
                      <div className="text-xs sm:text-sm text-slate-500 mt-1 flex justify-between gap-2">
                        <span className="font-bold text-emerald-600 whitespace-nowrap">Hạng {c.hangXe}</span>
                        <span className="whitespace-nowrap">{c.trungTam} • {c.soHocVienDaNhap}/{c.luuLuong} HV</span>
                      </div>
                      <div className="text-xs text-slate-400 mt-1 whitespace-nowrap">Khai giảng: {c.khaiGiang || '-'}</div>
                    </div>
                  ))}
                  {visibleApproved.filter(c => c.type === 'MOTO').length === 0 && (
                    <div className="text-slate-500 text-sm italic">Không có khóa mô tô nào.</div>
                  )}
                </div>
              </div>
            </div>
          </div>

          <div className="bg-slate-50 border-t border-slate-200 px-6 py-3.5 flex items-center justify-end gap-2.5">
            <Button variant="outline" onClick={() => setIsApprovedModalOpen(false)}>
              Đóng
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
