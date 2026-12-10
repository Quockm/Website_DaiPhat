"use client";

import { useState, useEffect, useMemo, useRef } from "react";
import Link from "next/link";
import {
  FileText,
  Download,
  CheckCircle2,
  Upload,
  Trash2,
  ExternalLink,
  Loader2,
  Search,
  Archive,
  RefreshCw,
  FolderArchive,
} from "lucide-react";
import type { DecisionCourseOption } from "@/actions/records";
import {
  DECISION_TEMPLATES,
  REQUIRED_DECISION_COUNT,
} from "@/lib/course-records-types";

type DriveFile = {
  id: string;
  name: string;
  webViewLink: string;
  createdTime?: string;
  size?: number;
};

const STAGES = [
  {
    id: "stage-1",
    shortLabel: "1. Mở khóa",
    documents: DECISION_TEMPLATES.filter((d) => d.stage === "1. Mở khóa"),
  },
  {
    id: "stage-2",
    shortLabel: "2. Đào tạo & BC1",
    documents: DECISION_TEMPLATES.filter((d) => d.stage === "2. Đào tạo & BC1"),
  },
];

function matchCourseHang(c: DecisionCourseOption, cat: string): boolean {
  if (!cat) return true;
  const h = (c.hang || "").toUpperCase();
  const code = c.maKhoa.toUpperCase();
  if (cat === "B-TD") {
    return h.includes("TD") || h.includes("B1") || code.includes("B01") || code.includes("TD");
  }
  if (cat === "B-SS") {
    return (
      h === "B" ||
      h.includes("SS") ||
      h.includes("B2") ||
      (code.includes("B") && !code.includes("B01") && !code.includes("TD"))
    );
  }
  if (cat === "C1") return h.includes("C") || code.includes("C");
  if (cat === "A1") return h.includes("A1") || code.includes("A1");
  if (cat === "A") {
    return (h === "A" || code.includes("A")) && !h.includes("A1") && !code.includes("A1");
  }
  return true;
}

