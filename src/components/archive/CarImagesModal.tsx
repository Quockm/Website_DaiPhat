"use client";

import { useEffect, useState } from "react";
import { Image as ImageIcon, X, Upload, FileText, CheckCircle2, Loader2, ExternalLink, Trash2 } from "lucide-react";
import { getCarDocs, saveCarDoc, deleteCarDoc, CarDocRecord } from "@/actions/archive";

interface CarImagesModalProps {
  isOpen: boolean;
  onClose: () => void;
  car: any | null;
  onUpdate?: () => void;
}

const DOC_TYPES = [
  "Hình trước",
  "Hình sau",
  "Hình trái",
  "Hình phải",
  "Hình DAT",
];

export default function CarImagesModal({ isOpen, onClose, car, onUpdate }: CarImagesModalProps) {
  const [docs, setDocs] = useState<CarDocRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [uploadingType, setUploadingType] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen && car) {
      setLoading(true);
      getCarDocs(car.Id).then((res) => {
        setDocs(res);
        setLoading(false);
      });
    }
  }, [isOpen, car]);

  if (!isOpen || !car) return null;

  const handleUpload = async (docType: string, file: File) => {
    setUploadingType(docType);
    try {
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
        // Save to DB
        await saveCarDoc(car.Id, docType, data.webViewLink);
        
        // Refresh docs
        const updatedDocs = await getCarDocs(car.Id);
        setDocs(updatedDocs);
        if (onUpdate) onUpdate();
      } else {
        alert("Upload thất bại: " + data.error);
      }
    } catch (error) {
      console.error(error);
      alert("Lỗi upload file");
    } finally {
      setUploadingType(null);
    }
  };

  const handleDelete = async (docId: number) => {
    if (!confirm("Bạn có chắc chắn muốn xóa file này?")) return;
    try {
      setLoading(true);
      await deleteCarDoc(docId);
      const updatedDocs = await getCarDocs(car.Id);
      setDocs(updatedDocs);
      if (onUpdate) onUpdate();
    } catch (error) {
      console.error(error);
      alert("Lỗi khi xóa file");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm">
      <div className="bg-white rounded-xl border border-slate-200 shadow-2xl w-full max-w-3xl overflow-hidden flex flex-col max-h-[90vh]">
        <div className="bg-slate-50 border-b border-slate-200 px-6 py-4 flex justify-between items-center shrink-0">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-lg bg-indigo-50 text-indigo-600 border border-indigo-100 shrink-0">
              <ImageIcon className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-slate-800">Hình ảnh Phương tiện</h2>
              <p className="text-xs sm:text-sm text-slate-500">Biển số: <span className="font-semibold text-slate-700 whitespace-nowrap">{car.BienSo}</span> - {car.HangXe || "Chưa cập nhật hãng xe"}</p>
            </div>
          </div>
          <button onClick={onClose} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700 transition-colors">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 bg-white overflow-y-auto flex-1">
          {loading ? (
            <div className="flex justify-center items-center h-40">
              <Loader2 className="w-8 h-8 animate-spin text-indigo-600" />
            </div>
          ) : (
            <div className="space-y-3">
              {DOC_TYPES.map((type) => {
                const categoryDocs = docs.filter(d => d.LoaiHoSo === type);
                const isUploading = uploadingType === type;

                return (
                  <div key={type} className="flex flex-col p-3.5 border border-slate-200 rounded-xl hover:border-indigo-300 transition-colors bg-white gap-3">
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <div className={`p-2 rounded-lg ${categoryDocs.length > 0 ? 'bg-emerald-50 border border-emerald-100' : 'bg-slate-100'}`}>
                          <ImageIcon className={`w-5 h-5 ${categoryDocs.length > 0 ? 'text-emerald-600' : 'text-slate-400'}`} />
                        </div>
                        <div>
                          <p className="font-bold text-sm text-slate-800">{type}</p>
                          <p className="text-xs text-slate-500">
                            {categoryDocs.length > 0 ? `Đã có ${categoryDocs.length} hình ảnh` : "Chưa có hình ảnh"}
                          </p>
                        </div>
                      </div>

                      <div className="relative shrink-0">
                        <input 
                          type="file" 
                          id={`file-${type}`}
                          className="hidden" 
                          accept="image/png,image/jpeg,image/jpg"
                          onChange={(e) => {
                            if (e.target.files && e.target.files[0]) {
                              handleUpload(type, e.target.files[0]);
                            }
                          }}
                          disabled={isUploading}
                        />
                        <label 
                          htmlFor={`file-${type}`}
                          className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-lg transition-colors cursor-pointer shadow-xs whitespace-nowrap
                            bg-indigo-600 text-white hover:bg-indigo-700
                            ${isUploading ? 'opacity-50 cursor-not-allowed' : ''}
                          `}
                        >
                          {isUploading ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <><Upload className="w-3.5 h-3.5" /> Thêm File</>
                          )}
                        </label>
                      </div>
                    </div>

                    {categoryDocs.length > 0 && (
                      <div className="grid grid-cols-2 md:grid-cols-3 gap-3 mt-2 ml-12">
                        {categoryDocs.map((doc) => (
                          <div key={doc.Id} className="relative group rounded-lg overflow-hidden border border-slate-200 aspect-video bg-slate-100 shadow-xs">
                            <img 
                              src={doc.FileUrl.includes('drive.google.com') ? `/api/proxy-image?url=${encodeURIComponent(doc.FileUrl)}` : doc.FileUrl} 
                              alt={type}
                              className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                            />
                            <div className="absolute inset-0 bg-slate-900/45 opacity-0 group-hover:opacity-100 transition-opacity flex flex-col items-center justify-center gap-2">
                              <span className="text-xs text-white/90 font-medium bg-slate-900/50 px-2 py-0.5 rounded-full absolute top-2 left-2 whitespace-nowrap">
                                {new Date(doc.UploadedAt).toLocaleDateString('vi-VN')}
                              </span>
                              <div className="flex gap-2">
                                <a 
                                  href={doc.FileUrl} 
                                  target="_blank" 
                                  rel="noreferrer"
                                  className="p-2 bg-white/20 hover:bg-white/40 rounded-full text-white backdrop-blur-sm transition-colors"
                                  title="Xem bản gốc"
                                >
                                  <ExternalLink className="w-4 h-4" />
                                </a>
                                <button 
                                  onClick={() => handleDelete(doc.Id)}
                                  className="p-2 bg-rose-500/85 hover:bg-rose-600 rounded-full text-white backdrop-blur-sm transition-colors"
                                  title="Xóa hình ảnh"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="bg-slate-50 border-t border-slate-200 px-6 py-3.5 flex items-center justify-end gap-2.5 shrink-0">
          <button
            onClick={onClose}
            className="px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-200/70 rounded-lg transition-colors"
          >
            Đóng
          </button>
        </div>
      </div>
    </div>
  );
}
