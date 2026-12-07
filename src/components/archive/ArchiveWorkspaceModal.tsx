"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  X,
  Upload,
  FileText,
  Image as ImageIcon,
  CheckCircle2,
  Loader2,
  Trash2,
  Download,
  ExternalLink,
  ZoomIn,
  ZoomOut,
  RotateCw,
  Maximize2,
  FolderOpen,
  Camera,
  ChevronLeft,
  ChevronRight,
  HardDrive,
} from "lucide-react";
import { toDmyDash } from "@/lib/date-utils";

export interface ArchiveDocItem {
  Id: number;
  LoaiHoSo: string;
  FileUrl: string;
  UploadedAt: string;
}

export interface ArchiveGroupTab {
  id: string;
  label: string;
  docTypes: string[];
  accept?: string;
  isImageGroup?: boolean;
}

interface ArchiveWorkspaceModalProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  badges?: string[];
  headerIcon?: React.ReactNode;
  avatar?: {
    url: string | null;
    fallbackInitial: string;
    uploading?: boolean;
    onUploadAvatar: (file: File) => Promise<void>;
  };
  groups: ArchiveGroupTab[];
  initialGroupId?: string;
  docs: ArchiveDocItem[];
  loading: boolean;
  uploadingType: string | null;
  deletingId?: number | null;
  onUploadFiles: (docType: string, files: File[]) => Promise<void>;
  onDeleteDoc: (docId: number) => Promise<void>;
}

function resolveDisplayUrl(rawUrl: string): string {
  if (!rawUrl) return "";
  if (rawUrl.includes("drive.google.com")) {
    return `/api/proxy-image?url=${encodeURIComponent(rawUrl)}`;
  }
  return rawUrl;
}

function buildDownloadUrl(rawUrl: string): string {
  if (!rawUrl) return "";
  if (rawUrl.startsWith("/api/files/")) {
    return rawUrl.includes("?") ? `${rawUrl}&download=1` : `${rawUrl}?download=1`;
  }
  return rawUrl;
}

function detectFileKind(url: string): "pdf" | "image" | "other" {
  const clean = (url || "").split("?")[0].split("#")[0].toLowerCase();
  if (clean.endsWith(".pdf")) return "pdf";
  if (/\.(jpg|jpeg|png|webp|gif|bmp|svg)$/.test(clean)) return "image";
  if (url.includes("drive.google.com")) return "image";
  return "other";
}

function extractReadableFileName(url: string): string {
  if (!url) return "Tệp đính kèm";
  try {
    const clean = decodeURIComponent(url.split("?")[0]);
    const base = clean.split("/").pop() || clean;
    // Rút gọn tiền tố timestamp dài nếu có (VD: GV_..._1784263837937_TenGoc.pdf -> TenGoc.pdf)
    const afterTs = base.match(/_\d{12,15}_(.+)$/);
    if (afterTs?.[1]) return afterTs[1];
    const doubleUnder = base.match(/^\d{10,15}__(.+)$/);
    if (doubleUnder?.[1]) return doubleUnder[1];
    return base;
  } catch {
    return url.split("/").pop() || "Tệp đính kèm";
  }
}

function formatUploadDate(val?: string): string {
  if (!val) return "";
  const d = new Date(val);
  if (!isNaN(d.getTime())) return toDmyDash(d, false);
  return toDmyDash(val, true);
}

