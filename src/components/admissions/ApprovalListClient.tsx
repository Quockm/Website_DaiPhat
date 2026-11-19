"use client";

import { useState } from "react";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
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
  const [submitting, setSubmitting] = useState<string | null>(null);
  
  const [selectedCourseData, setSelectedCourseData] = useState<any>(null);
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [loadingDetails, setLoadingDetails] = useState(false);

  const [isApprovedModalOpen, setIsApprovedModalOpen] = useState(false);
  const [approvedCourses, setApprovedCourses] = useState<any[]>([]);
  const [loadingApproved, setLoadingApproved] = useState(false);

  const router = useRouter();

  const filtered = initialCourses.filter(c => {
    const matchSearch = (c.name || "").toLowerCase().includes(searchTerm.toLowerCase()) ||
                        (c.id || "").toLowerCase().includes(searchTerm.toLowerCase());
    const matchHang = hangFilter === "ALL" || c.hangXe === hangFilter;
    return matchSearch && matchHang;
  });

  const handleApprove = async (maKhoa: string) => {
    if (!confirm("Bạn có chắc chắn duyệt khóa này? Khóa sẽ được chuyển sang danh sách Đang đào tạo.")) return;
    setSubmitting(maKhoa);
    const res = await approveCourse(maKhoa);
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

  return (
    <div className="w-full">
      <Card className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden">
        <CardHeader className="p-4 sm:p-5 bg-slate-50/70 border-b border-slate-200 flex flex-col lg:flex-row gap-3 items-start lg:items-center justify-between">
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="p-1.5 rounded-lg bg-indigo-600 text-white shadow-xs shrink-0">
              <CheckCircle2 className="h-4 w-4" />
            </div>
            <h2 className="text-lg font-extrabold text-slate-900">Phê Duyệt Mở Khóa</h2>
            <span className="text-xs font-bold text-amber-800 bg-amber-50 px-3 py-1 rounded-full border border-amber-200 whitespace-nowrap">
              Chờ duyệt: {initialCourses.length} khóa
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 w-full lg:w-auto">
            <div className="relative w-full sm:w-64">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input 
                type="text"
                placeholder="Tìm theo mã khóa, tên khóa..." 
                className="w-full h-9 pl-9 pr-4 border border-slate-200 rounded-lg bg-white text-xs sm:text-sm font-medium focus:outline-none focus:ring-2 focus:ring-indigo-500"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
              />
            </div>
            <Select value={hangFilter} onValueChange={setHangFilter}>
              <SelectTrigger className="w-full sm:w-36 h-9 bg-white border-slate-200">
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
            <Button variant="outline" onClick={handleViewApproved} disabled={loadingApproved} className="h-9 font-semibold text-indigo-700 bg-white border-indigo-200 hover:bg-indigo-50 whitespace-nowrap">
              {loadingApproved ? "Đang tải..." : "Xem danh sách đã duyệt"}
            </Button>
          </div>
        </CardHeader>
        
        <CardContent className="p-0">
          <div className="overflow-x-auto overflow-y-hidden bg-white">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 text-xs font-bold text-slate-600 uppercase tracking-wider border-b border-slate-200">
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
                  return (
                    <tr key={c.id} className="hover:bg-indigo-50/25 transition-colors">
                      <td className="px-4 py-3.5 whitespace-nowrap">
                        <div className="font-bold text-slate-900">{c.name}</div>
                        <div className="text-xs text-slate-500 whitespace-nowrap">{c.id}</div>
                      </td>
                      <td className="px-4 py-3.5 font-bold text-indigo-600 whitespace-nowrap">Hạng {c.hangXe}</td>
                      <td className="px-4 py-3.5 text-slate-700 font-medium whitespace-nowrap">{c.trungTam}</td>
                      <td className="px-4 py-3.5 text-slate-600 whitespace-nowrap">{c.khaiGiang}</td>
                      <td className="px-4 py-3.5 whitespace-nowrap">
                        <span className="font-bold text-slate-900">{c.soHocVienDaNhap}</span>
                        <span className="text-slate-400"> / {c.luuLuong}</span>
                      </td>
                      <td className="px-4 py-3.5 whitespace-nowrap">
                        <div className="flex flex-wrap gap-1.5 items-center">
                          {['A', 'A1'].includes(c.hangXe) ? (
                            <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 whitespace-nowrap">
                              ✓ Mô tô (Sẵn sàng)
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
                            </>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-2">
                          {(['A', 'A1'].includes(c.hangXe) || (c.duyetXe && c.duyetGV)) && (
                            <Button
                              size="sm"
                              className="gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold whitespace-nowrap"
                              onClick={() => handleApprove(c.id)}
                              disabled={submitting === c.id}
                            >
                              <CheckCircle2 className="w-4 h-4" />
                              Duyệt mở khóa
                            </Button>
                          )}
                          <Button 
                            size="sm" 
                            variant={(['A', 'A1'].includes(c.hangXe) || (c.duyetXe && c.duyetGV)) ? "outline" : "default"}
                            className={`gap-1.5 whitespace-nowrap ${(['A', 'A1'].includes(c.hangXe) || (c.duyetXe && c.duyetGV)) ? "" : "bg-indigo-600 hover:bg-indigo-700 text-white font-bold"}`}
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
          <div className="bg-slate-50 border-b border-slate-200 px-6 py-4">
            <DialogHeader>
              <div className="flex items-center gap-3">
                <div className="p-2 rounded-lg bg-indigo-50 text-indigo-600 border border-indigo-100 shrink-0">
                  <CheckCircle2 className="w-5 h-5" />
                </div>
                <DialogTitle className="text-lg font-bold text-slate-800">
                  Danh sách khóa đã duyệt (Đang đào tạo)
                </DialogTitle>
              </div>
            </DialogHeader>
          </div>

          <div className="p-6 bg-white overflow-y-auto min-h-0">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {/* OTO Column */}
              <div className="bg-slate-50/70 p-4 rounded-xl border border-slate-200">
                <h3 className="text-base font-bold text-slate-800 mb-3 flex items-center gap-2 border-b border-slate-200 pb-2.5">
                  <div className="w-2 h-5 bg-indigo-600 rounded-full" />
                  Khóa Ô tô ({approvedCourses.filter(c => c.type === 'OTO').length})
                </h3>
                <div className="space-y-2.5">
                  {approvedCourses.filter(c => c.type === 'OTO').map(c => (
                    <div key={c.id} className="bg-white p-3 rounded-lg border border-slate-200 shadow-2xs">
                      <div className="font-bold text-slate-900">{c.name}</div>
                      <div className="text-xs sm:text-sm text-slate-500 mt-1 flex justify-between gap-2">
                        <span className="font-bold text-indigo-600 whitespace-nowrap">Hạng {c.hangXe}</span>
                        <span className="whitespace-nowrap">{c.trungTam}</span>
                      </div>
                      <div className="text-xs text-slate-400 mt-1 whitespace-nowrap">Khai giảng: {c.khaiGiang}</div>
                    </div>
                  ))}
                  {approvedCourses.filter(c => c.type === 'OTO').length === 0 && (
                    <div className="text-slate-500 text-sm italic">Không có khóa ô tô nào.</div>
                  )}
                </div>
              </div>

              {/* MOTO Column */}
              <div className="bg-slate-50/70 p-4 rounded-xl border border-slate-200">
                <h3 className="text-base font-bold text-slate-800 mb-3 flex items-center gap-2 border-b border-slate-200 pb-2.5">
                  <div className="w-2 h-5 bg-emerald-600 rounded-full" />
                  Khóa Mô tô ({approvedCourses.filter(c => c.type === 'MOTO').length})
                </h3>
                <div className="space-y-2.5">
                  {approvedCourses.filter(c => c.type === 'MOTO').map(c => (
                    <div key={c.id} className="bg-white p-3 rounded-lg border border-slate-200 shadow-2xs">
                      <div className="font-bold text-slate-900">{c.name}</div>
                      <div className="text-xs sm:text-sm text-slate-500 mt-1 flex justify-between gap-2">
                        <span className="font-bold text-emerald-600 whitespace-nowrap">Hạng {c.hangXe}</span>
                        <span className="whitespace-nowrap">{c.trungTam}</span>
                      </div>
                      <div className="text-xs text-slate-400 mt-1 whitespace-nowrap">Khai giảng: {c.khaiGiang}</div>
                    </div>
                  ))}
                  {approvedCourses.filter(c => c.type === 'MOTO').length === 0 && (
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
