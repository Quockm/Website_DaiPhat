"use client";

import { useEffect, useMemo, useState } from "react";
import {
  getTeacherDocs,
  saveTeacherDoc,
  deleteTeacherDoc,
  TeacherDocRecord,
} from "@/actions/archive";
import { updateTeacherAvatar } from "@/actions/teachers";
import ArchiveWorkspaceModal, { ArchiveGroupTab } from "./ArchiveWorkspaceModal";

interface TeacherDocsModalProps {
  isOpen: boolean;
  onClose: () => void;
  teacher: any | null;
  onUpdate?: () => void;
}

const TEACHER_GROUPS: ArchiveGroupTab[] = [
  {
    id: "teacher_docs",
    label: "Hồ sơ Giáo viên",
    docTypes: [
      "CCCD",
      "GPLX",
      "Bằng tốt nghiệp",
      "NVSP",
      "GVTH",
      "Sơ yếu lý lịch",
      "Đơn xin việc",
      "Giấy khám sức khỏe",
      "Hợp đồng lao động",
    ],
    accept: ".pdf,.png,.jpg,.jpeg,.webp",
  },
];

export default function TeacherDocsModal({
  isOpen,
  onClose,
  teacher,
  onUpdate,
}: TeacherDocsModalProps) {
  const [docs, setDocs] = useState<TeacherDocRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [uploadingType, setUploadingType] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen && teacher) {
      setLoading(true);
      setAvatarUrl(teacher.Avatar || null);
      getTeacherDocs(teacher.Id)
        .then((res) => setDocs(res))
        .finally(() => setLoading(false));
    }
  }, [isOpen, teacher]);

  const badges = useMemo(() => {
    if (!teacher) return [];
    const list: string[] = [];
    if (teacher.HangGVTH) list.push(`GVTH: ${teacher.HangGVTH}`);
    else if (teacher.HangGPLX) list.push(`GPLX: ${teacher.HangGPLX}`);
    if (teacher.TrungTam) list.push(teacher.TrungTam);
    return list;
  }, [teacher]);

  if (!isOpen || !teacher) return null;

  const handleUploadFiles = async (docType: string, files: File[]) => {
    setUploadingType(docType);
    try {
      for (const file of files) {
        const formData = new FormData();
        formData.append("file", file);
        formData.append("objectId", `GV_${teacher.HoTen}`);
        formData.append("docType", docType);

        const res = await fetch("/api/upload", {
          method: "POST",
          body: formData,
        });
        const data = await res.json();
        if (data.success && data.webViewLink) {
          await saveTeacherDoc(teacher.Id, docType, data.webViewLink);
        } else {
          alert("Tải tệp thất bại: " + (data.error || "Không xác định"));
        }
      }
      const updatedDocs = await getTeacherDocs(teacher.Id);
      setDocs(updatedDocs);
      onUpdate?.();
    } catch (err) {
      console.error(err);
      alert("Lỗi tải tệp lên hệ thống lưu trữ.");
    } finally {
      setUploadingType(null);
    }
  };

  const handleDeleteDoc = async (docId: number) => {
    if (!confirm("Xác nhận xóa tệp hồ sơ này khỏi hệ thống lưu trữ?")) return;
    setDeletingId(docId);
    try {
      await deleteTeacherDoc(docId);
      const updatedDocs = await getTeacherDocs(teacher.Id);
      setDocs(updatedDocs);
      onUpdate?.();
    } catch (err) {
      console.error(err);
      alert("Lỗi khi xóa tệp hồ sơ.");
    } finally {
      setDeletingId(null);
    }
  };

  const handleAvatarUpload = async (file: File) => {
    setUploadingType("Avatar");
    try {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("objectId", `GV_${teacher.HoTen}`);
      formData.append("docType", "Avatar");

      const res = await fetch("/api/upload", {
        method: "POST",
        body: formData,
      });
      const data = await res.json();
      const finalUrl =
        data.thumbnailLink || data.webViewLink || data.webContentLink;
      if (data.success && finalUrl) {
        await updateTeacherAvatar(teacher.Id, finalUrl);
        setAvatarUrl(finalUrl);
        onUpdate?.();
      } else {
        alert("Tải ảnh đại diện thất bại: " + (data.error || "Không xác định"));
      }
    } catch (err) {
      console.error(err);
      alert("Lỗi tải ảnh đại diện.");
    } finally {
      setUploadingType(null);
    }
  };

  const subtitleParts = [
    `CCCD: ${teacher.CCCD || "Chưa cập nhật"}`,
    teacher.SDT ? `SĐT: ${teacher.SDT}` : null,
  ].filter(Boolean);

  return (
    <ArchiveWorkspaceModal
      isOpen={isOpen}
      onClose={onClose}
      title={teacher.HoTen || "Giáo viên"}
      subtitle={subtitleParts.join(" • ")}
      badges={badges}
      avatar={{
        url: avatarUrl,
        fallbackInitial: (teacher.HoTen || "G").charAt(0).toUpperCase(),
        uploading: uploadingType === "Avatar",
        onUploadAvatar: handleAvatarUpload,
      }}
      groups={TEACHER_GROUPS}
      docs={docs}
      loading={loading}
      uploadingType={uploadingType}
      deletingId={deletingId}
      onUploadFiles={handleUploadFiles}
      onDeleteDoc={handleDeleteDoc}
    />
  );
}
