"use client";

import { useState, useEffect, useMemo, useRef } from "react";
import {
  FileText,
  Upload,
  Trash2,
  ExternalLink,
  Loader2,
  Search,
  Download,
  RefreshCw,
} from "lucide-react";

type DriveFile = {
  id: string;
  name: string;
  webViewLink: string;
  createdTime: string;
  size?: number;
  docType?: "cong_van" | "quyet_dinh";
};

function formatSize(bytes?: number) {
  if (!bytes || bytes <= 0) return "—";
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function getFileExt(name: string): string {
  const idx = name.lastIndexOf(".");
  return idx !== -1 ? name.slice(idx + 1).toUpperCase() : "FILE";
}

export default function DocumentsClient() {
  const [congVanFiles, setCongVanFiles] = useState<DriveFile[]>([]);
  const [quyetDinhFiles, setQuyetDinhFiles] = useState<DriveFile[]>([]);
  const [loading, setLoading] = useState(false);
  const [uploadingType, setUploadingType] = useState<
    "cong_van" | "quyet_dinh" | null
  >(null);
  const [isDragging, setIsDragging] = useState(false);

  const [activeTab, setActiveTab] = useState<
    "ALL" | "cong_van" | "quyet_dinh"
  >("ALL");
  const [extFilter, setExtFilter] = useState("ALL");
  const [searchQuery, setSearchQuery] = useState("");

  const congVanRef = useRef<HTMLInputElement>(null);
  const quyetDinhRef = useRef<HTMLInputElement>(null);

  const fetchFiles = async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/documents/files`);
      const data = await res.json();
      setCongVanFiles(
        (data.congVanFiles || []).map((f: DriveFile) => ({
          ...f,
          docType: "cong_van" as const,
        }))
      );
      setQuyetDinhFiles(
        (data.quyetDinhFiles || []).map((f: DriveFile) => ({
          ...f,
          docType: "quyet_dinh" as const,
        }))
      );
    } catch {
      alert("Không thể tải danh sách tài liệu.");
    }
    setLoading(false);
  };

  useEffect(() => {
    fetchFiles();
  }, []);

  const uploadFilesBatch = async (
    fileList: FileList | File[],
    type: "cong_van" | "quyet_dinh"
  ) => {
    const arr = Array.from(fileList);
    if (arr.length === 0) return;

    setUploadingType(type);
    const formData = new FormData();
    arr.forEach((f) => formData.append("file", f));
    formData.append("docType", type);

    try {
      const res = await fetch("/api/documents/upload", {
        method: "POST",
        body: formData,
      });
      const data = await res.json();
      if (data.success) {
        await fetchFiles();
      } else {
        alert("Lỗi tải lên: " + (data.error || "Không xác định"));
      }
    } catch {
      alert("Lỗi kết nối khi tải lên.");
    }
    setUploadingType(null);
  };

  const handleFileChange = async (
    e: React.ChangeEvent<HTMLInputElement>,
    type: "cong_van" | "quyet_dinh"
  ) => {
    if (!e.target.files || e.target.files.length === 0) return;
    const files = Array.from(e.target.files);
    e.target.value = "";
    await uploadFilesBatch(files, type);
  };

  const handleDelete = async (file: DriveFile) => {
    if (!confirm(`Xóa tài liệu "${file.name}" khỏi hệ thống lưu trữ?`)) return;
    try {
      const res = await fetch(
        `/api/documents/delete?fileId=${encodeURIComponent(file.id)}`,
        { method: "DELETE" }
      );
      const data = await res.json();
      if (data.success) {
        setCongVanFiles((prev) => prev.filter((f) => f.id !== file.id));
        setQuyetDinhFiles((prev) => prev.filter((f) => f.id !== file.id));
      } else {
        alert("Lỗi xóa: " + (data.error || "Không xác định"));
      }
    } catch {
      alert("Lỗi kết nối khi xóa.");
    }
  };

  const allFiles = useMemo(() => {
    return [...congVanFiles, ...quyetDinhFiles].sort(
      (a, b) =>
        new Date(b.createdTime || 0).getTime() -
        new Date(a.createdTime || 0).getTime()
    );
  }, [congVanFiles, quyetDinhFiles]);

  const filteredFiles = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allFiles.filter((f) => {
      if (activeTab !== "ALL" && f.docType !== activeTab) return false;
      if (extFilter !== "ALL") {
        const ext = getFileExt(f.name);
        if (extFilter === "PDF" && ext !== "PDF") return false;
        if (extFilter === "WORD" && ext !== "DOC" && ext !== "DOCX")
          return false;
        if (extFilter === "EXCEL" && ext !== "XLS" && ext !== "XLSX")
          return false;
        if (
          extFilter === "IMAGE" &&
          !["PNG", "JPG", "JPEG", "WEBP"].includes(ext)
        )
          return false;
      }
      if (q && !f.name.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [allFiles, activeTab, extFilter, searchQuery]);

  const tabs: Array<{
    key: "ALL" | "cong_van" | "quyet_dinh";
    label: string;
    count: number;
  }> = [
    { key: "ALL", label: "Tất cả", count: allFiles.length },
    { key: "cong_van", label: "Công văn chung", count: congVanFiles.length },
    {
      key: "quyet_dinh",
      label: "Quyết định chung",
      count: quyetDinhFiles.length,
    },
  ];

  return (
    <div
      className="space-y-4 w-full min-w-0"
      onDragOver={(e) => {
        e.preventDefault();
        setIsDragging(true);
      }}
      onDragLeave={() => setIsDragging(false)}
      onDrop={(e) => {
        e.preventDefault();
        setIsDragging(false);
        if (e.dataTransfer.files?.length) {
          const targetType =
            activeTab === "quyet_dinh" ? "quyet_dinh" : "cong_van";
          uploadFilesBatch(e.dataTransfer.files, targetType);
        }
      }}
    >
      <input
        type="file"
        className="hidden"
        ref={congVanRef}
        onChange={(e) => handleFileChange(e, "cong_van")}
        multiple
        accept=".pdf,.doc,.docx,.xls,.xlsx,.png,.jpg,.jpeg"
      />
      <input
        type="file"
        className="hidden"
        ref={quyetDinhRef}
        onChange={(e) => handleFileChange(e, "quyet_dinh")}
        multiple
        accept=".pdf,.doc,.docx,.xls,.xlsx,.png,.jpg,.jpeg"
      />

      <div
        className={`bg-white rounded-xl shadow-2xs border overflow-hidden transition-colors ${
          isDragging
            ? "border-indigo-400 ring-2 ring-indigo-500/20"
            : "border-slate-200/85"
        }`}
      >
        {/* Thanh điều khiển */}
        <div className="px-4 py-3 bg-slate-50/70 border-b border-slate-200/80 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="inline-flex flex-wrap items-center gap-1 bg-slate-200/60 p-1 rounded-lg">
              {tabs.map((t) => {
                const active = activeTab === t.key;
                return (
                  <button
                    key={t.key}
                    type="button"
                    onClick={() => setActiveTab(t.key)}
                    className={`h-7 px-2.5 rounded-md text-xs font-semibold transition-all inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                      active
                        ? "bg-white text-slate-900 shadow-2xs"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    <span>{t.label}</span>
                    <span
                      className={`px-1.5 py-0.2 rounded text-[11px] tabular-nums ${
                        active
                          ? "bg-indigo-50 text-indigo-700"
                          : "bg-slate-200/80 text-slate-600"
                      }`}
                    >
                      {t.count}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={fetchFiles}
                disabled={loading}
                className="h-8 px-2.5 bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 shrink-0 ${
                    loading ? "animate-spin" : ""
                  }`}
                />
                Làm mới
              </button>

              <button
                type="button"
                onClick={() => congVanRef.current?.click()}
                disabled={uploadingType !== null}
                className="h-8 px-3 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 shadow-2xs cursor-pointer whitespace-nowrap shrink-0"
              >
                {uploadingType === "cong_van" ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                ) : (
                  <Upload className="w-3.5 h-3.5 shrink-0" />
                )}
                Tải Công văn
              </button>

              <button
                type="button"
                onClick={() => quyetDinhRef.current?.click()}
                disabled={uploadingType !== null}
                className="h-8 px-3 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 shadow-2xs cursor-pointer whitespace-nowrap shrink-0"
              >
                {uploadingType === "quyet_dinh" ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                ) : (
                  <Upload className="w-3.5 h-3.5 shrink-0" />
                )}
                Tải Quyết định
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={extFilter}
              onChange={(e) => setExtFilter(e.target.value)}
              className="h-8 px-2.5 border border-slate-200 rounded-lg bg-white text-xs font-medium text-slate-700"
            >
              <option value="ALL">Mọi định dạng</option>
              <option value="PDF">PDF</option>
              <option value="WORD">Word (.doc / .docx)</option>
              <option value="EXCEL">Excel (.xls / .xlsx)</option>
              <option value="IMAGE">Hình ảnh</option>
            </select>

            <div className="relative flex-1 min-w-[200px] max-w-md">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                placeholder="Tìm tên văn bản, số hiệu..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full h-8 pl-8 pr-2.5 bg-white border border-slate-200 rounded-lg text-xs font-medium"
              />
            </div>
          </div>
        </div>

        {/* Bảng tài liệu toàn chiều ngang */}
        {loading ? (
          <div className="p-12 flex justify-center">
            <Loader2 className="w-6 h-6 animate-spin text-indigo-600" />
          </div>
        ) : filteredFiles.length === 0 ? (
          <div className="p-12 text-center text-slate-400 text-sm">
            Chưa có văn bản nào khớp với bộ lọc (có thể kéo-thả trực tiếp file vào đây để tải lên).
          </div>
        ) : (
          <div className="max-h-[70dvh] overflow-auto bg-white">
            <table className="w-full text-xs sm:text-sm text-left text-slate-600">
              <thead className="sticky top-0 z-10 bg-slate-50 text-[11px] font-semibold text-slate-500 uppercase tracking-wider border-b border-slate-200 shadow-[0_1px_0_0_#e2e8f0]">
                <tr>
                  <th className="px-4 py-2.5">Tên văn bản</th>
                  <th className="px-4 py-2.5 whitespace-nowrap">Phân loại</th>
                  <th className="px-4 py-2.5 whitespace-nowrap">Định dạng</th>
                  <th className="px-4 py-2.5 whitespace-nowrap">Dung lượng</th>
                  <th className="px-4 py-2.5 whitespace-nowrap">Ngày tải lên</th>
                  <th className="px-4 py-2.5 text-right whitespace-nowrap">
                    Thao tác
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredFiles.map((file) => {
                  const isCV = file.docType === "cong_van";
                  const ext = getFileExt(file.name);
                  return (
                    <tr
                      key={file.id}
                      className="hover:bg-slate-50/80 transition-colors bg-white"
                    >
                      <td className="px-4 py-2.5">
                        <div className="flex items-center gap-2 min-w-0">
                          <FileText
                            className={`w-4 h-4 shrink-0 ${
                              isCV ? "text-indigo-600" : "text-emerald-600"
                            }`}
                          />
                          <span className="font-semibold text-slate-900 break-all">
                            {file.name}
                          </span>
                        </div>
                      </td>

                      <td className="px-4 py-2.5 whitespace-nowrap">
                        <span
                          className={`inline-flex px-2 py-0.5 rounded text-xs font-semibold border ${
                            isCV
                              ? "bg-indigo-50 text-indigo-700 border-indigo-100"
                              : "bg-emerald-50 text-emerald-700 border-emerald-100"
                          }`}
                        >
                          {isCV ? "Công văn chung" : "Quyết định chung"}
                        </span>
                      </td>

                      <td className="px-4 py-2.5 whitespace-nowrap font-mono text-xs text-slate-500">
                        {ext}
                      </td>

                      <td className="px-4 py-2.5 whitespace-nowrap tabular-nums text-xs text-slate-500">
                        {formatSize(file.size)}
                      </td>

                      <td className="px-4 py-2.5 whitespace-nowrap tabular-nums text-xs text-slate-600">
                        {file.createdTime
                          ? new Date(file.createdTime).toLocaleString("vi-VN")
                          : "—"}
                      </td>

                      <td className="px-4 py-2.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          <a
                            href={file.webViewLink}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 h-7 px-2.5 rounded-md text-xs font-semibold bg-slate-100 text-slate-700 border border-slate-200 hover:bg-slate-200 whitespace-nowrap"
                          >
                            <ExternalLink className="w-3 h-3 shrink-0" />
                            Mở xem
                          </a>
                          <a
                            href={file.webViewLink}
                            download={file.name}
                            className="inline-flex items-center gap-1 h-7 px-2 rounded-md text-xs font-semibold bg-white text-slate-700 border border-slate-200 hover:bg-slate-50 whitespace-nowrap"
                            title="Tải xuống máy"
                          >
                            <Download className="w-3 h-3 shrink-0" />
                            Tải
                          </a>
                          <button
                            type="button"
                            onClick={() => handleDelete(file)}
                            className="inline-flex items-center justify-center h-7 w-7 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-md cursor-pointer"
                            title="Xóa tài liệu"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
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
