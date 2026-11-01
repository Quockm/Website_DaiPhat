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
    <div className="p-6">
      <Card>
        <CardHeader className="flex flex-col lg:flex-row gap-4 items-start lg:items-center justify-between pb-4">
          <div className="flex flex-wrap items-center gap-3 w-full lg:w-auto">
            <div className="relative w-full sm:w-72">
              <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-slate-500" />
              <Input 
                placeholder="Tìm theo mã khóa, tên khóa..." 
                className="pl-9"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
              />
            </div>
            <div className="flex bg-slate-100 p-1 rounded-lg border border-slate-200">
              {[
                { key: "ALL", label: "Tất cả", count: initialCourses.length },
                { key: "Đại Phát", label: "Đại Phát", count: initialCourses.filter(c => c.trungTam === "Đại Phát").length },
                { key: "Tiến Thành", label: "Tiến Thành", count: initialCourses.filter(c => c.trungTam === "Tiến Thành").length },
              ].map(tab => (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setTrungTamFilter(tab.key)}
                  className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-all flex items-center gap-1.5 ${
                    trungTamFilter === tab.key
                      ? "bg-white text-indigo-700 shadow-sm"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  <span>{tab.label}</span>
                  <span className={`px-1.5 py-0.2 rounded-full text-[11px] ${trungTamFilter === tab.key ? "bg-indigo-50 text-indigo-700" : "bg-slate-200/80 text-slate-600"}`}>
                    {tab.count}
                  </span>
                </button>
              ))}
            </div>
            <Select value={hangFilter} onValueChange={setHangFilter}>
              <SelectTrigger className="w-36">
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
        <CardContent>
          <div className="rounded-md border border-slate-200 overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="px-4 py-3 font-medium">Mã Khóa</th>
                  <th className="px-4 py-3 font-medium">Trung Tâm</th>
                  <th className="px-4 py-3 font-medium">Hạng Xe</th>
                  <th className="px-4 py-3 font-medium">Khai Giảng</th>
                  <th className="px-4 py-3 font-medium">Trạng Thái</th>
                  <th className="px-4 py-3 font-medium text-center">Tiến Độ Nhập Hồ Sơ</th>
                  <th className="px-4 py-3 font-medium text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {filtered.map(c => {
                  const isMoto = ['A1', 'A'].includes(c.hangXe);
                  const isFull = (c.soHocVienDaNhap || 0) >= (c.luuLuong || 1);
                  return (
                    <tr key={c.id} className="hover:bg-slate-50">
                      <td className="px-4 py-4">
                        <div className="font-medium text-slate-900">{c.name}</div>
                        <div className="text-xs text-slate-500">{c.id}</div>
                      </td>
                      <td className="px-4 py-4 text-slate-700 font-medium">{c.trungTam || "Đại Phát"}</td>
                      <td className="px-4 py-4 font-medium text-indigo-600">Hạng {c.hangXe}</td>
                      <td className="px-4 py-4 text-slate-600">{c.khaiGiang}</td>
                      <td className="px-4 py-4">
                        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-emerald-100 text-emerald-800">
                          {c.status}
                        </span>
                      </td>
                      <td className="px-4 py-4">
                        <div className="flex flex-col items-center gap-1">
                          <span className="text-sm font-medium text-slate-900">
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
                      <td className="px-4 py-4 text-right">
                        <div className="inline-flex items-center justify-end gap-2">
                          <Button 
                            size="sm" 
                            variant="outline"
                            onClick={() => router.push(`${isMoto ? '/admissions/moto' : '/admissions/oto'}?courseId=${encodeURIComponent(c.id)}&center=${encodeURIComponent(c.trungTam || 'Đại Phát')}`)}
                            className="gap-1.5"
                          >
                            <GraduationCap className="w-4 h-4" />
                            {isFull ? "Xem / Sửa HS" : "Nhập HS"}
                          </Button>
                          {(isFull || (c.soHocVienDaNhap || 0) > 0) && (
                            <Button 
                              size="sm" 
                              className={`gap-1.5 text-white ${isFull ? "bg-emerald-600 hover:bg-emerald-700" : "bg-indigo-600 hover:bg-indigo-700"}`}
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
                    <td colSpan={7} className="px-4 py-8 text-center text-slate-500">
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
