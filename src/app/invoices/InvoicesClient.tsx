"use client";

import { useState, useEffect, useRef } from "react";
import * as XLSX from "xlsx";
import {
  EInvoiceRecord,
  InvoiceFilterParams,
  getEInvoices,
  upsertEInvoice,
  deleteEInvoice,
  batchImportEInvoices,
  syncEInvoicesWithStudents,
  lookupStudentByCccdForInvoice,
} from "@/actions/invoices";
import { Button } from "@/components/ui/button";
import {
  ReceiptText,
  Search,
  Plus,
  FileUp,
  Download,
  RefreshCw,
  Pencil,
  Trash2,
  CheckCircle2,
  Clock,
  X,
  Loader2,
  FilterX,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";

type Props = {
  initialRecords: EInvoiceRecord[];
  initialStats: {
    totalCount: number;
    totalAmount: number;
    motoCount: number;
    motoAmount: number;
    otoCount: number;
    otoAmount: number;
    matchedCount: number;
  };
  initialMonths: { ym: string; count: number }[];
  initialTotalPages: number;
};

function formatCurrency(val: number) {
  return new Intl.NumberFormat("vi-VN").format(Math.round(val || 0)) + " ₫";
}

function formatDmy(dateStr: string | null | undefined) {
  if (!dateStr) return "-";
  const clean = String(dateStr).trim().split(" ")[0].replace(/\/+/g, "-");
  const parts = clean.split("-");
  if (parts.length === 3 && parts[0].length === 4) {
    return `${parts[2].padStart(2, "0")}-${parts[1].padStart(2, "0")}-${parts[0]}`;
  }
  return clean;
}

const DEFAULT_FORM = {
  id: undefined as number | undefined,
  ngayXuat: new Date().toISOString().slice(0, 10),
  phanLoai: "MOTO" as "MOTO" | "OTO",
  hangDaoTao: "A1",
  maKhoa: "",
  hoTen: "",
  ngaySinh: "",
  cccd: "",
  diaChi: "",
  soTien: 135000,
  soHoaDon: "",
  hinhThucXuat: "Chuyển khoản ĐP (XHĐ)",
  lenhCKTrungTam: "",
  trungTam: "Đại Phát",
  ghiChu: "",
};

export default function InvoicesClient({
  initialRecords,
  initialStats,
  initialMonths,
  initialTotalPages,
}: Props) {
  const [records, setRecords] = useState<EInvoiceRecord[]>(initialRecords);
  const [stats, setStats] = useState(initialStats);
  const [months, setMonths] = useState(initialMonths);
  const [totalPages, setTotalPages] = useState(initialTotalPages);
  const [loading, setLoading] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [importing, setImporting] = useState(false);

  const [phanLoai, setPhanLoai] = useState<"ALL" | "MOTO" | "OTO">("ALL");
  const [hangDaoTao, setHangDaoTao] = useState("ALL");
  const [monthYear, setMonthYear] = useState("ALL");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [matchStatus, setMatchStatus] = useState<"ALL" | "MATCHED" | "UNMATCHED">("ALL");
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);

  const [modalOpen, setModalOpen] = useState(false);
  const [savingForm, setSavingForm] = useState(false);
  const [formData, setFormData] = useState({ ...DEFAULT_FORM });

  const fileInputRef = useRef<HTMLInputElement>(null);
  const firstRender = useRef(true);

  const reload = async (override?: Partial<InvoiceFilterParams>) => {
    setLoading(true);
    try {
      const res = await getEInvoices({
        phanLoai,
        hangDaoTao,
        monthYear,
        fromDate,
        toDate,
        matchStatus,
        search,
        page,
        pageSize: 100,
        ...override,
      });
      if (res.success) {
        setRecords(res.data);
        setStats(res.stats);
        setMonths(res.availableMonths);
        setTotalPages(res.totalPages);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    reload();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phanLoai, hangDaoTao, monthYear, fromDate, toDate, matchStatus, search, page]);

  const handleClearFilters = () => {
    setPhanLoai("ALL");
    setHangDaoTao("ALL");
    setMonthYear("ALL");
    setFromDate("");
    setToDate("");
    setMatchStatus("ALL");
    setSearchInput("");
    setSearch("");
    setPage(1);
  };

  const openCreateModal = () => {
    const defaultType = phanLoai === "OTO" ? "OTO" : "MOTO";
    setFormData({
      ...DEFAULT_FORM,
      phanLoai: defaultType,
      hangDaoTao: defaultType === "OTO" ? "B-TD" : "A1",
      soTien: defaultType === "OTO" ? 6000000 : 135000,
    });
    setModalOpen(true);
  };

  const openEditModal = (rec: EInvoiceRecord) => {
    setFormData({
      id: rec.Id,
      ngayXuat: rec.NgayXuat ? rec.NgayXuat.slice(0, 10) : new Date().toISOString().slice(0, 10),
      phanLoai: rec.PhanLoai,
      hangDaoTao: rec.HangDaoTao || "A1",
      maKhoa: rec.MaKhoa || rec.MatchedMaKhoa || "",
      hoTen: rec.HoTen || "",
      ngaySinh: rec.NgaySinh || "",
      cccd: rec.CCCD || "",
      diaChi: rec.DiaChi || "",
      soTien: Number(rec.SoTien) || 0,
      soHoaDon: rec.SoHoaDon || "",
      hinhThucXuat: rec.HinhThucXuat || "",
      lenhCKTrungTam: rec.LenhCKTrungTam || "",
      trungTam: rec.TrungTam || "Đại Phát",
      ghiChu: rec.GhiChu || "",
    });
    setModalOpen(true);
  };

  const handleCccdAutoFill = async (rawCccd: string) => {
    if (rawCccd.replace(/\D/g, "").length < 10) return;
    const res = await lookupStudentByCccdForInvoice(rawCccd);
    if (res.success && res.student) {
      const st = res.student;
      const hang = String(st.Hang || formData.hangDaoTao || "A1").toUpperCase();
      const isMoto = hang === "A1" || hang === "A" || hang === "A2";
      setFormData((prev) => ({
        ...prev,
        hoTen: prev.hoTen || st.HoTen || "",
        ngaySinh: prev.ngaySinh || st.NgaySinh || "",
        diaChi: prev.diaChi || st.DiaChi || "",
        maKhoa: prev.maKhoa || (st.MaKhoa !== "HANG_CHO" ? st.MaKhoa : "") || "",
        hangDaoTao: hang,
        phanLoai: isMoto ? "MOTO" : "OTO",
        soTien:
          prev.id !== undefined
            ? prev.soTien
            : hang === "A1"
            ? 135000
            : hang === "A"
            ? 235000
            : prev.soTien,
        trungTam: st.TrungTam || prev.trungTam,
      }));
    }
  };

  const handleSaveForm = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingForm(true);
    try {
      const res = await upsertEInvoice(formData);
      if (res.success) {
        setModalOpen(false);
        await reload();
      } else {
        alert(res.error || "Không thể lưu hoá đơn điện tử!");
      }
    } finally {
      setSavingForm(false);
    }
  };

  const handleDelete = async (rec: EInvoiceRecord) => {
    if (!confirm(`Xóa hoá đơn điện tử của học viên "${rec.HoTen}" (${rec.CCCD})?`)) return;
    const res = await deleteEInvoice(rec.Id);
    if (res.success) {
      await reload();
    } else {
      alert(res.error || "Không thể xóa hoá đơn!");
    }
  };

  const handleSyncStudents = async () => {
    setSyncing(true);
    try {
      const res = await syncEInvoicesWithStudents();
      if (res.success) {
        await reload();
        alert(`Đã đồng bộ tick HĐĐT & cập nhật thông tin cho ${res.updatedCount || 0} học viên!`);
      } else {
        alert(res.error || "Lỗi đồng bộ!");
      }
    } finally {
      setSyncing(false);
    }
  };

  const handleImportExcel = async (file: File) => {
    setImporting(true);
    try {
      const buffer = await file.arrayBuffer();
      const wb = XLSX.read(buffer, { type: "array", cellDates: true });
      const sheetName =
        wb.SheetNames.find((n) => /HOÁ ĐƠN|HOA DON/i.test(n)) || wb.SheetNames[0];
      const rows = XLSX.utils.sheet_to_json<any[]>(wb.Sheets[sheetName], {
        header: 1,
        defval: "",
      });

      const fmtCell = (v: any) => {
        if (v instanceof Date) {
          const vn = new Date(v.getTime() + 7 * 3600 * 1000 + 60 * 1000);
          return vn.toISOString().slice(0, 10);
        }
        return String(v ?? "").trim();
      };

      // Locate header row automatically
      let headerIdx = -1;
      for (let i = 0; i < Math.min(rows.length, 15); i++) {
        const line = rows[i].map((x) => fmtCell(x).toLowerCase()).join("|");
        if (line.includes("cccd") && (line.includes("tên") || line.includes("họ"))) {
          headerIdx = i;
          break;
        }
      }

      const startRow = headerIdx >= 0 ? headerIdx + 1 : 3;
      const headers =
        headerIdx >= 0 ? rows[headerIdx].map((x) => fmtCell(x).toLowerCase()) : [];

      const findCol = (patterns: RegExp[], fallback: number) => {
        if (headers.length === 0) return fallback;
        const idx = headers.findIndex((h) => patterns.some((p) => p.test(h)));
        return idx >= 0 ? idx : fallback;
      };

      const colNgay = findCol([/ngày xuất|^ngày$/], 0);
      const colTien = findCol([/số tiền|thành tiền|tổng tiền/], 1);
      const colHang = findCol([/hạng/], 2);
      const colTen = findCol([/tên học viên|họ và tên|họ tên/], 3);
      const colDob = findCol([/ngày sinh|năm sinh/], 4);
      const colCccd = findCol([/cccd|cmnd/], 5);
      const colAddr = findCol([/địa chỉ/], 6);
      const colHinhThuc = findCol([/hình thức/], 7);
      const colLenhCk = findCol([/lệnh chuyển khoản|lệnh ck|nội dung/], 8);
      const colKhoa = findCol([/mã khóa|khóa/], -1);
      const colSoHd = findCol([/số hóa đơn|số hđ/], -1);

      const parsed: Parameters<typeof batchImportEInvoices>[0] = [];
      for (let r = startRow; r < rows.length; r++) {
        const row = rows[r];
        if (!row) continue;
        const hoTen = fmtCell(row[colTen]);
        const cccd = fmtCell(row[colCccd]).replace(/\D/g, "");
        if (!hoTen || cccd.length < 9) continue;

        const rawTien = String(row[colTien] ?? "").replace(/[^\d]/g, "");
        const hang = (fmtCell(row[colHang]) || (phanLoai === "OTO" ? "B-TD" : "A1")).toUpperCase();
        parsed.push({
          ngayXuat: fmtCell(row[colNgay]),
          soTien: Number(rawTien) || (hang === "A1" ? 135000 : hang === "A" ? 235000 : 0),
          hangDaoTao: hang,
          hoTen,
          ngaySinh: fmtCell(row[colDob]),
          cccd,
          diaChi: fmtCell(row[colAddr]),
          hinhThucXuat: fmtCell(row[colHinhThuc]),
          lenhCKTrungTam: fmtCell(row[colLenhCk]),
          maKhoa: colKhoa >= 0 ? fmtCell(row[colKhoa]) : undefined,
          soHoaDon: colSoHd >= 0 ? fmtCell(row[colSoHd]) : undefined,
        });
      }

      if (parsed.length === 0) {
        alert("Không tìm thấy dòng hoá đơn hợp lệ nào trong file Excel!");
        return;
      }

      const res = await batchImportEInvoices(parsed);
      if (res.success) {
        await reload({ page: 1 });
        alert(
          `Import hoàn tất: Đã thêm mới ${res.inserted} hoá đơn (bỏ qua ${res.skipped} dòng trùng) và tự động tick sang Quản lý Học viên!`
        );
      } else {
        alert(res.error || "Lỗi khi import file Excel!");
      }
    } catch (err: any) {
      alert("Lỗi đọc file Excel: " + err.message);
    } finally {
      setImporting(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const handleExportExcel = () => {
    const exportRows = records.map((r, idx) => ({
      STT: (page - 1) * 100 + idx + 1,
      "Ngày xuất": formatDmy(r.NgayXuat),
      "Phân loại": r.PhanLoai,
      Hạng: r.HangDaoTao,
      "Mã khóa": r.MaKhoa || r.MatchedMaKhoa || "",
      "Họ và tên": r.HoTen,
      "Ngày sinh": r.NgaySinh || "",
      CCCD: r.CCCD,
      "Số tiền (VNĐ)": r.SoTien,
      "Số HĐ": r.SoHoaDon || "",
      "Hình thức xuất": r.HinhThucXuat || "",
      "Lệnh CK trung tâm": r.LenhCKTrungTam || "",
      "Địa chỉ": r.DiaChi || "",
      "Khớp Học viên": r.MatchedMaDK ? "Đã tick HV" : "Chưa vào khóa",
    }));
    const ws = XLSX.utils.json_to_sheet(exportRows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "HOA_DON_DIEN_TU");
    XLSX.writeFile(
      wb,
      `Hoa_Don_Dien_Tu_${phanLoai}_${new Date().toISOString().slice(0, 10)}.xlsx`
    );
  };

  return (
    <div className="space-y-4 w-full min-w-0">
      {/* KPI THỐNG KÊ TỐI GIẢN MÀU SẮC */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-2xs">
          <div className="text-xs font-semibold text-slate-500 uppercase tracking-wide">
            Tổng hoá đơn điện tử
          </div>
          <div className="mt-1.5 flex items-baseline justify-between gap-2">
            <span className="text-2xl font-extrabold text-slate-900">
              {stats.totalCount.toLocaleString("vi-VN")}
            </span>
            <span className="text-xs font-bold text-slate-600">
              {formatCurrency(stats.totalAmount)}
            </span>
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-2xs">
          <div className="text-xs font-semibold text-slate-500 uppercase tracking-wide">
            Hoá đơn Mô tô (A1 · A)
          </div>
          <div className="mt-1.5 flex items-baseline justify-between gap-2">
            <span className="text-2xl font-extrabold text-slate-900">
              {stats.motoCount.toLocaleString("vi-VN")}
            </span>
            <span className="text-xs font-semibold text-slate-500">
              {formatCurrency(stats.motoAmount)}
            </span>
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-2xs">
          <div className="text-xs font-semibold text-slate-500 uppercase tracking-wide">
            Hoá đơn Ô tô (B · C · D)
          </div>
          <div className="mt-1.5 flex items-baseline justify-between gap-2">
            <span className="text-2xl font-extrabold text-slate-900">
              {stats.otoCount.toLocaleString("vi-VN")}
            </span>
            <span className="text-xs font-semibold text-slate-500">
              {formatCurrency(stats.otoAmount)}
            </span>
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-2xs">
          <div className="text-xs font-semibold text-slate-500 uppercase tracking-wide">
            Đã khớp &amp; Tick trên QL Học viên
          </div>
          <div className="mt-1.5 flex items-baseline justify-between gap-2">
            <span className="text-2xl font-extrabold text-slate-900">
              {stats.matchedCount.toLocaleString("vi-VN")}
            </span>
            <span className="text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full">
              {stats.totalCount > 0
                ? `${Math.round((stats.matchedCount / stats.totalCount) * 100)}% khớp CCCD`
                : "0%"}
            </span>
          </div>
        </div>
      </div>

      {/* BỘ LỌC & THANH CÔNG CỤ */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden">
        <div className="p-4 border-b border-slate-200 bg-slate-50/60 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="inline-flex items-center gap-2">
                <div className="p-1.5 rounded-lg bg-slate-900 text-white">
                  <ReceiptText className="w-4 h-4" />
                </div>
                <h2 className="text-base sm:text-lg font-extrabold text-slate-900">
                  Quản lý Hoá Đơn Điện Tử (MOTO &amp; Ô TÔ)
                </h2>
              </div>

              {/* Segmented Moto / Oto */}
              <div className="inline-flex bg-slate-200/70 p-0.5 rounded-lg">
                {(
                  [
                    { key: "ALL", label: "Tất cả" },
                    { key: "MOTO", label: "Mô tô (A1/A)" },
                    { key: "OTO", label: "Ô tô (B/C/D)" },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => {
                      setPhanLoai(tab.key);
                      setHangDaoTao("ALL");
                      setPage(1);
                    }}
                    className={`px-3 py-1 rounded-md text-xs font-bold transition-all cursor-pointer ${
                      phanLoai === tab.key
                        ? "bg-white text-slate-900 shadow-2xs"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <input
                ref={fileInputRef}
                type="file"
                accept=".xlsx,.xls"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) handleImportExcel(f);
                }}
              />
              <Button
                variant="outline"
                size="sm"
                disabled={syncing}
                onClick={handleSyncStudents}
                className="h-8 text-xs font-semibold bg-white border-slate-200 text-slate-700 hover:bg-slate-100"
                title="Đối soát lại CCCD để tự động tick HĐĐT và điền bù Địa chỉ cho Học viên"
              >
                {syncing ? (
                  <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />
                ) : (
                  <RefreshCw className="w-3.5 h-3.5 mr-1.5" />
                )}
                Đồng bộ Tick HV
              </Button>

              <Button
                variant="outline"
                size="sm"
                disabled={importing}
                onClick={() => fileInputRef.current?.click()}
                className="h-8 text-xs font-semibold bg-white border-slate-200 text-slate-700 hover:bg-slate-100"
              >
                {importing ? (
                  <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />
                ) : (
                  <FileUp className="w-3.5 h-3.5 mr-1.5" />
                )}
                Import Excel
              </Button>

              <Button
                variant="outline"
                size="sm"
                onClick={handleExportExcel}
                disabled={records.length === 0}
                className="h-8 text-xs font-semibold bg-white border-slate-200 text-slate-700 hover:bg-slate-100"
              >
                <Download className="w-3.5 h-3.5 mr-1.5" />
                Xuất Excel
              </Button>

              <Button
                size="sm"
                onClick={openCreateModal}
                className="h-8 text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white"
              >
                <Plus className="w-3.5 h-3.5 mr-1" />
                Thêm hoá đơn
              </Button>
            </div>
          </div>

          <div className="flex flex-wrap items-end gap-2.5">
            <div className="flex-1 min-w-[210px]">
              <label className="block text-[11px] font-bold text-slate-500 mb-1">
                Tìm kiếm (Họ tên, CCCD, Lệnh CK, Mã khóa, Số HĐ)
              </label>
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      setPage(1);
                      setSearch(searchInput);
                    }
                  }}
                  placeholder="Nhập tên, CCCD hoặc lệnh chuyển khoản..."
                  className="w-full h-8 pl-8 pr-3 border border-slate-200 rounded-lg bg-white text-xs font-medium focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
            </div>

            <div className="w-[115px]">
              <label className="block text-[11px] font-bold text-slate-500 mb-1">Hạng</label>
              <select
                value={hangDaoTao}
                onChange={(e) => {
                  setHangDaoTao(e.target.value);
                  setPage(1);
                }}
                className="w-full h-8 px-2 border border-slate-200 rounded-lg bg-white text-xs font-semibold text-slate-700"
              >
                <option value="ALL">Tất cả hạng</option>
                <option value="A1">Hạng A1</option>
                <option value="A">Hạng A</option>
                <option value="B-TD">Hạng B-TD / B1</option>
                <option value="B-SS">Hạng B-SS / B2</option>
                <option value="C1">Hạng C1</option>
                <option value="C">Hạng C</option>
                <option value="D">Hạng D / D2</option>
              </select>
            </div>

            <div className="w-[145px]">
              <label className="block text-[11px] font-bold text-slate-500 mb-1">Tháng xuất</label>
              <select
                value={monthYear}
                onChange={(e) => {
                  setMonthYear(e.target.value);
                  setPage(1);
                }}
                className="w-full h-8 px-2 border border-slate-200 rounded-lg bg-white text-xs font-semibold text-slate-700"
              >
                <option value="ALL">Mọi tháng</option>
                {months.map((m) => (
                  <option key={m.ym} value={m.ym}>
                    Tháng {m.ym.split("-")[1]}/{m.ym.split("-")[0]} ({m.count})
                  </option>
                ))}
              </select>
            </div>

            <div className="w-[132px]">
              <label className="block text-[11px] font-bold text-slate-500 mb-1">Từ ngày</label>
              <input
                type="date"
                value={fromDate}
                onChange={(e) => {
                  setFromDate(e.target.value);
                  setPage(1);
                }}
                className="w-full h-8 px-2 border border-slate-200 rounded-lg bg-white text-xs font-medium text-slate-700"
              />
            </div>

            <div className="w-[132px]">
              <label className="block text-[11px] font-bold text-slate-500 mb-1">Đến ngày</label>
              <input
                type="date"
                value={toDate}
                onChange={(e) => {
                  setToDate(e.target.value);
                  setPage(1);
                }}
                className="w-full h-8 px-2 border border-slate-200 rounded-lg bg-white text-xs font-medium text-slate-700"
              />
            </div>

            <div className="w-[155px]">
              <label className="block text-[11px] font-bold text-slate-500 mb-1">
                Trạng thái Học viên
              </label>
              <select
                value={matchStatus}
                onChange={(e) => {
                  setMatchStatus(e.target.value as any);
                  setPage(1);
                }}
                className="w-full h-8 px-2 border border-slate-200 rounded-lg bg-white text-xs font-semibold text-slate-700"
              >
                <option value="ALL">Tất cả</option>
                <option value="MATCHED">✓ Đã khớp &amp; tick HV</option>
                <option value="UNMATCHED">Chưa có trong DS HV</option>
              </select>
            </div>

            <div className="flex items-center gap-1.5">
              <Button
                size="sm"
                onClick={() => {
                  setPage(1);
                  setSearch(searchInput);
                }}
                className="h-8 px-3 text-xs font-bold bg-slate-900 hover:bg-slate-800 text-white"
              >
                Lọc
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={handleClearFilters}
                className="h-8 px-2.5 text-xs bg-white border-slate-200 text-slate-600"
                title="Xóa bộ lọc"
              >
                <FilterX className="w-3.5 h-3.5" />
              </Button>
            </div>
          </div>
        </div>

        {/* BẢNG DỮ LIỆU CÓ STICKY COLUMN & SCROLL NGANG MƯỢT */}
        <div className="max-h-[68dvh] overflow-auto bg-white relative">
          {loading && (
            <div className="absolute inset-0 bg-white/60 z-30 flex items-center justify-center">
              <Loader2 className="w-6 h-6 animate-spin text-indigo-600" />
            </div>
          )}

          <table className="w-full min-w-[1440px] text-left text-xs sm:text-sm border-collapse">
            <thead className="sticky top-0 z-20 bg-slate-50 text-[11px] font-bold text-slate-600 uppercase tracking-wider border-b border-slate-200 shadow-[0_1px_0_0_#e2e8f0]">
              <tr>
                <th className="px-3 py-3 sticky left-0 z-20 bg-slate-50 border-r border-slate-200 w-[52px] text-center">
                  STT
                </th>
                <th className="px-3.5 py-3 sticky left-[52px] z-20 bg-slate-50 border-r border-slate-200 min-w-[190px]">
                  Họ và tên
                </th>
                <th className="px-3 py-3 whitespace-nowrap">CCCD (12 số)</th>
                <th className="px-3 py-3 whitespace-nowrap">Ngày sinh</th>
                <th className="px-3 py-3 text-center whitespace-nowrap">Loại / Hạng</th>
                <th className="px-3 py-3 whitespace-nowrap">Ngày xuất</th>
                <th className="px-3 py-3 text-right whitespace-nowrap">Số tiền</th>
                <th className="px-3 py-3 whitespace-nowrap">Khóa học / Tick HV</th>
                <th className="px-3 py-3 whitespace-nowrap">Hình thức xuất</th>
                <th className="px-3 py-3 min-w-[230px]">Lệnh CK trung tâm / Số HĐ</th>
                <th className="px-3 py-3 min-w-[220px]">Địa chỉ</th>
                <th className="px-3 py-3 text-center whitespace-nowrap">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 bg-white">
              {records.length === 0 ? (
                <tr>
                  <td colSpan={12} className="px-4 py-12 text-center text-slate-500 font-medium">
                    Chưa có dữ liệu hoá đơn điện tử nào khớp bộ lọc.
                  </td>
                </tr>
              ) : (
                records.map((rec, idx) => {
                  const isMatched = Boolean(rec.MatchedMaDK);
                  const displayCourse = rec.MatchedMaKhoa || rec.MaKhoa || "";
                  return (
                    <tr key={rec.Id} className="hover:bg-slate-50/80 transition-colors group">
                      <td className="px-3 py-2.5 text-center font-semibold text-slate-400 sticky left-0 z-10 bg-white group-hover:bg-slate-50 border-r border-slate-100">
                        {(page - 1) * 100 + idx + 1}
                      </td>
                      <td className="px-3.5 py-2.5 font-bold text-slate-900 sticky left-[52px] z-10 bg-white group-hover:bg-slate-50 border-r border-slate-100 whitespace-nowrap uppercase">
                        {rec.HoTen}
                      </td>
                      <td className="px-3 py-2.5 font-mono text-xs text-slate-700 whitespace-nowrap">
                        {rec.CCCD}
                      </td>
                      <td className="px-3 py-2.5 text-slate-600 whitespace-nowrap">
                        {rec.NgaySinh || "-"}
                      </td>
                      <td className="px-3 py-2.5 text-center whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold border ${
                            rec.PhanLoai === "OTO"
                              ? "bg-amber-50 text-amber-800 border-amber-200"
                              : "bg-slate-100 text-slate-800 border-slate-200"
                          }`}
                        >
                          {rec.HangDaoTao}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 font-semibold text-slate-700 whitespace-nowrap">
                        {formatDmy(rec.NgayXuat)}
                      </td>
                      <td className="px-3 py-2.5 text-right font-bold text-slate-900 whitespace-nowrap">
                        {formatCurrency(rec.SoTien)}
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap">
                        {isMatched ? (
                          <div className="flex items-center gap-1.5">
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[11px] font-bold">
                              <CheckCircle2 className="w-3 h-3" />
                              Đã tick HV
                            </span>
                            {displayCourse && (
                              <span className="text-xs font-bold text-indigo-700">
                                {displayCourse === "HANG_CHO" ? "Hàng chờ" : displayCourse}
                              </span>
                            )}
                          </div>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-xs text-slate-400">
                            <Clock className="w-3 h-3" />
                            {displayCourse || "Chưa xếp khóa"}
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-xs text-slate-600 whitespace-nowrap">
                        {rec.HinhThucXuat || "-"}
                      </td>
                      <td
                        className="px-3 py-2.5 text-xs text-slate-600 max-w-[260px] truncate"
                        title={rec.LenhCKTrungTam || rec.SoHoaDon || ""}
                      >
                        {rec.SoHoaDon ? `[${rec.SoHoaDon}] ` : ""}
                        {rec.LenhCKTrungTam || "-"}
                      </td>
                      <td
                        className="px-3 py-2.5 text-xs text-slate-600 max-w-[260px] truncate"
                        title={rec.DiaChi || ""}
                      >
                        {rec.DiaChi || "-"}
                      </td>
                      <td className="px-3 py-2.5 text-center whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openEditModal(rec)}
                            className="p-1.5 rounded-md text-slate-500 hover:text-indigo-600 hover:bg-indigo-50 transition-colors cursor-pointer"
                            title="Chỉnh sửa"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(rec)}
                            className="p-1.5 rounded-md text-slate-500 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                            title="Xóa"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* PHÂN TRANG */}
        <div className="px-4 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-between text-xs text-slate-600">
          <span>
            Trang <b>{page}</b> / <b>{totalPages}</b> · Tổng{" "}
            <b>{stats.totalCount.toLocaleString("vi-VN")}</b> hoá đơn
          </span>
          <div className="flex items-center gap-1.5">
            <Button
              variant="outline"
              size="sm"
              disabled={page <= 1 || loading}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="h-7 px-2 bg-white"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={page >= totalPages || loading}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="h-7 px-2 bg-white"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </Button>
          </div>
        </div>
      </div>

      {/* MODAL THÊM / SỬA HOÁ ĐƠN ĐIỆN TỬ (DÙNG CHUNG CHO MOTO & Ô TÔ) */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-[1px] flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-2xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between bg-slate-50">
              <h3 className="font-extrabold text-slate-900 text-base">
                {formData.id ? "Cập Nhật Hoá Đơn Điện Tử" : "Thêm Hoá Đơn Điện Tử Mới (Moto / Ô tô)"}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveForm} className="p-5 space-y-4 max-h-[82dvh] overflow-y-auto">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Số CCCD (nhập để tự điền HV) *
                  </label>
                  <input
                    type="text"
                    required
                    value={formData.cccd}
                    onChange={(e) => setFormData((p) => ({ ...p, cccd: e.target.value }))}
                    onBlur={(e) => handleCccdAutoFill(e.target.value)}
                    placeholder="VD: 079208015412"
                    className="w-full h-9 px-3 border border-slate-300 rounded-lg text-sm font-mono focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Họ và tên học viên *
                  </label>
                  <input
                    type="text"
                    required
                    value={formData.hoTen}
                    onChange={(e) => setFormData((p) => ({ ...p, hoTen: e.target.value }))}
                    placeholder="NGUYỄN VĂN A"
                    className="w-full h-9 px-3 border border-slate-300 rounded-lg text-sm uppercase font-semibold focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Phân loại</label>
                  <select
                    value={formData.phanLoai}
                    onChange={(e) => {
                      const nextType = e.target.value as "MOTO" | "OTO";
                      setFormData((p) => ({
                        ...p,
                        phanLoai: nextType,
                        hangDaoTao: nextType === "OTO" ? "B-TD" : "A1",
                        soTien: nextType === "OTO" ? 6000000 : 135000,
                      }));
                    }}
                    className="w-full h-9 px-2.5 border border-slate-300 rounded-lg text-sm font-semibold bg-white"
                  >
                    <option value="MOTO">Mô tô</option>
                    <option value="OTO">Ô tô</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Hạng ĐT *</label>
                  <select
                    value={formData.hangDaoTao}
                    onChange={(e) => {
                      const h = e.target.value;
                      const isMoto = h === "A1" || h === "A";
                      setFormData((p) => ({
                        ...p,
                        hangDaoTao: h,
                        phanLoai: isMoto ? "MOTO" : "OTO",
                        soTien: h === "A1" ? 135000 : h === "A" ? 235000 : p.soTien,
                      }));
                    }}
                    className="w-full h-9 px-2.5 border border-slate-300 rounded-lg text-sm font-semibold bg-white"
                  >
                    <option value="A1">A1 (135.000đ)</option>
                    <option value="A">A (235.000đ)</option>
                    <option value="B-TD">B-TD / B1</option>
                    <option value="B-SS">B-SS / B2</option>
                    <option value="C1">C1</option>
                    <option value="C">C</option>
                    <option value="D">D / D2</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Ngày xuất *</label>
                  <input
                    type="date"
                    required
                    value={formData.ngayXuat}
                    onChange={(e) => setFormData((p) => ({ ...p, ngayXuat: e.target.value }))}
                    className="w-full h-9 px-2.5 border border-slate-300 rounded-lg text-sm"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Số tiền (VNĐ) *
                  </label>
                  <input
                    type="number"
                    required
                    min={0}
                    value={formData.soTien}
                    onChange={(e) =>
                      setFormData((p) => ({ ...p, soTien: Number(e.target.value) || 0 }))
                    }
                    className="w-full h-9 px-2.5 border border-slate-300 rounded-lg text-sm font-bold"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Ngày sinh</label>
                  <input
                    type="text"
                    value={formData.ngaySinh}
                    onChange={(e) => setFormData((p) => ({ ...p, ngaySinh: e.target.value }))}
                    placeholder="dd/mm/yyyy"
                    className="w-full h-9 px-3 border border-slate-300 rounded-lg text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Mã khóa</label>
                  <input
                    type="text"
                    value={formData.maKhoa}
                    onChange={(e) => setFormData((p) => ({ ...p, maKhoa: e.target.value }))}
                    placeholder="Tự khớp theo CCCD nếu để trống"
                    className="w-full h-9 px-3 border border-slate-300 rounded-lg text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Số / Ký hiệu HĐĐT
                  </label>
                  <input
                    type="text"
                    value={formData.soHoaDon}
                    onChange={(e) => setFormData((p) => ({ ...p, soHoaDon: e.target.value }))}
                    placeholder="Tùy chọn"
                    className="w-full h-9 px-3 border border-slate-300 rounded-lg text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Hình thức xuất
                  </label>
                  <input
                    type="text"
                    value={formData.hinhThucXuat}
                    onChange={(e) => setFormData((p) => ({ ...p, hinhThucXuat: e.target.value }))}
                    placeholder="Chuyển khoản ĐP (XHĐ) / Tiền mặt (XHĐ)"
                    className="w-full h-9 px-3 border border-slate-300 rounded-lg text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Lệnh chuyển khoản trung tâm
                  </label>
                  <input
                    type="text"
                    value={formData.lenhCKTrungTam}
                    onChange={(e) =>
                      setFormData((p) => ({ ...p, lenhCKTrungTam: e.target.value }))
                    }
                    placeholder="Nop hoc phi hang A1..."
                    className="w-full h-9 px-3 border border-slate-300 rounded-lg text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Địa chỉ</label>
                <input
                  type="text"
                  value={formData.diaChi}
                  onChange={(e) => setFormData((p) => ({ ...p, diaChi: e.target.value }))}
                  placeholder="Xã / Phường, Tỉnh / Thành phố"
                  className="w-full h-9 px-3 border border-slate-300 rounded-lg text-sm"
                />
              </div>

              <div className="pt-2 flex items-center justify-end gap-2 border-t border-slate-100">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setModalOpen(false)}
                  className="h-9"
                >
                  Hủy
                </Button>
                <Button
                  type="submit"
                  disabled={savingForm}
                  className="h-9 bg-indigo-600 hover:bg-indigo-700 text-white font-bold"
                >
                  {savingForm && <Loader2 className="w-4 h-4 mr-1.5 animate-spin" />}
                  Lưu &amp; Tự động Tick HV
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
