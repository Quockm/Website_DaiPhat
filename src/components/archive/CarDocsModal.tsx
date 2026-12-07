"use client";

import { useEffect, useMemo, useState } from "react";
import { Car } from "lucide-react";
import {
  getCarDocs,
  saveCarDoc,
  deleteCarDoc,
  CarDocRecord,
} from "@/actions/archive";
import ArchiveWorkspaceModal, { ArchiveGroupTab } from "./ArchiveWorkspaceModal";

interface CarDocsModalProps {
  isOpen: boolean;
  onClose: () => void;
  car: any | null;
  onUpdate?: () => void;
  initialMode?: "docs" | "images";
}

export const CAR_ARCHIVE_GROUPS: ArchiveGroupTab[] = [
  {
    id: "docs",
    label: "Giấy tờ xe",
    docTypes: [
      "Cà vẹt xe",
      "CCCD chủ xe",
      "Giấy chứng nhận đăng kiểm",
      "Giấy chứng nhận bảo hiểm",
      "Giấy thế chấp ngân hàng",
      "Hợp đồng thuê xe",
    ],
    accept: ".pdf,.png,.jpg,.jpeg,.webp",
  },
  {
    id: "images",
    label: "Hình ảnh & DAT",
    docTypes: [
      "Hình trước",
      "Hình sau",
      "Hình trái",
      "Hình phải",
      "Hình DAT",
    ],
    accept: "image/png,image/jpeg,image/webp,.jpg,.jpeg,.png,.webp",
    isImageGroup: true,
  },
];

export default function CarDocsModal({
  isOpen,
  onClose,
  car,
  onUpdate,
  initialMode = "docs",
}: CarDocsModalProps) {
  const [docs, setDocs] = useState<CarDocRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [uploadingType, setUploadingType] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<number | null>(null);

  useEffect(() => {
    if (isOpen && car) {
      setLoading(true);
      getCarDocs(car.Id)
        .then((res) => setDocs(res))
        .finally(() => setLoading(false));
    }
  }, [isOpen, car]);

  const badges = useMemo(() => {
    if (!car) return [];
    const list: string[] = [];
    if (car.HangDaoTao || car.HangXe) {
      list.push(car.HangDaoTao || car.HangXe);
    }
    if (car.NhanHieu) list.push(car.NhanHieu);
    if (car.TrungTam) list.push(car.TrungTam);
    return list;
  }, [car]);

  if (!isOpen || !car) return null;

  const handleUploadFiles = async (docType: string, files: File[]) => {
    setUploadingType(docType);
    try {
      for (const file of files) {
        const formData = new FormData();
        formData.append("file", file);
        formData.append("objectId", `XE_${car.BienSo}`);
        formData.append("docType", docType);

        const res = await fetch("/api/upload", {
          method: "POST",
          body: formData,
        });
        const data = await res.json();
        if (data.success && data.webViewLink) {
          await saveCarDoc(car.Id, docType, data.webViewLink);
        } else {
          alert("Tải tệp thất bại: " + (data.error || "Không xác định"));
        }
      }
      const updatedDocs = await getCarDocs(car.Id);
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
    if (!confirm("Xác nhận xóa tệp này khỏi hồ sơ phương tiện?")) return;
    setDeletingId(docId);
    try {
      await deleteCarDoc(docId);
      const updatedDocs = await getCarDocs(car.Id);
      setDocs(updatedDocs);
      onUpdate?.();
    } catch (err) {
      console.error(err);
      alert("Lỗi khi xóa tệp hồ sơ.");
    } finally {
      setDeletingId(null);
    }
  };

  const subtitleParts = [
    `Chủ xe: ${car.ChuXe || "Trung tâm"}`,
    car.HanGPTL ? `Hạn GPTL: ${car.HanGPTL}` : null,
    car.HanPhiDAT ? `Hạn DAT: ${car.HanPhiDAT}` : null,
  ].filter(Boolean);

  return (
    <ArchiveWorkspaceModal
      isOpen={isOpen}
      onClose={onClose}
      title={`Xe ${car.BienSo}`}
      subtitle={subtitleParts.join(" • ")}
      badges={badges}
      headerIcon={<Car className="w-5 h-5" />}
      groups={CAR_ARCHIVE_GROUPS}
      initialGroupId={initialMode}
      docs={docs}
      loading={loading}
      uploadingType={uploadingType}
      deletingId={deletingId}
      onUploadFiles={handleUploadFiles}
      onDeleteDoc={handleDeleteDoc}
    />
  );
}
