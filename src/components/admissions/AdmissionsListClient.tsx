"use client";

import { useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Search, GraduationCap, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useRouter } from "next/navigation";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { submitCourseForApproval } from "@/actions/admissions";

export default function AdmissionsListClient({ initialCourses }: { initialCourses: any[] }) {
  const [searchTerm, setSearchTerm] = useState("");
  const [hangFilter, setHangFilter] = useState("ALL");
  const [trungTamFilter, setTrungTamFilter] = useState("ALL");
  const [submitting, setSubmitting] = useState<string | null>(null);
  const router = useRouter();

  const filtered = initialCourses.filter(c => {
    const matchSearch = (c.name || "").toLowerCase().includes(searchTerm.toLowerCase()) ||
                        (c.id || "").toLowerCase().includes(searchTerm.toLowerCase());
    const matchHang = hangFilter === "ALL" || c.hangXe === hangFilter;
    const matchTrungTam = trungTamFilter === "ALL" || c.trungTam === trungTamFilter;
    return matchSearch && matchHang && matchTrungTam;
  });

  const handleSubmitApproval = async (maKhoa: string) => {
    if (!confirm("Bạn có chắc chắn muốn trình duyệt khóa này?")) return;
    setSubmitting(maKhoa);
    const res = await submitCourseForApproval(maKhoa);
    setSubmitting(null);
    if (res.success) {
      router.refresh();
    } else {
      alert("Lỗi: " + res.error);
    }
  };

  return (
    <div className="w-full">
      <Card className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden">
        <CardHeader className="p-4 sm:p-5 bg-slate-50/70 border-b border-slate-200 flex flex-col xl:flex-row gap-3 items-start xl:items-center justify-between">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="p-1.5 rounded-lg bg-indigo-600 text-white shadow-xs shrink-0">
              <GraduationCap className="h-4 w-4" />
            </div>
            <h2 className="text-lg font-extrabold text-slate-900">
              Danh sách Khóa Chờ Nhập Hồ Sơ ({filtered.length})
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 w-full xl:w-auto">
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
            <div className="inline-flex flex-wrap gap-1 bg-slate-200/70 p-1 rounded-xl max-w-full">
              {[
                { key: "ALL", label: "Tất cả", count: initialCourses.length },
                { key: "Đại Phát", label: "Đại Phát", count: initialCourses.filter(c => c.trungTam === "Đại Phát").length },
                { key: "Tiến Thành", label: "Tiến Thành", count: initialCourses.filter(c => c.trungTam === "Tiến Thành").length },
              ].map(tab => (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setTrungTamFilter(tab.key)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer ${
                    trungTamFilter === tab.key
                      ? "bg-indigo-600 text-white shadow-xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  <span>{tab.label}</span>
                  <span className={`px-1.5 py-0.5 rounded-md text-[11px] font-bold leading-none ${trungTamFilter === tab.key ? "bg-indigo-500 text-white" : "bg-slate-300/60 text-slate-700"}`}>
                    {tab.count}
                  </span>
                </button>
              ))}
            </div>
            <Select value={hangFilter} onValueChange={setHangFilter}>
              <SelectTrigger className="w-full sm:w-40 h-9 bg-white border-slate-200">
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
          </div>
        </CardHeader>
        <CardContent className="p-0">
          <div className="overflow-x-auto overflow-y-hidden bg-white">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 text-xs font-bold text-slate-600 uppercase tracking-wider border-b border-slate-200">
                <tr>
                  <th className="px-4 py-3 whitespace-nowrap">Mã Khóa</th>
                  <th className="px-4 py-3 whitespace-nowrap">Trung Tâm</th>
                  <th className="px-4 py-3 whitespace-nowrap">Hạng Xe</th>
                  <th className="px-4 py-3 whitespace-nowrap">Khai Giảng</th>
                  <th className="px-4 py-3 whitespace-nowrap">Trạng Thái</th>
                  <th className="px-4 py-3 text-center whitespace-nowrap">Tiến Độ Nhập Hồ Sơ</th>
                  <th className="px-4 py-3 text-right whitespace-nowrap">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {filtered.map(c => {
                  const isMoto = ['A1', 'A'].includes(c.hangXe);
                  const isFull = (c.soHocVienDaNhap || 0) >= (c.luuLuong || 1);
                  return (
                    <tr key={c.id} className="hover:bg-indigo-50/25 transition-colors">
                      <td className="px-4 py-3.5 whitespace-nowrap">
                        <div className="font-bold text-slate-900">{c.name}</div>
                        <div className="text-xs text-slate-500 whitespace-nowrap">{c.id}</div>
                      </td>
                      <td className="px-4 py-3.5 text-slate-700 font-medium whitespace-nowrap">{c.trungTam || "Đại Phát"}</td>
                      <td className="px-4 py-3.5 font-bold text-indigo-600 whitespace-nowrap">Hạng {c.hangXe}</td>
                      <td className="px-4 py-3.5 text-slate-600 whitespace-nowrap">{c.khaiGiang}</td>
                      <td className="px-4 py-3.5 whitespace-nowrap">
                        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold bg-emerald-100 text-emerald-800 border border-emerald-200 whitespace-nowrap">
                          {c.status}
                        </span>
                      </td>
                      <td className="px-4 py-3.5 whitespace-nowrap">
                        <div className="flex flex-col items-center gap-1">
                          <span className="text-sm font-bold text-slate-900 whitespace-nowrap">
                            {c.soHocVienDaNhap} / {c.luuLuong}
                          </span>
                          <div className="w-32 h-2 bg-slate-100 rounded-full overflow-hidden">
                            <div 
                              className={`h-full rounded-full ${isFull ? 'bg-emerald-500' : 'bg-indigo-500'}`}
                              style={{ width: `${Math.min(100, (c.soHocVienDaNhap / (c.luuLuong || 1)) * 100)}%` }}
                            />
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-2">
                          <Button 
                            size="sm" 
                            variant="outline"
                            onClick={() => router.push(`${isMoto ? '/admissions/moto' : '/admissions/oto'}?courseId=${encodeURIComponent(c.id)}&center=${encodeURIComponent(c.trungTam || 'Đại Phát')}`)}
                            className="gap-1.5 whitespace-nowrap"
                          >
                            <GraduationCap className="w-4 h-4" />
                            {isFull ? "Xem / Sửa HS" : "Nhập HS"}
                          </Button>
                          {(isFull || (c.soHocVienDaNhap || 0) > 0) && (
                            <Button 
                              size="sm" 
                              className={`gap-1.5 text-white font-bold whitespace-nowrap ${isFull ? "bg-emerald-600 hover:bg-emerald-700" : "bg-indigo-600 hover:bg-indigo-700"}`}
                              onClick={() => handleSubmitApproval(c.id)}
                              disabled={submitting === c.id}
                            >
                              <Send className="w-3.5 h-3.5" />
                              Gửi Duyệt
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {filtered.length === 0 && (
                  <tr>
                    <td colSpan={7} className="px-4 py-8 text-center text-slate-500 font-medium">
                      Không có khóa học nào đang chờ nhập hồ sơ.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