export default function DecisionsClient({
  courses,
  initialCourse = "",
}: {
  courses: DecisionCourseOption[];
  initialCourse?: string;
}) {
  const [selectedCourse, setSelectedCourse] = useState<string>(
    initialCourse || courses[0]?.maKhoa || ""
  );
  const [category, setCategory] = useState<string>("");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [activeStage, setActiveStage] = useState<string>("ALL");

  const [files, setFiles] = useState<DriveFile[]>([]);
  const [loading, setLoading] = useState(false);
  const [uploadingDocId, setUploadingDocId] = useState<string | null>(null);
  const [currentDocId, setCurrentDocId] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const filteredCourses = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return courses.filter((c) => {
      if (!matchCourseHang(c, category)) return false;
      if (q) {
        return (
          c.maKhoa.toLowerCase().includes(q) ||
          c.tenKhoa.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [courses, category, searchQuery]);

  const currentCourseMeta = useMemo(
    () => courses.find((c) => c.maKhoa === selectedCourse) || null,
    [courses, selectedCourse]
  );

  const fetchFiles = async (courseId: string) => {
    if (!courseId) {
      setFiles([]);
      return;
    }
    setLoading(true);
    try {
      const res = await fetch(
        `/api/decisions/files?courseId=${encodeURIComponent(courseId)}`
      );
      const data = await res.json();
      setFiles(data.files || []);
    } catch {
      setFiles([]);
    }
    setLoading(false);
  };

  useEffect(() => {
    fetchFiles(selectedCourse);
  }, [selectedCourse]);

  const getUploadedFile = (docId: string) =>
    files.find((f) => f.name.startsWith(docId + "."));

  const allDocs = useMemo(
    () =>
      STAGES.flatMap((st) =>
        st.documents.map((d) => ({
          ...d,
          stageId: st.id,
          stageLabel: st.shortLabel,
        }))
      ),
    []
  );

  const uploadedCount = useMemo(
    () =>
      allDocs.filter((d) => !d.optional && Boolean(getUploadedFile(d.id)))
        .length,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [allDocs, files]
  );
  const totalDocs: number = REQUIRED_DECISION_COUNT;
  const progressPercent =
    totalDocs === 0
      ? 0
      : Math.min(100, Math.round((uploadedCount / totalDocs) * 100));

  const visibleDocs = useMemo(
    () =>
      activeStage === "ALL"
        ? allDocs
        : allDocs.filter((d) => d.stageId === activeStage),
    [allDocs, activeStage]
  );

  const handleUploadClick = (docId: string) => {
    if (!selectedCourse) {
      alert("Vui lòng chọn khóa đào tạo trước.");
      return;
    }
    setCurrentDocId(docId);
    fileInputRef.current?.click();
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || !currentDocId || !selectedCourse) return;

    setUploadingDocId(currentDocId);
    const formData = new FormData();
    formData.append("file", file);
    formData.append("courseId", selectedCourse);
    formData.append("docId", currentDocId);
    formData.append("fileName", file.name);

    try {
      const res = await fetch("/api/decisions/upload", {
        method: "POST",
        body: formData,
      });
      const data = await res.json();
      if (data.success) {
        await fetchFiles(selectedCourse);
      } else {
        alert("Lỗi tải lên: " + (data.error || "Không xác định"));
      }
    } catch {
      alert("Lỗi kết nối khi tải lên.");
    }

    setUploadingDocId(null);
    setCurrentDocId(null);
  };

  const handleDelete = async (fileId: string) => {
    if (!confirm("Xóa hồ sơ quyết định này khỏi kho lưu trữ?")) return;
    try {
      const res = await fetch(
        `/api/decisions/delete?fileId=${encodeURIComponent(fileId)}`,
        { method: "DELETE" }
      );
      const data = await res.json();
      if (data.success) {
        setFiles((prev) => prev.filter((f) => f.id !== fileId));
      } else {
        alert("Lỗi xóa: " + (data.error || "Không xác định"));
      }
    } catch {
      alert("Lỗi kết nối khi xóa.");
    }
  };

  return (
    <div className="space-y-4 w-full min-w-0">
      <input
        type="file"
        className="hidden"
        ref={fileInputRef}
        onChange={handleFileChange}
        accept=".pdf,.doc,.docx,.xls,.xlsx,.xlsm,.csv,.xml,.zip"
      />

      {/* BANNER PHÂN ĐỊNH RÕ PHẠM VI BC1 vs TỐT NGHIỆP / BC2 / SÁT HẠCH */}
      <div className="bg-indigo-50/70 border border-indigo-200/80 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="text-xs text-slate-700 leading-relaxed">
          <span className="font-extrabold text-indigo-900">
            Quyết định Khóa &amp; Báo cáo Đào tạo (BC1):
          </span>{" "}
          Chỉ lưu các quyết định mở khóa, kế hoạch đào tạo và hồ sơ BC1 của từng
          khóa. Hồ sơ giai đoạn cuối khóa (Tốt nghiệp, BC2, Sát hạch) được lưu
          riêng tại kho Lưu trữ Hồ sơ Thi.
        </div>
        <Link
          href={
            selectedCourse
              ? `/records/exam-archive?course=${encodeURIComponent(selectedCourse)}`
              : "/records/exam-archive"
          }
          className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shadow-2xs whitespace-nowrap"
        >
          <FolderArchive className="w-3.5 h-3.5" />
          <span>Mở Lưu trữ Tốt nghiệp, BC2 &amp; Sát hạch</span>
        </Link>
      </div>

      {/* KHỐI ĐIỀU KHIỂN TRÊN */}
      <div className="bg-white rounded-xl shadow-2xs border border-slate-200/85 overflow-hidden">
        <div className="p-4 bg-slate-50/70 border-b border-slate-200/80 flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2 min-w-0 flex-1">
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="h-9 px-3 bg-white border border-slate-200 rounded-lg text-xs font-semibold text-slate-700"
            >
              <option value="">Tất cả hạng</option>
              <option value="B-TD">Hạng B-TD (STĐ)</option>
              <option value="B-SS">Hạng B-SS (Số sàn)</option>
              <option value="C1">Hạng C1 / C</option>
              <option value="A1">Hạng A1</option>
              <option value="A">Hạng A</option>
            </select>

            <div className="relative w-44 sm:w-52">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                placeholder="Lọc nhanh mã khóa..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full h-9 pl-8 pr-2.5 bg-white border border-slate-200 rounded-lg text-xs font-medium"
              />
            </div>

            <select
              value={selectedCourse}
              onChange={(e) => setSelectedCourse(e.target.value)}
              className="h-9 px-3 bg-white border border-indigo-200 rounded-lg text-xs sm:text-sm font-semibold text-slate-900 min-w-[200px] max-w-[300px]"
            >
              <option value="">-- Chọn khóa đào tạo ({filteredCourses.length}) --</option>
              {filteredCourses.map((c) => (
                <option key={c.maKhoa} value={c.maKhoa}>
                  {c.maKhoa} {c.hang ? `(${c.hang})` : ""} — {c.siSo} HV
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {selectedCourse && (
              <>
                <span
                  className={`text-xs font-semibold px-2.5 py-1 rounded-lg border tabular-nums whitespace-nowrap ${
                    progressPercent === 100
                      ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                      : "bg-indigo-50 text-indigo-700 border-indigo-200"
                  }`}
                >
                  Đã tải: {uploadedCount}/{totalDocs} ({progressPercent}%)
                </span>

                <button
                  type="button"
                  onClick={() => fetchFiles(selectedCourse)}
                  className="h-9 px-2.5 bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 shrink-0 ${
                      loading ? "animate-spin" : ""
                    }`}
                  />
                  Làm mới
                </button>

                {uploadedCount > 0 && (
                  <a
                    href={`/api/decisions/zip?courseId=${encodeURIComponent(
                      selectedCourse
                    )}`}
                    className="h-9 px-3.5 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 shadow-2xs whitespace-nowrap shrink-0"
                  >
                    <Archive className="w-3.5 h-3.5 shrink-0" />
                    Tải trọn bộ (.ZIP)
                  </a>
                )}
              </>
            )}
          </div>
        </div>

        {/* Hàng tóm tắt khóa + Tab giai đoạn */}
        {selectedCourse && (
          <div className="px-4 py-2.5 bg-white border-b border-slate-200/80 flex flex-wrap items-center justify-between gap-2.5">
            <div className="inline-flex flex-wrap items-center gap-1 bg-slate-100 p-1 rounded-lg">
              <button
                type="button"
                onClick={() => setActiveStage("ALL")}
                className={`h-7 px-2.5 rounded-md text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
                  activeStage === "ALL"
                    ? "bg-white text-slate-900 shadow-2xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                Tất cả ({totalDocs})
              </button>
              {STAGES.map((st) => {
                const stUploaded = st.documents.filter((d) =>
                  Boolean(getUploadedFile(d.id))
                ).length;
                const active = activeStage === st.id;
                return (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => setActiveStage(st.id)}
                    className={`h-7 px-2.5 rounded-md text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
                      active
                        ? "bg-white text-slate-900 shadow-2xs"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    {st.shortLabel} ({stUploaded}/{st.documents.length})
                  </button>
                );
              })}
            </div>

            {currentCourseMeta && (
              <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600 tabular-nums">
                <span>
                  Hạng: <b className="text-slate-900">{currentCourseMeta.hang || "—"}</b>
                </span>
                <span>
                  Sĩ số: <b className="text-slate-900">{currentCourseMeta.siSo} HV</b>
                </span>
                <span>
                  KG: <b className="text-slate-900">{currentCourseMeta.khaiGiang || "—"}</b>
                </span>
                <span>
                  BG: <b className="text-slate-900">{currentCourseMeta.beGiang || "—"}</b>
                </span>
              </div>
            )}
          </div>
        )}

        {/* BẢNG HỒ SƠ QUYẾT ĐỊNH */}
        {!selectedCourse ? (
          <div className="p-12 text-center text-slate-400 text-sm">
            Chọn khóa đào tạo ở thanh phía trên để quản lý hồ sơ quyết định.
          </div>
        ) : loading ? (
          <div className="p-12 flex justify-center">
            <Loader2 className="w-6 h-6 animate-spin text-indigo-600" />
          </div>
        ) : (
          <div className="max-h-[70dvh] overflow-auto bg-white">
            <table className="w-full text-xs sm:text-sm text-left text-slate-600">
              <thead className="sticky top-0 z-10 bg-slate-50 text-[11px] font-semibold text-slate-500 uppercase tracking-wider border-b border-slate-200 shadow-[0_1px_0_0_#e2e8f0]">
                <tr>
                  <th className="px-4 py-2.5 w-36 whitespace-nowrap">Giai đoạn</th>
                  <th className="px-4 py-2.5">Tên hồ sơ quyết định</th>
                  <th className="px-4 py-2.5 whitespace-nowrap">Trạng thái</th>
                  <th className="px-4 py-2.5 text-right whitespace-nowrap">
                    Thao tác
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {visibleDocs.map((doc) => {
                  const uploadedFile = getUploadedFile(doc.id);
                  const isUploading = uploadingDocId === doc.id;

                  return (
                    <tr
                      key={doc.id}
                      className={`hover:bg-slate-50/80 transition-colors ${
                        uploadedFile ? "bg-emerald-50/20" : "bg-white"
                      }`}
                    >
                      <td className="px-4 py-2.5 whitespace-nowrap">
                        <span className="inline-flex px-2 py-0.5 rounded bg-slate-100 text-slate-700 text-xs font-medium">
                          {doc.stageLabel}
                        </span>
                      </td>

                      <td className="px-4 py-2.5">
                        <div className="flex flex-wrap items-center gap-2">
                          {uploadedFile ? (
                            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                          ) : (
                            <FileText className="w-4 h-4 text-slate-400 shrink-0" />
                          )}
                          <span className="font-semibold text-slate-900">
                            {doc.name}
                          </span>
                          {doc.optional && (
                            <span className="px-1.5 py-0.5 rounded bg-amber-50 text-amber-700 border border-amber-200 text-[10px] font-bold">
                              Tùy chọn
                            </span>
                          )}
                        </div>
                      </td>

                      <td className="px-4 py-2.5 whitespace-nowrap">
                        {uploadedFile ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                            Đã lưu ({uploadedFile.name})
                          </span>
                        ) : (
                          <span className="text-xs font-medium text-slate-400">
                            Chưa tải lên
                          </span>
                        )}
                      </td>

                      <td className="px-4 py-2.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          {doc.template && (
                            <a
                              href={`/api/decisions/export-template?courseId=${encodeURIComponent(
                                selectedCourse
                              )}&template=${encodeURIComponent(doc.template)}`}
                              className="inline-flex items-center gap-1 h-7 px-2.5 rounded-md text-xs font-semibold bg-white border border-slate-200 text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                              title="Tải biểu mẫu Word đã điền sẵn thông tin khóa"
                            >
                              <Download className="w-3 h-3 shrink-0" />
                              Tải mẫu
                            </a>
                          )}

                          <button
                            type="button"
                            onClick={() => handleUploadClick(doc.id)}
                            disabled={isUploading}
                            className={`inline-flex items-center gap-1 h-7 px-2.5 rounded-md text-xs font-semibold cursor-pointer whitespace-nowrap disabled:opacity-50 ${
                              uploadedFile
                                ? "bg-slate-100 text-slate-700 border border-slate-200 hover:bg-slate-200"
                                : "bg-indigo-600 text-white hover:bg-indigo-700"
                            }`}
                          >
                            {isUploading ? (
                              <Loader2 className="w-3 h-3 animate-spin shrink-0" />
                            ) : (
                              <Upload className="w-3 h-3 shrink-0" />
                            )}
                            {isUploading
                              ? "Đang tải..."
                              : uploadedFile
                                ? "Thay file"
                                : "Tải lên"}
                          </button>

                          {uploadedFile && (
                            <>
                              <a
                                href={uploadedFile.webViewLink}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1 h-7 px-2.5 rounded-md text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100 whitespace-nowrap"
                              >
                                <ExternalLink className="w-3 h-3 shrink-0" />
                                Mở xem
                              </a>
                              <button
                                type="button"
                                onClick={() => handleDelete(uploadedFile.id)}
                                className="inline-flex items-center justify-center h-7 w-7 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-md cursor-pointer"
                                title="Xóa file"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
