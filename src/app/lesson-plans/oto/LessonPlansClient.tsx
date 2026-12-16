"use client";

import { useState, useEffect, useMemo, useRef } from "react";
import {
  FileText,
  Upload,
  Printer,
  Loader2,
  Eye,
  Save,
  Archive,
  CheckCircle2,
  Search,
  X,
} from "lucide-react";
import { ActionMenu } from "@/components/ui/action-menu";
import { updateStudentField } from "@/actions/students";
import { getTeachers } from "@/actions/teachers";
import {
  getLessonPlanCourseMeta,
  getCourseStudentsWithDat,
  saveOtoCourseStages,
  saveStudentDatSessions,
} from "@/actions/records";
import { DateInput } from "@/components/ui/date-input";
import { autoMaskDmyDash, toDmyDash } from "@/lib/date-utils";
import OtoLessonPlanPreviewModal, {
  type OtoPreviewTabMode,
} from "@/components/lesson-plans/OtoLessonPlanPreviewModal";

type Props = {
  courses: { MaKhoa: string; Hang: string }[];
  initialCourse?: string;
  isTienThanhOtoOnly?: boolean;
};

type DatSessionItem = {
  dateStr: string;
  duration: string;
  km: string;
  type?: string;
};

type DatRecordBuckets = {
  b7: DatSessionItem[];
  b8: DatSessionItem[];
  b9: DatSessionItem[];
  b10: DatSessionItem[];
  b11: DatSessionItem[];
  b12: DatSessionItem[];
};

const LESSON_LABELS: Array<{ key: keyof DatRecordBuckets; title: string }> = [
  { key: "b7", title: "Bài 7: Lái xe trên đường bằng" },
  { key: "b8", title: "Bài 8: Đường trung du, đèo núi" },
  { key: "b9", title: "Bài 9: Đường phức tạp / đô thị" },
  { key: "b10", title: "Bài 10: Lái xe ban đêm" },
  { key: "b11", title: "Bài 11: Lái xe có tải / tổng hợp" },
  { key: "b12", title: "Bài 12: Lái xe số tự động" },
];

