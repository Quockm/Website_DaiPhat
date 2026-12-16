"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  IdCard,
  Printer,
  RefreshCw,
  Search,
  CheckSquare,
  Square,
  Upload,
  Download,
  HardDrive,
  Loader2,
  AlertTriangle,
  CheckCircle2,
  SlidersHorizontal,
  FileCode2,
  FileSpreadsheet,
  ImagePlus,
  ExternalLink,
  Users,
  Sparkles,
  Scissors,
  ShieldCheck,
  Wrench,
} from "lucide-react";
import { ActionMenu } from "@/components/ui/action-menu";

interface CourseOption {
  maKhoa: string;
  tenKhoa: string;
  nasFolderCode: string;
  hang: string;
  isMoto?: boolean;
  trungTam: string;
  tinhTrang: string;
  ngayKhaiGiang: string;
  hasNasFolder: boolean;
}

interface StudentCardItem {
  stt: number;
  maDangKy: string;
  hoTen: string;
  cccd: string;
  ngaySinh: string;
  hang: string;
  hasPhoto: boolean;
  photoUrl: string | null;
  sourceExt: string;
  isUnresolvedName?: boolean;
}

type PaperOrientationMode = "a4_landscape" | "a4_portrait_rotated";
type CardSizePreset = "holder_fit_935_595" | "holder_max_945_605" | "medium_90_55" | "bxd_85_50" | "custom";
type CardHeaderTheme = "blue_banner" | "white_classic";

const SIZE_PRESETS: Record<
  Exclude<CardSizePreset, "custom">,
  { label: string; widthMm: number; heightMm: number; defaultGapMm: number; desc: string }
> = {
  holder_fit_935_595: {
    label: "Vừa khít vỏ thẻ đeo Đại Phát (93.5 × 59.5 mm • Ảnh chuẩn 3×4 cm)",
    widthMm: 93.5,
    heightMm: 59.5,
    defaultGapMm: 3,
    desc: "Khớp lòng vỏ nhựa dây xanh thực tế (tăng +8.5mm ngang & +9.5mm cao so với bản 85×50, rãnh cắt 3mm)",
  },
  holder_max_945_605: {
    label: "Khít sát tối đa lòng vỏ thẻ (94.5 × 60.5 mm • Rãnh cắt 2mm)",
    widthMm: 94.5,
    heightMm: 60.5,
    defaultGapMm: 2,
    desc: "Kích thước tối đa cho 9 thẻ trên 1 tờ A4 máy in Ricoh 5054 không bị lẹm mép",
  },
  medium_90_55: {
    label: "Cỡ vừa (90.0 × 55.0 mm • Rãnh cắt 4mm)",
    widthMm: 90.0,
    heightMm: 55.0,
    defaultGapMm: 4,
    desc: "Dành cho vỏ thẻ nhựa cỡ trung",
  },
  bxd_85_50: {
    label: "Cỡ nhỏ Phụ lục XX (85.0 × 50.0 mm • Rãnh cắt 5mm)",
    widthMm: 85.0,
    heightMm: 50.0,
    defaultGapMm: 5,
    desc: "Kích thước tối thiểu 50×85mm ghi trong Phụ lục XX",
  },
};