export default function ArchiveWorkspaceModal({
  isOpen,
  onClose,
  title,
  subtitle,
  badges = [],
  headerIcon,
  avatar,
  groups,
  initialGroupId,
  docs,
  loading,
  uploadingType,
  deletingId = null,
  onUploadFiles,
  onDeleteDoc,
}: ArchiveWorkspaceModalProps) {
  const [activeGroupId, setActiveGroupId] = useState<string>(
    initialGroupId || groups[0]?.id || "default"
  );
  const [selectedCategory, setSelectedCategory] = useState<string>("");
  const [selectedDocId, setSelectedDocId] = useState<number | null>(null);
  const [zoom, setZoom] = useState<number>(1);
  const [rotation, setRotation] = useState<number>(0);
  const [dragOver, setDragOver] = useState<boolean>(false);

  const viewerFileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen) {
      const targetGroup =
        groups.find((g) => g.id === initialGroupId) || groups[0];
      if (targetGroup) {
        setActiveGroupId(targetGroup.id);
      }
    }
  }, [isOpen, initialGroupId, groups]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, onClose]);

  const activeGroup = useMemo(
    () => groups.find((g) => g.id === activeGroupId) || groups[0],
    [groups, activeGroupId]
  );

  const activeDocTypes = activeGroup?.docTypes || [];

  // Tự động chọn hạng mục có tệp đầu tiên (hoặc hạng mục đầu tiên) khi mở modal / đổi tab
  useEffect(() => {
    if (!isOpen || !activeGroup) return;
    if (selectedCategory && activeGroup.docTypes.includes(selectedCategory)) {
      const catDocs = docs.filter((d) => d.LoaiHoSo === selectedCategory);
      if (catDocs.length > 0 && !catDocs.some((d) => d.Id === selectedDocId)) {
        setSelectedDocId(catDocs[0].Id);
      } else if (catDocs.length === 0) {
        setSelectedDocId(null);
      }
      return;
    }

    const firstWithFile = activeGroup.docTypes.find((t) =>
      docs.some((d) => d.LoaiHoSo === t)
    );
    const chosenCat = firstWithFile || activeGroup.docTypes[0] || "";
    setSelectedCategory(chosenCat);
    const firstDoc = docs.find((d) => d.LoaiHoSo === chosenCat);
    setSelectedDocId(firstDoc ? firstDoc.Id : null);
  }, [isOpen, activeGroup, docs, selectedCategory, selectedDocId]);

  useEffect(() => {
    setZoom(1);
    setRotation(0);
  }, [selectedDocId, selectedCategory]);

  if (!isOpen) return null;

  const completedCount = activeDocTypes.filter((t) =>
    docs.some((d) => d.LoaiHoSo === t)
  ).length;
  const totalRequired = activeDocTypes.length;
  const isAllComplete = totalRequired > 0 && completedCount >= totalRequired;

  const currentCategoryDocs = docs.filter(
    (d) => d.LoaiHoSo === selectedCategory
  );
  const activeDoc =
    currentCategoryDocs.find((d) => d.Id === selectedDocId) ||
    currentCategoryDocs[0] ||
    null;
  const activeDocIndex = activeDoc
    ? currentCategoryDocs.findIndex((d) => d.Id === activeDoc.Id)
    : -1;

  const fileKind = activeDoc ? detectFileKind(activeDoc.FileUrl) : "other";
  const displayUrl = activeDoc ? resolveDisplayUrl(activeDoc.FileUrl) : "";
  const downloadUrl = activeDoc ? buildDownloadUrl(activeDoc.FileUrl) : "";
  const acceptAttr =
    activeGroup?.accept || ".pdf,.png,.jpg,.jpeg,.webp,image/*,application/pdf";

  const handleSelectCategory = (cat: string) => {
    setSelectedCategory(cat);
    const catDocs = docs.filter((d) => d.LoaiHoSo === cat);
    setSelectedDocId(catDocs[0]?.Id ?? null);
  };

  const handleDropFiles = async (e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    if (!selectedCategory || uploadingType) return;
    const files = Array.from(e.dataTransfer.files || []);
    if (files.length > 0) {
      await onUploadFiles(selectedCategory, files);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-2.5 sm:p-4 bg-slate-950/55 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-2xl border border-slate-200/90 shadow-[0_24px_64px_-12px_rgba(15,23,42,0.35)] w-full max-w-6xl h-[90vh] max-h-[860px] overflow-hidden flex flex-col animate-ui-in"
        onClick={(e) => e.stopPropagation()}
      >
        {/* HEADER ĐỒNG NHẤT TOÀN HỆ THỐNG */}
        <div className="px-4 sm:px-6 py-3.5 bg-slate-50/85 border-b border-slate-200/85 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3.5 min-w-0">
            {avatar ? (
              <div className="relative group shrink-0">
                {avatar.url ? (
                  <img
                    src={resolveDisplayUrl(avatar.url)}
                    alt={title}
                    className="w-11 h-11 rounded-xl object-cover border border-slate-200 shadow-2xs bg-white"
                  />
                ) : (
                  <div className="w-11 h-11 rounded-xl bg-indigo-600 text-white flex items-center justify-center font-bold text-base shadow-2xs">
                    {avatar.fallbackInitial}
                  </div>
                )}
                <label
                  className={`absolute inset-0 bg-slate-900/55 text-white rounded-xl flex items-center justify-center cursor-pointer opacity-0 group-hover:opacity-100 transition-opacity ${
                    avatar.uploading ? "opacity-100" : ""
                  }`}
                  title="Đổi ảnh đại diện"
                >
                  {avatar.uploading ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Camera className="w-4 h-4" />
                  )}
                  <input
                    type="file"
                    className="hidden"
                    accept="image/png,image/jpeg,image/webp"
                    disabled={avatar.uploading}
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      e.target.value = "";
                      if (f) avatar.onUploadAvatar(f);
                    }}
                  />
                </label>
              </div>
            ) : (
              headerIcon && (
                <div className="w-11 h-11 rounded-xl bg-indigo-600 text-white flex items-center justify-center shadow-2xs shrink-0">
                  {headerIcon}
                </div>
              )
            )}

            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base sm:text-lg font-bold text-slate-900 truncate leading-snug">
                  {title}
                </h2>
                {badges.map((b, idx) => (
                  <span
                    key={idx}
                    className="inline-flex items-center px-2 py-0.5 rounded-md text-xs font-semibold bg-white border border-slate-200 text-slate-700 whitespace-nowrap"
                  >
                    {b}
                  </span>
                ))}
              </div>
              {subtitle && (
                <p className="text-xs text-slate-500 mt-0.5 truncate">
                  {subtitle}
                </p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2.5 ml-auto shrink-0">
            {/* Chuyển nhóm hồ sơ nếu có nhiều nhóm (VD: Giấy tờ xe <-> Hình ảnh xe) */}
            {groups.length > 1 && (
              <div className="inline-flex items-center p-0.5 rounded-xl bg-slate-200/70 border border-slate-200">
                {groups.map((g) => {
                  const gDone = g.docTypes.filter((t) =>
                    docs.some((d) => d.LoaiHoSo === t)
                  ).length;
                  const active = g.id === activeGroup?.id;
                  return (
                    <button
                      key={g.id}
                      type="button"
                      onClick={() => {
                        setActiveGroupId(g.id);
                        const firstWithDoc = g.docTypes.find((t) =>
                          docs.some((d) => d.LoaiHoSo === t)
                        );
                        const nextCat = firstWithDoc || g.docTypes[0] || "";
                        setSelectedCategory(nextCat);
                        const nextDoc = docs.find((d) => d.LoaiHoSo === nextCat);
                        setSelectedDocId(nextDoc?.Id ?? null);
                      }}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer whitespace-nowrap flex items-center gap-1.5 ${
                        active
                          ? "bg-white text-indigo-700 shadow-2xs"
                          : "text-slate-600 hover:text-slate-900"
                      }`}
                    >
                      <span>{g.label}</span>
                      <span
                        className={`px-1.5 py-0.2 rounded text-[11px] font-bold tabular-nums ${
                          gDone >= g.docTypes.length
                            ? "bg-emerald-100 text-emerald-700"
                            : "bg-slate-100 text-slate-600"
                        }`}
                      >
                        {gDone}/{g.docTypes.length}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}

            {/* Trạng thái hoàn thành */}
            <div
              className={`hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-bold tabular-nums whitespace-nowrap ${
                isAllComplete
                  ? "bg-emerald-50 border-emerald-200 text-emerald-700"
                  : completedCount > 0
                    ? "bg-amber-50 border-amber-200 text-amber-700"
                    : "bg-white border-slate-200 text-slate-600"
              }`}
            >
              <CheckCircle2
                className={`w-3.5 h-3.5 shrink-0 ${
                  isAllComplete
                    ? "text-emerald-600"
                    : completedCount > 0
                      ? "text-amber-500"
                      : "text-slate-400"
                }`}
              />
              <span>
                Đã lưu NAS: {completedCount}/{totalRequired} mục
              </span>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 transition-colors cursor-pointer"
              title="Đóng (ESC)"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* BODY 2 CỘT: DANH MỤC BÊN TRÁI + KHUNG XEM TRỰC TIẾP BÊN PHẢI */}
        {loading ? (
          <div className="flex-1 flex flex-col items-center justify-center gap-2.5 bg-slate-50/40">
            <Loader2 className="w-7 h-7 animate-spin text-indigo-600" />
            <span className="text-xs font-medium text-slate-500">
              Đang tải hồ sơ từ hệ thống lưu trữ NAS...
            </span>
          </div>
        ) : (
          <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-[330px_1fr] divide-y lg:divide-y-0 lg:divide-x divide-slate-200 overflow-hidden">
            {/* CỘT TRÁI: DANH MỤC HỒ SƠ */}
            <div className="flex flex-col min-h-0 bg-slate-50/50 overflow-hidden">
              <div className="px-4 py-2.5 border-b border-slate-200/80 bg-white flex items-center justify-between shrink-0">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Danh mục hồ sơ ({totalRequired})
                </span>
                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-400">
                  <HardDrive className="w-3 h-3 text-indigo-500" />
                  NAS Trực tuyến
                </span>
              </div>

              <div className="flex-1 overflow-y-auto p-2.5 space-y-1.5">
                {activeDocTypes.map((docType, index) => {
                  const catDocs = docs.filter((d) => d.LoaiHoSo === docType);
                  const hasFiles = catDocs.length > 0;
                  const isSelected = selectedCategory === docType;
                  const isUploadingThis = uploadingType === docType;
                  const inputId = `archive-upload-${activeGroup?.id}-${index}`;

                  return (
                    <div
                      key={docType}
                      onClick={() => handleSelectCategory(docType)}
                      className={`group rounded-xl border p-2.5 transition-all cursor-pointer ${
                        isSelected
                          ? "bg-indigo-50/80 border-indigo-300 shadow-2xs"
                          : hasFiles
                            ? "bg-white border-slate-200/90 hover:border-indigo-200 hover:bg-slate-50/70"
                            : "bg-white/75 border-slate-200/75 hover:border-slate-300 hover:bg-white"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div
                            className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 border ${
                              hasFiles
                                ? "bg-emerald-50 border-emerald-200 text-emerald-600"
                                : isSelected
                                  ? "bg-indigo-100/80 border-indigo-200 text-indigo-600"
                                  : "bg-slate-100 border-slate-200/70 text-slate-400"
                            }`}
                          >
                            {hasFiles ? (
                              <CheckCircle2 className="w-4 h-4" />
                            ) : activeGroup?.isImageGroup ? (
                              <ImageIcon className="w-4 h-4" />
                            ) : (
                              <FileText className="w-4 h-4" />
                            )}
                          </div>

                          <div className="min-w-0">
                            <p
                              className={`text-xs sm:text-[13px] font-semibold truncate leading-snug ${
                                isSelected ? "text-indigo-950" : "text-slate-800"
                              }`}
                            >
                              {docType}
                            </p>
                            <p className="text-[11px] text-slate-500 tabular-nums truncate">
                              {hasFiles
                                ? `${catDocs.length} tệp • ${formatUploadDate(
                                    catDocs[0].UploadedAt
                                  )}`
                                : "Chưa có tệp"}
                            </p>
                          </div>
                        </div>

                        <div
                          className="shrink-0"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <input
                            type="file"
                            id={inputId}
                            multiple
                            accept={acceptAttr}
                            disabled={Boolean(uploadingType)}
                            className="hidden"
                            onChange={async (e) => {
                              const files = e.target.files
                                ? Array.from(e.target.files)
                                : [];
                              e.target.value = "";
                              if (files.length > 0) {
                                setSelectedCategory(docType);
                                await onUploadFiles(docType, files);
                              }
                            }}
                          />
                          <label
                            htmlFor={inputId}
                            className={`inline-flex items-center gap-1 h-7 px-2.5 rounded-lg text-[11px] font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                              hasFiles
                                ? "bg-white border border-slate-200 text-slate-700 hover:border-indigo-300 hover:text-indigo-700"
                                : "bg-indigo-600 text-white hover:bg-indigo-700 shadow-2xs"
                            } ${uploadingType ? "opacity-50 pointer-events-none" : ""}`}
                            title={`Tải tệp ${docType} lên NAS`}
                          >
                            {isUploadingThis ? (
                              <Loader2 className="w-3 h-3 animate-spin" />
                            ) : (
                              <Upload className="w-3 h-3 shrink-0" />
                            )}
                            <span>{hasFiles ? "Thêm" : "Tải lên"}</span>
                          </label>
                        </div>
                      </div>

                      {/* Nếu hạng mục đang chọn có nhiều tệp, hiển thị danh sách tệp con gọn gàng */}
                      {isSelected && catDocs.length > 1 && (
                        <div
                          className="mt-2 pt-2 border-t border-indigo-200/60 flex flex-wrap gap-1.5"
                          onClick={(e) => e.stopPropagation()}
                        >
                          {catDocs.map((d, idx) => {
                            const activeSub = activeDoc?.Id === d.Id;
                            return (
                              <button
                                key={d.Id}
                                type="button"
                                onClick={() => setSelectedDocId(d.Id)}
                                className={`px-2 py-0.5 rounded-md text-[11px] font-semibold transition-colors cursor-pointer truncate max-w-[140px] ${
                                  activeSub
                                    ? "bg-indigo-600 text-white shadow-2xs"
                                    : "bg-white text-slate-600 border border-slate-200 hover:border-indigo-300"
                                }`}
                                title={extractReadableFileName(d.FileUrl)}
                              >
                                #{idx + 1} {extractReadableFileName(d.FileUrl)}
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* CỘT PHẢI: KHUNG XEM TRỰC TIẾP TRÊN WEB (PDF / IMAGE NAS VIEWER) */}
            <div
              className="flex flex-col min-h-0 bg-slate-100/70 relative overflow-hidden"
              onDragOver={(e) => {
                e.preventDefault();
                setDragOver(true);
              }}
              onDragLeave={() => setDragOver(false)}
              onDrop={handleDropFiles}
            >
              {/* Thanh công cụ xem tệp */}
              <div className="min-h-11 px-3.5 py-2 bg-white border-b border-slate-200/90 flex flex-wrap items-center justify-between gap-2 shrink-0">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="inline-flex items-center px-2.5 py-0.5 rounded-md text-xs font-bold bg-indigo-50 text-indigo-700 border border-indigo-200/80 whitespace-nowrap">
                    {selectedCategory || "Hồ sơ"}
                  </span>

                  {activeDoc && (
                    <>
                      <span
                        className="text-xs font-medium text-slate-600 truncate max-w-[220px] sm:max-w-[300px]"
                        title={extractReadableFileName(activeDoc.FileUrl)}
                      >
                        {extractReadableFileName(activeDoc.FileUrl)}
                      </span>
                      <span className="hidden md:inline text-[11px] text-slate-400 tabular-nums whitespace-nowrap">
                        • {formatUploadDate(activeDoc.UploadedAt)}
                      </span>
                    </>
                  )}

                  {currentCategoryDocs.length > 1 && activeDocIndex >= 0 && (
                    <div className="inline-flex items-center gap-1 ml-1 bg-slate-100 rounded-lg p-0.5 border border-slate-200">
                      <button
                        type="button"
                        disabled={activeDocIndex <= 0}
                        onClick={() =>
                          setSelectedDocId(
                            currentCategoryDocs[activeDocIndex - 1]?.Id ?? null
                          )
                        }
                        className="p-1 rounded text-slate-600 hover:bg-white disabled:opacity-35 cursor-pointer"
                        title="Tệp trước"
                      >
                        <ChevronLeft className="w-3.5 h-3.5" />
                      </button>
                      <span className="text-[11px] font-bold text-slate-700 px-1 tabular-nums">
                        {activeDocIndex + 1}/{currentCategoryDocs.length}
                      </span>
                      <button
                        type="button"
                        disabled={
                          activeDocIndex >= currentCategoryDocs.length - 1
                        }
                        onClick={() =>
                          setSelectedDocId(
                            currentCategoryDocs[activeDocIndex + 1]?.Id ?? null
                          )
                        }
                        className="p-1 rounded text-slate-600 hover:bg-white disabled:opacity-35 cursor-pointer"
                        title="Tệp tiếp theo"
                      >
                        <ChevronRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>

                {/* Các nút điều khiển Phóng to / Xoay / Tải về / Xóa */}
                <div className="flex items-center gap-1.5 ml-auto shrink-0">
                  <input
                    ref={viewerFileInputRef}
                    type="file"
                    multiple
                    accept={acceptAttr}
                    className="hidden"
                    onChange={async (e) => {
                      const files = e.target.files
                        ? Array.from(e.target.files)
                        : [];
                      e.target.value = "";
                      if (files.length > 0 && selectedCategory) {
                        await onUploadFiles(selectedCategory, files);
                      }
                    }}
                  />

                  {activeDoc && fileKind === "image" && (
                    <div className="inline-flex items-center bg-slate-100 rounded-lg p-0.5 border border-slate-200 mr-1">
                      <button
                        type="button"
                        onClick={() =>
                          setZoom((z) => Math.max(0.5, +(z - 0.25).toFixed(2)))
                        }
                        className="p-1 rounded text-slate-600 hover:bg-white hover:text-slate-900 cursor-pointer"
                        title="Thu nhỏ"
                      >
                        <ZoomOut className="w-3.5 h-3.5" />
                      </button>
                      <span className="px-1.5 text-[11px] font-semibold text-slate-700 tabular-nums">
                        {Math.round(zoom * 100)}%
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setZoom((z) => Math.min(3, +(z + 0.25).toFixed(2)))
                        }
                        className="p-1 rounded text-slate-600 hover:bg-white hover:text-slate-900 cursor-pointer"
                        title="Phóng to"
                      >
                        <ZoomIn className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setRotation((r) => (r + 90) % 360)}
                        className="p-1 rounded text-slate-600 hover:bg-white hover:text-slate-900 cursor-pointer"
                        title="Xoay ảnh 90°"
                      >
                        <RotateCw className="w-3.5 h-3.5" />
                      </button>
                      {(zoom !== 1 || rotation !== 0) && (
                        <button
                          type="button"
                          onClick={() => {
                            setZoom(1);
                            setRotation(0);
                          }}
                          className="p-1 rounded text-indigo-600 hover:bg-white cursor-pointer"
                          title="Đặt lại kích thước"
                        >
                          <Maximize2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  )}

                  {activeDoc && (
                    <>
                      <a
                        href={downloadUrl}
                        download
                        className="inline-flex items-center gap-1 h-7 px-2.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold transition-colors whitespace-nowrap"
                        title="Tải tệp từ NAS về máy"
                      >
                        <Download className="w-3.5 h-3.5 shrink-0" />
                        <span className="hidden sm:inline">Tải về</span>
                      </a>

                      <a
                        href={displayUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center justify-center h-7 w-7 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 transition-colors"
                        title="Mở toàn màn hình ở tab mới"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>

                      <button
                        type="button"
                        disabled={deletingId === activeDoc.Id}
                        onClick={() => onDeleteDoc(activeDoc.Id)}
                        className="inline-flex items-center gap-1 h-7 px-2.5 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-600 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap disabled:opacity-50"
                        title="Xóa tệp này khỏi hồ sơ"
                      >
                        {deletingId === activeDoc.Id ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Trash2 className="w-3.5 h-3.5 shrink-0" />
                        )}
                        <span className="hidden sm:inline">Xóa</span>
                      </button>
                    </>
                  )}
                </div>
              </div>

              {/* VÙNG HIỂN THỊ NỘI DUNG TỆP TRỰC TIẾP */}
              <div className="flex-1 min-h-0 relative overflow-auto flex items-center justify-center p-3 sm:p-4">
                {dragOver && (
                  <div className="absolute inset-3 z-20 rounded-2xl border-2 border-dashed border-indigo-500 bg-indigo-50/90 backdrop-blur-[1px] flex flex-col items-center justify-center gap-2 pointer-events-none">
                    <Upload className="w-8 h-8 text-indigo-600" />
                    <p className="text-sm font-bold text-indigo-900">
                      Thả tệp vào đây để lưu vào mục &ldquo;{selectedCategory}&rdquo;
                    </p>
                  </div>
                )}

                {!activeDoc ? (
                  <div className="w-full max-w-md rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center shadow-2xs">
                    <div className="w-12 h-12 rounded-2xl bg-indigo-50 border border-indigo-100 text-indigo-600 flex items-center justify-center mx-auto mb-3">
                      <FolderOpen className="w-6 h-6" />
                    </div>
                    <h3 className="text-sm font-bold text-slate-900">
                      Chưa có tệp cho mục &ldquo;{selectedCategory}&rdquo;
                    </h3>
                    <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                      Kéo thả trực tiếp tệp PDF / Hình ảnh vào khung này hoặc bấm nút
                      bên dưới để tải lên hệ thống lưu trữ NAS.
                    </p>
                    <button
                      type="button"
                      disabled={Boolean(uploadingType)}
                      onClick={() => viewerFileInputRef.current?.click()}
                      className="mt-4 inline-flex items-center gap-1.5 h-9 px-4 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold shadow-xs transition-colors cursor-pointer disabled:opacity-50"
                    >
                      {uploadingType === selectedCategory ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <Upload className="w-4 h-4" />
                      )}
                      <span>Chọn tệp tải lên NAS</span>
                    </button>
                  </div>
                ) : fileKind === "pdf" ? (
                  <iframe
                    key={activeDoc.Id}
                    src={`${displayUrl}#toolbar=1&navpanes=0&view=FitH`}
                    title={`${selectedCategory} - ${extractReadableFileName(
                      activeDoc.FileUrl
                    )}`}
                    className="w-full h-full rounded-xl border border-slate-200 bg-white shadow-xs"
                  />
                ) : fileKind === "image" ? (
                  <div className="w-full h-full overflow-auto flex items-center justify-center rounded-xl bg-slate-900/[0.03] border border-slate-200/80 p-3">
                    <img
                      key={activeDoc.Id}
                      src={displayUrl}
                      alt={selectedCategory}
                      style={{
                        transform: `scale(${zoom}) rotate(${rotation}deg)`,
                        transformOrigin: "center center",
                      }}
                      className="max-w-full max-h-full object-contain rounded-lg shadow-sm transition-transform duration-150 bg-white"
                    />
                  </div>
                ) : (
                  <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-7 text-center shadow-xs">
                    <div className="w-12 h-12 rounded-2xl bg-slate-100 text-slate-600 flex items-center justify-center mx-auto mb-3">
                      <FileText className="w-6 h-6" />
                    </div>
                    <p className="text-sm font-bold text-slate-900 break-all">
                      {extractReadableFileName(activeDoc.FileUrl)}
                    </p>
                    <p className="text-xs text-slate-500 mt-1">
                      Định dạng tệp này không hỗ trợ nhúng trực tiếp, vui lòng tải về máy để mở.
                    </p>
                    <a
                      href={downloadUrl}
                      download
                      className="mt-4 inline-flex items-center gap-1.5 h-9 px-4 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold shadow-xs transition-colors"
                    >
                      <Download className="w-4 h-4" />
                      <span>Tải tệp từ NAS</span>
                    </a>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