function stripAccents(s: string) {
  return (s || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase();
}

export default function LessonPlansClient({
  courses,
  initialCourse = "",
  isTienThanhOtoOnly = false,
}: Props) {
  const bulkInputRef = useRef<HTMLInputElement>(null);
  const coursesRef = useRef(courses);
  coursesRef.current = courses;

  const [selectedCourse, setSelectedCourse] = useState(initialCourse);
  const [category, setCategory] = useState("ALL");
  const [courseSearch, setCourseSearch] = useState("");
  const [studentSearch, setStudentSearch] = useState("");

  const [students, setStudents] = useState<any[]>([]);
  const [loadingStudents, setLoadingStudents] = useState(false);

  // Mốc thời gian 3 chặng
  const [c1BD, setC1BD] = useState("");
  const [c1KT, setC1KT] = useState("");
  const [c1Ngay, setC1Ngay] = useState("0");

  const [c2BD, setC2BD] = useState("");
  const [c2KT, setC2KT] = useState("");
  const [c2Ngay, setC2Ngay] = useState("0");

  const [c3BD, setC3BD] = useState("");
  const [c3KT, setC3KT] = useState("");
  const [c3Ngay, setC3Ngay] = useState("0");
  const [savingStages, setSavingStages] = useState(false);

  // Biểu mẫu + Giáo viên + Xe
  const [tenKhoa, setTenKhoa] = useState("");
  const [wordTemplate, setWordTemplate] = useState("");
  const [excelTemplate, setExcelTemplate] = useState("");
  const [selectedTeacher, setSelectedTeacher] = useState("");
  const [selectedCar, setSelectedCar] = useState("");
  const [allTeachers, setAllTeachers] = useState<string[]>([]);
  const [carOptions, setCarOptions] = useState<string[]>([]);
  const [savedZipUrl, setSavedZipUrl] = useState<string | null>(null);

  // Dữ liệu DAT theo MaDK của học viên
  const [datRecordsByMaDk, setDatRecordsByMaDk] = useState<
    Record<string, DatRecordBuckets>
  >({});
  const [uploadingStatus, setUploadingStatus] = useState<
    Record<string, string>
  >({});
  const [bulkUploading, setBulkUploading] = useState(false);

  // Popup xem & sửa DAT
  const [inspectingStudent, setInspectingStudent] = useState<any | null>(null);
  const [draftBuckets, setDraftBuckets] = useState<DatRecordBuckets | null>(
    null
  );
  const [savingDatModal, setSavingDatModal] = useState(false);

  const [exportingWord, setExportingWord] = useState(false);
  const [exportingExcel, setExportingExcel] = useState(false);
  const [exportingZip, setExportingZip] = useState(false);
  const [previewModal, setPreviewModal] = useState<{
    open: boolean;
    mode: OtoPreviewTabMode;
  }>({ open: false, mode: "DOCX" });

  useEffect(() => {
    getTeachers(1, 1000, "", "all", "", isTienThanhOtoOnly ? "Tiến Thành" : "Đại Phát")
      .then((res) => {
        if (res?.data) {
          const names = Array.from(
            new Set(res.data.map((t: any) => t.HoTen).filter(Boolean))
          ).sort((a, b) => String(a).localeCompare(String(b), "vi")) as string[];
          setAllTeachers(names);
        }
      })
      .catch(() => { });
  }, [isTienThanhOtoOnly]);

  const otoCourses = useMemo(() => {
    const q = courseSearch.trim().toLowerCase();
    return courses
      .filter((c) => {
        const h = (c.Hang || "").toUpperCase();
        if (h.startsWith("A") && !h.includes("B") && !h.includes("C"))
          return false;
        if (category === "B-TD") {
          if (
            !(
              h.includes("TD") ||
              h.includes("B1") ||
              c.MaKhoa.toUpperCase().includes("B01") ||
              c.MaKhoa.toUpperCase().includes("TD")
            )
          )
            return false;
        } else if (category === "B-SS") {
          if (!(h === "B" || h.includes("SS") || h.includes("B2"))) return false;
        } else if (category === "C1") {
          if (!h.includes("C")) return false;
        }
        if (q && !c.MaKhoa.toLowerCase().includes(q)) return false;
        return true;
      });
  }, [courses, category, courseSearch]);

  const calculateDays = (start: string, end: string) => {
    if (!start || !end) return "";
    const parseDate = (dStr: string) => {
      const parts = dStr.trim().replace(/-/g, "/").split("/");
      if (parts.length === 3) {
        return new Date(
          parseInt(parts[2], 10),
          parseInt(parts[1], 10) - 1,
          parseInt(parts[0], 10)
        );
      }
      return null;
    };
    const d1 = parseDate(start);
    const d2 = parseDate(end);
    if (d1 && d2 && !isNaN(d1.getTime()) && !isNaN(d2.getTime())) {
      const diffDays =
        Math.ceil((d2.getTime() - d1.getTime()) / (1000 * 60 * 60 * 24)) + 1;
      return diffDays > 0 ? String(diffDays) : "0";
    }
    return "";
  };

  useEffect(() => {
    const d = calculateDays(c1BD, c1KT);
    if (d) setC1Ngay(d);
  }, [c1BD, c1KT]);

  useEffect(() => {
    const d = calculateDays(c2BD, c2KT);
    if (d) setC2Ngay(d);
  }, [c2BD, c2KT]);

  useEffect(() => {
    const d = calculateDays(c3BD, c3KT);
    if (d) setC3Ngay(d);
  }, [c3BD, c3KT]);

  const autoSelectTemplates = (course: string, hangFromCourse = "") => {
    const hang = `${hangFromCourse || ""}`.trim().toUpperCase();
    const code = course.toUpperCase();
    let wordTpl = "GA B.docx";
    let excelTpl = "STD B.xlsx";

    if (hang.includes("C1-C") || code.includes("C1-C")) {
      wordTpl = "GA C1-C.docx";
      excelTpl = "STD C1-C.xlsx";
    } else if (hang.includes("B-C") || code.includes("B-C")) {
      wordTpl = "GA B-C.docx";
      excelTpl = "STD B-C.xlsx";
    } else if (hang.includes("C1") || code.includes("C1")) {
      wordTpl = "GA C1 - 6hv.docx";
      excelTpl = "STD C1 - 6HV .xlsx";
    } else if (
      hang.includes("B01") ||
      hang.includes("B1") ||
      hang.includes("B-TD") ||
      hang.includes("STĐ") ||
      hang.includes("STD") ||
      hang.includes("TD") ||
      code.includes("B01") ||
      code.includes("TD")
    ) {
      wordTpl = "GA B(STĐ).docx";
      excelTpl = "STD B (STĐ).xlsx";
    }

    setWordTemplate(wordTpl);
    setExcelTemplate(excelTpl);
  };

  useEffect(() => {
    if (!selectedCourse) {
      setStudents([]);
      setDatRecordsByMaDk({});
      setSavedZipUrl(null);
      return;
    }

    let cancelled = false;
    setLoadingStudents(true);
    const courseMeta = coursesRef.current.find(
      (c) => c.MaKhoa === selectedCourse
    );
    autoSelectTemplates(selectedCourse, courseMeta?.Hang || "");

    Promise.all([
      getCourseStudentsWithDat(selectedCourse),
      getLessonPlanCourseMeta(selectedCourse, "OTO"),
    ])
      .then(([stdRows, meta]) => {
        if (cancelled) return;
        setStudents(stdRows || []);

        const restoredDat: Record<string, DatRecordBuckets> = {};
        const restoredStatus: Record<string, string> = {};
        for (const row of stdRows || []) {
          if (row.DatParsedJson) {
            try {
              const parsed = JSON.parse(row.DatParsedJson);
              if (parsed && Object.keys(parsed).length > 0) {
                for (const bk of ["b7", "b8", "b9", "b10", "b11", "b12"]) {
                  if (Array.isArray(parsed[bk])) {
                    parsed[bk] = parsed[bk].map((it: any) => ({
                      ...it,
                      dateStr: toDmyDash(it?.dateStr, true) || it?.dateStr || "",
                    }));
                  }
                }
                restoredDat[row.MaDK] = parsed;
                restoredStatus[row.MaDK] = "success";
              }
            } catch { }
          } else if (row.DT_DAT && String(row.DT_DAT).trim()) {
            restoredStatus[row.MaDK] = "uploaded_raw";
          }
        }
        setDatRecordsByMaDk(restoredDat);
        setUploadingStatus(restoredStatus);

        if (meta) {
          setTenKhoa(meta.tenKhoa || selectedCourse);
          setC1BD(meta.ltBD || "");
          setC1KT(meta.ltKT || "");
          setC2BD(meta.shBD || "");
          setC2KT(meta.shKT || "");
          setC3BD(meta.datBD || "");
          setC3KT(meta.datKT || "");
          setSavedZipUrl(meta.savedZipUrl);

          const mergedCars = Array.from(
            new Set([...(meta.assignedCars || []), ...(meta.allCars || [])])
          );
          setCarOptions(mergedCars);
          setSelectedCar(meta.assignedCars?.[0] || "");
          setSelectedTeacher(meta.assignedTeachers?.[0] || "");
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingStudents(false);
      });

    return () => {
      cancelled = true;
    };
  }, [selectedCourse]);

  const handleSaveStages = async () => {
    if (!selectedCourse) return;
    setSavingStages(true);
    const res = await saveOtoCourseStages({
      maKhoa: selectedCourse,
      ltBD: c1BD,
      ltKT: c1KT,
      shBD: c2BD,
      shKT: c2KT,
      datBD: c3BD,
      datKT: c3KT,
    });
    setSavingStages(false);
    if (!res.success) {
      alert("Lỗi lưu mốc thời gian: " + res.error);
    }
  };

  // Hàm phân tích text CSV hoặc PDF thành 6 bài học B7..B12
  const buildBucketsFromSessions = (sessions: any[]): DatRecordBuckets => {
    sessions.sort((a, b) => a.timestamp - b.timestamp);
    let normals = sessions.filter((s) => s.type === "NORMAL");
    const nights = sessions.filter((s) => s.type === "NIGHT");
    const autos = sessions.filter((s) => s.type === "AUTO");
    if (normals.length === 0) normals = sessions;

    const b7: DatSessionItem[] = [];
    const b8: DatSessionItem[] = [];
    const b9: DatSessionItem[] = [];
    const b11: DatSessionItem[] = [];
    let currentBucket = b7;

    for (let i = 0; i < normals.length; i++) {
      if (currentBucket === b7 && b7.length >= 5) currentBucket = b8;
      if (currentBucket === b8 && b8.length >= 5) currentBucket = b9;
      if (currentBucket === b9 && b9.length >= 5) currentBucket = b11;
      currentBucket.push({
        dateStr: normals[i].dateStr,
        duration: normals[i].duration,
        km: normals[i].km,
      });
    }

    if (b8.length === 0 && b7.length > 0) b8.push({ ...b7[b7.length - 1] });
    if (b9.length === 0 && b8.length > 0) b9.push({ ...b8[b8.length - 1] });
    if (b11.length === 0 && b9.length > 0) b11.push({ ...b9[b9.length - 1] });

    const nightItem = nights[0] || normals[0];
    const autoItem = autos[0] || normals[normals.length - 1];

    return {
      b7,
      b8,
      b9,
      b10: nightItem
        ? [
          {
            dateStr: nightItem.dateStr,
            duration: nightItem.duration,
            km: nightItem.km,
          },
        ]
        : [],
      b11,
      b12: autoItem
        ? [
          {
            dateStr: autoItem.dateStr,
            duration: autoItem.duration,
            km: autoItem.km,
          },
        ]
        : [],
    };
  };

  const parseCsvSessions = (text: string): any[] => {
    const lines = text.split(/\r?\n/);
    const sessions: any[] = [];
    let isDataRow = false;
    let dateCol = -1,
      autoCol = -1,
      nightCol = -1,
      durationCol = -1,
      kmCol = -1;

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i].trim();
      if (!line) continue;
      const cols: string[] = [];
      let inQuotes = false;
      let current = "";
      for (const char of line) {
        if (char === '"') inQuotes = !inQuotes;
        else if (char === "," && !inQuotes) {
          cols.push(current.trim().replace(/^"|"$/g, ""));
          current = "";
        } else current += char;
      }
      cols.push(current.trim().replace(/^"|"$/g, ""));

      if (!isDataRow) {
        const hText = line.toLowerCase();
        if (hText.includes("mã phiên") || hText.includes("ngày đào tạo")) {
          dateCol = cols.findIndex(
            (c) =>
              c.toLowerCase().includes("ngày đào tạo") ||
              c.toLowerCase().includes("bắt đầu")
          );
          autoCol = cols.findIndex((c) => c.toLowerCase().includes("tự động"));
          nightCol = cols.findIndex((c) => c.toLowerCase().includes("ban đêm"));
          durationCol = cols.findIndex((c) =>
            c.toLowerCase().includes("thời gian đào tạo")
          );
          kmCol = cols.findIndex(
            (c) =>
              c.toLowerCase().includes("quãng đường") ||
              c.toLowerCase().includes("km")
          );
          if (dateCol === -1) dateCol = 4;
          if (autoCol === -1) autoCol = 8;
          if (nightCol === -1) nightCol = 9;
          if (durationCol === -1) durationCol = 7;
          if (kmCol === -1) kmCol = 10;
          isDataRow = true;
        }
        continue;
      }

      if (cols.length <= dateCol || !/^\d+$/.test(cols[0])) continue;
      let dateMatch = cols[dateCol].match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/);
      if (!dateMatch) {
        for (const col of cols) {
          const m = col.match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/);
          if (m) {
            dateMatch = m;
            break;
          }
        }
      }
      if (!dateMatch) continue;
      const year = parseInt(dateMatch[3], 10);
      if (year < 2020) continue;
      const dateObj = new Date(
        year,
        parseInt(dateMatch[2], 10) - 1,
        parseInt(dateMatch[1], 10)
      );
      if (isNaN(dateObj.getTime())) continue;

      const isAuto = /[1-9]/.test(cols[autoCol] || "");
      const isNight = /[1-9]/.test(cols[nightCol] || "");
      const durMatch = (cols[durationCol] || "")
        .toLowerCase()
        .match(/(\d+)\s*giờ\s*(\d+)\s*phút/);
      const duration = durMatch
        ? `${durMatch[1].padStart(2, "0")}:${durMatch[2].padStart(2, "0")}`
        : "02:00";
      const kmMatch = (cols[kmCol] || "")
        .toLowerCase()
        .match(/(\d+(?:\.\d+)?)/);
      const km = kmMatch ? kmMatch[1] : "40.0";

      const dateStr = `${String(dateObj.getDate()).padStart(2, "0")}-${String(
        dateObj.getMonth() + 1
      ).padStart(2, "0")}-${dateObj.getFullYear()}`;

      sessions.push({
        dateStr,
        duration,
        km,
        type: isNight ? "NIGHT" : isAuto ? "AUTO" : "NORMAL",
        timestamp: dateObj.getTime(),
      });
    }
    return sessions;
  };

  const ensurePdfJsLoaded = (): Promise<any> => {
    if ((window as any).pdfjsLib) {
      return Promise.resolve((window as any).pdfjsLib);
    }
    return new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src =
        "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/2.16.105/pdf.min.js";
      script.onload = () => {
        (window as any).pdfjsLib.GlobalWorkerOptions.workerSrc =
          "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/2.16.105/pdf.worker.min.js";
        resolve((window as any).pdfjsLib);
      };
      script.onerror = reject;
      document.head.appendChild(script);
    });
  };

  const extractPdfFullText = async (file: File): Promise<string> => {
    const pdfjsLib = await ensurePdfJsLoaded();
    const buf = await file.arrayBuffer();
    const pdf = await pdfjsLib.getDocument(new Uint8Array(buf)).promise;
    const pages: string[] = [];
    for (let j = 1; j <= pdf.numPages; j++) {
      const page = await pdf.getPage(j);
      const tc = await page.getTextContent();
      pages.push(tc.items.map((s: any) => s.str).join(" "));
    }
    return pages.join(" ");
  };

  const parsePdfSessions = (text: string): any[] => {
    const sessions: any[] = [];
    let startIndex = text.toLowerCase().indexOf("quá trình đào tạo");
    if (startIndex === -1) startIndex = text.toLowerCase().indexOf("mã phiên");
    const dataText = startIndex !== -1 ? text.substring(startIndex) : text;
    const blockRegex =
      /(\d{1,2}\/\d{1,2}\/\d{4})[\s\S]*?(?:(\d+)\s*giờ\s*(\d+)\s*phút)[\s\S]*?(?:(\d+(?:\.\d+)?)\s*km)/g;
    let match;
    while ((match = blockRegex.exec(dataText)) !== null) {
      const p = match[1].split("/");
      const year = parseInt(p[2], 10);
      if (year < 2020) continue;
      const d = new Date(year, parseInt(p[1], 10) - 1, parseInt(p[0], 10));
      const duration = `${match[2].padStart(2, "0")}:${match[3].padStart(
        2,
        "0"
      )}`;
      const fDateStr = `${String(d.getDate()).padStart(2, "0")}-${String(
        d.getMonth() + 1
      ).padStart(2, "0")}-${d.getFullYear()}`;
      sessions.push({
        dateStr: fDateStr,
        duration,
        km: match[4],
        type: "NORMAL",
        timestamp: d.getTime(),
      });
    }
    if (sessions.length === 0) {
      const dateRegex = /\b(\d{1,2})\/(\d{1,2})\/(\d{4})\b/g;
      while ((match = dateRegex.exec(dataText)) !== null) {
        const year = parseInt(match[3], 10);
        if (year < 2020) continue;
        const d = new Date(year, parseInt(match[2], 10) - 1, parseInt(match[1], 10));
        if (!isNaN(d.getTime())) {
          const fDateStr = `${String(d.getDate()).padStart(2, "0")}-${String(
            d.getMonth() + 1
          ).padStart(2, "0")}-${d.getFullYear()}`;
          sessions.push({
            dateStr: fDateStr,
            duration: "02:00",
            km: "40.0",
            type: "NORMAL",
            timestamp: d.getTime(),
          });
        }
      }
    }
    return sessions;
  };

  const processStudentDatFile = async (file: File, student: any) => {
    const maDK = student.MaDK;
    setUploadingStatus((prev) => ({ ...prev, [maDK]: "processing" }));

    // Lưu bản gốc lên NAS / DT_DAT
    try {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("objectId", `HV_${student.CCCD || student.MaDK}`);
      formData.append("docType", "DT_DAT");
      formData.append("courseCode", selectedCourse);
      fetch("/api/upload", { method: "POST", body: formData })
        .then((r) => r.json())
        .then((d) => {
          if (d.success && d.webViewLink) {
            updateStudentField(student.MaDK, "DT_DAT", d.webViewLink).catch(
              () => { }
            );
          }
        })
        .catch(() => { });
    } catch { }

    try {
      let sessions: any[] = [];
      if (file.name.toLowerCase().endsWith(".csv")) {
        const text = await file.text();
        sessions = parseCsvSessions(text);
      } else if (file.name.toLowerCase().endsWith(".pdf")) {
        const text = await extractPdfFullText(file);
        sessions = parsePdfSessions(text);
      }

      if (sessions.length > 0) {
        const buckets = buildBucketsFromSessions(sessions);
        setDatRecordsByMaDk((prev) => ({ ...prev, [maDK]: buckets }));
        setUploadingStatus((prev) => ({ ...prev, [maDK]: "success" }));
        await saveStudentDatSessions(maDK, buckets);
        return true;
      } else {
        setUploadingStatus((prev) => ({ ...prev, [maDK]: "error" }));
        return false;
      }
    } catch {
      setUploadingStatus((prev) => ({ ...prev, [maDK]: "error" }));
      return false;
    }
  };

  // Tải hàng loạt nhiều file DAT và tự khớp học viên theo CCCD hoặc Họ tên
  const handleBulkDatUpload = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const files = e.target.files ? Array.from(e.target.files) : [];
    e.target.value = "";
    if (files.length === 0 || students.length === 0) return;

    setBulkUploading(true);
    let matched = 0;
    let unmatched = 0;

    for (const file of files) {
      const normFileName = stripAccents(file.name);
      let targetStudent = students.find(
        (s) =>
          (s.CCCD && file.name.includes(s.CCCD)) ||
          (s.HoTen && normFileName.includes(stripAccents(s.HoTen)))
      );

      if (!targetStudent && file.name.toLowerCase().endsWith(".pdf")) {
        try {
          const text = await extractPdfFullText(file);
          const normText = stripAccents(text);
          targetStudent = students.find(
            (s) =>
              (s.CCCD && text.includes(s.CCCD)) ||
              (s.HoTen && normText.includes(stripAccents(s.HoTen)))
          );
        } catch { }
      }

      if (targetStudent) {
        const ok = await processStudentDatFile(file, targetStudent);
        if (ok) matched += 1;
        else unmatched += 1;
      } else {
        unmatched += 1;
      }
    }

    setBulkUploading(false);
    alert(
      `Đã xử lý hàng loạt ${files.length} file DAT:\n• Khớp & trích xuất thành công: ${matched}\n• Chưa khớp / lỗi định dạng: ${unmatched}`
    );
  };

  const openInspectModal = (hv: any) => {
    const existing = datRecordsByMaDk[hv.MaDK] || {
      b7: [{ dateStr: "", duration: "02:00", km: "40.0" }],
      b8: [{ dateStr: "", duration: "02:00", km: "40.0" }],
      b9: [{ dateStr: "", duration: "02:00", km: "40.0" }],
      b10: [{ dateStr: "", duration: "02:00", km: "40.0" }],
      b11: [{ dateStr: "", duration: "02:00", km: "40.0" }],
      b12: [{ dateStr: "", duration: "02:00", km: "40.0" }],
    };
    setInspectingStudent(hv);
    setDraftBuckets(JSON.parse(JSON.stringify(existing)));
  };

  const handleSaveInspectModal = async () => {
    if (!inspectingStudent || !draftBuckets) return;
    setSavingDatModal(true);
    const maDK = inspectingStudent.MaDK;
    await saveStudentDatSessions(maDK, draftBuckets);
    setDatRecordsByMaDk((prev) => ({ ...prev, [maDK]: draftBuckets }));
    setUploadingStatus((prev) => ({ ...prev, [maDK]: "success" }));
    setSavingDatModal(false);
    setInspectingStudent(null);
  };

  const buildIndexedDatRecords = () => {
    const indexed: Record<number, DatRecordBuckets> = {};
    students.forEach((s, idx) => {
      if (datRecordsByMaDk[s.MaDK]) {
        indexed[idx] = datRecordsByMaDk[s.MaDK];
      }
    });
    return indexed;
  };

  const handleExportWord = async () => {
    if (!selectedCourse || !wordTemplate) return;
    setExportingWord(true);
    try {
      const courseHang =
        courses.find((c) => c.MaKhoa === selectedCourse)?.Hang || "B";
      const res = await fetch("/api/export/docx", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ma_khoa: selectedCourse,
          ten_khoa: tenKhoa || selectedCourse,
          hang: courseHang,
          template: wordTemplate,
          c1: { bd: c1BD, kt: c1KT, soNgay: c1Ngay },
          c2: { bd: c2BD, kt: c2KT, soNgay: c2Ngay },
          c3: { bd: c3BD, kt: c3KT, soNgay: c3Ngay },
          sl_hv: students.length,
          sl_xe: Math.max(1, Math.ceil(students.length / 5)),
          ten_giaovien: selectedTeacher || "Giáo viên phụ trách",
          bien_so_xe: selectedCar || "",
        }),
      });
      if (!res.ok) throw new Error("Lỗi máy chủ");
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `GiaoAn_${selectedCourse}.docx`;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      alert("Lỗi xuất Giáo án Word.");
    }
    setExportingWord(false);
  };

  const handleExportExcel = async () => {
    if (!selectedCourse || !excelTemplate) return;
    setExportingExcel(true);
    try {
      const courseHang =
        courses.find((c) => c.MaKhoa === selectedCourse)?.Hang || "B";
      const res = await fetch("/api/export/xlsx", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ma_khoa: selectedCourse,
          ten_khoa: tenKhoa || selectedCourse,
          hang: courseHang,
          template: excelTemplate,
          c1: { bd: c1BD, kt: c1KT, soNgay: c1Ngay },
          c2: { bd: c2BD, kt: c2KT, soNgay: c2Ngay },
          c3: { bd: c3BD, kt: c3KT, soNgay: c3Ngay },
          ten_giaovien: selectedTeacher || "",
          students,
          datRecords: buildIndexedDatRecords(),
          bien_so_xe: selectedCar || "",
        }),
      });
      if (!res.ok) throw new Error("Lỗi máy chủ");
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `SoTheoDoi_${selectedCourse}.xlsx`;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      alert("Lỗi xuất Sổ theo dõi Excel.");
    }
    setExportingExcel(false);
  };

  const handleExportZip = async () => {
    if (!selectedCourse || !wordTemplate || !excelTemplate) return;
    setExportingZip(true);
    try {
      const courseHang =
        courses.find((c) => c.MaKhoa === selectedCourse)?.Hang || "B";
      const res = await fetch("/api/export/oto/zip", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ma_khoa: selectedCourse,
          ten_khoa: tenKhoa || selectedCourse,
          hang: courseHang,
          wordTemplate,
          excelTemplate,
          c1: { bd: c1BD, kt: c1KT, soNgay: c1Ngay },
          c2: { bd: c2BD, kt: c2KT, soNgay: c2Ngay },
          c3: { bd: c3BD, kt: c3KT, soNgay: c3Ngay },
          sl_hv: students.length,
          sl_xe: Math.max(1, Math.ceil(students.length / 5)),
          ten_giaovien: selectedTeacher || "",
          bien_so_xe: selectedCar || "",
          students,
          datRecords: buildIndexedDatRecords(),
        }),
      });
      if (!res.ok) throw new Error("Lỗi máy chủ");
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${selectedCourse}.zip`;
      a.click();
      URL.revokeObjectURL(url);

      const safe = selectedCourse.replace(/[^a-zA-Z0-9.\-_]/g, "_");
      setSavedZipUrl(
        `/api/files/Luu_Tru_Giao_an/Giao_an_Oto/${encodeURIComponent(
          safe
        )}/${encodeURIComponent(`${safe}.zip`)}`
      );
    } catch {
      alert("Lỗi đóng gói trọn bộ ZIP.");
    }
    setExportingZip(false);
  };

  const filteredStudents = useMemo(() => {
    const q = studentSearch.trim().toLowerCase();
    if (!q) return students;
    return students.filter(
      (s) =>
        (s.HoTen || "").toLowerCase().includes(q) ||
        (s.CCCD || "").toLowerCase().includes(q)
    );
  }, [students, studentSearch]);

  const parsedDatCount = Object.keys(datRecordsByMaDk).length;

  return (
    <div className="space-y-4 w-full min-w-0">
      <input
        ref={bulkInputRef}
        type="file"
        multiple
        accept=".pdf,.csv"
        onChange={handleBulkDatUpload}
        className="hidden"
      />

      {/* KHỐI 1: CẤU HÌNH KHÓA, 3 CHẶNG, GIÁO VIÊN / XE & XUẤT FILE */}
      <div className="bg-white rounded-xl shadow-2xs border border-slate-200/85 overflow-hidden">
        <div className="px-4 py-3 bg-slate-50/70 border-b border-slate-200/80 flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            {isTienThanhOtoOnly && (
              <span className="inline-flex items-center px-2.5 py-1 rounded-lg bg-cyan-50 text-cyan-800 border border-cyan-200 text-xs font-bold whitespace-nowrap">
                Trung tâm Tiến Thành (Ô tô)
              </span>
            )}
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="h-9 px-3 bg-white border border-slate-200 rounded-lg text-xs font-semibold text-slate-700"
            >
              <option value="ALL">Tất cả Ô tô</option>
              <option value="B-TD">Hạng B-TD (STĐ)</option>
              <option value="B-SS">Hạng B-SS (Số sàn)</option>
              <option value="C1">Hạng C1 / C</option>
            </select>

            <div className="relative w-40 sm:w-48">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                placeholder="Tìm mã khóa..."
                value={courseSearch}
                onChange={(e) => setCourseSearch(e.target.value)}
                className="w-full h-9 pl-8 pr-2.5 bg-white border border-slate-200 rounded-lg text-xs font-medium"
              />
            </div>

            <select
              value={selectedCourse}
              onChange={(e) => setSelectedCourse(e.target.value)}
              className="h-9 px-3 bg-white border border-indigo-200 rounded-lg text-xs sm:text-sm font-semibold text-slate-900 min-w-[190px] max-w-[270px]"
            >
              <option value="">-- Chọn khóa ({otoCourses.length}) --</option>
              {otoCourses.map((c) => (
                <option key={c.MaKhoa} value={c.MaKhoa}>
                  {c.MaKhoa} ({c.Hang})
                </option>
              ))}
            </select>

            {selectedCourse && (
              <span className="hidden sm:inline text-xs text-slate-400">
                Chọn mẫu biểu &amp; xem trước khi tải file
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setPreviewModal({ open: true, mode: "DOCX" })}
              className="h-8 px-3.5 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold rounded-lg inline-flex items-center gap-1.5 shadow-2xs cursor-pointer whitespace-nowrap shrink-0"
            >
              <Eye className="w-3.5 h-3.5 shrink-0" />
              Xem &amp; Xuất hồ sơ
            </button>

            <ActionMenu
              label="Xuất & Lưu"
              items={[
                {
                  key: "save-stages",
                  label: savingStages ? "Đang lưu 3 chặng..." : "Lưu 3 chặng",
                  icon: <Save className="w-3.5 h-3.5 text-indigo-600" />,
                  tone: "primary",
                  hidden: !selectedCourse,
                  disabled: savingStages,
                  onClick: handleSaveStages,
                },
                {
                  key: "word-doc",
                  label: "Giáo án Word (.docx)",
                  icon: <FileText className="w-3.5 h-3.5 text-indigo-600" />,
                  disabled: !selectedCourse || exportingWord,
                  dividerBefore: Boolean(selectedCourse),
                  onClick: () => setPreviewModal({ open: true, mode: "DOCX" }),
                },
                {
                  key: "excel-doc",
                  label: "Sổ theo dõi Excel (.xlsx)",
                  icon: <Printer className="w-3.5 h-3.5 text-emerald-600" />,
                  tone: "success",
                  disabled: !selectedCourse || exportingExcel,
                  onClick: () => setPreviewModal({ open: true, mode: "XLSX" }),
                },
                {
                  key: "zip-all",
                  label: exportingZip ? "Đang nén trọn bộ..." : "Tải trọn bộ (.ZIP)",
                  icon: <Archive className="w-3.5 h-3.5 text-slate-700" />,
                  disabled: !selectedCourse || exportingZip,
                  onClick: handleExportZip,
                },
                {
                  key: "nas-zip",
                  label: "Tải bản đã lưu trên NAS (.ZIP)",
                  icon: <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />,
                  tone: "success",
                  hidden: !savedZipUrl,
                  href: savedZipUrl || undefined,
                  download: true,
                  dividerBefore: true,
                },
              ]}
            />
          </div>
        </div>

        {selectedCourse && (
          <div className="p-4 space-y-3">
            {/* Hàng 1: Mẫu Word, Mẫu Excel, Giáo viên, Biển số xe */}
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
              <div className="space-y-1 min-w-0">
                <label className="text-xs font-medium text-slate-600 block truncate">
                  Mẫu Giáo án Word
                </label>
                <select
                  value={wordTemplate}
                  onChange={(e) => setWordTemplate(e.target.value)}
                  className="w-full h-9 px-2.5 border border-slate-200 rounded-lg text-xs font-semibold bg-white"
                >
                  <option value="">-- Chọn mẫu Word --</option>
                  <option value="GA B(STĐ).docx">Giáo án B (STĐ / Số sàn).docx</option>
                  <option value="GA B.docx">Giáo án B.docx</option>
                  <option value="GA C1-C.docx">Giáo án C1-C.docx</option>
                  <option value="GA B-C.docx">Giáo án B-C.docx</option>
                  <option value="GA C1 - 6hv.docx">Giáo án C1 - 6hv.docx</option>
                  <option value="GA C1 - 7hv.docx">Giáo án C1 - 7hv.docx</option>
                  <option value="GA Cabin.docx">Giáo án Cabin điện tử.docx</option>
                </select>
              </div>

              <div className="space-y-1 min-w-0">
                <label className="text-xs font-medium text-slate-600 block truncate">
                  Mẫu Sổ theo dõi Excel
                </label>
                <select
                  value={excelTemplate}
                  onChange={(e) => setExcelTemplate(e.target.value)}
                  className="w-full h-9 px-2.5 border border-slate-200 rounded-lg text-xs font-semibold bg-white"
                >
                  <option value="">-- Chọn mẫu Excel --</option>
                  <option value="STD B (STĐ).xlsx">Sổ theo dõi B (STĐ).xlsx</option>
                  <option value="STD B.xlsx">Sổ theo dõi B.xlsx</option>
                  <option value="STD C1-C.xlsx">Sổ theo dõi C1-C.xlsx</option>
                  <option value="STD B-C.xlsx">Sổ theo dõi B-C.xlsx</option>
                  <option value="STD C1 - 6HV .xlsx">Sổ theo dõi C1 - 6HV.xlsx</option>
                  <option value="STD C1 - 7HV.xlsx">Sổ theo dõi C1 - 7HV.xlsx</option>
                </select>
              </div>

              <div className="space-y-1 min-w-0">
                <label className="text-xs font-medium text-slate-600 block truncate">
                  Giáo viên phụ trách
                </label>
                <select
                  value={selectedTeacher}
                  onChange={(e) => setSelectedTeacher(e.target.value)}
                  className="w-full h-9 px-2.5 border border-slate-200 rounded-lg text-xs font-medium bg-white"
                >
                  <option value="">-- Chọn Giáo viên --</option>
                  {allTeachers.map((gv) => (
                    <option key={gv} value={gv}>
                      {gv}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1 min-w-0">
                <label className="text-xs font-medium text-slate-600 block truncate">
                  Biển số xe tập lái
                </label>
                <select
                  value={selectedCar}
                  onChange={(e) => setSelectedCar(e.target.value)}
                  className="w-full h-9 px-2.5 border border-slate-200 rounded-lg text-xs font-mono font-semibold bg-white"
                >
                  <option value="">-- Chọn Xe --</option>
                  {carOptions.map((plate) => (
                    <option key={plate} value={plate}>
                      {plate}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Hàng 2: 3 Chặng thời gian gọn gàng */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
              {[
                {
                  title: "1. Lý thuyết",
                  color: "border-indigo-200 bg-indigo-50/30",
                  bd: c1BD,
                  setBd: setC1BD,
                  kt: c1KT,
                  setKt: setC1KT,
                  ngay: c1Ngay,
                  setNgay: setC1Ngay,
                },
                {
                  title: "2. Sa hình",
                  color: "border-amber-200 bg-amber-50/30",
                  bd: c2BD,
                  setBd: setC2BD,
                  kt: c2KT,
                  setKt: setC2KT,
                  ngay: c2Ngay,
                  setNgay: setC2Ngay,
                },
                {
                  title: "3. Đường trường (DAT)",
                  color: "border-emerald-200 bg-emerald-50/30",
                  bd: c3BD,
                  setBd: setC3BD,
                  kt: c3KT,
                  setKt: setC3KT,
                  ngay: c3Ngay,
                  setNgay: setC3Ngay,
                },
              ].map((st, i) => (
                <div
                  key={i}
                  className={`rounded-xl border p-2.5 space-y-1.5 ${st.color}`}
                >
                  <div className="flex items-center justify-between text-xs font-semibold text-slate-800">
                    <span>{st.title}</span>
                    <span className="text-[11px] font-bold text-slate-600 tabular-nums">
                      {st.ngay} ngày
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <DateInput
                      outputFormat="dmy-dash"
                      placeholder="Bắt đầu dd-mm-yyyy"
                      value={st.bd}
                      onValueChange={(v) => st.setBd(v)}
                      className="h-8 px-2 text-xs"
                    />
                    <DateInput
                      outputFormat="dmy-dash"
                      placeholder="Kết thúc dd-mm-yyyy"
                      value={st.kt}
                      onValueChange={(v) => st.setKt(v)}
                      className="h-8 px-2 text-xs"
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* KHỐI 2: BẢNG HỌC VIÊN & DỮ LIỆU DAT */}
      <div className="bg-white rounded-xl shadow-2xs border border-slate-200/85 overflow-hidden">
        <div className="px-4 py-3 bg-slate-50/70 border-b border-slate-200/80 flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <span className="text-sm font-semibold text-slate-900 whitespace-nowrap">
              Danh sách học viên &amp; Phiên DAT ({filteredStudents.length})
            </span>
            {students.length > 0 && (
              <span className="text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200/80 px-2 py-0.5 rounded-md tabular-nums whitespace-nowrap">
                Đã có DAT: {parsedDatCount}/{students.length}
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {students.length > 0 && (
              <button
                type="button"
                onClick={() => bulkInputRef.current?.click()}
                disabled={bulkUploading}
                className="h-8 px-3 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 shadow-2xs cursor-pointer whitespace-nowrap shrink-0"
              >
                {bulkUploading ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                ) : (
                  <Upload className="w-3.5 h-3.5 shrink-0" />
                )}
                {bulkUploading ? "Đang đọc hàng loạt..." : "Tải DAT hàng loạt"}
              </button>
            )}

            <div className="relative w-48 sm:w-56">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={studentSearch}
                onChange={(e) => setStudentSearch(e.target.value)}
                placeholder="Tìm tên hoặc CCCD..."
                className="w-full h-8 pl-8 pr-2.5 bg-white border border-slate-200 rounded-lg text-xs"
              />
            </div>
          </div>
        </div>

        {!selectedCourse ? (
          <div className="p-12 text-center text-slate-400 text-sm">
            Chọn khóa học Ô tô ở thanh phía trên để quản lý dữ liệu DAT và xuất sổ.
          </div>
        ) : loadingStudents ? (
          <div className="p-12 flex justify-center">
            <Loader2 className="w-6 h-6 animate-spin text-indigo-600" />
          </div>
        ) : (
          <div className="overflow-x-auto max-h-[560px] overflow-y-auto">
            <table className="w-full text-xs sm:text-sm text-left text-slate-600">
              <thead className="sticky top-0 z-10 bg-slate-50 text-[11px] font-semibold text-slate-500 uppercase tracking-wider border-b border-slate-200">
                <tr>
                  <th className="px-4 py-2.5 w-12 text-center">STT</th>
                  <th className="px-4 py-2.5">Họ và tên</th>
                  <th className="px-4 py-2.5 whitespace-nowrap">Ngày sinh</th>
                  <th className="px-4 py-2.5 whitespace-nowrap">CCCD</th>
                  <th className="px-4 py-2.5 whitespace-nowrap">Trạng thái DAT</th>
                  <th className="px-4 py-2.5 text-right whitespace-nowrap">
                    Thao tác
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredStudents.map((hv, idx) => {
                  const st = uploadingStatus[hv.MaDK];
                  const hasParsed = Boolean(datRecordsByMaDk[hv.MaDK]);
                  return (
                    <tr
                      key={hv.MaDK || idx}
                      className="hover:bg-slate-50/80 transition-colors bg-white"
                    >
                      <td className="px-4 py-2 text-center font-medium text-slate-400 tabular-nums">
                        {idx + 1}
                      </td>
                      <td className="px-4 py-2 font-semibold text-slate-900">
                        {hv.HoTen}
                      </td>
                      <td className="px-4 py-2 whitespace-nowrap tabular-nums">
                        {toDmyDash(hv.NgaySinh, true) || hv.NgaySinh || "—"}
                      </td>
                      <td className="px-4 py-2 font-mono text-xs whitespace-nowrap">
                        {hv.CCCD || "—"}
                      </td>
                      <td className="px-4 py-2 whitespace-nowrap">
                        {st === "processing" ? (
                          <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-600">
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            Đang bóc tách...
                          </span>
                        ) : hasParsed ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs font-semibold">
                            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                            Đã lưu phiên DAT
                          </span>
                        ) : st === "uploaded_raw" ? (
                          <span className="text-xs font-medium text-indigo-600">
                            Đã có file gốc (chưa bóc tách)
                          </span>
                        ) : st === "error" ? (
                          <span className="text-xs font-semibold text-rose-600">
                            Không đọc được phiên
                          </span>
                        ) : (
                          <span className="text-xs text-slate-400">
                            Chưa tải file
                          </span>
                        )}
                      </td>

                      <td className="px-4 py-2 text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          <input
                            type="file"
                            id={`dat_${hv.MaDK}`}
                            className="hidden"
                            accept=".csv,.pdf"
                            onChange={(e) => {
                              const f = e.target.files?.[0];
                              e.target.value = "";
                              if (f) processStudentDatFile(f, hv);
                            }}
                          />
                          <button
                            type="button"
                            onClick={() =>
                              document.getElementById(`dat_${hv.MaDK}`)?.click()
                            }
                            className="inline-flex items-center gap-1 h-7 px-2.5 text-xs font-semibold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 rounded-md cursor-pointer whitespace-nowrap"
                          >
                            <Upload className="w-3 h-3 shrink-0" />
                            {hasParsed ? "Tải lại" : "Tải DAT"}
                          </button>

                          <button
                            type="button"
                            onClick={() => openInspectModal(hv)}
                            className="inline-flex items-center gap-1 h-7 px-2.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-200 rounded-md cursor-pointer whitespace-nowrap"
                            title="Xem hoặc nhập tay giờ/km Bài 7 → Bài 12"
                          >
                            <Eye className="w-3.5 h-3.5 shrink-0" />
                            Chi tiết DAT
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {filteredStudents.length === 0 && (
                  <tr>
                    <td
                      colSpan={6}
                      className="p-10 text-center text-slate-400 text-sm"
                    >
                      Không tìm thấy học viên.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* POPUP XEM & CHỈNH SỬA CHI TIẾT PHIÊN DAT (BÀI 7 -> BÀI 12) */}
      {inspectingStudent && draftBuckets && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/45 backdrop-blur-[2px]"
          onClick={() => setInspectingStudent(null)}
        >
          <div
            className="w-full max-w-2xl bg-white rounded-2xl border border-slate-200 shadow-2xl overflow-hidden animate-ui-in"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200/80 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Phiên thực hành DAT — {inspectingStudent.HoTen}
                </h3>
                <p className="text-xs text-slate-500 font-mono">
                  CCCD: {inspectingStudent.CCCD || "—"}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setInspectingStudent(null)}
                className="p-1 text-slate-400 hover:text-slate-600 rounded-md cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 max-h-[65vh] overflow-y-auto space-y-3">
              {LESSON_LABELS.map(({ key, title }) => {
                const items = draftBuckets[key] || [];
                return (
                  <div
                    key={key}
                    className="rounded-xl border border-slate-200 p-3 space-y-2 bg-slate-50/40"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-slate-800">
                        {title}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          if (items.length >= 5) return;
                          setDraftBuckets({
                            ...draftBuckets,
                            [key]: [
                              ...items,
                              { dateStr: "", duration: "02:00", km: "40.0" },
                            ],
                          });
                        }}
                        className="text-xs font-semibold text-indigo-600 hover:underline cursor-pointer"
                      >
                        + Thêm phiên
                      </button>
                    </div>

                    {items.length === 0 ? (
                      <div className="text-xs text-slate-400">
                        Chưa có phiên nào.
                      </div>
                    ) : (
                      <div className="space-y-1.5">
                        {items.map((row, rIdx) => (
                          <div
                            key={rIdx}
                            className="grid grid-cols-[1fr_100px_100px_28px] gap-2 items-center"
                          >
                            <input
                              type="text"
                              placeholder="Ngày (dd-mm-yyyy)"
                              value={row.dateStr}
                              onChange={(e) => {
                                const next = [...items];
                                next[rIdx] = {
                                  ...next[rIdx],
                                  dateStr: autoMaskDmyDash(
                                    e.target.value,
                                    row.dateStr || ""
                                  ),
                                };
                                setDraftBuckets({
                                  ...draftBuckets,
                                  [key]: next,
                                });
                              }}
                              className="h-8 px-2.5 bg-white border border-slate-200 rounded-lg text-xs font-mono"
                            />
                            <input
                              type="text"
                              placeholder="Giờ (02:00)"
                              value={row.duration}
                              onChange={(e) => {
                                const next = [...items];
                                next[rIdx] = {
                                  ...next[rIdx],
                                  duration: e.target.value,
                                };
                                setDraftBuckets({
                                  ...draftBuckets,
                                  [key]: next,
                                });
                              }}
                              className="h-8 px-2 bg-white border border-slate-200 rounded-lg text-xs font-mono text-center"
                            />
                            <input
                              type="text"
                              placeholder="Km (40.0)"
                              value={row.km}
                              onChange={(e) => {
                                const next = [...items];
                                next[rIdx] = {
                                  ...next[rIdx],
                                  km: e.target.value,
                                };
                                setDraftBuckets({
                                  ...draftBuckets,
                                  [key]: next,
                                });
                              }}
                              className="h-8 px-2 bg-white border border-slate-200 rounded-lg text-xs font-mono text-center"
                            />
                            <button
                              type="button"
                              onClick={() => {
                                const next = items.filter((_, i) => i !== rIdx);
                                setDraftBuckets({
                                  ...draftBuckets,
                                  [key]: next,
                                });
                              }}
                              className="h-7 w-7 inline-flex items-center justify-center text-slate-400 hover:text-rose-600 rounded cursor-pointer"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="px-5 py-3 bg-slate-50 border-t border-slate-100 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setInspectingStudent(null)}
                className="h-9 px-3.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Đóng
              </button>
              <button
                type="button"
                onClick={handleSaveInspectModal}
                disabled={savingDatModal}
                className="h-9 px-4 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Save className="w-3.5 h-3.5 shrink-0" />
                {savingDatModal ? "Đang lưu..." : "Lưu phiên DAT"}
              </button>
            </div>
          </div>
        </div>
      )}

      <OtoLessonPlanPreviewModal
        open={previewModal.open}
        initialMode={previewModal.mode}
        initialValues={{
          maKhoa: selectedCourse,
          tenKhoa: tenKhoa || selectedCourse,
          hang:
            courses.find((c) => c.MaKhoa === selectedCourse)?.Hang || "B-SS",
          wordTemplate: wordTemplate || "GA B.docx",
          excelTemplate: excelTemplate || "STD B.xlsx",
          selectedTeacher,
          selectedCar,
          c1BD,
          c1KT,
          c1Ngay,
          c2BD,
          c2KT,
          c2Ngay,
          c3BD,
          c3KT,
          c3Ngay,
          students,
          datRecords: buildIndexedDatRecords(),
          allTeachers,
          carOptions,
        }}
        onClose={() => setPreviewModal((p) => ({ ...p, open: false }))}
        onZipSaved={(zipUrl) => setSavedZipUrl(zipUrl)}
      />
    </div>
  );
}
