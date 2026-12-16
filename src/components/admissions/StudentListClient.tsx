"use client";

import { useState, useEffect } from "react";
import { getStudentsList, StudentFilterParams } from "@/actions/students";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Loader2, Search, FilterX, Users } from "lucide-react";

export default function StudentListClient() {
  const [loading, setLoading] = useState(true);
  const [students, setStudents] = useState<any[]>([]);

  const [filters, setFilters] = useState<StudentFilterParams>({
    hangXe: "All",
    trungTam: "All",
    tinhTrang: "All",
    loaiTaiKhoanNhap: "All",
    search: "",
  });

  const [searchTemp, setSearchTemp] = useState("");

  const fetchStudents = async (currentFilters: StudentFilterParams) => {
    setLoading(true);
    try {
      const data = await getStudentsList(currentFilters);
      setStudents(data);
    } catch (error) {
      console.error(error);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchStudents(filters);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filters.hangXe, filters.trungTam, filters.tinhTrang, filters.loaiTaiKhoanNhap]);

  const handleSearch = () => {
    setFilters((prev) => ({ ...prev, search: searchTemp }));
    fetchStudents({ ...filters, search: searchTemp });
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      handleSearch();
    }
  };

  const clearFilters = () => {
    setSearchTemp("");
    const defaultFilters: StudentFilterParams = {
      hangXe: "All",
      trungTam: "All",
      tinhTrang: "All",
      loaiTaiKhoanNhap: "All",
      search: "",
    };
    setFilters(defaultFilters);
    fetchStudents(defaultFilters);
  };

  return (
    <div className="w-full bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden">
      <div className="p-4 sm:p-5 border-b border-slate-200 bg-slate-50/70 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5">
            <div className="p-1.5 rounded-lg bg-indigo-600 text-white shadow-xs shrink-0">
              <Users className="w-4 h-4" />
            </div>
            <h2 className="text-lg font-extrabold text-slate-900">
              Tra Cứu Danh Sách Hồ Sơ Tuyển Sinh
            </h2>
          </div>
          {students.length > 0 && (
            <span className="text-xs font-bold text-indigo-700 bg-indigo-50 border border-indigo-100 px-2.5 py-1 rounded-full whitespace-nowrap">
              Hiển thị {students.length} hồ sơ
            </span>
          )}
        </div>

        <div className="flex flex-wrap gap-3 items-end">
          <div className="space-y-1 flex-1 min-w-[200px]">
            <label className="text-xs font-bold text-slate-600">Tìm kiếm (Họ tên, CCCD, Người nhập)</label>
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                placeholder="Nhập từ khóa..."
                value={searchTemp}
                onChange={(e) => setSearchTemp(e.target.value)}
                onKeyDown={handleKeyDown}
                className="w-full h-9 pl-9 pr-4 border border-slate-200 rounded-lg bg-white text-xs sm:text-sm font-medium focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
          </div>

          <div className="space-y-1 w-full sm:w-[130px]">
            <label className="text-xs font-bold text-slate-600">Loại / Hạng</label>
            <Select value={filters.hangXe} onValueChange={(val) => setFilters((p) => ({ ...p, hangXe: val }))}>
              <SelectTrigger className="bg-white border-slate-200 h-9">
                <SelectValue placeholder="Tất cả" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="All">Tất cả</SelectItem>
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

          <div className="space-y-1 w-full sm:w-[130px]">
            <label className="text-xs font-bold text-slate-600">Trung tâm</label>
            <Select value={filters.trungTam} onValueChange={(val) => setFilters((p) => ({ ...p, trungTam: val }))}>
              <SelectTrigger className="bg-white border-slate-200 h-9">
                <SelectValue placeholder="Tất cả" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="All">Tất cả</SelectItem>
                <SelectItem value="Đại Phát">Đại Phát</SelectItem>
                <SelectItem value="Tiến Thành">Tiến Thành</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1 w-full sm:w-[165px]">
            <label className="text-xs font-bold text-slate-600">Trạng thái / Hàng chờ</label>
            <Select value={filters.tinhTrang} onValueChange={(val) => setFilters((p) => ({ ...p, tinhTrang: val }))}>
              <SelectTrigger className="bg-white border-slate-200 h-9">
                <SelectValue placeholder="Tất cả" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="All">Tất cả</SelectItem>
                <SelectItem value="Hàng chờ">⏳ Hàng chờ (Chưa phân khóa)</SelectItem>
                <SelectItem value="Đang tuyển sinh">Đang tuyển sinh</SelectItem>
                <SelectItem value="Chờ duyệt">Chờ duyệt</SelectItem>
                <SelectItem value="Đang đào tạo">Đang đào tạo</SelectItem>
                <SelectItem value="Đang hoạt động">Đang hoạt động</SelectItem>
                <SelectItem value="Đã sát hạch">Đã sát hạch</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1 w-full sm:w-[175px]">
            <label className="text-xs font-bold text-slate-600">Nguồn TK nhập</label>
            <Select
              value={filters.loaiTaiKhoanNhap}
              onValueChange={(val) => setFilters((p) => ({ ...p, loaiTaiKhoanNhap: val }))}
            >
              <SelectTrigger className="bg-white border-slate-200 h-9">
                <SelectValue placeholder="Tất cả" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="All">Tất cả nguồn TK</SelectItem>
                <SelectItem value="Tuyển sinh Văn phòng">🏢 Tuyển sinh Văn phòng</SelectItem>
                <SelectItem value="Tuyển sinh Sân">🏁 Tuyển sinh bên Sân</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="flex gap-2 ml-auto shrink-0">
            <Button
              variant="outline"
              onClick={clearFilters}
              className="h-9 bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
            >
              <FilterX className="w-4 h-4 mr-1.5" />
              Xóa lọc
            </Button>
            <Button
              onClick={handleSearch}
              disabled={loading}
              className="h-9 bg-indigo-600 hover:bg-indigo-700 text-white font-bold shadow-xs rounded-lg"
            >
              {loading ? <Loader2 className="w-4 h-4 mr-1.5 animate-spin" /> : <Search className="w-4 h-4 mr-1.5" />}
              Tìm kiếm
            </Button>
          </div>
        </div>
      </div>

      <div className="isolate max-h-[72dvh] overflow-auto bg-white">
        <table className="w-full min-w-[1320px] text-sm text-left">
          <thead className="sticky top-0 z-30 bg-slate-50 text-xs font-bold text-slate-600 uppercase tracking-wider border-b border-slate-200 shadow-[0_1px_0_0_#e2e8f0]">
            <tr>
              <th className="px-4 py-3 sticky left-0 z-20 bg-slate-50 border-r border-slate-200 w-[50px]">STT</th>
              <th className="px-4 py-3 sticky left-[50px] z-20 bg-slate-50 border-r border-slate-200 w-[180px]">Họ và tên</th>
              <th className="px-4 py-3">Ngày sinh</th>
              <th className="px-4 py-3">CCCD</th>
              <th className="px-4 py-3">SĐT</th>
              <th className="px-4 py-3">Người nộp</th>
              <th className="px-4 py-3">Người nhập &amp; Nguồn TK</th>
              <th className="px-4 py-3">Khóa học / Hàng chờ</th>
              <th className="px-4 py-3">Hạng</th>
              <th className="px-4 py-3 text-center">TT</th>
              <th className="px-4 py-3 text-center">HĐ</th>
              <th className="px-4 py-3 text-center" title="Đã xuất Hoá đơn điện tử">HĐĐT</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 bg-white">
            {loading && students.length === 0 ? (
              <tr>
                <td colSpan={12} className="px-4 py-12 text-center text-slate-500">
                  <Loader2 className="w-6 h-6 animate-spin mx-auto mb-2 text-indigo-500" />
                  Đang tải dữ liệu...
                </td>
              </tr>
            ) : students.length === 0 ? (
              <tr>
                <td colSpan={12} className="px-4 py-12 text-center text-slate-500 font-medium">
                  Không tìm thấy học viên nào phù hợp.
                </td>
              </tr>
            ) : (
              students.map((student, index) => {
                let displayNgaySinh = (student.ngaySinh || "").replace(/\//g, "-");
                if (displayNgaySinh.includes("-") && displayNgaySinh.split("-")[0].length === 4) {
                  const parts = displayNgaySinh.split("-");
                  displayNgaySinh = `${parts[2]}-${parts[1]}-${parts[0]}`;
                }
                const isSan = student.loaiTaiKhoanNhap === "Tuyển sinh Sân";
                const isWaiting = student.maKhoa?.trim() === "HANG_CHO";

                return (
                  <tr key={student.id} className="hover:bg-indigo-50/25 transition-colors group">
                    <td className="px-4 py-3 font-semibold text-slate-400 sticky left-0 z-10 bg-white border-r border-slate-100">
                      {index + 1}
                    </td>
                    <td className="px-4 py-3 font-bold text-slate-900 sticky left-[50px] z-10 bg-white border-r border-slate-100 uppercase whitespace-nowrap">
                      {student.hoTen}
                    </td>
                    <td className="px-4 py-3 text-slate-600 whitespace-nowrap">{displayNgaySinh}</td>
                    <td className="px-4 py-3 text-slate-600 font-mono text-xs whitespace-nowrap">{student.cccd}</td>
                    <td className="px-4 py-3 text-slate-600 whitespace-nowrap">{student.soDienThoai}</td>
                    <td className="px-4 py-3 text-slate-600 whitespace-nowrap">{student.nguoiNop || "-"}</td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      {student.nguoiNhap ? (
                        <div className="flex items-center gap-1.5">
                          <span className="font-semibold text-slate-800 text-xs">{student.nguoiNhap}</span>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                              isSan
                                ? "bg-amber-50 text-amber-800 border-amber-200"
                                : "bg-sky-50 text-sky-800 border-sky-200"
                            }`}
                          >
                            {isSan ? "Bên Sân" : "Văn phòng"}
                          </span>
                        </div>
                      ) : (
                        <span className="text-xs text-slate-400">—</span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      {isWaiting ? (
                        <div>
                          <span className="inline-flex items-center px-2.5 py-0.5 rounded-md bg-amber-50 text-amber-800 border border-amber-200 text-xs font-bold">
                            ⏳ Hàng chờ ({student.trungTam})
                          </span>
                          {student.ghiChu && (
                            <div className="text-xs text-slate-600 font-medium mt-1 max-w-[240px] truncate" title={student.ghiChu}>
                              {student.ghiChu}
                            </div>
                          )}
                        </div>
                      ) : (
                        <>
                          <div className="text-slate-900 font-semibold truncate max-w-[200px]" title={student.tenKhoa}>
                            {student.tenKhoa || student.maKhoa || "-"}
                          </div>
                          <div className="text-xs text-slate-500">
                            {student.trungTam}
                            {student.ghiChu ? ` · ${student.ghiChu}` : ""}
                          </div>
                        </>
                      )}
                    </td>
                    <td className="px-4 py-3 font-bold text-indigo-600 whitespace-nowrap">{student.hangXe || "-"}</td>
                    <td className="px-4 py-3 text-center text-emerald-600 font-bold whitespace-nowrap">
                      {student.tienThu === "Đã thanh toán" || student.tienThu === "1" || student.daNop > 0 ? "✓" : ""}
                    </td>
                    <td className="px-4 py-3 text-center text-indigo-600 font-bold whitespace-nowrap">
                      {student.hinhThucThu === "Đã nộp HD" || student.hinhThucThu === "1" ? "✓" : ""}
                    </td>
                    <td
                      className="px-4 py-3 text-center whitespace-nowrap"
                      title={student.hddtInfo || "Chưa xuất hoá đơn điện tử"}
                    >
                      {student.daXuatHDDT ? (
                        <span className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs font-extrabold">
                          ✓
                        </span>
                      ) : (
                        <span className="text-slate-300 text-xs">—</span>
                      )}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {students.length > 0 && (
        <div className="bg-slate-50 px-5 py-3 border-t border-slate-200 text-xs text-slate-500 flex justify-between items-center">
          <span>Hiển thị {students.length} hồ sơ (giới hạn 500 kết quả mới nhất)</span>
        </div>
      )}
    </div>
  );
}