function stripAccents(str: string): string {
  return String(str || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase();
}

function escapeHtml(str: string): string {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function isRegistrationCodeLikeClient(value?: string | null): boolean {
  const s = String(value || "").trim();
  if (!s) return true;
  if (/^\d{4,6}[-_]\d{6,8}[-_]\d{2,8}$/i.test(s)) return true;
  if (/^\d{5}K\d{2}[A-Z0-9_-]*$/i.test(s)) return true;
  return false;
}

function isMotoFolderClient(name: string): boolean {
  const code = String(name || "").trim().toUpperCase();
  if (!code) return false;
  if (/^79162K/i.test(code)) return true;
  if (/^\d{5}K\d{2}A/i.test(code)) return true;
  if (/^DK\d+[-_]A1?\b/i.test(code)) return true;
  if (/\bA1?[-_]K\d+/i.test(code)) return true;
  if (/[-_](A1|A2|A|AM|A1M)$/i.test(code)) return true;
  return /\b(MOTO|XE\s*MAY)\b/i.test(stripAccents(code));
}

/**
 * Tách họ tên dài thành 2 dòng cân đối tại khoảng trắng giữa các từ (không bao giờ cắt đứt từ hay mất chữ).
 * Với tên ngắn (<= 16 ký tự) giữ nguyên 1 dòng; nếu vẫn tràn chiều ngang thì CSS white-space: normal sẽ tự xuống dòng.
 */
function splitBalancedNameLines(rawName: string): string[] {
  const cleaned = String(rawName || "").replace(/\s+/g, " ").trim();
  if (!cleaned) return [""];
  const words = cleaned.split(" ");
  if (cleaned.length <= 16 || words.length <= 2) {
    return [cleaned];
  }

  // Với tên rất dài (>= 35 ký tự và >= 5 từ), chia thành tối đa 3 dòng cân đối
  if (cleaned.length >= 35 && words.length >= 5) {
    let bestTriple: [string, string, string] = [
      words.slice(0, 2).join(" "),
      words.slice(2, 4).join(" "),
      words.slice(4).join(" "),
    ];
    let bestMax = Infinity;
    for (let i = 1; i < words.length - 1; i++) {
      for (let j = i + 1; j < words.length; j++) {
        const l1 = words.slice(0, i).join(" ");
        const l2 = words.slice(i, j).join(" ");
        const l3 = words.slice(j).join(" ");
        const maxLen = Math.max(l1.length, l2.length, l3.length);
        if (maxLen < bestMax) {
          bestMax = maxLen;
          bestTriple = [l1, l2, l3];
        }
      }
    }
    return bestTriple;
  }

  let bestSplitIdx = Math.ceil(words.length / 2);
  let bestMaxLineLen = Infinity;
  let bestDiff = Infinity;

  for (let i = 1; i < words.length; i++) {
    const line1 = words.slice(0, i).join(" ");
    const line2 = words.slice(i).join(" ");
    const maxLen = Math.max(line1.length, line2.length);
    const diff = Math.abs(line1.length - line2.length);
    if (maxLen < bestMaxLineLen || (maxLen === bestMaxLineLen && diff < bestDiff)) {
      bestMaxLineLen = maxLen;
      bestDiff = diff;
      bestSplitIdx = i;
    }
  }

  return [
    words.slice(0, bestSplitIdx).join(" "),
    words.slice(bestSplitIdx).join(" "),
  ];
}

/**
 * Chuẩn Thông tư 14/2025/TT-BXD (Mẫu số 02 Phụ lục XX):
 * - Họ tên học viên: Times New Roman, IN HOA, đứng, đậm.
 * - Tên ngắn (<= 14 ký tự): 14pt trên 1 dòng.
 * - Tên vừa & dài (>= 17 ký tự): tự động xuống 2 dòng cân đối với cỡ chữ 12.0pt–13.0pt rõ nét, không bao giờ mất chữ.
 */
function getStudentNameFontPt(name: string): number {
  const cleaned = (name || "").replace(/\s+/g, " ").trim();
  const len = cleaned.length;
  if (len <= 14) return 14.0;
  if (len <= 16) return 13.2;
  if (len <= 24) return 12.8;
  if (len <= 30) return 12.0;
  if (len <= 36) return 11.2;
  return 10.4;
}

function EditableBalancedName({
  value,
  fontSizePx,
  isUnresolved,
  onChange,
  onCommit,
}: {
  value: string;
  fontSizePx: number;
  isUnresolved: boolean;
  onChange: (nextVal: string) => void;
  onCommit: (finalVal: string) => void;
}) {
  const [editing, setEditing] = useState(false);

  if (editing) {
    return (
      <textarea
        autoFocus
        rows={value.trim().length > 16 ? 2 : 1}
        value={value}
        autoComplete="off"
        spellCheck={false}
        translate="no"
        onChange={(e) => onChange(e.target.value.toUpperCase())}
        onBlur={(e) => {
          setEditing(false);
          onCommit(e.target.value.toUpperCase());
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            (e.currentTarget as HTMLTextAreaElement).blur();
          }
        }}
        style={{ fontSize: `${fontSizePx}px` }}
        className="notranslate w-full text-center font-bold uppercase text-black leading-[1.14] bg-amber-50 border border-amber-300 focus:outline-none rounded px-1 py-0.5 resize-none overflow-hidden"
      />
    );
  }

  const lines = splitBalancedNameLines(value);
  return (
    <div
      onClick={() => setEditing(true)}
      translate="no"
      style={{ fontSize: `${fontSizePx}px` }}
      title="Bấm để sửa trực tiếp họ tên học viên (tự động xuống dòng khi tên dài)"
      className={`notranslate w-full text-center font-bold uppercase leading-[1.14] rounded px-0.5 py-0.5 cursor-text transition-colors whitespace-normal break-words ${
        isUnresolved
          ? "text-rose-700 bg-rose-50 border border-dashed border-rose-300"
          : "text-black hover:bg-amber-50/80"
      }`}
    >
      {lines.map((ln, idx) => (
        <React.Fragment key={idx}>
          {idx > 0 && <br />}
          {ln || "NHẬP HỌ TÊN..."}
        </React.Fragment>
      ))}
    </div>
  );
}

export default function TrainingCardsClient() {
  const [courses, setCourses] = useState<CourseOption[]>([]);
  const [nasOnlyFolders, setNasOnlyFolders] = useState<string[]>([]);
  const [nasFolderItems, setNasFolderItems] = useState<Array<{ name: string; isMoto: boolean }>>([]);
  const [loadingInit, setLoadingInit] = useState(true);
  const [nasOnline, setNasOnline] = useState(true);

  // Bộ lọc chọn khóa
  const [vehicleTab, setVehicleTab] = useState<"OTO" | "MOTO">("OTO");
  const [centerFilter, setCenterFilter] = useState<string>("ALL");
  const [hangFilter, setHangFilter] = useState<string>("ALL");
  const [courseSearch, setCourseSearch] = useState<string>("");
  const [sourceMode, setSourceMode] = useState<"db" | "nas_raw">("db");
  const [selectedMaKhoa, setSelectedMaKhoa] = useState<string>("");

  // Dữ liệu khóa đã tải & chuyển đổi .jp2 -> .jpg
  const [loadingCourse, setLoadingCourse] = useState(false);
  const [preparingPrint, setPreparingPrint] = useState(false);
  const [courseMeta, setCourseMeta] = useState<{
    maKhoa: string;
    tenKhoa: string;
    nasFolderCode: string;
    nasFolderPath: string;
    trungTam: string;
    hang?: string;
    isMoto?: boolean;
    xmlSourceFile: string | null;
    nasFolderFound: boolean;
    totalStudents: number;
    matchedPhotoCount: number;
    convertedNewCount: number;
    unresolvedNameCount?: number;
    warning?: string;
  } | null>(null);

  const [students, setStudents] = useState<StudentCardItem[]>([]);
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(new Set());
  const [studentQuery, setStudentQuery] = useState("");
  const [onlyWithPhoto, setOnlyWithPhoto] = useState(false);

  // Cấu hình nội dung & khổ in chuẩn Thông tư 14/2025/TT-BXD
  const [headerLine1, setHeaderLine1] = useState("SỞ XÂY DỰNG TP. HỒ CHÍ MINH");
  const [headerLine2, setHeaderLine2] = useState(
    "TRUNG TÂM GIÁO DỤC NGHỀ NGHIỆP ĐẠI PHÁT"
  );
  const [overrideHang, setOverrideHang] = useState<string>("");
  const [orientationMode, setOrientationMode] =
    useState<PaperOrientationMode>("a4_landscape");
  const [sizePreset, setSizePreset] = useState<CardSizePreset>("holder_fit_935_595");
  const [customWidthMm, setCustomWidthMm] = useState<number>(93.5);
  const [customHeightMm, setCustomHeightMm] = useState<number>(59.5);
  const [cutGapMm, setCutGapMm] = useState<number>(3);
  const [headerTheme, setHeaderTheme] = useState<CardHeaderTheme>("blue_banner");
  const [showStampLine, setShowStampLine] = useState<boolean>(true);

  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const searchParams = useSearchParams();
  const initialUrlCourse = searchParams?.get("course") || "";
  const autoLoadedUrlCourseRef = useRef(false);

  const xmlInputRef = useRef<HTMLInputElement>(null);
  const studentFileInputRef = useRef<HTMLInputElement>(null);
  const outerStudentFileInputRef = useRef<HTMLInputElement>(null);
  const singlePhotoInputRef = useRef<HTMLInputElement>(null);
  const [uploadingPhotoForKey, setUploadingPhotoForKey] = useState<string | null>(null);

  const triggerToast = useCallback((msg: string) => {
    setToastMsg(msg);
    setTimeout(() => {
      setToastMsg((prev) => (prev === msg ? null : prev));
    }, 4500);
  }, []);

  const refreshCourseList = useCallback(async (silent = false) => {
    if (!silent) setLoadingInit(true);
    try {
      const res = await fetch("/api/training-cards/course", { cache: "no-store" });
      const data = await res.json();
      if (res.ok && data.ok) {
        setCourses(data.courses || []);
        const rawFolders: string[] = data.nasOnlyFolders || [];
        setNasOnlyFolders(rawFolders);
        setNasFolderItems(
          data.nasFolderItems ||
            rawFolders.map((name) => ({
              name,
              isMoto: isMotoFolderClient(name),
            }))
        );
        setNasOnline(Boolean(data.nasOnline));
        if (data.nasError && !silent) setErrorMsg(data.nasError);
      } else if (!silent) {
        setErrorMsg(data.message || "Không thể tải danh sách khóa học.");
      }
    } catch (err: any) {
      if (!silent) setErrorMsg(err?.message || "Lỗi kết nối máy chủ.");
    } finally {
      if (!silent) setLoadingInit(false);
    }
  }, []);

  useEffect(() => {
    refreshCourseList(false);
  }, [refreshCourseList]);

  const isCourseMoto = useCallback((c: CourseOption) => {
    if (typeof c.isMoto === "boolean") return c.isMoto;
    const h = String(c.hang || "").trim().toUpperCase();
    return (
      h === "A" ||
      h === "A1" ||
      h === "A2" ||
      h.startsWith("A") ||
      isMotoFolderClient(c.maKhoa)
    );
  }, []);

  const { otoCount, motoCount, nasOtoCount, nasMotoCount } = useMemo(() => {
    let o = 0;
    let m = 0;
    for (const c of courses) {
      if (isCourseMoto(c)) m++;
      else o++;
    }
    let no = 0;
    let nm = 0;
    const folderList =
      nasFolderItems.length > 0
        ? nasFolderItems
        : nasOnlyFolders.map((name) => ({ name, isMoto: isMotoFolderClient(name) }));
    for (const f of folderList) {
      if (f.isMoto) nm++;
      else no++;
    }
    return { otoCount: o, motoCount: m, nasOtoCount: no, nasMotoCount: nm };
  }, [courses, nasFolderItems, nasOnlyFolders, isCourseMoto]);

  const filteredCourseOptions = useMemo(() => {
    const q = stripAccents(courseSearch.trim());
    return courses.filter((c) => {
      const moto = isCourseMoto(c);
      if (vehicleTab === "MOTO" ? !moto : moto) return false;
      if (centerFilter !== "ALL" && c.trungTam !== centerFilter) return false;
      if (hangFilter !== "ALL" && c.hang !== hangFilter) return false;
      if (q) {
        const hay = stripAccents(`${c.tenKhoa} ${c.maKhoa} ${c.nasFolderCode} ${c.hang}`);
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [courses, vehicleTab, isCourseMoto, centerFilter, hangFilter, courseSearch]);

  const filteredNasRawFolders = useMemo(() => {
    const q = stripAccents(courseSearch.trim());
    const folderList =
      nasFolderItems.length > 0
        ? nasFolderItems
        : nasOnlyFolders.map((name) => ({ name, isMoto: isMotoFolderClient(name) }));
    return folderList
      .filter((f) => (vehicleTab === "MOTO" ? f.isMoto : !f.isMoto))
      .map((f) => f.name)
      .filter((f) => !q || stripAccents(f).includes(q));
  }, [nasFolderItems, nasOnlyFolders, vehicleTab, courseSearch]);

  const loadCourseCards = useCallback(
    async (maKhoa: string, forceRefresh = false) => {
      if (!maKhoa) return;
      setSelectedMaKhoa(maKhoa);
      setLoadingCourse(true);
      setErrorMsg(null);
      try {
        const params = new URLSearchParams({ maKhoa });
        if (forceRefresh) params.set("refresh", "1");
        const res = await fetch(`/api/training-cards/course?${params.toString()}`, {
          cache: "no-store",
        });
        const data = await res.json();
        if (!res.ok || !data.ok) {
          setErrorMsg(data.message || "Không thể tải dữ liệu thẻ của khóa này.");
          return;
        }

        setSelectedMaKhoa(data.maKhoa || maKhoa);
        if (typeof data.isMoto === "boolean") {
          const nextTab: "OTO" | "MOTO" = data.isMoto ? "MOTO" : "OTO";
          setVehicleTab((prev) => {
            if (prev !== nextTab) setHangFilter("ALL");
            return nextTab;
          });
        }
        setCourseMeta({
          maKhoa: data.maKhoa,
          tenKhoa: data.tenKhoa,
          nasFolderCode: data.nasFolderCode,
          nasFolderPath: data.nasFolderPath,
          trungTam: data.trungTam,
          hang: data.hang,
          isMoto: Boolean(data.isMoto),
          xmlSourceFile: data.xmlSourceFile,
          nasFolderFound: data.nasFolderFound,
          totalStudents: data.totalStudents,
          matchedPhotoCount: data.matchedPhotoCount,
          convertedNewCount: data.convertedNewCount,
          unresolvedNameCount: data.unresolvedNameCount || 0,
          warning: data.warning,
        });

        setHeaderLine1(data.defaultHeaderLine1 || "SỞ XÂY DỰNG TP. HỒ CHÍ MINH");
        setHeaderLine2(
          data.defaultHeaderLine2 || "TRUNG TÂM GIÁO DỤC NGHỀ NGHIỆP ĐẠI PHÁT"
        );
        setOverrideHang(data.hang || "");

        const list: StudentCardItem[] = data.students || [];
        setStudents(list);
        setSelectedKeys(new Set(list.map((s) => `${s.stt}__${s.maDangKy}`)));

        if (data.convertedNewCount > 0) {
          triggerToast(
            `Đã tự động đổi ${data.convertedNewCount} ảnh .jp2 sang .jpg từ NAS thành công!`
          );
        } else if (data.matchedPhotoCount > 0) {
          triggerToast(
            `Đã nạp ${data.matchedPhotoCount}/${data.totalStudents} ảnh .jpg chuẩn in của khóa ${data.tenKhoa}.`
          );
        }
      } catch (err: any) {
        setErrorMsg(err?.message || "Lỗi kết nối khi đọc ảnh khóa học từ NAS.");
      } finally {
        setLoadingCourse(false);
      }
    },
    [triggerToast]
  );

  useEffect(() => {
    if (!initialUrlCourse || loadingInit || autoLoadedUrlCourseRef.current) return;
    autoLoadedUrlCourseRef.current = true;

    const target = initialUrlCourse.trim();
    const targetUpper = target.toUpperCase();

    // Luôn ưu tiên ánh xạ về đúng Mã khóa (maKhoa) thay vì Tên khóa (tenKhoa)
    const exactByMaKhoa = courses.find(
      (c) => c.maKhoa.toUpperCase() === targetUpper
    );
    const byNasFolder =
      exactByMaKhoa ||
      courses.find((c) => c.nasFolderCode.toUpperCase() === targetUpper);
    const byTenKhoa =
      byNasFolder ||
      courses.find(
        (c) => c.tenKhoa.toUpperCase() === targetUpper && c.hasNasFolder
      ) ||
      courses.find((c) => c.tenKhoa.toUpperCase() === targetUpper);

    loadCourseCards(byTenKhoa ? byTenKhoa.maKhoa : target);
  }, [initialUrlCourse, loadingInit, courses, loadCourseCards]);

  const applyPreparedCourseData = useCallback((data: any, sourceLabel?: string) => {
    if (data.maKhoa) {
      setSelectedMaKhoa(data.maKhoa);
    }
    if (typeof data.isMoto === "boolean") {
      const nextTab: "OTO" | "MOTO" = data.isMoto ? "MOTO" : "OTO";
      setVehicleTab((prev) => {
        if (prev !== nextTab) setHangFilter("ALL");
        return nextTab;
      });
    }
    setCourseMeta({
      maKhoa: data.maKhoa,
      tenKhoa: data.tenKhoa,
      nasFolderCode: data.nasFolderCode,
      nasFolderPath: data.nasFolderPath,
      trungTam: data.trungTam,
      hang: data.hang,
      isMoto: Boolean(data.isMoto),
      xmlSourceFile: sourceLabel || data.xmlSourceFile,
      nasFolderFound: data.nasFolderFound,
      totalStudents: data.totalStudents,
      matchedPhotoCount: data.matchedPhotoCount,
      convertedNewCount: data.convertedNewCount,
      unresolvedNameCount: data.unresolvedNameCount || 0,
      warning: data.warning,
    });
    setHeaderLine1(data.defaultHeaderLine1 || "SỞ XÂY DỰNG TP. HỒ CHÍ MINH");
    setHeaderLine2(
      data.defaultHeaderLine2 || "TRUNG TÂM GIÁO DỤC NGHỀ NGHIỆP ĐẠI PHÁT"
    );
    setOverrideHang(data.hang || "");

    const list: StudentCardItem[] = data.students || [];
    setStudents(list);
    setSelectedKeys(new Set(list.map((s) => `${s.stt}__${s.maDangKy}`)));
    return list;
  }, []);

  const handleUploadXml = async (file: File) => {
    setLoadingCourse(true);
    setErrorMsg(null);
    try {
      const fd = new FormData();
      fd.set("action", "upload_xml");
      fd.set("maKhoa", selectedMaKhoa);
      fd.set("xmlFile", file);

      const res = await fetch("/api/training-cards/course", {
        method: "POST",
        body: fd,
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setErrorMsg(data.message || "Không thể đọc tệp XML Báo cáo 1.");
        return;
      }

      const list = applyPreparedCourseData(data, file.name);
      refreshCourseList(true);
      triggerToast(`Đã ghép danh sách XML (${data.matchedPhotoCount}/${list.length} ảnh .JPG) thành công!`);
    } catch (err: any) {
      setErrorMsg(err?.message || "Lỗi tải tệp XML.");
    } finally {
      setLoadingCourse(false);
      if (xmlInputRef.current) xmlInputRef.current.value = "";
    }
  };

  const handleUploadStudentFiles = async (
    rawFiles: FileList | File[],
    autoDetectCourse: boolean
  ) => {
    const fileList = Array.from(rawFiles || []).filter(Boolean);
    if (fileList.length === 0) return;

    setLoadingCourse(true);
    setErrorMsg(null);
    try {
      let lastSuccessData: any = null;
      let lastFileName = "";
      let totalMatchedPhotos = 0;
      let totalStudentsAll = 0;
      let okFileCount = 0;
      const failedMessages: string[] = [];

      for (const file of fileList) {
        const fd = new FormData();
        fd.set("action", "upload_student_file");
        fd.set("maKhoa", autoDetectCourse ? "" : selectedMaKhoa);
        fd.set("studentFile", file);

        const res = await fetch("/api/training-cards/course", {
          method: "POST",
          body: fd,
        });
        const data = await res.json();
        if (!res.ok || !data.ok) {
          failedMessages.push(`${file.name}: ${data.message || "Không hợp lệ"}`);
          continue;
        }
        lastSuccessData = data;
        lastFileName = file.name;
        totalMatchedPhotos += Number(data.matchedPhotoCount) || 0;
        totalStudentsAll += Number(data.totalStudents) || 0;
        okFileCount++;
      }

      if (!lastSuccessData) {
        setErrorMsg(
          failedMessages.join(" | ") ||
            "Không thể đọc tệp Danh sách học viên (.xls/.xlsx)."
        );
        return;
      }

      const list = applyPreparedCourseData(
        lastSuccessData,
        `File HV: ${lastFileName}`
      );
      await refreshCourseList(true);

      if (failedMessages.length > 0) {
        setErrorMsg(`Một số tệp lỗi: ${failedMessages.join(" | ")}`);
      }

      if (okFileCount > 1) {
        triggerToast(
          `Đã nạp & khớp ảnh NAS cho ${okFileCount} file Excel (${totalMatchedPhotos}/${totalStudentsAll} ảnh .JPG)! Đang mở khóa ${lastSuccessData.tenKhoa}.`
        );
      } else {
        triggerToast(
          `Đã tự động dò NAS (${lastSuccessData.nasFolderCode}) & ghép ${lastSuccessData.matchedPhotoCount}/${list.length} ảnh .JPG cho khóa ${lastSuccessData.tenKhoa}!`
        );
      }
    } catch (err: any) {
      setErrorMsg(err?.message || "Lỗi tải tệp danh sách học viên.");
    } finally {
      setLoadingCourse(false);
      if (studentFileInputRef.current) studentFileInputRef.current.value = "";
      if (outerStudentFileInputRef.current) outerStudentFileInputRef.current.value = "";
    }
  };

  const handleUploadSinglePhoto = async (file: File) => {
    if (!uploadingPhotoForKey || !courseMeta) return;
    const targetStudent = students.find(
      (s) => `${s.stt}__${s.maDangKy}` === uploadingPhotoForKey
    );
    if (!targetStudent) return;

    try {
      const fd = new FormData();
      fd.set("action", "upload_photo");
      fd.set("folderCode", courseMeta.nasFolderCode);
      fd.set("studentKey", targetStudent.maDangKy || String(targetStudent.stt));
      fd.set("photoFile", file);

      const res = await fetch("/api/training-cards/course", {
        method: "POST",
        body: fd,
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setErrorMsg(data.message || "Không thể cập nhật ảnh thẻ.");
        return;
      }

      setStudents((prev) =>
        prev.map((item) =>
          `${item.stt}__${item.maDangKy}` === uploadingPhotoForKey
            ? { ...item, hasPhoto: true, photoUrl: data.photoUrl }
            : item
        )
      );
      triggerToast(`Đã cập nhật ảnh .JPG cho học viên ${targetStudent.hoTen}!`);
    } catch (err: any) {
      setErrorMsg(err?.message || "Lỗi tải ảnh thẻ.");
    } finally {
      setUploadingPhotoForKey(null);
      if (singlePhotoInputRef.current) singlePhotoInputRef.current.value = "";
    }
  };

  const visibleStudents = useMemo(() => {
    const q = stripAccents(studentQuery.trim());
    return students.filter((s) => {
      if (onlyWithPhoto && !s.hasPhoto) return false;
      if (q) {
        const hay = stripAccents(`${s.hoTen} ${s.maDangKy} ${s.cccd} ${s.stt}`);
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [students, studentQuery, onlyWithPhoto]);

  const cardsToPrint = useMemo(() => {
    return visibleStudents.filter((s) => selectedKeys.has(`${s.stt}__${s.maDangKy}`));
  }, [visibleStudents, selectedKeys]);

  const paginatedSheets = useMemo(() => {
    const pages: StudentCardItem[][] = [];
    for (let i = 0; i < cardsToPrint.length; i += 9) {
      pages.push(cardsToPrint.slice(i, i + 9));
    }
    return pages;
  }, [cardsToPrint]);

  const toggleStudentSelection = (rowKey: string) => {
    setSelectedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(rowKey)) next.delete(rowKey);
      else next.add(rowKey);
      return next;
    });
  };

  const toggleAllVisible = () => {
    const allVisibleSelected =
      visibleStudents.length > 0 &&
      visibleStudents.every((s) => selectedKeys.has(`${s.stt}__${s.maDangKy}`));
    setSelectedKeys((prev) => {
      const next = new Set(prev);
      if (allVisibleSelected) {
        visibleStudents.forEach((s) => next.delete(`${s.stt}__${s.maDangKy}`));
      } else {
        visibleStudents.forEach((s) => next.add(`${s.stt}__${s.maDangKy}`));
      }
      return next;
    });
  };

  const updateStudentField = (
    rowKey: string,
    field: "hoTen" | "hang",
    value: string
  ) => {
    setStudents((prev) =>
      prev.map((s) =>
        `${s.stt}__${s.maDangKy}` === rowKey
          ? {
              ...s,
              [field]: value,
              ...(field === "hoTen"
                ? { isUnresolvedName: isRegistrationCodeLikeClient(value) }
                : {}),
            }
          : s
      )
    );
  };

  const commitStudentNameToServer = useCallback(
    async (student: StudentCardItem, nextName: string) => {
      const cleaned = String(nextName || "").replace(/\s+/g, " ").trim().toUpperCase();
      if (
        !courseMeta?.nasFolderCode ||
        !student.maDangKy ||
        !cleaned ||
        isRegistrationCodeLikeClient(cleaned)
      ) {
        return;
      }
      try {
        const fd = new FormData();
        fd.set("action", "save_student_info");
        fd.set("folderCode", courseMeta.nasFolderCode);
        fd.set("maDangKy", student.maDangKy);
        fd.set("stt", String(student.stt));
        fd.set("hoTen", cleaned);
        fd.set(
          "hang",
          overrideHang.trim() ||
            student.hang ||
            courseMeta?.hang ||
            (vehicleTab === "MOTO" ? "A1" : "B")
        );
        await fetch("/api/training-cards/course", {
          method: "POST",
          body: fd,
        });
      } catch {
        // Không chặn thao tác in nếu mạng chập chờn
      }
    },
    [courseMeta?.nasFolderCode, courseMeta?.hang, overrideHang, vehicleTab]
  );

  const effectiveCardSize = useMemo(() => {
    if (sizePreset === "custom") {
      return {
        widthMm: Math.min(95.5, Math.max(70, Number(customWidthMm) || 93.5)),
        heightMm: Math.min(64.0, Math.max(45, Number(customHeightMm) || 59.5)),
      };
    }
    const p = SIZE_PRESETS[sizePreset];
    return { widthMm: p.widthMm, heightMm: p.heightMm };
  }, [sizePreset, customWidthMm, customHeightMm]);

  /**
   * Xuất cửa sổ In chuyên dụng chuẩn kích thước vật lý A4 (3x3 = 9 thẻ/trang),
   * vừa khít lòng vỏ thẻ đeo (93.5x59.5mm mặc định, ảnh đúng 3x4cm) và có rãnh trắng cắt giấy giữa các thẻ.
   */
  const handlePrintA4Sheets = async () => {
    if (cardsToPrint.length === 0) {
      setErrorMsg("Vui lòng chọn ít nhất 1 học viên để in thẻ.");
      return;
    }

    const unresolvedCards = cardsToPrint.filter(
      (s) => s.isUnresolvedName || isRegistrationCodeLikeClient(s.hoTen)
    );
    if (unresolvedCards.length > 0) {
      setErrorMsg(
        `Phát hiện ${unresolvedCards.length} thẻ đang hiển thị Mã đăng ký FPT (${unresolvedCards[0].hoTen}) thay vì Họ tên học viên! Vui lòng bấm nút "Nạp File Học Viên (.XLS/.XLSX)" hoặc "Nạp XML BC1" (chỉ cần nạp 1 lần duy nhất, hệ thống tự động lưu tên cho tất cả các máy khác) hoặc bấm sửa trực tiếp họ tên trên thẻ trước khi in.`
      );
      return;
    }

    setPreparingPrint(true);
    setErrorMsg(null);

    try {
      const cardW = effectiveCardSize.widthMm;
      const cardH = effectiveCardSize.heightMm;
      const scaleFactor = cardW / 85.0;
      const isPortraitRotated = orientationMode === "a4_portrait_rotated";

      const pageCssSize = isPortraitRotated ? "A4 portrait" : "A4 landscape";
      const sheetW = isPortraitRotated ? 210 : 297;
      const sheetH = isPortraitRotated ? 297 : 210;
      const cellW = isPortraitRotated ? cardH : cardW;
      const cellH = isPortraitRotated ? cardW : cardH;

      // Chừa tối thiểu 4.5mm lề phần cứng máy in Ricoh mỗi bên để không bao giờ mất viền ngoài
      const maxSafeGapW = Math.floor(((sheetW - 9 - cellW * 3) / 2) * 10) / 10;
      const maxSafeGapH = Math.floor(((sheetH - 9 - cellH * 3) / 2) * 10) / 10;
      const safeGap = Math.max(0, Math.min(cutGapMm, maxSafeGapW, maxSafeGapH));

      const isBlueTheme = headerTheme === "blue_banner";
      const origin = window.location.origin;

      // Header gọn 23.2% (~13.8mm trên thẻ 59.5mm), phần thân 76.8% (~45.7mm) chứa vừa chuẩn ảnh 3x4 cm (30x40mm)
      const headerHeightMm = +(cardH * 0.232).toFixed(2);
      const bodyHeightMm = +(cardH - headerHeightMm).toFixed(2);
      const photoH = +(bodyHeightMm * 0.88).toFixed(2);
      const photoW = +(photoH * 0.75).toFixed(2);

      const hdrFontPt = +(9.7 * scaleFactor).toFixed(1);
      const roleFontPt = +(13.2 * scaleFactor).toFixed(1);
      const classFontPt = +(13.6 * scaleFactor).toFixed(1);

      const pagesHtml = paginatedSheets
        .map((sheetCards) => {
          const cellsHtml = Array.from({ length: 9 })
            .map((_, idx) => {
              const st = sheetCards[idx];
              if (!st) {
                return `<div class="grid-cell empty-cell"></div>`;
              }
                            const displayHang = (
                overrideHang.trim() ||
                st.hang ||
                courseMeta?.hang ||
                (vehicleTab === "MOTO" ? "A1" : "B")
              ).trim();
              const namePt = +(getStudentNameFontPt(st.hoTen) * scaleFactor).toFixed(1);
              const balancedNameHtml = splitBalancedNameLines(st.hoTen)
                .map((line) => escapeHtml(line))
                .join("<br/>");
              const imgHtml = st.photoUrl
                ? `<img src="${origin}${st.photoUrl}" alt="${escapeHtml(st.hoTen)}" />`
                : `<div class="no-photo">Ảnh 3×4<br/>giáp lai</div>`;

              const cardInner = `
                <div class="card-surface notranslate" translate="no">
                  <div class="card-header">
                    <div class="hdr-line1">${escapeHtml(headerLine1)}</div>
                    <div class="hdr-line2">${escapeHtml(headerLine2)}</div>
                  </div>
                  <div class="card-body">
                    <div class="photo-box">${imgHtml}</div>
                    <div class="info-box">
                      <div class="role-title">HỌC VIÊN TẬP LÁI XE</div>
                      <div class="student-name" style="font-size:${namePt}pt">${balancedNameHtml}</div>
                      <div class="class-line">Tập lái xe hạng: <span class="hang-code">${escapeHtml(
                        displayHang
                      )}</span></div>
                      ${showStampLine ? `<div class="stamp-rule"></div>` : ""}
                    </div>
                  </div>
                </div>
              `;

              return `
                <div class="grid-cell">
                  ${
                    isPortraitRotated
                      ? `<div class="rotated-wrapper">${cardInner}</div>`
                      : cardInner
                  }
                </div>
              `;
            })
            .join("");

          return `<section class="a4-sheet"><div class="cards-grid">${cellsHtml}</div></section>`;
        })
        .join("");

      const fullHtml = `<!DOCTYPE html>
<html lang="vi" translate="no" class="notranslate">
<head>
  <meta charset="utf-8" />
  <meta name="google" content="notranslate" />
  <title>Phù hiệu Học viên tập lái xe - ${escapeHtml(courseMeta?.tenKhoa || selectedMaKhoa)}</title>
  <style>
    @page {
      size: ${pageCssSize};
      margin: 0mm;
    }
    * {
      box-sizing: border-box;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
    html, body {
      margin: 0;
      padding: 0;
      background: #ffffff;
      font-family: "Times New Roman", Times, serif;
    }
    .a4-sheet {
      width: ${sheetW}mm;
      height: ${sheetH}mm;
      display: flex;
      align-items: center;
      justify-content: center;
      page-break-after: always;
      break-after: page;
      overflow: hidden;
    }
    .a4-sheet:last-child {
      page-break-after: auto;
      break-after: auto;
    }
    .cards-grid {
      display: grid;
      grid-template-columns: repeat(3, ${cellW}mm);
      grid-template-rows: repeat(3, ${cellH}mm);
      column-gap: ${safeGap}mm;
      row-gap: ${safeGap}mm;
    }
    .grid-cell {
      width: ${cellW}mm;
      height: ${cellH}mm;
      position: relative;
      background: #ffffff;
    }
    .empty-cell {
      background: transparent;
    }
    .rotated-wrapper {
      position: absolute;
      top: 50%;
      left: 50%;
      width: ${cardW}mm;
      height: ${cardH}mm;
      transform: translate(-50%, -50%) rotate(-90deg);
    }
    .card-surface {
      width: ${cardW}mm;
      height: ${cardH}mm;
      display: flex;
      flex-direction: column;
      background: #ffffff;
      border: 0.35mm solid ${isBlueTheme ? "#1d4ed8" : "#1e293b"};
      overflow: hidden;
    }
    .card-header {
      height: ${headerHeightMm}mm;
      background: ${isBlueTheme ? "#1C84E3" : "#ffffff"};
      color: ${isBlueTheme ? "#ffffff" : "#000000"};
      border-bottom: ${isBlueTheme ? "none" : "0.3mm solid #0f172a"};
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      text-align: center;
      padding: 0 1.4mm;
      line-height: 1.2;
    }
    .hdr-line1 {
      font-size: ${hdrFontPt}pt;
      font-weight: ${isBlueTheme ? "700" : "400"};
      text-transform: uppercase;
      white-space: nowrap;
    }
    .hdr-line2 {
      font-size: ${hdrFontPt}pt;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: -0.15px;
      white-space: nowrap;
      margin-top: 0.3mm;
    }
    .card-body {
      flex: 1;
      display: flex;
      align-items: center;
      padding: 1.6mm 2.4mm 1.6mm 2.5mm;
      gap: 2.5mm;
      background: #ffffff;
    }
    .photo-box {
      width: ${photoW}mm;
      height: ${photoH}mm;
      border: 0.25mm solid #94a3b8;
      background: #f8fafc;
      flex-shrink: 0;
      overflow: hidden;
      display: flex;
      align-items: center;
      justify-content: center;
    }
    .photo-box img {
      width: 100%;
      height: 100%;
      object-fit: cover;
      object-position: center top;
      display: block;
    }
    .no-photo {
      font-size: 8pt;
      color: #64748b;
      text-align: center;
      line-height: 1.25;
      padding: 1mm;
    }
    .info-box {
      flex: 1;
      min-width: 0;
      height: ${photoH}mm;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: space-between;
      text-align: center;
      padding: 1.0mm 0 0.8mm 0;
      gap: 0.4mm;
    }
    .role-title {
      font-size: ${roleFontPt}pt;
      font-weight: 700;
      color: ${isBlueTheme ? "#1C84E3" : "#000000"};
      line-height: 1.12;
      white-space: nowrap;
    }
    .student-name {
      font-weight: 700;
      color: #000000;
      text-transform: uppercase;
      line-height: 1.14;
      white-space: normal;
      word-break: normal;
      overflow-wrap: break-word;
      text-wrap: balance;
      width: 100%;
      max-width: 100%;
      overflow: visible;
      padding: 0 0.3mm;
    }
    .class-line {
      font-size: ${classFontPt}pt;
      font-weight: 700;
      color: #000000;
      line-height: 1.15;
      white-space: nowrap;
    }
    .hang-code {
      text-transform: uppercase;
    }
    .stamp-rule {
      width: 74%;
      height: 0.45mm;
      background: #1e3a8a;
      margin-top: 0.8mm;
    }
  </style>
</head>
<body>
  ${pagesHtml}
  <script>
    (async function() {
      const imgs = Array.from(document.images);
      await Promise.all(imgs.map(img => {
        if (img.complete) return Promise.resolve();
        return new Promise(res => {
          img.onload = res;
          img.onerror = res;
        });
      }));
      setTimeout(() => {
        window.focus();
        window.print();
      }, 180);
    })();
  </script>
</body>
</html>`;

      const printWin = window.open("", "_blank", "width=1140,height=840");
      if (!printWin) {
        setErrorMsg(
          "Trình duyệt đang chặn cửa sổ bật lên (Pop-up). Vui lòng cho phép mở cửa sổ in cho trang này."
        );
        return;
      }
      printWin.document.open();
      printWin.document.write(fullHtml);
      printWin.document.close();
    } finally {
      setPreparingPrint(false);
    }
  };

  const previewGapPx = Math.round(cutGapMm * 3.2);
  const isBlueTheme = headerTheme === "blue_banner";

  return (
    <div translate="no" className="space-y-4 w-full min-w-0 notranslate">
      <input
        ref={xmlInputRef}
        type="file"
        accept=".xml"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) handleUploadXml(f);
        }}
      />
      <input
        ref={studentFileInputRef}
        type="file"
        accept=".xls,.xlsx,.csv"
        className="hidden"
        onChange={(e) => {
          const files = e.target.files;
          if (files && files.length > 0) handleUploadStudentFiles(files, false);
        }}
      />
      <input
        ref={outerStudentFileInputRef}
        type="file"
        accept=".xls,.xlsx,.csv"
        multiple
        className="hidden"
        onChange={(e) => {
          const files = e.target.files;
          if (files && files.length > 0) handleUploadStudentFiles(files, true);
        }}
      />
      <input
        ref={singlePhotoInputRef}
        type="file"
        accept=".jpg,.jpeg,.png,.webp,.jp2"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) handleUploadSinglePhoto(f);
        }}
      />

      {toastMsg && (
        <div className="fixed bottom-5 right-5 z-50 bg-slate-900 text-white px-4 py-2.5 rounded-xl shadow-lg border border-slate-700 flex items-center gap-2 text-xs sm:text-sm font-medium">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{toastMsg}</span>
        </div>
      )}

      {/* 1. HEADER CHÍNH */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-xs p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-indigo-600 text-white flex items-center justify-center shadow-xs shrink-0">
            <IdCard className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-base sm:text-lg font-extrabold text-slate-900 tracking-tight">
                Tạo Thẻ Đào Tạo Học Viên Ô Tô &amp; Mô Tô (9 Thẻ / Trang A4)
              </h1>
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-sky-50 text-sky-700 border border-sky-200">
                Hỗ trợ Khóa Ô tô (B, B01, C1, C) &amp; Mô tô (A1, A)
              </span>
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200">
                <ShieldCheck className="w-3.5 h-3.5" />
                Khổ thẻ: {effectiveCardSize.widthMm} × {effectiveCardSize.heightMm} mm (Vừa vỏ thẻ ĐP)
              </span>
              <span
                className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${
                  nasOnline
                    ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                    : "bg-amber-50 text-amber-700 border-amber-200"
                }`}
              >
                <HardDrive className="w-3 h-3" />
                {nasOnline ? "NAS trực tuyến" : "Chưa kết nối NAS"}
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Vừa khít lòng vỏ thẻ nhựa dây xanh (<strong>{effectiveCardSize.widthMm} × {effectiveCardSize.heightMm} mm</strong>), ảnh chuẩn <strong>3 × 4 cm</strong>, có rãnh cắt giấy giữa 9 thẻ trên tờ A4
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={loadingCourse}
            onClick={() => outerStudentFileInputRef.current?.click()}
            className="h-9 px-3.5 rounded-lg bg-white hover:bg-teal-50 border border-teal-200 text-teal-800 disabled:opacity-50 text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 shadow-2xs transition-colors cursor-pointer"
            title="Nạp trực tiếp 1 hoặc nhiều file Excel (.xls / .xlsx) danh sách học viên FPT — Hệ thống tự động dò thư mục ảnh ANH_CM trên NAS mà không cần chọn khóa trước"
          >
            {loadingCourse ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <FileSpreadsheet className="w-4 h-4 text-teal-600" />
            )}
            <span>Nạp File Excel HV</span>
          </button>

          <ActionMenu
            label="Công cụ NAS & XML"
            size="md"
            icon={<Wrench className="w-3.5 h-3.5 text-slate-600" />}
            items={[
              {
                key: "upload-xml",
                label: "Nạp XML BC1",
                icon: <FileCode2 className="w-3.5 h-3.5 text-indigo-600" />,
                tone: "primary",
                onClick: () => xmlInputRef.current?.click(),
              },
              {
                key: "open-nas",
                label: "Mở ANH_CM trên NAS",
                icon: <ExternalLink className="w-3.5 h-3.5 text-slate-600" />,
                href: courseMeta?.nasFolderFound
                  ? `/nas?path=${encodeURIComponent(courseMeta.nasFolderPath)}`
                  : `/nas?path=${encodeURIComponent("GPLX_DATA/GPLX_ANH/CSDT/ANH_CM")}`,
              },
              {
                key: "reconvert-jpg",
                label: "Quét & Đổi lại .JPG từ NAS",
                icon: <RefreshCw className="w-3.5 h-3.5 text-slate-600" />,
                hidden: !courseMeta,
                disabled: loadingCourse,
                dividerBefore: true,
                onClick: () => courseMeta && loadCourseCards(courseMeta.maKhoa, true),
              },
              {
                key: "download-zip",
                label: "Tải bộ ảnh .JPG (.ZIP)",
                icon: <Download className="w-3.5 h-3.5 text-emerald-600" />,
                tone: "success",
                hidden: !courseMeta || courseMeta.matchedPhotoCount <= 0,
                href: courseMeta
                  ? `/api/training-cards/photo?folder=${encodeURIComponent(
                      courseMeta.nasFolderCode
                    )}&zip=1`
                  : undefined,
                download: true,
              },
            ]}
          />

          <button
            type="button"
            disabled={cardsToPrint.length === 0 || preparingPrint}
            onClick={handlePrintA4Sheets}
            className="h-9 px-4 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-300 text-white text-xs sm:text-sm font-bold inline-flex items-center gap-2 shadow-xs transition-colors cursor-pointer"
          >
            {preparingPrint ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Printer className="w-4 h-4" />
            )}
            <span>
              In / Xuất PDF A4 ({cardsToPrint.length} thẻ • {paginatedSheets.length} trang)
            </span>
          </button>
        </div>
      </div>

      {errorMsg && (
        <div className="bg-rose-50 border border-rose-200 text-rose-800 rounded-xl px-4 py-3 flex items-center justify-between gap-3 text-xs sm:text-sm">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
            <span>{errorMsg}</span>
          </div>
          <button
            type="button"
            onClick={() => setErrorMsg(null)}
            className="text-xs font-bold text-rose-700 hover:underline cursor-pointer"
          >
            Đóng
          </button>
        </div>
      )}

      {/* 2. BỘ CHỌN KHÓA HỌC & TÙY CHỈNH THÔNG SỐ IN */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
        {/* Cột trái: Chọn khóa */}
        <div className="xl:col-span-5 bg-white rounded-xl border border-slate-200 shadow-xs p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-extrabold uppercase tracking-wider text-slate-700 flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-indigo-600" />
              1. Chọn Khóa Cần Tạo Thẻ
            </span>

            <div className="inline-flex rounded-lg border border-slate-200 p-0.5 bg-slate-50 text-[11px] font-bold">
              <button
                type="button"
                onClick={() => setSourceMode("db")}
                className={`px-2.5 py-1 rounded-md transition-colors cursor-pointer ${
                  sourceMode === "db"
                    ? "bg-white text-indigo-700 shadow-2xs"
                    : "text-slate-500 hover:text-slate-800"
                }`}
              >
                {vehicleTab === "MOTO" ? `Khóa Mô tô (${motoCount})` : `Khóa Ô tô (${otoCount})`}
              </button>
              <button
                type="button"
                onClick={() => setSourceMode("nas_raw")}
                className={`px-2.5 py-1 rounded-md transition-colors cursor-pointer ${
                  sourceMode === "nas_raw"
                    ? "bg-white text-indigo-700 shadow-2xs"
                    : "text-slate-500 hover:text-slate-800"
                }`}
              >
                {vehicleTab === "MOTO"
                  ? `Thư mục Mô tô NAS (${nasMotoCount})`
                  : `Thư mục Ô tô NAS (${nasOtoCount})`}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-1.5 p-1 rounded-lg bg-slate-100 border border-slate-200/80">
            <button
              type="button"
              onClick={() => {
                setVehicleTab("OTO");
                setHangFilter("ALL");
              }}
              className={`h-8 rounded-md text-xs font-bold transition-all cursor-pointer ${
                vehicleTab === "OTO"
                  ? "bg-indigo-600 text-white shadow-2xs"
                  : "text-slate-600 hover:text-slate-900 hover:bg-white/60"
              }`}
            >
              Hệ Ô tô ({otoCount})
            </button>
            <button
              type="button"
              onClick={() => {
                setVehicleTab("MOTO");
                setHangFilter("ALL");
              }}
              className={`h-8 rounded-md text-xs font-bold transition-all cursor-pointer ${
                vehicleTab === "MOTO"
                  ? "bg-emerald-600 text-white shadow-2xs"
                  : "text-slate-600 hover:text-slate-900 hover:bg-white/60"
              }`}
            >
              Hệ Mô tô ({motoCount})
            </button>
          </div>

          {sourceMode === "db" && (
            <div className="grid grid-cols-2 gap-2">
              <select
                value={centerFilter}
                onChange={(e) => setCenterFilter(e.target.value)}
                className="h-8 px-2.5 rounded-lg border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-700 focus:outline-none focus:border-indigo-500"
              >
                <option value="ALL">Tất cả Trung tâm</option>
                <option value="Đại Phát">Đại Phát</option>
                <option value="Tiến Thành">Tiến Thành</option>
              </select>

              <select
                value={hangFilter}
                onChange={(e) => setHangFilter(e.target.value)}
                className="h-8 px-2.5 rounded-lg border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-700 focus:outline-none focus:border-indigo-500"
              >
                {vehicleTab === "MOTO" ? (
                  <>
                    <option value="ALL">Tất cả Hạng Mô tô</option>
                    <option value="A1">Hạng A1 (Đến 125cc)</option>
                    <option value="A">Hạng A (Trên 125cc / A2)</option>
                  </>
                ) : (
                  <>
                    <option value="ALL">Tất cả Hạng Ô tô</option>
                    <option value="B01">Hạng B01 (Số tự động)</option>
                    <option value="B">Hạng B (Số sàn)</option>
                    <option value="C1">Hạng C1</option>
                    <option value="C">Hạng C</option>
                    <option value="D2">Hạng D2 / D</option>
                  </>
                )}
              </select>
            </div>
          )}

          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={courseSearch}
              onChange={(e) => setCourseSearch(e.target.value)}
              placeholder={
                vehicleTab === "MOTO"
                  ? "Gõ tên khóa hoặc mã khóa (VD: A1_K10, 79162K260013)..."
                  : "Gõ tên khóa hoặc mã khóa (VD: C1_K13, 79106K260031)..."
              }
              className="w-full h-9 pl-8 pr-3 rounded-lg border border-slate-200 bg-white text-xs focus:outline-none focus:border-indigo-500"
            />
          </div>

          {loadingInit ? (
            <div className="py-8 flex items-center justify-center gap-2 text-xs text-slate-400">
              <Loader2 className="w-4 h-4 animate-spin text-indigo-600" />
              <span>Đang đồng bộ danh sách khóa...</span>
            </div>
          ) : (
            <div className="max-h-56 overflow-y-auto border border-slate-200 rounded-lg divide-y divide-slate-100">
              {sourceMode === "db" ? (
                filteredCourseOptions.length === 0 ? (
                  <p className="p-4 text-xs text-center text-slate-400">
                    Không có khóa nào khớp điều kiện lọc.
                  </p>
                ) : (
                  filteredCourseOptions.map((c) => {
                    const active = selectedMaKhoa === c.maKhoa;
                    return (
                      <button
                        key={c.maKhoa}
                        type="button"
                        onClick={() => loadCourseCards(c.maKhoa, false)}
                        className={`w-full px-3 py-2 text-left flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                          active
                            ? "bg-indigo-50/90 text-indigo-900"
                            : "hover:bg-slate-50 text-slate-700"
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="text-xs font-bold truncate">{c.tenKhoa}</span>
                            <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-slate-100 text-slate-600 border border-slate-200">
                              {c.hang}
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-400 font-mono truncate">
                            {c.maKhoa} • {c.trungTam} {c.ngayKhaiGiang ? `• KG: ${c.ngayKhaiGiang}` : ""}
                          </p>
                        </div>

                        {c.hasNasFolder ? (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 shrink-0">
                            Có ảnh NAS
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-slate-100 text-slate-400 shrink-0">
                            Chưa có ANH_CM
                          </span>
                        )}
                      </button>
                    );
                  })
                )
              ) : filteredNasRawFolders.length === 0 ? (
                <p className="p-4 text-xs text-center text-slate-400">
                  Không tìm thấy thư mục khóa tương ứng trên NAS.
                </p>
              ) : (
                filteredNasRawFolders.slice(0, 120).map((folderName) => {
                  const active = selectedMaKhoa === folderName;
                  return (
                    <button
                      key={folderName}
                      type="button"
                      onClick={() => loadCourseCards(folderName, false)}
                      className={`w-full px-3 py-2 text-left flex items-center justify-between gap-2 text-xs font-mono transition-colors cursor-pointer ${
                        active
                          ? "bg-indigo-50 text-indigo-800 font-bold"
                          : "hover:bg-slate-50 text-slate-700"
                      }`}
                    >
                      <span>{folderName}</span>
                      <span className="text-[10px] font-sans font-semibold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full">
                        ANH_CM
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          )}
        </div>

        {/* Cột phải: Thông số mẫu thẻ & khổ giấy A4 */}
        <div className="xl:col-span-7 bg-white rounded-xl border border-slate-200 shadow-xs p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-extrabold uppercase tracking-wider text-slate-700 flex items-center gap-1.5">
              <SlidersHorizontal className="w-3.5 h-3.5 text-indigo-600" />
              2. Quy Cách Phù Hiệu (TT 14/2025/TT-BXD) & Rãnh Cắt A4
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-[11px] font-bold text-slate-500">
                  Cơ quan quản lý cấp trên (10pt IN HOA)
                </label>
                <div className="flex items-center gap-1 text-[10px]">
                  <button
                    type="button"
                    onClick={() => setHeaderLine1("SỞ XÂY DỰNG TP. HỒ CHÍ MINH")}
                    className={`px-1.5 py-0.5 rounded font-bold cursor-pointer ${
                      headerLine1.includes("XÂY DỰNG")
                        ? "bg-indigo-600 text-white"
                        : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                    }`}
                  >
                    Sở Xây dựng
                  </button>
                  <button
                    type="button"
                    onClick={() => setHeaderLine1("SỞ GIÁO DỤC & ĐÀO TẠO TP. HỒ CHÍ MINH")}
                    className={`px-1.5 py-0.5 rounded font-bold cursor-pointer ${
                      headerLine1.includes("GIÁO DỤC")
                        ? "bg-indigo-600 text-white"
                        : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                    }`}
                  >
                    Sở GD&ĐT
                  </button>
                </div>
              </div>
              <input
                type="text"
                value={headerLine1}
                onChange={(e) => setHeaderLine1(e.target.value)}
                className="w-full h-9 px-3 rounded-lg border border-slate-200 text-xs font-bold text-slate-800 focus:outline-none focus:border-indigo-500"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-500 mb-1">
                Tên cơ sở đào tạo (10pt IN HOA)
              </label>
              <input
                type="text"
                value={headerLine2}
                onChange={(e) => setHeaderLine2(e.target.value)}
                className="w-full h-9 px-3 rounded-lg border border-slate-200 text-xs font-bold text-slate-800 focus:outline-none focus:border-indigo-500"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-500 mb-1">
                Kích thước chuẩn mỗi thẻ (vừa lòng vỏ nhựa)
              </label>
              <select
                value={sizePreset}
                onChange={(e) => {
                  const val = e.target.value as CardSizePreset;
                  setSizePreset(val);
                  if (val !== "custom") {
                    setCustomWidthMm(SIZE_PRESETS[val].widthMm);
                    setCustomHeightMm(SIZE_PRESETS[val].heightMm);
                    setCutGapMm(SIZE_PRESETS[val].defaultGapMm);
                  }
                }}
                className="w-full h-9 px-2.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-800 focus:outline-none focus:border-indigo-500"
              >
                <option value="holder_fit_935_595">{SIZE_PRESETS.holder_fit_935_595.label}</option>
                <option value="holder_max_945_605">{SIZE_PRESETS.holder_max_945_605.label}</option>
                <option value="medium_90_55">{SIZE_PRESETS.medium_90_55.label}</option>
                <option value="bxd_85_50">{SIZE_PRESETS.bxd_85_50.label}</option>
                <option value="custom">Tùy chỉnh kích thước theo mm...</option>
              </select>
              {sizePreset === "custom" && (
                <div className="flex items-center gap-2 mt-1.5">
                  <div className="flex items-center gap-1 text-xs">
                    <span className="text-slate-500">Ngang:</span>
                    <input
                      type="number"
                      step="0.5"
                      min="70"
                      max="95.5"
                      value={customWidthMm}
                      onChange={(e) => setCustomWidthMm(parseFloat(e.target.value) || 93.5)}
                      className="w-16 h-7 px-2 rounded border border-slate-300 font-bold text-center"
                    />
                    <span className="text-slate-400">mm</span>
                  </div>
                  <span className="text-slate-300">×</span>
                  <div className="flex items-center gap-1 text-xs">
                    <span className="text-slate-500">Cao:</span>
                    <input
                      type="number"
                      step="0.5"
                      min="45"
                      max="64"
                      value={customHeightMm}
                      onChange={(e) => setCustomHeightMm(parseFloat(e.target.value) || 59.5)}
                      className="w-16 h-7 px-2 rounded border border-slate-300 font-bold text-center"
                    />
                    <span className="text-slate-400">mm</span>
                  </div>
                </div>
              )}
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-500 mb-1">
                Kiểu giấy A4 (9 thẻ = 3 × 3)
              </label>
              <select
                value={orientationMode}
                onChange={(e) => setOrientationMode(e.target.value as PaperOrientationMode)}
                className="w-full h-9 px-2.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-800 focus:outline-none focus:border-indigo-500"
              >
                <option value="a4_landscape">
                  A4 Khổ Ngang — 9 thẻ nằm ngang thuận chiều
                </option>
                <option value="a4_portrait_rotated">
                  A4 Khổ Dọc — 9 thẻ xoay dọc 90°
                </option>
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
            {/* Khoảng trống cắt giữa các thẻ */}
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold text-slate-700 inline-flex items-center gap-1">
                <Scissors className="w-3.5 h-3.5 text-indigo-600" />
                Rãnh cắt:
              </span>
              <div className="inline-flex rounded-lg border border-slate-200 p-0.5 bg-slate-50 text-xs font-bold">
                {[2, 3, 4, 5].map((mm) => (
                  <button
                    key={mm}
                    type="button"
                    onClick={() => setCutGapMm(mm)}
                    className={`px-2 py-0.5 rounded-md transition-colors cursor-pointer ${
                      cutGapMm === mm
                        ? "bg-indigo-600 text-white"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    {mm} mm
                  </button>
                ))}
              </div>
            </div>

            {/* Phong cách Header */}
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold text-slate-600">Kiểu nền:</span>
              <div className="inline-flex rounded-lg border border-slate-200 p-0.5 bg-slate-50 text-xs font-bold">
                <button
                  type="button"
                  onClick={() => setHeaderTheme("blue_banner")}
                  className={`px-2.5 py-0.5 rounded-md transition-colors cursor-pointer ${
                    headerTheme === "blue_banner"
                      ? "bg-blue-600 text-white"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  Nền xanh Trung tâm
                </button>
                <button
                  type="button"
                  onClick={() => setHeaderTheme("white_classic")}
                  className={`px-2.5 py-0.5 rounded-md transition-colors cursor-pointer ${
                    headerTheme === "white_classic"
                      ? "bg-slate-900 text-white"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  Nền trắng Phụ lục XX
                </button>
              </div>
            </div>

            {/* Hạng GPLX & Vạch ký */}
            <div className="flex items-center gap-3">
              <div className="flex items-center gap-1.5">
                <label className="text-xs font-semibold text-slate-600">Hạng:</label>
                <input
                  type="text"
                  value={overrideHang}
                  onChange={(e) => setOverrideHang(e.target.value)}
                  placeholder={vehicleTab === "MOTO" ? "A1, A..." : "C1, B, B01..."}
                  className="w-20 h-7 px-2 rounded-md border border-slate-200 text-xs font-bold text-indigo-700 text-center focus:outline-none focus:border-indigo-500"
                />
              </div>

              <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={showStampLine}
                  onChange={(e) => setShowStampLine(e.target.checked)}
                  className="rounded border-slate-300 text-indigo-600"
                />
                <span>Kẻ chân thẻ</span>
              </label>
            </div>
          </div>
        </div>
      </div>

      {/* 3. TRẠNG THÁI KHỚP ẢNH NAS & XEM TRƯỚC TRANG A4 */}
      {loadingCourse ? (
        <div className="bg-white rounded-xl border border-slate-200 shadow-xs py-20 flex flex-col items-center justify-center gap-3">
          <Loader2 className="w-8 h-8 animate-spin text-indigo-600" />
          <div className="text-center space-y-1">
            <p className="text-sm font-bold text-slate-800">
              Đang tìm thư mục khóa trên NAS và chuyển đổi ảnh .JP2 sang .JPG...
            </p>
            <p className="text-xs text-slate-500">
              Đường dẫn kiểm tra: GPLX_DATA/GPLX_ANH/CSDT/ANH_CM/{selectedMaKhoa}
            </p>
          </div>
        </div>
      ) : !courseMeta ? (
        <div className="bg-white rounded-xl border border-dashed border-slate-300 py-14 px-6 text-center space-y-3">
          <IdCard className="w-11 h-11 text-slate-300 mx-auto" />
          <p className="text-sm font-bold text-slate-700">
            Chọn một khóa học ở khung bên trái hoặc nạp trực tiếp File Excel Học Viên để lấy ảnh từ NAS &amp; dàn thẻ A4
          </p>
          <p className="text-xs text-slate-500 max-w-lg mx-auto">
            Khi khóa đã có ảnh trên <strong>GPLX_DATA/GPLX_ANH/CSDT/ANH_CM</strong> nhưng chưa xuất BC1, bạn chỉ cần bấm nút dưới đây để nạp 1 hoặc nhiều file <strong>.XLS / .XLSX</strong> — hệ thống tự động dò đúng thư mục ảnh NAS theo Mã đăng ký và đổi <strong>.jp2 → .jpg</strong>.
          </p>
          <div className="pt-1 flex justify-center">
            <button
              type="button"
              onClick={() => outerStudentFileInputRef.current?.click()}
              className="h-9 px-4 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs sm:text-sm font-bold inline-flex items-center gap-2 shadow-xs transition-colors cursor-pointer"
            >
              <FileSpreadsheet className="w-4 h-4" />
              <span>Nạp File Excel Học Viên (.XLS / .XLSX)</span>
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="bg-white rounded-xl border border-slate-200 shadow-xs p-3.5 sm:p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5 text-xs">
              <span className="px-2.5 py-1 rounded-lg bg-indigo-50 text-indigo-800 font-bold border border-indigo-200">
                Khóa: {courseMeta.tenKhoa} ({courseMeta.nasFolderCode})
              </span>
              <span className="px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-800 font-bold border border-emerald-200">
                Ảnh .JPG sẵn sàng: {courseMeta.matchedPhotoCount}/{courseMeta.totalStudents} HV
              </span>
              {courseMeta.xmlSourceFile && (
                <span className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-600 font-medium">
                  Nguồn ghép tên: {courseMeta.xmlSourceFile.split("/").pop()}
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative w-56">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={studentQuery}
                  onChange={(e) => setStudentQuery(e.target.value)}
                  placeholder="Tìm tên HV, CCCD, Mã ĐK..."
                  className="w-full h-8 pl-8 pr-3 rounded-lg border border-slate-200 text-xs focus:outline-none focus:border-indigo-500"
                />
              </div>

              <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={onlyWithPhoto}
                  onChange={(e) => setOnlyWithPhoto(e.target.checked)}
                  className="rounded border-slate-300 text-indigo-600"
                />
                <span>Chỉ hiện HV có ảnh</span>
              </label>

              <button
                type="button"
                onClick={toggleAllVisible}
                className="h-8 px-3 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-bold text-slate-700 inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Users className="w-3.5 h-3.5 text-indigo-600" />
                <span>Chọn / Bỏ chọn tất cả ({cardsToPrint.length})</span>
              </button>
            </div>
          </div>

          {courseMeta.warning && (
            <div className="bg-amber-50 border border-amber-200 text-amber-900 rounded-xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2 flex-1 min-w-[240px]">
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                <span>{courseMeta.warning}</span>
              </div>
              <button
                type="button"
                onClick={() => studentFileInputRef.current?.click()}
                className="h-7 px-2.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                <span>Nạp Excel học viên</span>
              </button>
            </div>
          )}

          {/* BẢN XEM TRƯỚC TRỰC QUAN TỪNG TỜ A4 (9 THẺ = 3×3 CÓ KHOẢNG TRỐNG CẮT) */}
          {paginatedSheets.length > 0 && (
            <div className="space-y-5">
              {paginatedSheets.map((sheetCards, pageIdx) => (
                <div
                  key={pageIdx}
                  className="bg-slate-200/70 rounded-2xl border border-slate-300/80 p-3 sm:p-6 overflow-x-auto"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-3 px-1">
                    <span className="text-xs font-extrabold uppercase tracking-wider text-slate-700">
                      Trang A4 thứ {pageIdx + 1} / {paginatedSheets.length} ({sheetCards.length} thẻ • Rãnh cắt {cutGapMm}mm)
                    </span>
                    <span className="text-[11px] font-medium text-slate-500">
                      Kích thước in thực tế: <strong>{effectiveCardSize.widthMm} × {effectiveCardSize.heightMm} mm</strong> • Bấm vào ảnh trên thẻ để thay ảnh riêng nếu cần
                    </span>
                  </div>

                  {/* Tờ giấy A4 mô phỏng có khoảng trắng rãnh cắt giữa 9 thẻ */}
                  <div className="mx-auto bg-white shadow-lg p-6 w-fit rounded-sm border border-slate-300">
                    <div
                      style={{ gap: `${previewGapPx}px` }}
                      className="grid grid-cols-3"
                    >
                      {Array.from({ length: 9 }).map((_, cellIdx) => {
                        const st = sheetCards[cellIdx];
                        if (!st) {
                          return (
                            <div
                              key={`empty-${cellIdx}`}
                              className="w-[306px] h-[180px] border border-dashed border-slate-200 rounded-2xs bg-slate-50/30"
                            />
                          );
                        }

                        const rowKey = `${st.stt}__${st.maDangKy}`;
                                      const displayHang = (
                overrideHang.trim() ||
                st.hang ||
                courseMeta?.hang ||
                (vehicleTab === "MOTO" ? "A1" : "B")
              ).trim();
                        const namePt = getStudentNameFontPt(st.hoTen);

                        return (
                          <div
                            key={rowKey}
                            style={{ fontFamily: '"Times New Roman", Times, serif' }}
                            className={`w-[306px] h-[180px] bg-white flex flex-col overflow-hidden relative group ${
                              isBlueTheme
                                ? "border-[1.5px] border-blue-700"
                                : "border-[1.5px] border-slate-800"
                            }`}
                          >
                            {/* Nút bỏ chọn nhanh góc phải trên khi rê chuột */}
                            <button
                              type="button"
                              onClick={() => toggleStudentSelection(rowKey)}
                              className="opacity-0 group-hover:opacity-100 transition-opacity absolute top-1 right-1 z-10 bg-slate-900/80 hover:bg-rose-600 text-white rounded px-1.5 py-0.5 text-[10px] font-sans font-bold cursor-pointer"
                              title="Bỏ thẻ này khỏi danh sách in"
                            >
                              Ẩn
                            </button>

                            {/* Phần đầu phù hiệu (23.8% = ~43px) — chữ IN HOA 10pt gọn gàng */}
                            <div
                              style={{
                                backgroundColor: isBlueTheme ? "#1C84E3" : "#ffffff",
                                color: isBlueTheme ? "#ffffff" : "#000000",
                              }}
                              className={`h-[43px] flex flex-col items-center justify-center text-center px-1.5 leading-[1.18] shrink-0 ${
                                isBlueTheme ? "" : "border-b border-slate-900"
                              }`}
                            >
                              <div
                                className={`text-[11px] uppercase whitespace-nowrap ${
                                  isBlueTheme ? "font-bold" : "font-normal"
                                }`}
                              >
                                {headerLine1}
                              </div>
                              <div className="text-[11px] font-bold uppercase tracking-tight whitespace-nowrap mt-0.5">
                                {headerLine2}
                              </div>
                            </div>

                            {/* Phần thân phù hiệu (137px) — ảnh 3x4 (92x123px) chiếm kín chiều cao, triệt tiêu khoảng trống thừa */}
                            <div className="flex-1 flex items-center px-2 py-1.5 gap-2 bg-white min-h-0">
                              <button
                                type="button"
                                onClick={() => {
                                  setUploadingPhotoForKey(rowKey);
                                  singlePhotoInputRef.current?.click();
                                }}
                                className="w-[92px] h-[122px] border border-slate-400 bg-slate-50 shrink-0 overflow-hidden relative flex items-center justify-center cursor-pointer group/photo"
                                title="Ảnh màu 3x4 cm (đóng dấu giáp lai) — Bấm để thay ảnh"
                              >
                                {st.photoUrl ? (
                                  // eslint-disable-next-line @next/next/no-img-element
                                  <img
                                    src={st.photoUrl}
                                    alt={st.hoTen}
                                    className="w-full h-full object-cover object-top"
                                  />
                                ) : (
                                  <div className="flex flex-col items-center gap-1 text-slate-400 font-sans p-1 text-center">
                                    <ImagePlus className="w-4 h-4" />
                                    <span className="text-[9.5px] leading-tight">Ảnh 3×4</span>
                                  </div>
                                )}
                                <div className="opacity-0 group-hover/photo:opacity-100 transition-opacity absolute inset-0 bg-slate-900/45 text-white font-sans text-[10px] font-bold flex items-center justify-center">
                                  Đổi ảnh
                                </div>
                              </button>

                              {/* Khối chữ bên phải chuẩn cỡ 13pt / 14pt bold của Phụ lục XX TT 14/2025/TT-BXD */}
                              <div className="flex-1 min-w-0 h-[122px] flex flex-col items-center justify-between text-center py-0.5">
                                <div
                                  style={{ color: isBlueTheme ? "#1C84E3" : "#000000" }}
                                  className="text-[15.5px] font-bold uppercase leading-tight whitespace-nowrap"
                                >
                                  HỌC VIÊN TẬP LÁI XE
                                </div>

                                <EditableBalancedName
                                  value={st.hoTen}
                                  fontSizePx={Math.round(namePt * 1.18)}
                                  isUnresolved={Boolean(
                                    st.isUnresolvedName || isRegistrationCodeLikeClient(st.hoTen)
                                  )}
                                  onChange={(nextVal) =>
                                    updateStudentField(rowKey, "hoTen", nextVal)
                                  }
                                  onCommit={(finalVal) =>
                                    commitStudentNameToServer(st, finalVal)
                                  }
                                />

                                <div className="text-[16px] font-bold text-black leading-tight whitespace-nowrap">
                                  Tập lái xe hạng: <span className="uppercase">{displayHang}</span>
                                </div>

                                {showStampLine ? (
                                  <div className="w-3/4 h-[1.5px] bg-blue-900 mt-0.5" />
                                ) : (
                                  <div className="h-[1.5px]" />
                                )}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* BẢNG DANH SÁCH KIỂM TRA HỌC VIÊN ĐỂ CHỌN LẺ NHANH */}
          <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
            <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
              <span className="text-xs font-bold text-slate-700">
                Danh sách chi tiết học viên trong khóa ({visibleStudents.length})
              </span>
              <span className="text-[11px] text-slate-500">
                Tích chọn các học viên cần in thẻ (hữu ích khi chỉ cần in bù vài thẻ lẻ)
              </span>
            </div>
            <div className="max-h-72 overflow-y-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="bg-slate-50/90 sticky top-0 border-b border-slate-200 text-[11px] uppercase text-slate-500 font-bold">
                  <tr>
                    <th className="py-2 pl-4 pr-2 w-10">In</th>
                    <th className="py-2 px-2 w-12">STT</th>
                    <th className="py-2 px-3">Họ và tên</th>
                    <th className="py-2 px-3">Mã đăng ký (Tên tệp NAS)</th>
                    <th className="py-2 px-3">CCCD</th>
                    <th className="py-2 px-3">Hạng</th>
                    <th className="py-2 pl-3 pr-4 text-right">Trạng thái ảnh .JPG</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {visibleStudents.map((st) => {
                    const rowKey = `${st.stt}__${st.maDangKy}`;
                    const checked = selectedKeys.has(rowKey);
                    return (
                      <tr
                        key={rowKey}
                        onClick={() => toggleStudentSelection(rowKey)}
                        className={`cursor-pointer transition-colors ${
                          checked ? "bg-indigo-50/40 hover:bg-indigo-50/70" : "hover:bg-slate-50"
                        }`}
                      >
                        <td className="py-2 pl-4 pr-2">
                          {checked ? (
                            <CheckSquare className="w-4 h-4 text-indigo-600" />
                          ) : (
                            <Square className="w-4 h-4 text-slate-300" />
                          )}
                        </td>
                        <td className="py-2 px-2 font-mono text-slate-500">{st.stt}</td>
                        <td className="py-2 px-3 font-bold text-slate-800">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span>{st.hoTen}</span>
                            {(st.isUnresolvedName || isRegistrationCodeLikeClient(st.hoTen)) && (
                              <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-rose-50 text-rose-700 border border-rose-200">
                                Chưa ghép tên (Nạp File HV / XML)
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="py-2 px-3 font-mono text-slate-600">{st.maDangKy}</td>
                        <td className="py-2 px-3 font-mono text-slate-500">{st.cccd || "—"}</td>
                        <td className="py-2 px-3 font-bold text-indigo-700">
                          {overrideHang.trim() || st.hang}
                        </td>
                        <td
                          className="py-2 pl-3 pr-4 text-right"
                          onClick={(e) => e.stopPropagation()}
                        >
                          {st.hasPhoto ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                              <CheckCircle2 className="w-3 h-3" />
                              Đã đổi sang .JPG
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => {
                                setUploadingPhotoForKey(rowKey);
                                singlePhotoInputRef.current?.click();
                              }}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-bold bg-rose-50 text-rose-700 border border-rose-200 hover:bg-rose-100 cursor-pointer"
                            >
                              <Upload className="w-3 h-3" />
                              Tải ảnh bù
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
