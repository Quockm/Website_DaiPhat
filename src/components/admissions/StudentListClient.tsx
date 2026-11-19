"use client";

import { useState, useEffect } from "react";
import { getStudentsList, StudentFilterParams } from "@/actions/students";
import { Input } from "@/components/ui/input";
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
    hangXe: 'All',
    trungTam: 'All',
    tinhTrang: 'All',
    search: ''
  });
  
  const [searchTemp, setSearchTemp] = useState('');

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
  }, [filters.hangXe, filters.trungTam, filters.tinhTrang]);

  const handleSearch = () => {
    setFilters(prev => ({ ...prev, search: searchTemp }));
    fetchStudents({ ...filters, search: searchTemp });
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      handleSearch();
    }
  };

  const clearFilters = () => {
    setSearchTemp('');
    const defaultFilters = { hangXe: 'All', trungTam: 'All', tinhTrang: 'All', search: '' };
    setFilters(defaultFilters);
    fetchStudents(defaultFilters);
  };

  return (
    <div className="w-full bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden">
      {/* Header / Filters Area */}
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

        <div className="flex flex-wrap lg:flex-nowrap gap-3 items-end">
          <div className="space-y-1 flex-1 min-w-[200px]">
            <label className="text-xs font-bold text-slate-600">Tìm kiếm (Họ tên, CCCD)</label>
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

          <div className="space-y-1 w-full sm:w-[140px]">
            <label className="text-xs font-bold text-slate-600">Loại / Hạng</label>
            <Select value={filters.hangXe} onValueChange={(val) => setFilters(p => ({...p, hangXe: val}))}>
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

          <div className="space-y-1 w-full sm:w-[140px]">
            <label className="text-xs font-bold text-slate-600">Trung tâm</label>
            <Select value={filters.trungTam} onValueChange={(val) => setFilters(p => ({...p, trungTam: val}))}>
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

          <div className="space-y-1 w-full sm:w-[170px]">
            <label className="text-xs font-bold text-slate-600">Trạng thái khóa</label>
            <Select value={filters.tinhTrang} onValueChange={(val) => setFilters(p => ({...p, tinhTrang: val}))}>
              <SelectTrigger className="bg-white border-slate-200 h-9">
                <SelectValue placeholder="Tất cả" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="All">Tất cả</SelectItem>
                <SelectItem value="Mới tạo">Mới tạo</SelectItem>
                <SelectItem value="Chờ duyệt">Chờ duyệt</SelectItem>
                <SelectItem value="Đã duyệt">Đã duyệt</SelectItem>
                <SelectItem value="Đang đào tạo">Đang đào tạo</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="flex gap-2 ml-auto shrink-0 w-full md:w-auto justify-end">
            <Button variant="outline" onClick={clearFilters} className="h-9 bg-white text-slate-600 border-slate-200 hover:bg-slate-50">
              <FilterX className="w-4 h-4 mr-1.5" />
              Xóa bộ lọc
            </Button>
            <Button onClick={handleSearch} disabled={loading} className="h-9 bg-indigo-600 hover:bg-indigo-700 text-white font-bold shadow-xs rounded-lg">
              {loading ? <Loader2 className="w-4 h-4 mr-1.5 animate-spin" /> : <Search className="w-4 h-4 mr-1.5" />}
              Tìm kiếm
            </Button>
          </div>
        </div>
      </div>

      {/* Table Area */}
      <div className="overflow-x-auto overflow-y-hidden bg-white">
        <table className="w-full min-w-[1200px] text-sm text-left">
          <thead className="bg-slate-50 text-xs font-bold text-slate-600 uppercase tracking-wider border-b border-slate-200">
            <tr>
              <th className="px-4 py-3 sticky left-0 z-20 bg-slate-50 border-r border-slate-200 w-[50px] min-w-[50px] whitespace-nowrap">STT</th>
              <th className="px-4 py-3 sticky left-[50px] z-20 bg-slate-50 border-r border-slate-200 w-[180px] min-w-[180px] whitespace-nowrap">Họ và tên</th>
              <th className="px-4 py-3 sticky left-[230px] z-20 bg-slate-50 border-r border-slate-200 w-[110px] min-w-[110px] whitespace-nowrap">Ngày sinh</th>
              <th className="px-4 py-3 sticky left-[340px] z-20 bg-slate-50 border-r border-slate-200 w-[130px] min-w-[130px] whitespace-nowrap">CCCD</th>
              <th className="px-4 py-3 whitespace-nowrap">SĐT</th>
              <th className="px-4 py-3 whitespace-nowrap">Xe</th>
              <th className="px-4 py-3 whitespace-nowrap">Người nộp</th>
              <th className="px-4 py-3 whitespace-nowrap">Khóa học</th>
              <th className="px-4 py-3 whitespace-nowrap">Hạng</th>
              <th className="px-4 py-3 text-center whitespace-nowrap">Thanh Toán</th>
              <th className="px-4 py-3 text-center whitespace-nowrap">HD</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 bg-white">
            {loading && students.length === 0 ? (
              <tr>
                <td colSpan={11} className="px-4 py-12 text-center text-slate-500">
                  <Loader2 className="w-6 h-6 animate-spin mx-auto mb-2 text-indigo-500" />
                  Đang tải dữ liệu...
                </td>
              </tr>
            ) : students.length === 0 ? (
              <tr>
                <td colSpan={11} className="px-4 py-12 text-center text-slate-500 font-medium">
                  Không tìm thấy học viên nào phù hợp.
                </td>
              </tr>
            ) : (
              students.map((student, index) => {
                // Format ngày sinh (y-m-d -> d-m-y hoặc tương tự)
                let displayNgaySinh = student.ngaySinh || '';
                displayNgaySinh = displayNgaySinh.replace(/\//g, '-');
                if (displayNgaySinh.includes('-') && displayNgaySinh.split('-')[0].length === 4) {
                  const parts = displayNgaySinh.split('-');
                  displayNgaySinh = `${parts[2]}-${parts[1]}-${parts[0]}`;
                }
                
                return (
                  <tr key={student.id} className="hover:bg-indigo-50/25 transition-colors group">
                    <td className="px-4 py-3 font-semibold text-slate-400 sticky left-0 z-10 bg-white group-hover:bg-indigo-50/30 border-r border-slate-100 whitespace-nowrap">{index + 1}</td>
                    <td className="px-4 py-3 font-bold text-slate-900 sticky left-[50px] z-10 bg-white group-hover:bg-indigo-50/30 border-r border-slate-100 uppercase whitespace-nowrap">{student.hoTen}</td>
                    <td className="px-4 py-3 text-slate-600 sticky left-[230px] z-10 bg-white group-hover:bg-indigo-50/30 border-r border-slate-100 whitespace-nowrap">{displayNgaySinh}</td>
                    <td className="px-4 py-3 text-slate-600 font-mono text-xs sticky left-[340px] z-10 bg-white group-hover:bg-indigo-50/30 border-r border-slate-100 whitespace-nowrap">{student.cccd}</td>
                    <td className="px-4 py-3 text-slate-600 whitespace-nowrap">{student.soDienThoai}</td>
                    <td className="px-4 py-3 text-slate-600 whitespace-nowrap">
                      {student.dauMoi && /\d/.test(student.dauMoi) ? (
                        <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-semibold bg-blue-50 text-blue-700 border border-blue-100 whitespace-nowrap">
                          {student.dauMoi}
                        </span>
                      ) : '-'}
                    </td>
                    <td className="px-4 py-3 text-slate-600 whitespace-nowrap">{student.nguoiNop || '-'}</td>
                    <td className="px-4 py-3">
                      <div className="text-slate-900 font-semibold truncate max-w-[200px] whitespace-nowrap" title={student.tenKhoa}>
                        {student.tenKhoa || student.maKhoa || '-'}
                      </div>
                      <div className="text-xs text-slate-500 whitespace-nowrap">{student.trungTam}</div>
                    </td>
                    <td className="px-4 py-3 font-bold text-indigo-600 whitespace-nowrap">{student.hangXe || '-'}</td>
                    <td className="px-4 py-3 text-center text-emerald-600 font-bold whitespace-nowrap">
                      {student.tienThu === 'Đã thanh toán' || student.tienThu === '1' || student.daNop > 0 || parseInt(student.tienThu) > 0 ? '✓' : ''}
                    </td>
                    <td className="px-4 py-3 text-center text-indigo-600 font-bold whitespace-nowrap">
                      {student.hinhThucThu === 'Đã nộp HD' || student.hinhThucThu === '1' ? '✓' : ''}
                    </td>
                  </tr>
                )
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
