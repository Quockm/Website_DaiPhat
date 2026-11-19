"use client";

import { useState, useEffect, Suspense } from "react";
import { FolderOpen, Search, User, Car, Image as ImageIcon } from "lucide-react";
import { getTeachers } from "@/actions/teachers";
import { getCars } from "@/actions/cars";
import TeacherDocsModal from "@/components/archive/TeacherDocsModal";
import StaffDocsModal from "@/components/archive/StaffDocsModal";
import CarDocsModal from "@/components/archive/CarDocsModal";
import CarImagesModal from "@/components/archive/CarImagesModal";
import Link from "next/link";
import { useSearchParams } from "next/navigation";

function ArchiveContent() {
  const searchParams = useSearchParams();
  const selectedCenter = searchParams?.get('center') || 'Đại Phát';
  const activeTab = searchParams?.get('tab') || 'teachers';

  const [searchQuery, setSearchQuery] = useState("");
  const [categoryQuery, setCategoryQuery] = useState("all");
  const [docStatus, setDocStatus] = useState("all");
  const [stats, setStats] = useState({ empty: 0, partial: 0, full: 0 });
  
  const [teachers, setTeachers] = useState<any[]>([]);
  const [cars, setCars] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  const [selectedTeacher, setSelectedTeacher] = useState<any | null>(null);
  const [selectedStaff, setSelectedStaff] = useState<any | null>(null);
  const [selectedCar, setSelectedCar] = useState<any | null>(null);
  const [selectedCarImages, setSelectedCarImages] = useState<any | null>(null);

  const [autoOpenModal, setAutoOpenModal] = useState(false);

  const loadData = async () => {
    setLoading(true);
    if (activeTab === "teachers") {
      const data = await getTeachers(1, 100, searchQuery, categoryQuery, docStatus, selectedCenter, "Giáo viên");
      setTeachers(data.data);
      setStats({ empty: data.emptyCount || 0, partial: data.partialCount || 0, full: data.fullCount || 0 });
    } else if (activeTab === "staff") {
      const data = await getTeachers(1, 100, searchQuery, categoryQuery, docStatus, selectedCenter, "Nhân viên");
      setTeachers(data.data);
      setStats({ empty: data.emptyCount || 0, partial: data.partialCount || 0, full: data.fullCount || 0 });
    } else if (activeTab === "cars") {
      const data = await getCars(1, 100, searchQuery, categoryQuery, "", docStatus, selectedCenter, "docs");
      setCars(data.data);
      setStats({ empty: data.emptyCount || 0, partial: data.partialCount || 0, full: data.fullCount || 0 });
    } else {
      const data = await getCars(1, 100, searchQuery, categoryQuery, "", docStatus, selectedCenter, "images");
      setCars(data.data);
      setStats({ empty: data.emptyCount || 0, partial: data.partialCount || 0, full: data.fullCount || 0 });
    }
    setLoading(false);
  };

  useEffect(() => {
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      if (params.get("search")) setSearchQuery(params.get("search") || "");
      if (params.get("action") === "upload") setAutoOpenModal(true);
    }
  }, [activeTab, selectedCenter]);

  useEffect(() => {
    if (autoOpenModal && !loading) {
      if (activeTab === "teachers" && teachers.length > 0) {
        setSelectedTeacher(teachers[0]);
        setAutoOpenModal(false);
      } else if (activeTab === "staff" && teachers.length > 0) {
        setSelectedStaff(teachers[0]);
        setAutoOpenModal(false);
      } else if (activeTab === "cars" && cars.length > 0) {
        setSelectedCar(cars[0]);
        setAutoOpenModal(false);
      } else if (activeTab === "car_images" && cars.length > 0) {
        setSelectedCarImages(cars[0]);
        setAutoOpenModal(false);
      }
    }
  }, [loading, teachers, cars, activeTab, autoOpenModal]);

  useEffect(() => {
    const delayDebounceFn = setTimeout(() => {
      loadData();
    }, 500);

    return () => clearTimeout(delayDebounceFn);
  }, [activeTab, selectedCenter, searchQuery, categoryQuery, docStatus]);

  return (
    <div className="w-full min-w-0 space-y-5">
      <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden">
        {/* Center Selection & Stats */}
        <div className="p-4 sm:p-5 border-b border-slate-200 bg-slate-50/70 space-y-4">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="p-1.5 rounded-lg bg-indigo-600 text-white shadow-xs shrink-0">
                <FolderOpen className="w-5 h-5" />
              </div>
              <h2 className="text-lg font-extrabold text-slate-900 mr-2">Kho Lưu Trữ Hồ Sơ</h2>
              <div className="flex items-center gap-2">
                <Link 
                  href={`/archive?tab=${activeTab}&center=Đại Phát`} 
                  className={`px-4 py-1.5 text-sm font-bold rounded-lg transition-colors border whitespace-nowrap ${selectedCenter === 'Đại Phát' ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs' : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'}`}
                >
                  Đại Phát
                </Link>
                <Link 
                  href={`/archive?tab=${activeTab}&center=Tiến Thành`} 
                  className={`px-4 py-1.5 text-sm font-bold rounded-lg transition-colors border whitespace-nowrap ${selectedCenter === 'Tiến Thành' ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs' : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'}`}
                >
                  Tiến Thành
                </Link>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <div className="bg-white border border-slate-200 px-3 py-1.5 rounded-lg flex items-center gap-2 whitespace-nowrap">
                <div className="w-2 h-2 rounded-full bg-slate-400 shrink-0"></div>
                <span className="text-xs sm:text-sm font-semibold text-slate-600">
                  Chưa có HS: <strong className="text-slate-900">{stats.empty}</strong>
                </span>
              </div>
              <div className="bg-amber-50 border border-amber-200/80 px-3 py-1.5 rounded-lg flex items-center gap-2 whitespace-nowrap">
                <div className="w-2 h-2 rounded-full bg-amber-500 shrink-0"></div>
                <span className="text-xs sm:text-sm font-semibold text-amber-700">
                  Chưa đủ HS: <strong className="text-amber-900">{stats.partial}</strong>
                </span>
              </div>
              <div className="bg-emerald-50 border border-emerald-200/80 px-3 py-1.5 rounded-lg flex items-center gap-2 whitespace-nowrap">
                <div className="w-2 h-2 rounded-full bg-emerald-500 shrink-0"></div>
                <span className="text-xs sm:text-sm font-semibold text-emerald-700">
                  Đủ HS: <strong className="text-emerald-900">{stats.full}</strong>
                </span>
              </div>
            </div>
          </div>

          <div className="flex flex-col md:flex-row items-center gap-3">
            <div className="relative flex-1 w-full">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                placeholder={(activeTab === "teachers" || activeTab === "staff") ? "Tìm tên, CCCD..." : "Tìm biển số xe, tên chủ xe..."}
                className="h-9 pl-9 pr-4 w-full border border-slate-200 rounded-lg bg-white text-xs sm:text-sm font-medium text-slate-700 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
            </div>
            <select
              value={categoryQuery}
              onChange={(e) => setCategoryQuery(e.target.value)}
              className="w-full md:w-auto h-9 px-3 rounded-lg border border-slate-200 bg-white text-xs sm:text-sm font-medium text-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            >
              <option value="all">Tất cả hạng</option>
              {(activeTab === "teachers" || activeTab === "staff") ? (
                <>
                  <option value="GVLT">GV Lý thuyết (GVLT)</option>
                  <option value="B">Hạng B</option>
                  <option value="B2">Hạng B2</option>
                  <option value="C">Hạng C</option>
                  <option value="C1">Hạng C1</option>
                  <option value="D">Hạng D</option>
                  <option value="D2">Hạng D2</option>
                  <option value="Dm">Hạng Dm</option>
                  <option value="E">Hạng E</option>
                </>
              ) : (
                <>
                  <option value="B (STD)">Hạng B (Sàn/Tự động)</option>
                  <option value="C">Hạng C</option>
                  <option value="D">Hạng D</option>
                  <option value="E">Hạng E</option>
                </>
              )}
            </select>
            <select
              value={docStatus}
              onChange={(e) => setDocStatus(e.target.value)}
              className="w-full md:w-auto h-9 px-3 rounded-lg border border-slate-200 bg-white text-xs sm:text-sm font-medium text-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            >
              <option value="all">Tất cả tình trạng</option>
              <option value="empty">Chưa có hồ sơ</option>
              <option value="partial">Chưa đủ hồ sơ</option>
              <option value="full">Đủ hồ sơ</option>
            </select>
          </div>
        </div>

        {/* Content */}
        <div className="p-4 sm:p-6 bg-white">
          {loading ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 animate-pulse">
              {[1, 2, 3, 4, 5, 6].map((i) => (
                <div key={i} className="h-24 bg-slate-100 rounded-xl"></div>
              ))}
            </div>
          ) : (activeTab === "teachers" || activeTab === "staff") ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {teachers.map((teacher) => (
                <div 
                  key={teacher.Id} 
                  onClick={() => activeTab === 'staff' ? setSelectedStaff(teacher) : setSelectedTeacher(teacher)}
                  className={`p-4 rounded-xl border hover:shadow-sm transition-all cursor-pointer group ${
                    (activeTab === 'staff' && (teacher.UploadedDocs || 0) >= 4) ||
                    (activeTab === 'teachers' && (teacher.UploadedDocs || 0) >= 9)
                      ? 'bg-emerald-50/70 border-emerald-200 hover:border-emerald-400' 
                      : 'bg-white border-slate-200 hover:border-indigo-300 hover:bg-indigo-50/20'
                  }`}
                >
                  <div className="flex items-center gap-4">
                    {teacher.Avatar ? (
                      <img src={teacher.Avatar.includes('drive.google.com') ? `/api/proxy-image?url=${encodeURIComponent(teacher.Avatar)}` : teacher.Avatar} alt="Avatar" className="w-12 h-12 rounded-full object-cover border border-slate-200 shadow-xs shrink-0" />
                    ) : (
                      <div className="w-12 h-12 rounded-full bg-indigo-50 border border-indigo-100 flex items-center justify-center text-indigo-700 font-black text-lg shrink-0">
                        {(teacher.HoTen || "?").charAt(0)}
                      </div>
                    )}
                    <div className="flex-1 min-w-0">
                      <div className="flex justify-between items-start gap-2">
                        <h3 className="font-bold text-slate-900 break-words leading-snug">{teacher.HoTen}</h3>
                        <span className={`text-xs font-bold px-2 py-0.5 rounded-md whitespace-nowrap shrink-0 ${
                          (activeTab === 'staff' && (teacher.UploadedDocs || 0) === 4) || (activeTab === 'teachers' && (teacher.UploadedDocs || 0) === 9) ? 'bg-emerald-100 text-emerald-700' : 
                          (teacher.UploadedDocs || 0) > 0 ? 'bg-amber-100 text-amber-700' : 'bg-slate-100 text-slate-500'
                        }`}>
                          {teacher.UploadedDocs || 0}/{activeTab === 'staff' ? 4 : 9} mục
                        </span>
                      </div>
                      <p className="text-xs font-medium text-slate-500 mt-0.5 whitespace-nowrap truncate">CCCD: {teacher.CCCD || "Trống"}</p>
                      <div className="mt-2 text-xs font-bold px-2 py-0.5 bg-slate-100 text-slate-600 border border-slate-200/70 rounded inline-block whitespace-nowrap">
                        {teacher.HangGVTH ? `GVTH: ${teacher.HangGVTH}` : "Chưa phân loại"}
                      </div>
                    </div>
                  </div>
                </div>
              ))}
              {teachers.length === 0 && (
                <div className="col-span-full py-12 text-center text-slate-500">Không tìm thấy nhân sự nào.</div>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {cars.map((car) => (
                <div 
                  key={car.Id} 
                  onClick={() => activeTab === "car_images" ? setSelectedCarImages(car) : setSelectedCar(car)}
                  className={`p-4 rounded-xl border hover:shadow-sm transition-all cursor-pointer group ${
                    (activeTab === "car_images" && (car.UploadedImages || 0) >= 5) || 
                    (activeTab === "cars" && (car.UploadedDocs || 0) >= 6)
                      ? 'bg-emerald-50/70 border-emerald-200 hover:border-emerald-400' 
                      : 'bg-white border-slate-200 hover:border-indigo-300 hover:bg-indigo-50/20'
                  }`}
                >
                  <div className="flex items-start gap-3">
                    <div className="p-2.5 rounded-xl bg-indigo-50 border border-indigo-100 flex items-center justify-center text-indigo-600 shrink-0">
                      <Car className="w-5 h-5" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex justify-between items-start gap-2">
                        <h3 className="font-black text-slate-900 text-base sm:text-lg tracking-wide leading-snug whitespace-nowrap">{car.BienSo}</h3>
                        {activeTab === "car_images" ? (
                          <span className={`text-xs font-bold px-2 py-0.5 rounded-md whitespace-nowrap shrink-0 ${
                            (car.UploadedImages || 0) === 5 ? 'bg-emerald-100 text-emerald-700' : 
                            (car.UploadedImages || 0) > 0 ? 'bg-amber-100 text-amber-700' : 'bg-slate-100 text-slate-500'
                          }`}>
                            {car.UploadedImages || 0}/5 hình
                          </span>
                        ) : (
                          <span className={`text-xs font-bold px-2 py-0.5 rounded-md whitespace-nowrap shrink-0 ${
                            (car.UploadedDocs || 0) === 6 ? 'bg-emerald-100 text-emerald-700' : 
                            (car.UploadedDocs || 0) > 0 ? 'bg-amber-100 text-amber-700' : 'bg-slate-100 text-slate-500'
                          }`}>
                            {car.UploadedDocs || 0}/6 mục
                          </span>
                        )}
                      </div>
                      <p className="text-xs font-medium text-slate-500 mt-1 truncate">Chủ xe: {car.ChuXe || "Trung tâm"}</p>
                      <div className="mt-2 text-xs font-bold px-2 py-0.5 bg-slate-100 text-slate-600 border border-slate-200/70 rounded inline-block whitespace-nowrap">
                        {car.HangXe || "Chưa phân loại"}
                      </div>
                    </div>
                  </div>
                </div>
              ))}
              {cars.length === 0 && (
                <div className="col-span-full py-12 text-center text-slate-500">Không tìm thấy phương tiện nào.</div>
              )}
            </div>
          )}
        </div>
      </div>

      <TeacherDocsModal 
        isOpen={!!selectedTeacher} 
        onClose={() => setSelectedTeacher(null)} 
        teacher={selectedTeacher}
        onUpdate={loadData}
      />

      <StaffDocsModal 
        isOpen={!!selectedStaff} 
        onClose={() => setSelectedStaff(null)} 
        staff={selectedStaff}
        onUpdate={loadData}
      />

      <CarDocsModal 
        isOpen={!!selectedCar} 
        onClose={() => setSelectedCar(null)} 
        car={selectedCar}
        onUpdate={loadData}
      />

      <CarImagesModal 
        isOpen={!!selectedCarImages} 
        onClose={() => setSelectedCarImages(null)} 
        car={selectedCarImages}
        onUpdate={loadData}
      />
    </div>
  );
}

export default function ArchivePage() {
  return (
    <Suspense fallback={<div className="p-8 text-center text-slate-500">Đang tải dữ liệu...</div>}>
      <ArchiveContent />
    </Suspense>
  );
}
