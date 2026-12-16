"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import {
  addWaitingStudent,
  getWaitingListStudents,
  assignWaitingStudentsToCourse,
  updateAdmissionStudent,
  deleteAdmissionStudent,
  getCourseDetailsForAdmissions,
  getNguoiNopSuggestions,
} from "@/actions/admissions";
import {
  Inbox,
  Loader2,
  Search,
  UserPlus,
  CheckCircle2,
  ArrowDownToLine,
  Pencil,
  Trash2,
  Check,
  X,
  Building2,
  MapPin,
  Pin,
  ArrowRight,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";

const HANG_OPTIONS = [
  { value: "A1", label: "Hạng A1 (Mô tô)", group: "MOTO" },
  { value: "A", label: "Hạng A (Mô tô)", group: "MOTO" },
  { value: "B-TD", label: "Hạng B-TD (Số tự động)", group: "OTO" },
  { value: "B-SS", label: "Hạng B-SS (Số sàn)", group: "OTO" },
  { value: "C1", label: "Hạng C1 (Tải)", group: "OTO" },
  { value: "C", label: "Hạng C", group: "OTO" },
  { value: "D2", label: "Hạng D2", group: "OTO" },
];

import { autoMaskDmyDash } from "@/lib/date-utils";

function formatDobInput(raw: string): string {
  return autoMaskDmyDash(raw);
}

function toTitleCaseVN(raw: string): string {
  return raw
    .trim()
    .replace(/\s+/g, " ")
    .split(" ")
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
    .join(" ");
}

function isSameHang(a: string, b: string) {
  const s = (a || "").trim().toUpperCase();
  const c = (b || "").trim().toUpperCase();
  if (s === c) return true;
  const btd = ["B-TD", "B1", "B.01", "B01", "BSTD"];
  const bss = ["B-SS", "B2", "B", "BSS"];
  return (btd.includes(s) && btd.includes(c)) || (bss.includes(s) && bss.includes(c));
}

export default function AdmissionQueueClient({
  initialWaitingList,
  enrollingCourses,
  currentRecorder,
}: {
  initialWaitingList: any[];
  enrollingCourses: any[];
  currentRecorder?: { nguoiNhap: string; loaiTaiKhoanNhap: string; role: string };
}) {
  const [waitingList, setWaitingList] = useState<any[]>(initialWaitingList);
  const enrollingCoursesRef = useRef(enrollingCourses);
  enrollingCoursesRef.current = enrollingCourses;
  const [trungTam, setTrungTam] = useState<string>("Đại Phát");
  const [selectedHang, setSelectedHang] = useState<string>("A1");

  // Bộ lọc bảng Hàng chờ (tinh gọn trên 1 hàng)
  const [filterHang, setFilterHang] = useState<string>("ALL");
  const [filterSource, setFilterSource] = useState<string>("ALL");
  const [filterNguoiNop, setFilterNguoiNop] = useState<string>("ALL");
  const [searchQuery, setSearchQuery] = useState<string>("");

  // Form nhập nhanh
  const [saving, setSaving] = useState(false);
  const [pinNguoiNop, setPinNguoiNop] = useState(true);
  const [justSaved, setJustSaved] = useState<string | null>(null);
  const [formData, setFormData] = useState({
    hoTen: "",
    ngaySinh: "",
    soDienThoai: "",
    cccd: "",
    nguoiNop: "",
    ghiChu: "",
  });
  const [thanhToan, setThanhToan] = useState(false);
  const [hopDong, setHopDong] = useState(false);
  const [nguoiNopSuggestions, setNguoiNopSuggestions] = useState<string[]>([]);

  // Đổ vào khóa (Contextual bar chỉ hiện khi có chọn học viên)
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [targetCourseId, setTargetCourseId] = useState<string>("");
  const [targetCourseCars, setTargetCourseCars] = useState<Array<{ bienSo: string; chuXe: string; gvName: string }>>([]);
  const [selectedCarKey, setSelectedCarKey] = useState<string>("");
  const [assigning, setAssigning] = useState(false);

  const nameInputRef = useRef<HTMLInputElement>(null);
  const router = useRouter();

  useEffect(() => {
    getNguoiNopSuggestions().then(setNguoiNopSuggestions);
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      const c = params.get("center");
      const h = params.get("hang");
      if (c === "Đại Phát" || c === "Tiến Thành") setTrungTam(c);
      if (h) {
        setSelectedHang(h);
        setFilterHang(h);
      }
    }
  }, []);

  const reloadQueue = async () => {
    const fresh = await getWaitingListStudents();
    setWaitingList(fresh);
  };

  // Khi chọn khóa Ô tô để đổ vào -> tải danh sách Xe/GV của khóa đó để gán luôn nếu muốn
  useEffect(() => {
    setSelectedCarKey("");
    setTargetCourseCars([]);
    if (!targetCourseId) return;
    const course = enrollingCoursesRef.current.find((c) => c.id === targetCourseId);
    if (!course || course.hangXe === "A1" || course.hangXe === "A") return;
    getCourseDetailsForAdmissions(targetCourseId).then((details) => {
      const cars = (details?.cars || []).map((c: any, idx: number) => ({
        bienSo: c.bienSo,
        chuXe: c.chuXe || "",
        gvName: details?.teachers?.[idx]?.name || "",
      }));
      setTargetCourseCars(cars);
      if (cars.length > 0) setSelectedCarKey(cars[0].bienSo);
    });
  }, [targetCourseId]);

  const centerQueue = useMemo(
    () => waitingList.filter((w) => w.trungTamDangKy === trungTam),
    [waitingList, trungTam]
  );

  const queueNguoiNopOptions = useMemo(() => {
    const pool = centerQueue.filter((w) =>
      filterHang === "ALL" ? true : isSameHang(w.hangDangKy, filterHang)
    );
    const counts = new Map<string, number>();
    let emptyCount = 0;
    for (const w of pool) {
      const name = String(w.nguoiNop || "").trim();
      if (!name) {
        emptyCount += 1;
      } else {
        counts.set(name, (counts.get(name) || 0) + 1);
      }
    }
    const sorted = Array.from(counts.entries())
      .sort((a, b) => a[0].localeCompare(b[0], "vi"))
      .map(([name, count]) => ({ value: name, label: `${name} (${count})` }));
    if (emptyCount > 0) {
      sorted.push({
        value: "__EMPTY__",
        label: `Chưa ghi người nộp (${emptyCount})`,
      });
    }
    return sorted;
  }, [centerQueue, filterHang]);

  const visibleQueue = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return centerQueue.filter((w) => {
      if (filterHang !== "ALL" && !isSameHang(w.hangDangKy, filterHang)) return false;
      if (filterSource !== "ALL" && w.loaiTaiKhoanNhap !== filterSource) return false;
      const nn = String(w.nguoiNop || "").trim();
      if (filterNguoiNop === "__EMPTY__") {
        if (nn !== "") return false;
      } else if (filterNguoiNop !== "ALL") {
        if (nn !== filterNguoiNop) return false;
      }
      if (q) {
        return (
          String(w.hoTen || "").toLowerCase().includes(q) ||
          String(w.cccd || "").toLowerCase().includes(q) ||
          String(w.soDienThoai || "").toLowerCase().includes(q) ||
          String(w.nguoiNhap || "").toLowerCase().includes(q) ||
          nn.toLowerCase().includes(q) ||
          String(w.ghiChu || "").toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [centerQueue, filterHang, filterSource, filterNguoiNop, searchQuery]);

  // Các khóa đang mở nhận học viên thuộc cùng Trung tâm (và khớp hạng của những HV đang chọn nếu đồng nhất)
  const matchingOpenCourses = useMemo(() => {
    const selectedRows = centerQueue.filter((w) => selectedIds.includes(w.id));
    const uniqueHangs = Array.from(new Set(selectedRows.map((r) => r.hangDangKy)));
    const requiredHang = uniqueHangs.length === 1 ? uniqueHangs[0] : null;

    return enrollingCourses.filter((c) => {
      if (c.trungTam !== trungTam) return false;
      const isMoto = c.hangXe === "A1" || c.hangXe === "A";
      if (isMoto && c.status !== "Đang tuyển sinh") return false;
      if (!isMoto && c.status !== "Đang tuyển sinh" && c.status !== "Mới tạo") return false;
      if (c.isFull) return false;
      if (requiredHang && !isSameHang(requiredHang, c.hangXe)) return false;
      return true;
    });
  }, [enrollingCourses, trungTam, centerQueue, selectedIds]);

  const handleAddSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = toTitleCaseVN(formData.hoTen);
    if (!cleanName || !formData.ngaySinh.trim() || !formData.soDienThoai.trim() || !formData.cccd.trim()) {
      alert("Vui lòng nhập đầy đủ Họ tên, Ngày sinh, SĐT và Số CCCD!");
      return;
    }

    setSaving(true);
    const res = await addWaitingStudent({
      trungTam,
      hangXe: selectedHang,
      hoTen: cleanName,
      ngaySinh: formData.ngaySinh.trim(),
      soDienThoai: formData.soDienThoai.trim(),
      cccd: formData.cccd.trim(),
      nguoiNop: formData.nguoiNop.trim(),
      ghiChu: formData.ghiChu.trim(),
      tienThu: thanhToan ? "Đã thanh toán" : "",
      hinhThucThu: hopDong ? "Đã nộp HD" : "",
    });
    setSaving(false);

    if (res.success) {
      setJustSaved(cleanName);
      setTimeout(() => setJustSaved(null), 2200);
      setFormData((prev) => ({
        hoTen: "",
        ngaySinh: "",
        soDienThoai: "",
        cccd: "",
        nguoiNop: pinNguoiNop ? prev.nguoiNop : "",
        ghiChu: "",
      }));
      await reloadQueue();
      setTimeout(() => nameInputRef.current?.focus(), 50);
    } else {
      alert(res.error || "Không thể lưu vào Hàng chờ!");
    }
  };

  const handleAssignSelected = async () => {
    if (!targetCourseId || selectedIds.length === 0) return;
    const carObj = targetCourseCars.find((c) => c.bienSo === selectedCarKey);
    setAssigning(true);
    const res = await assignWaitingStudentsToCourse(targetCourseId, selectedIds, {
      dauMoi: carObj?.bienSo || "",
      giaoVien: carObj?.gvName || "",
    });
    setAssigning(false);

    if (res.success) {
      setSelectedIds([]);
      setTargetCourseId("");
      await reloadQueue();
      router.refresh();
      alert(`Đã phân bổ thành công ${res.movedCount} học viên vào khóa!`);
    } else {
      alert(res.error || "Không thể đổ vào khóa!");
    }
  };

  const isSelectedMoto = selectedHang === "A1" || selectedHang === "A";
  const isSanRecorder = currentRecorder?.loaiTaiKhoanNhap === "Tuyển sinh Sân";

  return (
    <div className="w-full space-y-4">
      {/* THANH ĐẦU TRANG GỌN GÀNG: TRUNG TÂM + CHỌN HẠNG NHẬP + LINK CHUYỂN NHANH */}
      <div className="bg-white px-4 py-3.5 rounded-xl border border-slate-200 shadow-xs flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          {/* Chọn Trung tâm dạng Segmented */}
          <div className="inline-flex bg-slate-100 p-1 rounded-lg">
            {["Đại Phát", "Tiến Thành"].map((cName) => {
              const cnt = waitingList.filter((w) => w.trungTamDangKy === cName).length;
              const active = trungTam === cName;
              return (
                <button
                  key={cName}
                  type="button"
                  onClick={() => {
                    setTrungTam(cName);
                    setSelectedIds([]);
                    setTargetCourseId("");
                  }}
                  className={`px-3 py-1.5 rounded-md text-xs sm:text-sm font-bold transition-all cursor-pointer ${
                    active ? "bg-white text-indigo-700 shadow-2xs" : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  {cName} <span className="text-xs opacity-70">({cnt})</span>
                </button>
              );
            })}
          </div>

          {/* Chọn Hạng đăng ký khi nhập */}
          <div className="flex items-center gap-2">
            <span className="text-xs font-bold text-slate-500">Hạng nhập:</span>
            <select
              value={selectedHang}
              onChange={(e) => {
                setSelectedHang(e.target.value);
                setTimeout(() => nameInputRef.current?.focus(), 50);
              }}
              className="h-9 border border-indigo-200 bg-indigo-50/50 text-indigo-900 rounded-lg px-3 text-xs sm:text-sm font-extrabold focus:outline-none focus:ring-2 focus:ring-indigo-500"
            >
              {HANG_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {currentRecorder && (
            <span
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-semibold ${
                isSanRecorder
                  ? "bg-amber-50 text-amber-800 border-amber-200"
                  : "bg-slate-50 text-slate-700 border-slate-200"
              }`}
            >
              {isSanRecorder ? <MapPin className="w-3.5 h-3.5 text-amber-600" /> : <Building2 className="w-3.5 h-3.5 text-indigo-600" />}
              <span>
                {currentRecorder.nguoiNhap} · <b>{isSanRecorder ? "Bên Sân" : "Văn phòng"}</b>
              </span>
            </span>
          )}

          <Link
            href={
              isSelectedMoto
                ? `/admissions/moto?center=${encodeURIComponent(trungTam)}`
                : `/admissions/oto?center=${encodeURIComponent(trungTam)}`
            }
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 transition-colors"
          >
            <span>Qua Tuyển sinh {isSelectedMoto ? "Mô tô" : "Ô tô"}</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>
      </div>

      {/* KHUNG CHÍNH: FORM NHẬP LIÊN HOÀN + DANH SÁCH HÀNG CHỜ */}
      <Card className="bg-white rounded-xl shadow-xs border border-slate-200 overflow-hidden">
        {/* 1. Thanh Nhập Hồ Sơ Vào Hàng Chờ */}
        <div className="p-4 sm:p-5 bg-slate-50/70 border-b border-slate-200 space-y-3">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-2 text-sm font-extrabold text-slate-900">
              <Inbox className="w-4 h-4 text-indigo-600" />
              <span>
                Nhập hồ sơ vào Hàng chờ — <span className="text-indigo-700">Hạng {selectedHang}</span> ({trungTam})
              </span>
            </div>

            <div className="flex items-center gap-2 text-xs">
              {justSaved && (
                <span className="inline-flex items-center gap-1 text-emerald-700 font-bold bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 rounded-full">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Đã lưu: {justSaved}
                </span>
              )}
              <button
                type="button"
                onClick={() => setPinNguoiNop((v) => !v)}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-semibold cursor-pointer ${
                  pinNguoiNop ? "bg-indigo-100 text-indigo-800" : "text-slate-500 hover:bg-slate-200/60"
                }`}
                title="Giữ lại tên Người nộp cho học viên tiếp theo"
              >
                <Pin className="w-3 h-3" />
                <span>Ghim Người nộp</span>
              </button>
            </div>
          </div>

          <form onSubmit={handleAddSubmit} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2.5 items-center">
            <div className="lg:col-span-3">
              <Input
                ref={nameInputRef}
                placeholder="Họ và tên học viên *"
                value={formData.hoTen}
                onChange={(e) => setFormData({ ...formData, hoTen: e.target.value })}
                onBlur={() =>
                  formData.hoTen.trim() &&
                  setFormData((p) => ({ ...p, hoTen: toTitleCaseVN(p.hoTen) }))
                }
                className="h-9 bg-white font-semibold"
              />
            </div>
            <div className="lg:col-span-2">
              <Input
                placeholder="Ngày sinh (dd-mm-yyyy) *"
                value={formData.ngaySinh}
                onChange={(e) => setFormData({ ...formData, ngaySinh: formatDobInput(e.target.value) })}
                className="h-9 bg-white"
              />
            </div>
            <div className="lg:col-span-2">
              <Input
                placeholder="Số điện thoại *"
                value={formData.soDienThoai}
                onChange={(e) => setFormData({ ...formData, soDienThoai: e.target.value })}
                className="h-9 bg-white"
              />
            </div>
            <div className="lg:col-span-2">
              <Input
                placeholder="Số CCCD *"
                value={formData.cccd}
                onChange={(e) => setFormData({ ...formData, cccd: e.target.value })}
                className="h-9 bg-white font-mono"
              />
            </div>
            <div className="lg:col-span-2">
              <Input
                placeholder="Người nộp / Đầu mối"
                value={formData.nguoiNop}
                onChange={(e) => setFormData({ ...formData, nguoiNop: e.target.value })}
                list="queue-daumoi-datalist"
                className="h-9 bg-white"
              />
              <datalist id="queue-daumoi-datalist">
                {nguoiNopSuggestions.map((n, i) => (
                  <option key={i} value={n} />
                ))}
              </datalist>
            </div>
            <div className="lg:col-span-3">
              <Input
                placeholder="Ghi chú (VD: Chuyển qua Tiến Thành...)"
                value={formData.ghiChu}
                onChange={(e) => setFormData({ ...formData, ghiChu: e.target.value })}
                className="h-9 bg-white"
              />
            </div>

            <div className="sm:col-span-2 lg:col-span-12 flex flex-wrap items-center justify-between gap-2 pt-0.5">
              <div className="flex items-center gap-4 text-xs font-semibold text-slate-600">
                <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={thanhToan}
                    onChange={(e) => setThanhToan(e.target.checked)}
                    className="w-4 h-4 rounded text-emerald-600"
                  />
                  <span>Đã thanh toán</span>
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={hopDong}
                    onChange={(e) => setHopDong(e.target.checked)}
                    className="w-4 h-4 rounded text-indigo-600"
                  />
                  <span>Có Hợp đồng</span>
                </label>
              </div>

              <Button
                type="submit"
                disabled={saving}
                className="h-9 px-5 bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs rounded-lg"
              >
                {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <UserPlus className="w-4 h-4" />}
                <span>Lưu vào Hàng chờ (Enter)</span>
              </Button>
            </div>
          </form>
        </div>

        {/* 2. THANH HÀNH ĐỘNG ĐỔ VÀO KHÓA (CHỈ HIỆN KHI ĐANG TÍCH CHỌN HỒ SƠ -> KHÔNG RỐI MẮT) */}
        {selectedIds.length > 0 && (
          <div className="px-4 py-3 bg-emerald-50 border-b border-emerald-200 flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex items-center gap-2 text-xs font-bold text-emerald-900">
              <span>Đã chọn {selectedIds.length} hồ sơ chờ</span>
              <button
                type="button"
                onClick={() => setSelectedIds([])}
                className="text-slate-500 hover:text-slate-800 underline font-medium cursor-pointer"
              >
                Bỏ chọn
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                value={targetCourseId}
                onChange={(e) => setTargetCourseId(e.target.value)}
                className="h-9 border border-emerald-300 rounded-lg px-3 text-xs font-bold bg-white text-slate-900 min-w-[240px]"
              >
                <option value="">-- Chọn khóa Đang tuyển sinh để đổ vào --</option>
                {matchingOpenCourses.map((c) => {
                  const entered = Number(c.soHocVienDaNhap) || 0;
                  const cap = Number(c.luuLuong) || 0;
                  const rem = cap > 0 ? Math.max(0, cap - entered) : null;
                  return (
                    <option key={c.id} value={c.id}>
                      {c.name} · Hạng {c.hangXe} ({rem !== null ? `Còn nhận ${rem} HV` : `Đã có ${entered} HV`})
                    </option>
                  );
                })}
              </select>

              {targetCourseCars.length > 0 && (
                <select
                  value={selectedCarKey}
                  onChange={(e) => setSelectedCarKey(e.target.value)}
                  className="h-9 border border-emerald-300 rounded-lg px-2.5 text-xs font-semibold bg-white text-slate-800"
                >
                  {targetCourseCars.map((c) => (
                    <option key={c.bienSo} value={c.bienSo}>
                      Xe {c.bienSo} {c.gvName ? `(${c.gvName})` : ""}
                    </option>
                  ))}
                </select>
              )}

              <Button
                type="button"
                disabled={assigning || !targetCourseId}
                onClick={handleAssignSelected}
                className="h-9 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs rounded-lg"
              >
                {assigning ? <Loader2 className="w-4 h-4 animate-spin" /> : <ArrowDownToLine className="w-4 h-4" />}
                <span>Đổ vào khóa</span>
              </Button>
            </div>
          </div>
        )}

        {/* 3. THANH LỌC ĐƠN GIẢN TRÊN 1 HÀNG */}
        <div className="px-4 py-2.5 bg-white border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-bold text-slate-700">
              Danh sách chờ ({visibleQueue.length} hồ sơ)
            </span>

            <select
              value={filterHang}
              onChange={(e) => {
                setFilterHang(e.target.value);
                setSelectedIds([]);
              }}
              className="h-8 border border-slate-200 rounded-lg px-2.5 text-xs font-semibold bg-slate-50 text-slate-700"
            >
              <option value="ALL">Tất cả hạng</option>
              {HANG_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>

            <select
              value={filterNguoiNop}
              onChange={(e) => {
                setFilterNguoiNop(e.target.value);
                setSelectedIds([]);
              }}
              aria-label="Lọc theo người nộp"
              className="h-8 border border-slate-200 rounded-lg px-2.5 text-xs font-semibold bg-slate-50 text-slate-700 max-w-[220px]"
            >
              <option value="ALL">Tất cả người nộp</option>
              {queueNguoiNopOptions.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>

            <select
              value={filterSource}
              onChange={(e) => {
                setFilterSource(e.target.value);
                setSelectedIds([]);
              }}
              className="h-8 border border-slate-200 rounded-lg px-2.5 text-xs font-semibold bg-slate-50 text-slate-700"
            >
              <option value="ALL">Tất cả nguồn TK</option>
              <option value="Tuyển sinh Văn phòng">TK Văn phòng</option>
              <option value="Tuyển sinh Sân">TK Bên Sân</option>
            </select>
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Tìm tên, CCCD, ghi chú..."
              className="w-full h-8 border border-slate-200 rounded-lg pl-8 pr-3 text-xs bg-slate-50 focus:bg-white focus:outline-none focus:ring-1 focus:ring-indigo-500"
            />
          </div>
        </div>

        {/* 4. BẢNG DANH SÁCH HÀNG CHỜ */}
        <div className="overflow-x-auto bg-white">
          <div className="min-w-[1260px]">
            <div className="grid grid-cols-[40px_44px_1.6fr_70px_102px_104px_125px_1.1fr_1.4fr_1.1fr_54px_54px_82px] gap-2.5 bg-slate-50 px-4 py-2.5 text-[11px] font-bold text-slate-500 uppercase border-b border-slate-200 items-center">
              <div className="flex justify-center">
                <input
                  type="checkbox"
                  checked={visibleQueue.length > 0 && selectedIds.length === visibleQueue.length}
                  onChange={(e) =>
                    setSelectedIds(e.target.checked ? visibleQueue.map((w) => w.id) : [])
                  }
                  className="w-4 h-4 rounded text-indigo-600 cursor-pointer"
                  title="Chọn tất cả"
                />
              </div>
              <div className="text-center">STT</div>
              <div>Họ và tên</div>
              <div className="text-center">Hạng</div>
              <div>Ngày sinh</div>
              <div>Số ĐT</div>
              <div>CCCD</div>
              <div>Người nộp</div>
              <div>Ghi chú</div>
              <div>Người nhập</div>
              <div className="text-center">TT</div>
              <div className="text-center">HĐ</div>
              <div className="text-right">Thao tác</div>
            </div>

            {visibleQueue.length === 0 ? (
              <div className="py-12 text-center text-sm text-slate-400">
                Chưa có hồ sơ nào trong Hàng chờ khớp bộ lọc.
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {visibleQueue.map((item, idx) => (
                  <QueueItemRow
                    key={item.id}
                    student={item}
                    stt={idx + 1}
                    checked={selectedIds.includes(item.id)}
                    onToggleCheck={() =>
                      setSelectedIds((prev) =>
                        prev.includes(item.id) ? prev.filter((x) => x !== item.id) : [...prev, item.id]
                      )
                    }
                    nguoiNopSuggestions={nguoiNopSuggestions}
                    onUpdated={reloadQueue}
                  />
                ))}
              </div>
            )}
          </div>
        </div>
      </Card>
    </div>
  );
}

function QueueItemRow({
  student,
  stt,
  checked,
  onToggleCheck,
  nguoiNopSuggestions,
  onUpdated,
}: any) {
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formData, setFormData] = useState({
    hoTen: student.hoTen || "",
    ngaySinh: (student.ngaySinh || "").replace(/\/+/g, "-"),
    soDienThoai: student.soDienThoai || "",
    cccd: student.cccd || "",
    nguoiNop: student.nguoiNop || "",
    ghiChu: student.ghiChu || "",
  });
  const isPaidInitial =
    student.tienThu === "Đã thanh toán" || student.tienThu === "1" || student.daNop > 0;
  const isHdInitial = student.hinhThucThu === "Đã nộp HD" || student.hinhThucThu === "1";
  const [thanhToan, setThanhToan] = useState(isPaidInitial);
  const [hopDong, setHopDong] = useState(isHdInitial);

  const isSan = student.loaiTaiKhoanNhap === "Tuyển sinh Sân";

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    const res = await updateAdmissionStudent({
      maDK: student.id,
      ...formData,
      hoTen: toTitleCaseVN(formData.hoTen),
      ghiChu: formData.ghiChu.trim(),
      tienThu: thanhToan ? "Đã thanh toán" : "",
      hinhThucThu: hopDong ? "Đã nộp HD" : "",
      daNop: thanhToan ? 1 : 0,
      conNo: thanhToan ? 0 : 1,
    });
    setSaving(false);
    if (res.success) {
      setEditing(false);
      onUpdated();
    } else {
      alert("Lỗi: " + res.error);
    }
  };

  const handleDelete = async () => {
    if (!confirm(`Xóa học viên "${student.hoTen}" khỏi Hàng chờ?`)) return;
    setSaving(true);
    const res = await deleteAdmissionStudent(student.id);
    setSaving(false);
    if (res.success) onUpdated();
    else alert("Lỗi: " + res.error);
  };

  if (editing) {
    return (
      <form
        onSubmit={handleSave}
        className="grid grid-cols-[40px_44px_1.6fr_70px_102px_104px_125px_1.1fr_1.4fr_1.1fr_54px_54px_82px] gap-2.5 px-4 py-2 items-center bg-indigo-50/40"
      >
        <div />
        <div className="text-center text-xs font-bold">{stt}</div>
        <Input
          value={formData.hoTen}
          onChange={(e) => setFormData({ ...formData, hoTen: e.target.value })}
          className="h-8 text-xs bg-white"
        />
        <div className="text-center text-xs font-bold">{student.hangDangKy}</div>
        <Input
          value={formData.ngaySinh}
          onChange={(e) => setFormData({ ...formData, ngaySinh: formatDobInput(e.target.value) })}
          className="h-8 text-xs bg-white"
        />
        <Input
          value={formData.soDienThoai}
          onChange={(e) => setFormData({ ...formData, soDienThoai: e.target.value })}
          className="h-8 text-xs bg-white"
        />
        <Input
          value={formData.cccd}
          onChange={(e) => setFormData({ ...formData, cccd: e.target.value })}
          className="h-8 text-xs bg-white font-mono"
        />
        <Input
          value={formData.nguoiNop}
          onChange={(e) => setFormData({ ...formData, nguoiNop: e.target.value })}
          list={`q-edit-${student.id}`}
          className="h-8 text-xs bg-white"
        />
        <Input
          value={formData.ghiChu}
          onChange={(e) => setFormData({ ...formData, ghiChu: e.target.value })}
          placeholder="Ghi chú..."
          className="h-8 text-xs bg-white"
        />
        <div className="text-xs text-slate-500 truncate">{student.nguoiNhap || "—"}</div>
        <div className="flex justify-center">
          <input type="checkbox" checked={thanhToan} onChange={(e) => setThanhToan(e.target.checked)} />
        </div>
        <div className="flex justify-center">
          <input type="checkbox" checked={hopDong} onChange={(e) => setHopDong(e.target.checked)} />
        </div>
        <div className="flex justify-end gap-1">
          <Button type="submit" size="sm" disabled={saving} className="h-7 px-2 bg-emerald-600 text-white">
            <Check className="w-3.5 h-3.5" />
          </Button>
          <Button type="button" size="sm" variant="outline" onClick={() => setEditing(false)} className="h-7 px-2">
            <X className="w-3.5 h-3.5" />
          </Button>
        </div>
        <datalist id={`q-edit-${student.id}`}>
          {nguoiNopSuggestions?.map((n: string, i: number) => (
            <option key={i} value={n} />
          ))}
        </datalist>
      </form>
    );
  }

  return (
    <div
      className={`grid grid-cols-[40px_44px_1.6fr_70px_102px_104px_125px_1.1fr_1.4fr_1.1fr_54px_54px_82px] gap-2.5 px-4 py-2.5 items-center text-sm ${
        checked ? "bg-indigo-50/40" : "hover:bg-slate-50/80"
      }`}
    >
      <div className="flex justify-center">
        <input
          type="checkbox"
          checked={checked}
          onChange={onToggleCheck}
          className="w-4 h-4 rounded text-indigo-600 cursor-pointer"
        />
      </div>
      <div className="text-center text-xs font-semibold text-slate-400">{stt}</div>
      <div className="font-bold text-slate-900 truncate" title={student.hoTen}>
        {student.hoTen}
      </div>
      <div className="text-center">
        <span className="px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-100 text-xs font-bold">
          {student.hangDangKy}
        </span>
      </div>
      <div className="text-xs text-slate-600 whitespace-nowrap tabular-nums">
        {(student.ngaySinh || "").replace(/\/+/g, "-")}
      </div>
      <div className="text-xs text-slate-600 whitespace-nowrap">{student.soDienThoai || "—"}</div>
      <div className="font-mono text-xs text-slate-600 whitespace-nowrap">{student.cccd || "—"}</div>
      <div className="text-xs text-slate-600 truncate" title={student.nguoiNop}>{student.nguoiNop || "—"}</div>
      <div className="text-xs text-slate-700 truncate font-medium" title={student.ghiChu || ""}>
        {student.ghiChu || <span className="text-slate-300">—</span>}
      </div>
      <div className="min-w-0">
        {student.nguoiNhap ? (
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="text-xs font-medium text-slate-700 truncate">{student.nguoiNhap}</span>
            <span
              className={`px-1.5 py-0.5 rounded text-[10px] font-bold shrink-0 ${
                isSan ? "bg-amber-50 text-amber-800" : "bg-sky-50 text-sky-700"
              }`}
            >
              {isSan ? "Sân" : "VP"}
            </span>
          </div>
        ) : (
          <span className="text-xs text-slate-400">—</span>
        )}
      </div>
      <div className="text-center text-xs font-bold text-emerald-600">{isPaidInitial ? "✓" : ""}</div>
      <div className="text-center text-xs font-bold text-indigo-600">{isHdInitial ? "✓" : ""}</div>
      <div className="flex items-center justify-end gap-1">
        <button
          type="button"
          onClick={() => setEditing(true)}
          className="p-1.5 text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 rounded cursor-pointer"
          title="Sửa"
        >
          <Pencil className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={handleDelete}
          disabled={saving}
          className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded cursor-pointer"
          title="Xóa"
        >
          <Trash2 className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}
