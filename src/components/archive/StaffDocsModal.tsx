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

interface StaffDocsModalProps {
  isOpen: boolean;
  onClose: () => void;
  staff: any | null;
  onUpdate?: () => void;
}

const STAFF_GROUPS: ArchiveGroupTab[] = [
  {
    id: "staff_docs",
    label: "Hồ sơ Nhân viên",
    docTypes: [
      "Sơ yếu lý lịch",
      "Đơn xin việc",
      "Giấy khám sức khỏe",
      "Hợp đồng lao động",
    ],
    accept: ".pdf,.png,.jpg,.jpeg,.webp",
  },
];

export default function StaffDocsModal({
  isOpen,
  onClose,
  staff,
  onUpdate,
}: StaffDocsModalProps) {
  const [docs, setDocs] = useState<TeacherDocRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [uploadingType, setUploadingType] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen && staff) {
      setLoading(true);
      setAvatarUrl(staff.Avatar || null);
      getTeacherDocs(staff.Id)
        .then((res) => setDocs(res))
        .finally(() => setLoading(false));
    }
  }, [isOpen, staff]);

  const badges = useMemo(() => {
    if (!staff) return [];
    const list = ["Nhân viên"];
    if (staff.TrungTam) list.push(staff.TrungTam);
    return list;
  }, [staff]);

  if (!isOpen || !staff) return null;

  const handleUploadFiles = async (docType: string, files: File[]) => {
    setUploadingType(docType);
    try {
      for (const file of files) {
        const formData = new FormData();
        formData.append("file", file);
        formData.append("objectId", `NV_${staff.HoTen}`);
        formData.append("docType", docType);

        const res = await fetch("/api/upload", {
          method: "POST",
          body: formData,
        });
        const data = await res.json();
        if (data.success && data.webViewLink) {
          await saveTeacherDoc(staff.Id, docType, data.webViewLink);
        } else {
          alert("Tải tệp thất bại: " + (data.error || "Không xác định"));
        }
      }
      const updatedDocs = await getTeacherDocs(staff.Id);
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
      const updatedDocs = await getTeacherDocs(staff.Id);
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
      formData.append("objectId", `NV_${staff.HoTen}`);
      formData.append("docType", "Avatar");

      const res = await fetch("/api/upload", {
        method: "POST",
        body: formData,
      });
      const data = await res.json();
      const finalUrl =
        data.thumbnailLink || data.webViewLink || data.webContentLink;
      if (data.success && finalUrl) {
        await updateTeacherAvatar(staff.Id, finalUrl);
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
    `CCCD: ${staff.CCCD || "Chưa cập nhật"}`,
    staff.SDT ? `SĐT: ${staff.SDT}` : null,
  ].filter(Boolean);

  return (
    <ArchiveWorkspaceModal
      isOpen={isOpen}
      onClose={onClose}
      title={staff.HoTen || "Nhân viên"}
      subtitle={subtitleParts.join(" • ")}
      badges={badges}
      avatar={{
        url: avatarUrl,
        fallbackInitial: (staff.HoTen || "N").charAt(0).toUpperCase(),
        uploading: uploadingType === "Avatar",
        onUploadAvatar: handleAvatarUpload,
      }}
      groups={STAFF_GROUPS}
      docs={docs}
      loading={loading}
      uploadingType={uploadingType}
      deletingId={deletingId}
      onUploadFiles={handleUploadFiles}
      onDeleteDoc={handleDeleteDoc}
    />
  );
}
