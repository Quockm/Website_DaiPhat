"use client";

import { useState, useEffect, Suspense } from "react";
import {
  FolderOpen,
  Search,
  Car,
  FileText,
  Image as ImageIcon,
  Users,
  Briefcase,
} from "lucide-react";
import { getTeachers } from "@/actions/teachers";
import { getCars } from "@/actions/cars";
import TeacherDocsModal from "@/components/archive/TeacherDocsModal";
import StaffDocsModal from "@/components/archive/StaffDocsModal";
import CarDocsModal from "@/components/archive/CarDocsModal";
import CarImagesModal from "@/components/archive/CarImagesModal";
import Link from "next/link";
import { useSearchParams } from "next/navigation";

function resolveAvatarSrc(url?: string | null): string | null {
  if (!url) return null;
  if (url.includes("drive.google.com")) {
    return `/api/proxy-image?url=${encodeURIComponent(url)}`;
  }
  return url;
}

function ArchiveContent() {
  const searchParams = useSearchParams();
  const selectedCenter = searchParams?.get("center") || "Đại Phát";
  const activeTab = searchParams?.get("tab") || "teachers";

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

  const isPersonnelMode = activeTab === "teachers" || activeTab === "staff";

  const loadData = async () => {
    setLoading(true);
    if (activeTab === "teachers") {
      const data = await getTeachers(
        1,
        100,
        searchQuery,
        categoryQuery,
        docStatus,
        selectedCenter,
        "Giáo viên"
      );
      setTeachers(data.data);
      setStats({
        empty: data.emptyCount || 0,
        partial: data.partialCount || 0,
        full: data.fullCount || 0,
      });
    } else if (activeTab === "staff") {
      const data = await getTeachers(
        1,
        100,
        searchQuery,
        categoryQuery,
        docStatus,
        selectedCenter,
        "Nhân viên"
      );
      setTeachers(data.data);
      setStats({
        empty: data.emptyCount || 0,
        partial: data.partialCount || 0,
        full: data.fullCount || 0,
      });
    } else if (activeTab === "cars") {
      const data = await getCars(
        1,
        100,
        searchQuery,
        categoryQuery,
        "",
        docStatus,
        selectedCenter,
        "docs"
      );
      setCars(data.data);
      setStats({
        empty: data.emptyCount || 0,
        partial: data.partialCount || 0,
        full: data.fullCount || 0,
      });
    } else {
      const data = await getCars(
        1,
        100,
        searchQuery,
        categoryQuery,
        "",
        docStatus,
        selectedCenter,
        "images"
      );
      setCars(data.data);
      setStats({
        empty: data.emptyCount || 0,
        partial: data.partialCount || 0,
        full: data.fullCount || 0,
      });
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
    }, 350);

    return () => clearTimeout(delayDebounceFn);
  }, [activeTab, selectedCenter, searchQuery, categoryQuery, docStatus]);

  return (
    <div className="w-full min-w-0 space-y-4">
      <div className="bg-white rounded-xl shadow-2xs border border-slate-200/85 overflow-hidden">
        {/* THANH CHỌN TRUNG TÂM, NHÓM HỒ SƠ & THỐNG KÊ */}
        <div className="p-4 sm:p-5 border-b border-slate-200/80 bg-slate-50/70 space-y-3.5">
          <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="p-1.5 rounded-lg bg-indigo-600 text-white shadow-2xs shrink-0">
                <FolderOpen className="w-4 h-4 sm:w-5 sm:h-5" />
              </div>
              <h2 className="text-base sm:text-lg font-extrabold text-slate-900 mr-1">
                Kho Lưu Trữ Hồ Sơ NAS
              </h2>

              {/* Chọn Trung tâm */}
              <div className="inline-flex items-center p-0.5 rounded-lg bg-slate-200/70 border border-slate-200">
                {(["Đại Phát", "Tiến Thành"] as const).map((ct) => (
                  <Link
                    key={ct}
                    href={`/archive?tab=${activeTab}&center=${encodeURIComponent(ct)}`}
                    className={`px-3 py-1 text-xs sm:text-sm font-semibold rounded-md transition-all whitespace-nowrap ${
                      selectedCenter === ct
                        ? "bg-white text-indigo-700 shadow-2xs"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    {ct}
                  </Link>
                ))}
              </div>

              {/* Chuyển nhanh chế độ con (Giáo viên / Nhân viên hoặc Giấy tờ xe / Hình ảnh xe) */}
              {isPersonnelMode ? (
                <div className="inline-flex items-center p-0.5 rounded-lg bg-slate-200/70 border border-slate-200">
                  <Link
                    href={`/archive?tab=teachers&center=${encodeURIComponent(selectedCenter)}`}
                    className={`inline-flex items-center gap-1.5 px-3 py-1 text-xs font-semibold rounded-md transition-all whitespace-nowrap ${
                      activeTab === "teachers"
                        ? "bg-white text-indigo-700 shadow-2xs"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    <Briefcase className="w-3.5 h-3.5 shrink-0" />
                    Giáo viên (9 mục)
                  </Link>
                  <Link
                    href={`/archive?tab=staff&center=${encodeURIComponent(selectedCenter)}`}
                    className={`inline-flex items-center gap-1.5 px-3 py-1 text-xs font-semibold rounded-md transition-all whitespace-nowrap ${
                      activeTab === "staff"
                        ? "bg-white text-indigo-700 shadow-2xs"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    <Users className="w-3.5 h-3.5 shrink-0" />
                    Nhân viên (4 mục)
                  </Link>
                </div>
              ) : (
                <div className="inline-flex items-center p-0.5 rounded-lg bg-slate-200/70 border border-slate-200">
                  <Link
                    href={`/archive?tab=cars&center=${encodeURIComponent(selectedCenter)}`}
                    className={`inline-flex items-center gap-1.5 px-3 py-1 text-xs font-semibold rounded-md transition-all whitespace-nowrap ${
                      activeTab === "cars"
                        ? "bg-white text-indigo-700 shadow-2xs"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    <FileText className="w-3.5 h-3.5 shrink-0" />
                    Giấy tờ xe (6 mục)
                  </Link>
                  <Link
                    href={`/archive?tab=car_images&center=${encodeURIComponent(selectedCenter)}`}
                    className={`inline-flex items-center gap-1.5 px-3 py-1 text-xs font-semibold rounded-md transition-all whitespace-nowrap ${
                      activeTab === "car_images"
                        ? "bg-white text-indigo-700 shadow-2xs"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    <ImageIcon className="w-3.5 h-3.5 shrink-0" />
                    Hình ảnh &amp; DAT (5 góc)
                  </Link>
                </div>
              )}

              <Link
                href="/records/exam-archive"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 text-xs font-bold transition-colors whitespace-nowrap"
              >
                <FolderOpen className="w-3.5 h-3.5 shrink-0" />
                <span>Lưu Trữ Báo Cáo</span>
              </Link>
            </div>

            {/* Bộ chỉ số thống kê tối giản */}
            <div className="flex flex-wrap items-center gap-2">
              <div className="bg-white border border-slate-200/90 px-3 py-1.5 rounded-lg flex items-center gap-2 whitespace-nowrap">
                <div className="w-1.5 h-1.5 rounded-full bg-slate-400 shrink-0" />
                <span className="text-xs font-medium text-slate-600 tabular-nums">
                  Chưa có HS: <strong className="text-slate-900">{stats.empty}</strong>
                </span>
              </div>
              <div className="bg-white border border-slate-200/90 px-3 py-1.5 rounded-lg flex items-center gap-2 whitespace-nowrap">
                <div className="w-1.5 h-1.5 rounded-full bg-amber-500 shrink-0" />
                <span className="text-xs font-medium text-slate-600 tabular-nums">
                  Chưa đủ HS: <strong className="text-slate-900">{stats.partial}</strong>
                </span>
              </div>
              <div className="bg-white border border-slate-200/90 px-3 py-1.5 rounded-lg flex items-center gap-2 whitespace-nowrap">
                <div className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0" />
                <span className="text-xs font-medium text-slate-600 tabular-nums">
                  Đủ HS: <strong className="text-slate-900">{stats.full}</strong>
                </span>
              </div>
            </div>
          </div>

          {/* Thanh lọc tìm kiếm */}
          <div className="flex flex-col md:flex-row items-center gap-2.5">
            <div className="relative flex-1 w-full">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                placeholder={
                  isPersonnelMode
                    ? "Tìm theo họ tên, số CCCD..."
                    : "Tìm theo biển số xe, tên chủ xe..."
                }
                className="h-9 pl-9 pr-4 w-full border border-slate-200 rounded-lg bg-white text-xs sm:text-sm font-medium text-slate-700 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
            </div>
            <select
              value={categoryQuery}
              onChange={(e) => setCategoryQuery(e.target.value)}
              className="w-full md:w-auto h-9 px-3 rounded-lg border border-slate-200 bg-white text-xs sm:text-sm font-medium text-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
            >
              <option value="all">Tất cả hạng</option>
              {isPersonnelMode ? (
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
              className="w-full md:w-auto h-9 px-3 rounded-lg border border-slate-200 bg-white text-xs sm:text-sm font-medium text-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
            >
              <option value="all">Tất cả tình trạng</option>
              <option value="empty">Chưa có hồ sơ</option>
              <option value="partial">Chưa đủ hồ sơ</option>
              <option value="full">Đủ hồ sơ</option>
            </select>
          </div>
        </div>

        {/* DANH SÁCH THẺ */}
        <div className="p-4 sm:p-5 bg-white">
          {loading ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5 animate-pulse">
              {[1, 2, 3, 4, 5, 6].map((i) => (
                <div key={i} className="h-24 bg-slate-100 rounded-xl" />
              ))}
            </div>
          ) : isPersonnelMode ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
              {teachers.map((teacher) => {
                const targetCount = activeTab === "staff" ? 4 : 9;
                const uploaded = Math.min(
                  targetCount,
                  Number(teacher.UploadedDocs) || 0
                );
                const isFull = uploaded >= targetCount;
                const pct = Math.round((uploaded / targetCount) * 100);
                const avatarSrc = resolveAvatarSrc(teacher.Avatar);

                return (
                  <div
                    key={teacher.Id}
                    onClick={() =>
                      activeTab === "staff"
                        ? setSelectedStaff(teacher)
                        : setSelectedTeacher(teacher)
                    }
                    className={`p-3.5 rounded-xl border transition-all cursor-pointer group ${
                      isFull
                        ? "bg-emerald-50/45 border-emerald-200 hover:border-emerald-400 hover:shadow-xs"
                        : "bg-white border-slate-200/90 hover:border-indigo-300 hover:bg-indigo-50/15 hover:shadow-xs"
                    }`}
                  >
                    <div className="flex items-start gap-3.5">
                      {avatarSrc ? (
                        <img
                          src={avatarSrc}
                          alt={teacher.HoTen}
                          className="w-11 h-11 rounded-xl object-cover border border-slate-200 shadow-2xs shrink-0"
                        />
                      ) : (
                        <div className="w-11 h-11 rounded-xl bg-indigo-50 border border-indigo-100 flex items-center justify-center text-indigo-700 font-bold text-base shrink-0">
                          {(teacher.HoTen || "?").charAt(0)}
                        </div>
                      )}
                      <div className="flex-1 min-w-0">
                        <div className="flex justify-between items-start gap-2">
                          <h3 className="font-bold text-sm text-slate-900 truncate leading-snug group-hover:text-indigo-700 transition-colors">
                            {teacher.HoTen}
                          </h3>
                          <span
                            className={`text-[11px] font-bold px-2 py-0.5 rounded-md whitespace-nowrap shrink-0 tabular-nums ${
                              isFull
                                ? "bg-emerald-100 text-emerald-700"
                                : uploaded > 0
                                  ? "bg-amber-100 text-amber-700"
                                  : "bg-slate-100 text-slate-500"
                            }`}
                          >
                            {uploaded}/{targetCount} mục
                          </span>
                        </div>

                        <p className="text-xs text-slate-500 mt-0.5 font-mono truncate">
                          CCCD: {teacher.CCCD || "—"}
                        </p>

                        <div className="mt-2.5 flex items-center justify-between gap-2">
                          <span className="text-[11px] font-semibold px-2 py-0.5 bg-slate-100 text-slate-600 border border-slate-200/70 rounded whitespace-nowrap">
                            {teacher.HangGVTH
                              ? `GVTH: ${teacher.HangGVTH}`
                              : "Nhân sự"}
                          </span>
                          <div className="w-20 h-1.5 rounded-full bg-slate-100 overflow-hidden shrink-0">
                            <div
                              className={`h-full rounded-full transition-all ${
                                isFull
                                  ? "bg-emerald-500"
                                  : uploaded > 0
                                    ? "bg-indigo-500"
                                    : "bg-slate-200"
                              }`}
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
              {teachers.length === 0 && (
                <div className="col-span-full py-12 text-center text-slate-400 text-sm">
                  Không tìm thấy nhân sự phù hợp.
                </div>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
              {cars.map((car) => {
                const isImageTab = activeTab === "car_images";
                const targetCount = isImageTab ? 5 : 6;
                const uploaded = Math.min(
                  targetCount,
                  Number(isImageTab ? car.UploadedImages : car.UploadedDocs) || 0
                );
                const isFull = uploaded >= targetCount;
                const pct = Math.round((uploaded / targetCount) * 100);

                return (
                  <div
                    key={car.Id}
                    onClick={() =>
                      isImageTab
                        ? setSelectedCarImages(car)
                        : setSelectedCar(car)
                    }
                    className={`p-3.5 rounded-xl border transition-all cursor-pointer group ${
                      isFull
                        ? "bg-emerald-50/45 border-emerald-200 hover:border-emerald-400 hover:shadow-xs"
                        : "bg-white border-slate-200/90 hover:border-indigo-300 hover:bg-indigo-50/15 hover:shadow-xs"
                    }`}
                  >
                    <div className="flex items-start gap-3.5">
                      <div className="w-11 h-11 rounded-xl bg-indigo-50 border border-indigo-100 flex items-center justify-center text-indigo-600 shrink-0">
                        <Car className="w-5 h-5" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex justify-between items-start gap-2">
                          <h3 className="font-extrabold font-mono text-sm sm:text-base text-slate-900 tracking-wide leading-snug whitespace-nowrap group-hover:text-indigo-700 transition-colors">
                            {car.BienSo}
                          </h3>
                          <span
                            className={`text-[11px] font-bold px-2 py-0.5 rounded-md whitespace-nowrap shrink-0 tabular-nums ${
                              isFull
                                ? "bg-emerald-100 text-emerald-700"
                                : uploaded > 0
                                  ? "bg-amber-100 text-amber-700"
                                  : "bg-slate-100 text-slate-500"
                            }`}
                          >
                            {uploaded}/{targetCount} {isImageTab ? "hình" : "mục"}
                          </span>
                        </div>

                        <p className="text-xs text-slate-500 mt-0.5 truncate">
                          Chủ xe: {car.ChuXe || "Trung tâm"}
                        </p>

                        <div className="mt-2.5 flex items-center justify-between gap-2">
                          <span className="text-[11px] font-semibold px-2 py-0.5 bg-slate-100 text-slate-600 border border-slate-200/70 rounded whitespace-nowrap">
                            {car.HangDaoTao || car.HangXe || "Chưa phân loại"}
                          </span>
                          <div className="w-20 h-1.5 rounded-full bg-slate-100 overflow-hidden shrink-0">
                            <div
                              className={`h-full rounded-full transition-all ${
                                isFull
                                  ? "bg-emerald-500"
                                  : uploaded > 0
                                    ? "bg-indigo-500"
                                    : "bg-slate-200"
                              }`}
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
              {cars.length === 0 && (
                <div className="col-span-full py-12 text-center text-slate-400 text-sm">
                  Không tìm thấy phương tiện phù hợp.
                </div>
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
        initialMode="docs"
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
    <Suspense
      fallback={
        <div className="p-8 text-center text-slate-500 text-sm">
          Đang tải dữ liệu lưu trữ...
        </div>
      }
    >
      <ArchiveContent />
    </Suspense>
  );
}
