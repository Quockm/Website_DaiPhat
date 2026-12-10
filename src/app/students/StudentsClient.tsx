"use client";

import { useState, useEffect, useRef, useTransition } from "react";
import { StudentData, getStudents, updateStudentField, updateAllTrainingProgress } from "@/actions/students";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { DateInput } from "@/components/ui/date-input";
import { Search, User, Filter, Check, X, Upload, Eye, FileUp, Loader2, Trash2, FolderOpen, FileCheck, CheckCircle2 } from "lucide-react";

type CourseOption = string | { maKhoa: string; label: string; hang: string };

type Props = {
  initialStudents: StudentData[];
  initialTotal: number;
  initialCompleted: number;
  initialIncomplete: number;
  initialPages: number;
  courseList: CourseOption[];
  canEditTraining?: boolean;
  canEditInvoice?: boolean;
};

function renderLicenseBadge(student: StudentData) {
  const st = (student.TrangThaiCapBang || "").trim().toUpperCase();
  if (st === "DA_TRA_HV") {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 mt-1">
        ✓ Đã phát bằng{student.NgayTraBang ? ` (${student.NgayTraBang})` : ""}
      </span>
    );
  }
  if (st === "DA_VE_TT") {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-bold bg-sky-50 text-sky-700 border border-sky-200 mt-1">
        ● Bằng đã về TT{student.SoHieu_GPLX ? ` (${student.SoHieu_GPLX})` : ""}
      </span>
    );
  }
  if (st === "CHO_CAP") {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-bold bg-amber-50 text-amber-800 border border-amber-200 mt-1">
        ⏳ Đạt SH • Chờ cấp bằng
      </span>
    );
  }
  return null;
}

const TextInputCell = ({ initialValue, onSave, placeholder, type = "text", wide = false, disabled = false }: any) => {
  const [val, setVal] = useState(initialValue || "");
  
  useEffect(() => {
    setVal(initialValue || "");
  }, [initialValue]);

  if (disabled) {
    return (
      <span className={`inline-block text-xs font-medium text-slate-700 ${wide ? "mt-1 block" : ""}`}>
        {val || "-"}
      </span>
    );
  }

  if (type === "date") {
    return (
      <div className={wide ? "w-full mt-1" : "w-[134px] mx-auto"}>
        <DateInput
          outputFormat="dmy-dash"
          value={val}
          placeholder="dd-mm-yyyy"
          className="h-8 px-2 text-xs"
          onValueChange={(nextVal) => {
            setVal(nextVal);
            if (nextVal !== (initialValue || "")) {
              onSave(nextVal);
            }
          }}
        />
      </div>
    );
  }

  return (
    <input 
      type={type}
      className={`p-1.5 text-xs border border-slate-300 hover:border-indigo-400 focus:border-indigo-600 focus:ring-1 focus:ring-indigo-600 rounded bg-white transition-all outline-none ${wide ? "w-full mt-1" : "w-24"}`}
      placeholder={placeholder}
      value={val}
      onChange={(e) => setVal(e.target.value)}
      onBlur={() => {
        if (val !== (initialValue || "")) {
          onSave(val);
        }
      }}
    />
  );
};

const TRAINING_ITEMS = [
  { key: 'KT_XangDau', label: 'Kiểm tra Xăng dầu', shortLabel: 'Xăng dầu', icon: '⛽', desc: 'Nhiên liệu & xe tập lái' },
  { key: 'DT_LT_PhapLuat', label: 'Lý thuyết: Pháp Luật', shortLabel: 'Pháp Luật', icon: '⚖️', desc: 'Pháp luật giao thông ĐB' },
  { key: 'DT_LT_KyThuat', label: 'Lý thuyết: Kỹ Thuật', shortLabel: 'Kỹ Thuật', icon: '🔧', desc: 'Kỹ thuật điều khiển ô tô' },
  { key: 'DT_LT_DaoDuc', label: 'Lý thuyết: Đạo Đức', shortLabel: 'Đạo Đức', icon: '🤝', desc: 'Đạo đức & Văn hóa giao thông' },
  { key: 'DT_LT_CauTao', label: 'Lý thuyết: Cấu Tạo', shortLabel: 'Cấu Tạo', icon: '🚗', desc: 'Cấu tạo & Sửa chữa thông thường' },
  { key: 'DT_LT_MoPhong', label: 'Lý thuyết: Mô Phỏng', shortLabel: 'Mô Phỏng', icon: '🖥️', desc: '120 tình huống mô phỏng' },
  { key: 'DT_Cabin', label: 'Thực hành Cabin', shortLabel: 'Cabin', icon: '🕹️', desc: 'Tập lái trên cabin điện tử' },
  { key: 'DT_DAT', label: 'Thực hành DAT', shortLabel: 'DAT', icon: '🛣️', desc: 'Giám sát quãng đường & thời gian' },
];

export default function StudentsClient({
  initialStudents,
  initialTotal,
  initialCompleted,
  initialIncomplete,
  initialPages,
  courseList,
  canEditTraining = false,
  canEditInvoice = false,
}: Props) {
  const [students, setStudents] = useState<StudentData[]>(initialStudents);
  const [total, setTotal] = useState(initialTotal);
  const [completed, setCompleted] = useState(initialCompleted);
  const [incomplete, setIncomplete] = useState(initialIncomplete);
  const [totalPages, setTotalPages] = useState(initialPages);
  
  const [page, setPage] = useState(1);
  const [category, setCategory] = useState("B");
  const [course, setCourse] = useState("all");
  const [search, setSearch] = useState("");
  const [uploadStudentModal, setUploadStudentModal] = useState<StudentData | null>(null);
  const [loading, setLoading] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  
  const isFirstRender = useRef(true);

  // Derive course list for selected category
  const normalizedCourseOptions = courseList.map((item) =>
    typeof item === "string" ? { maKhoa: item, label: item, hang: "" } : item
  );
  const filteredCourses = normalizedCourseOptions.filter((item) => {
    const h = item.hang;
    const c = item.maKhoa.toUpperCase();
    if (category === "B01") {
      if (h) return ["B-TD", "BSTD", "B01", "B.01", "B1", "B11"].includes(h);
      return c.includes("B01");
    }
    if (category === "B") {
      if (h) return ["B-SS", "BSS", "B2", "B"].includes(h);
      return c.includes("B") && !c.includes("B01");
    }
    if (category === "C1") {
      if (h) return ["C1", "C", "D", "D2"].includes(h);
      return c.includes("C1") || c.includes("C");
    }
    if (category === "A1") {
      if (h) return h === "A1";
      return c.includes("A1");
    }
    if (category === "A") {
      if (h) return h === "A";
      return c.includes("A") && !c.includes("A1") && !c.includes("A2");
    }
    return true;
  });

  useEffect(() => {
    if (isFirstRender.current) {
      isFirstRender.current = false;
      return;
    }
    
    const timer = setTimeout(async () => {
      setLoading(true);
      const res = await getStudents(page, 50, course, search, category);
      setStudents(res.data);
      setTotal(res.totalRecords);
      setCompleted(res.completedRecords || 0);
      setIncomplete(res.incompleteRecords || 0);
      setTotalPages(res.totalPages);
      setPage(res.currentPage);
      setLoading(false);
    }, 500);
    
    return () => clearTimeout(timer);
  }, [page, course, search, category]);

  const [isPending, startTransition] = useTransition();

  const handleUpdate = async (maDK: string, field: string, value: any) => {
    // Optimistic UI update
    setStudents(prev => prev.map(s => s.MaDK === maDK ? { ...s, [field]: value } : s));
    
    startTransition(async () => {
      await updateStudentField(maDK, field, value);
    });
  };

  const handleToggleTrainingItem = async (maDK: string, field: string, currentValue: any) => {
    const isDone = Boolean(currentValue && currentValue !== '');
    const newValue = isDone ? null : '1';
    await handleUpdate(maDK, field, newValue);
  };

  const handleBatchTickAll = async (maDK: string, completeAll: boolean) => {
    const fields = TRAINING_ITEMS.map(i => i.key);
    const newVal = completeAll ? '1' : null;

    // Optimistic UI update
    setStudents(prev => prev.map(s => {
      if (s.MaDK === maDK) {
        const updated = { ...s };
        fields.forEach(f => {
          (updated as any)[f] = newVal;
        });
        return updated;
      }
      return s;
    }));

    startTransition(async () => {
      await updateAllTrainingProgress(maDK, completeAll);
    });
  };

  const [uploadingField, setUploadingField] = useState<string | null>(null);

  const handleFileUpload = async (maDK: string, field: string, file: File) => {
    setUploadingField(`${maDK}_${field}`);
    try {
      const student = students.find(s => s.MaDK === maDK);
      const formData = new FormData();
      formData.append("file", file);
      formData.append("objectId", `HV_${student?.CCCD || maDK}`);
      formData.append("docType", field);
      formData.append("courseCode", student?.MaKhoa || "Chua_xep_khoa");

      const res = await fetch("/api/upload", {
        method: "POST",
        body: formData,
      });

      const data = await res.json();
      if (data.success && data.webViewLink) {
        const currentUrls = student?.[field as keyof StudentData] as string || "";
        const updatedValue = currentUrls && currentUrls.trim() !== '' ? currentUrls + "," + data.webViewLink : data.webViewLink;
        await handleUpdate(maDK, field, updatedValue);
      } else {
        alert(`Upload thất bại: ` + data.error);
      }
    } catch (error) {
      alert("Lỗi upload: " + error);
    } finally {
      setUploadingField(null);
    }
  };

  const handleRemoveFile = async (maDK: string, field: string, urlToRemove: string) => {
    if (!confirm("Bạn có chắc muốn gỡ bỏ file này?")) return;
    try {
      const currentStudent = students.find(s => s.MaDK === maDK);
      if (!currentStudent) return;
      const currentUrls = currentStudent[field as keyof StudentData] as string || "";
      const urls = currentUrls.split(',').filter(u => u !== urlToRemove);
      const updatedValue = urls.length > 0 ? urls.join(',') : null;
      await handleUpdate(maDK, field, updatedValue);
    } catch (error) {
      alert("Lỗi xóa file: " + error);
    }
  };

  const [bulkProgress, setBulkProgress] = useState<{current: number, total: number, message: string} | null>(null);

  const handleBulkUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    if (!course) {
      alert("Vui lòng chọn 1 Khóa cụ thể ở menu thả xuống trước khi upload tự động!");
      return;
    }

    setBulkProgress({ current: 0, total: files.length, message: "Đang phân tích..." });
    let successCount = 0;
    
    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      setBulkProgress({ current: i + 1, total: files.length, message: `Đang xử lý: ${file.name}` });
      
      const match = file.name.match(/(\d{12})_(X|PL|KT|DD|CT|MP|CB|D)\./i);
      if (!match) continue;

      const cccd = match[1];
      const type = match[2].toUpperCase();
      
      const student = students.find(s => s.CCCD === cccd && s.MaKhoa === course);
      if (!student) continue;

      let field = "";
      if (type === "X") field = "KT_XangDau";
      else if (type === "PL") field = "DT_LT_PhapLuat";
      else if (type === "KT") field = "DT_LT_KyThuat";
      else if (type === "DD") field = "DT_LT_DaoDuc";
      else if (type === "CT") field = "DT_LT_CauTao";
      else if (type === "MP") field = "DT_LT_MoPhong";
      else if (type === "CB") field = "DT_Cabin";
      else if (type === "D") field = "DT_DAT";
      
      if (!field) continue;

      try {
        const formData = new FormData();
        formData.append("file", file);
        formData.append("objectId", `HV_${student.CCCD || student.MaDK}`);
        formData.append("docType", field);
        formData.append("courseCode", course);

        const res = await fetch("/api/upload", {
          method: "POST",
          body: formData,
        });

        const data = await res.json();
        if (data.success && data.webViewLink) {
          const currentUrls = student[field as keyof StudentData] as string || "";
          const updatedValue = currentUrls && currentUrls.trim() !== '' ? currentUrls + "," + data.webViewLink : data.webViewLink;
          await handleUpdate(student.MaDK, field, updatedValue);
          successCount++;
        }
      } catch (err) {
        console.error("Lỗi bulk upload file:", file.name, err);
      }
    }
    
    setBulkProgress(null);
    alert(`Đã upload tự động thành công ${successCount}/${files.length} file.`);
  };

  const isAuto = ['B01', 'B', 'C1'].includes(category);
  const isMoto = ['A1', 'A'].includes(category);

  const renderUploadCell = (student: StudentData, field: string) => {
    const value = student[field as keyof StudentData] as string | null;
    const isUploading = uploadingField === `${student.MaDK}_${field}`;
    const urls = (value && value !== '') ? value.split(',') : [];
    const isCompleted = urls.length > 0;
    
    return (
      <div className={`w-full h-full flex items-center justify-center`} key={field}>
        {isUploading ? (
          <Loader2 className="w-5 h-5 animate-spin text-indigo-500 mx-auto" />
        ) : isCompleted ? (
          <div className="flex flex-wrap items-center justify-center gap-2">
            {urls.map((url, i) => (
              <div key={i} className="flex items-center bg-emerald-100 text-emerald-700 rounded-full pl-2 pr-1 py-1 group shadow-sm border border-emerald-200">
                <button 
                  onClick={() => setPreviewUrl(url)} 
                  title={`Xem file ${i+1}`} 
                  className="hover:text-emerald-900 transition-colors flex items-center gap-1 text-xs font-semibold"
                >
                  <Eye className="w-4 h-4" /> {urls.length > 1 ? i + 1 : ''}
                </button>
                <button 
                  onClick={() => handleRemoveFile(student.MaDK, field, url)} 
                  title={`Xóa file ${i+1}`} 
                  className="ml-1 text-rose-500 hover:text-rose-700 transition-colors opacity-0 group-hover:opacity-100 focus:opacity-100 max-md:opacity-100 w-0 group-hover:w-5 focus:w-5 max-md:w-5 overflow-hidden flex items-center justify-center"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
            <label className="cursor-pointer text-indigo-500 hover:text-indigo-700 transition-colors p-1.5 bg-indigo-50 hover:bg-indigo-100 rounded-full border border-indigo-100" title="Upload thêm file">
              <Upload className="w-4 h-4" />
              <input type="file" className="hidden" onChange={(e) => {
                if (e.target.files && e.target.files[0]) handleFileUpload(student.MaDK, field, e.target.files[0]);
              }} />
            </label>
          </div>
        ) : (
          <label className="cursor-pointer inline-flex flex-col items-center justify-center p-3 rounded-lg border border-dashed border-slate-300 bg-slate-50 hover:bg-indigo-50 hover:border-indigo-300 hover:text-indigo-600 transition-all text-slate-400 w-full max-w-[100px]">
            <FileUp className="w-4 h-4 mb-1" />
            <span className="text-[10px] font-medium">Upload</span>
            <input type="file" className="hidden" onChange={(e) => {
              if (e.target.files && e.target.files[0]) handleFileUpload(student.MaDK, field, e.target.files[0]);
            }} />
          </label>
        )}
      </div>
    );
  };

  return (
    <Card className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden">
      <CardHeader className="p-4 sm:p-5 bg-slate-50/70 border-b border-slate-200 flex flex-col gap-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="p-1.5 rounded-lg bg-indigo-600 text-white shadow-xs shrink-0">
              <User className="h-4 w-4" />
            </div>
            <h2 className="text-lg font-extrabold text-slate-900">
              Danh sách Học viên ({total})
            </h2>
            <span className="px-2.5 py-0.5 bg-emerald-100 text-emerald-700 border border-emerald-200 text-xs rounded-full font-bold whitespace-nowrap">Hoàn thiện: {completed}</span>
            <span className="px-2.5 py-0.5 bg-slate-100 text-slate-600 border border-slate-200 text-xs rounded-full font-bold whitespace-nowrap">Chưa HT: {incomplete}</span>
          </div>
          <div className="flex flex-wrap items-center gap-2.5 w-full lg:w-auto">
            <div className="relative w-full sm:w-auto">
              <Filter className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
              <select
                value={category}
                onChange={(e) => { 
                  setCategory(e.target.value); 
                  setCourse("all"); 
                  setPage(1); 
                }}
                className="h-9 pl-9 pr-8 border border-slate-200 rounded-lg text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-white w-full font-semibold text-slate-700"
              >
                <option value="B">Hạng B</option>
                <option value="B01">Hạng B01</option>
                <option value="C1">Hạng C1</option>
                <option value="A1">Hạng A1</option>
                <option value="A">Hạng A</option>
              </select>
            </div>
            <div className="relative w-full sm:w-auto">
              <Filter className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
              <select
                value={course}
                onChange={(e) => { setCourse(e.target.value); setPage(1); }}
                className="h-9 pl-9 pr-8 border border-slate-200 rounded-lg text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-white w-full font-semibold text-slate-700 sm:max-w-[200px]"
              >
                <option value="all">Tất cả Khóa</option>
                {filteredCourses.map((c) => (
                  <option key={c.maKhoa} value={c.maKhoa}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="relative w-full sm:w-auto flex flex-col sm:flex-row items-center gap-2">
              <div className="relative w-full sm:w-auto">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input 
                  type="text" 
                  value={search}
                  onChange={(e) => { setSearch(e.target.value); setPage(1); }}
                  placeholder="Tìm Tên, CCCD, Mã ĐK..." 
                  className="h-9 pl-9 pr-4 border border-slate-200 bg-white rounded-lg text-xs sm:text-sm font-medium focus:outline-none focus:ring-2 focus:ring-indigo-500 w-full sm:w-64"
                />
              </div>
              {canEditTraining && course !== "all" && course !== "" && (
                <label className="cursor-pointer h-9 bg-indigo-600 hover:bg-indigo-700 text-white px-3.5 rounded-lg text-xs sm:text-sm font-bold flex items-center gap-2 transition-colors shadow-xs whitespace-nowrap" title="Chọn nhiều file để tự động nhận diện và upload cho cả Khóa">
                  <Upload className="w-4 h-4" />
                  <span>Upload Khóa</span>
                  <input 
                    type="file" 
                    multiple 
                    className="hidden" 
                    onChange={handleBulkUpload} 
                  />
                </label>
              )}
              {!canEditTraining && (
                <span className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg bg-slate-100 border border-slate-200 text-slate-600 text-xs font-bold whitespace-nowrap">
                  <Eye className="w-3.5 h-3.5 text-slate-500" />
                  <span>Chế độ Tra cứu (Chỉ xem)</span>
                </span>
              )}
            </div>
          </div>
        </div>
      </CardHeader>
      
      {bulkProgress && (
        <div className="bg-indigo-50 border-b border-indigo-100 p-3 px-4 flex items-center justify-between animate-pulse">
          <div className="flex items-center gap-3">
            <Loader2 className="w-5 h-5 text-indigo-600 animate-spin" />
            <span className="text-sm font-semibold text-indigo-800">
              {bulkProgress.message}
            </span>
          </div>
          <div className="text-xs font-bold text-indigo-600 bg-white px-2 py-1 rounded-full border border-indigo-200">
            {bulkProgress.current} / {bulkProgress.total}
          </div>
        </div>
      )}
      
      <CardContent className="p-0 relative">
        {loading && (
          <div className="absolute inset-0 bg-white/60 backdrop-blur-[1px] z-10 flex items-center justify-center">
            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-indigo-600"></div>
          </div>
        )}
        <div className="md:hidden divide-y divide-slate-200">
          {students.length === 0 ? (
            <div className="px-4 py-8 text-center text-slate-500">Không tìm thấy dữ liệu phù hợp.</div>
          ) : students.map((student, idx) => {
            const uploadCount = TRAINING_ITEMS.filter(item => {
              const value = student[item.key as keyof StudentData];
              return Boolean(value && value !== "");
            }).length;
            const motoDone = student.HS_HopDong === 1 && student.HS_KyTen === 1 && student.HS_DiemDanhLT === 1;

            return (
              <div key={student.MaDK || idx} className="p-3 bg-white space-y-2">
                <div className="font-bold text-slate-900">{student.HoTen}</div>
                <div className="text-xs text-slate-500">{student.NgaySinh} · {student.CCCD}</div>
                <div className="text-xs text-slate-400 break-all">{student.MaDK}</div>
                <div>{renderLicenseBadge(student)}</div>
                <div className="text-xs font-bold text-indigo-700">Khóa: {student.MaKhoa || "-"}</div>
                <label className="flex items-center justify-between gap-3 text-xs font-semibold text-slate-700 bg-slate-50 px-2.5 py-1.5 rounded-lg border border-slate-200">
                  <span>Hoá đơn điện tử (HĐĐT)</span>
                  <input
                    type="checkbox"
                    disabled={!canEditInvoice}
                    checked={Boolean(student.DaXuatHDDT)}
                    onChange={(e) => handleUpdate(student.MaDK, "DaXuatHDDT", e.target.checked ? 1 : 0)}
                    className="w-4 h-4 text-emerald-600 rounded disabled:opacity-60"
                  />
                </label>

                {isAuto && (
                  <>
                    <button
                      onClick={() => setUploadStudentModal(student)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 font-bold text-xs rounded-lg border shadow-sm bg-slate-50 text-slate-700"
                    >
                      <FolderOpen className="w-3.5 h-3.5" />
                      Tiến độ {uploadCount}/8
                    </button>
                    <label className="block text-xs font-semibold text-slate-500">Số hợp đồng
                      <TextInputCell wide disabled={!canEditTraining} initialValue={student.SoHopDong_Oto} onSave={(v: string) => handleUpdate(student.MaDK, "SoHopDong_Oto", v)} placeholder="Số HĐ" />
                    </label>
                    <label className="block text-xs font-semibold text-slate-500">Ngày ký hợp đồng
                      <TextInputCell wide disabled={!canEditTraining} type="date" initialValue={student.NgayKyHD_Oto} onSave={(v: string) => handleUpdate(student.MaDK, "NgayKyHD_Oto", v)} />
                    </label>
                    <label className="block text-xs font-semibold text-slate-500">Số thanh lý
                      <TextInputCell wide disabled={!canEditTraining} initialValue={student.SoTLHD_Oto} onSave={(v: string) => handleUpdate(student.MaDK, "SoTLHD_Oto", v)} placeholder="Số TLHĐ" />
                    </label>
                    <label className="block text-xs font-semibold text-slate-500">Ngày ký thanh lý
                      <TextInputCell wide disabled={!canEditTraining} type="date" initialValue={student.NgayKyTLHD_Oto} onSave={(v: string) => handleUpdate(student.MaDK, "NgayKyTLHD_Oto", v)} />
                    </label>
                    <label className="block text-xs font-semibold text-slate-500">Ngày tốt nghiệp
                      <TextInputCell wide disabled={!canEditTraining} type="date" initialValue={student.NgayThiDat_TN} onSave={(v: string) => handleUpdate(student.MaDK, "NgayThiDat_TN", v)} />
                    </label>
                    <label className="block text-xs font-semibold text-slate-500">Ngày sát hạch
                      <TextInputCell wide disabled={!canEditTraining} type="date" initialValue={student.NgayThiDat_SH} onSave={(v: string) => handleUpdate(student.MaDK, "NgayThiDat_SH", v)} />
                    </label>
                    <label className="block text-xs font-semibold text-slate-500">Số hiệu GPLX
                      <TextInputCell wide disabled={!canEditTraining} initialValue={student.SoHieu_GPLX} onSave={(v: string) => handleUpdate(student.MaDK, "SoHieu_GPLX", v)} placeholder="Số hiệu" />
                    </label>
                    <label className="block text-xs font-semibold text-slate-500">Số vào sổ
                      <TextInputCell wide disabled={!canEditTraining} initialValue={student.SoVaoSo_GPLX} onSave={(v: string) => handleUpdate(student.MaDK, "SoVaoSo_GPLX", v)} placeholder="Số vào sổ" />
                    </label>
                    <label className="block text-xs font-semibold text-slate-500">Số quyết định cấp
                      <TextInputCell wide disabled={!canEditTraining} initialValue={student.SoQDCap_GPLX} onSave={(v: string) => handleUpdate(student.MaDK, "SoQDCap_GPLX", v)} placeholder="Số QĐ" />
                    </label>
                  </>
                )}

                {isMoto && (
                  <div className="space-y-2 text-sm">
                    <label className="flex items-center justify-between gap-3">Hợp đồng
                      <input type="checkbox" disabled={!canEditTraining} checked={student.HS_HopDong === 1} onChange={(e) => handleUpdate(student.MaDK, "HS_HopDong", e.target.checked ? 1 : null)} className="w-4 h-4 text-indigo-600 rounded disabled:opacity-60" />
                    </label>
                    <label className="flex items-center justify-between gap-3">Quyết định
                      <input type="checkbox" disabled={!canEditTraining} checked={student.HS_KyTen === 1} onChange={(e) => handleUpdate(student.MaDK, "HS_KyTen", e.target.checked ? 1 : null)} className="w-4 h-4 text-indigo-600 rounded disabled:opacity-60" />
                    </label>
                    <label className="flex items-center justify-between gap-3">Giáo án
                      <input type="checkbox" disabled={!canEditTraining} checked={student.HS_DiemDanhLT === 1} onChange={(e) => handleUpdate(student.MaDK, "HS_DiemDanhLT", e.target.checked ? 1 : null)} className="w-4 h-4 text-indigo-600 rounded disabled:opacity-60" />
                    </label>
                    <div className="text-xs font-bold">{motoDone ? "Hoàn thiện" : "Chưa đủ hồ sơ"}</div>
                    <select
                      disabled={!canEditTraining || !motoDone}
                      value={student.SH_KetQua || ""}
                      onChange={(e) => handleUpdate(student.MaDK, "SH_KetQua", e.target.value)}
                      className="w-full px-2 py-2 text-sm border border-slate-300 rounded-lg bg-white disabled:bg-slate-100"
                    >
                      <option value="">Sát hạch</option>
                      <option value="Đậu">Đậu</option>
                      <option value="Rớt">Rớt</option>
                      <option value="Vắng">Vắng</option>
                    </select>
                  </div>
                )}
              </div>
            );
          })}
        </div>
        <div className="hidden md:block max-h-[72dvh] overflow-auto bg-white w-full relative">
          <table className="w-full text-left text-sm text-slate-600 whitespace-nowrap">
            <thead className="sticky top-0 z-10 bg-slate-50 text-xs font-bold text-slate-600 uppercase tracking-wider border-b border-slate-200 shadow-[0_1px_0_0_#e2e8f0]">
              <tr>
                <th rowSpan={isAuto ? 2 : 1} className="px-4 py-3.5 min-w-[200px] border-r border-slate-200">Thông tin học viên</th>
                <th rowSpan={isAuto ? 2 : 1} className="px-4 py-3.5 border-r border-slate-200">Khóa</th>
                <th rowSpan={isAuto ? 2 : 1} className="px-3 py-3.5 text-center border-r border-slate-200" title="Trạng thái xuất Hoá đơn điện tử (Tự động tick theo CCCD hoặc tick tay)">HĐĐT</th>
                
                {isAuto && (
                  <>
                    <th rowSpan={2} className="px-4 py-3.5 text-center min-w-[160px] border-r border-slate-200 bg-indigo-50/40 text-indigo-800">Tiến độ (8 mục)</th>
                    <th colSpan={4} className="px-4 py-2 text-center border-r border-slate-200 border-b border-slate-200 bg-amber-50/50 text-amber-800">Hợp Đồng Đào Tạo</th>
                    <th colSpan={5} className="px-4 py-2 text-center border-b border-slate-200 bg-emerald-50/50 text-emerald-800">Cấp Giấy HTKH</th>
                  </>
                )}

                {isMoto && (
                  <>
                    <th className="px-4 py-3.5 text-center">Hợp đồng</th>
                    <th className="px-4 py-3.5 text-center">Quyết định</th>
                    <th className="px-4 py-3.5 text-center">Giáo án</th>
                    <th className="px-4 py-3.5 text-center bg-indigo-50/50 text-indigo-800">Trạng thái</th>
                    <th className="px-4 py-3.5 text-center bg-slate-100/80">Sát hạch</th>
                  </>
                )}
              </tr>
              {isAuto && (
                <tr>
                  {/* Hợp đồng đào tạo */}
                  <th className="px-2 py-2 text-center border-r border-slate-200 bg-amber-50/30">Số HĐ</th>
                  <th className="px-2 py-2 text-center border-r border-slate-200 bg-amber-50/30">Ngày ký HĐ</th>
                  <th className="px-2 py-2 text-center border-r border-slate-200 bg-amber-50/30">Số TLHĐ</th>
                  <th className="px-2 py-2 text-center border-r border-slate-200 bg-amber-50/30">Ngày ký TLHĐ</th>
                  {/* Cấp giấy HTKH */}
                  <th className="px-2 py-2 text-center border-r border-slate-200 bg-emerald-50/30">Ngày Tốt Nghiệp</th>
                  <th className="px-2 py-2 text-center border-r border-slate-200 bg-emerald-50/30">Ngày Sát Hạch</th>
                  <th className="px-2 py-2 text-center border-r border-slate-200 bg-emerald-50/30">Số hiệu GPLX</th>
                  <th className="px-2 py-2 text-center border-r border-slate-200 bg-emerald-50/30">Số vào sổ</th>
                  <th className="px-2 py-2 text-center bg-emerald-50/30">Số QĐ cấp</th>
                </tr>
              )}
            </thead>
            <tbody className="divide-y divide-slate-100">
              {students.length === 0 ? (
                <tr>
                  <td colSpan={isAuto ? 13 : 8} className="px-4 py-8 text-center text-slate-500 font-medium">
                    Không tìm thấy dữ liệu phù hợp.
                  </td>
                </tr>
              ) : (
                students.map((student, idx) => {
                  const autoCheckAll = (
                    student.KT_XangDau && student.KT_XangDau !== '' && 
                    student.DT_LT_PhapLuat && student.DT_LT_PhapLuat !== '' && 
                    student.DT_LT_KyThuat && student.DT_LT_KyThuat !== '' && 
                    student.DT_LT_DaoDuc && student.DT_LT_DaoDuc !== '' && 
                    student.DT_LT_CauTao && student.DT_LT_CauTao !== '' && 
                    student.DT_LT_MoPhong && student.DT_LT_MoPhong !== '' && 
                    student.DT_Cabin && student.DT_Cabin !== '' && 
                    student.DT_DAT && student.DT_DAT !== ''
                  );
                  
                  const motoCheckAll = (student.HS_HopDong === 1 && student.HS_KyTen === 1 && student.HS_DiemDanhLT === 1);
                  const isCompleted = isAuto ? autoCheckAll : motoCheckAll;

                  return (
                    <tr key={student.MaDK || idx} className="hover:bg-indigo-50/25 transition-colors bg-white">
                      <td className="px-4 py-3 border-r border-slate-100 whitespace-nowrap">
                        <div className={`font-bold ${isCompleted ? 'text-emerald-600' : 'text-slate-900'}`}>{student.HoTen}</div>
                        <div className="text-slate-500 text-xs mt-0.5 whitespace-nowrap">{student.NgaySinh} | <span className="font-mono">{student.CCCD}</span></div>
                        <div className="text-slate-400 text-xs mt-0.5 font-mono whitespace-nowrap">{student.MaDK}</div>
                        {renderLicenseBadge(student)}
                      </td>
                      <td className="px-4 py-3 font-bold text-indigo-700 text-xs border-r border-slate-200 whitespace-nowrap">
                        {student.MaKhoa || '-'}
                      </td>
                      <td
                        className="px-3 py-3 text-center border-r border-slate-200 whitespace-nowrap"
                        title={student.HDDT_Info || (canEditInvoice ? "Chưa có Hoá đơn điện tử (Click để tick/bỏ tick)" : "Trạng thái Hoá đơn điện tử")}
                      >
                        <input
                          type="checkbox"
                          disabled={!canEditInvoice}
                          checked={Boolean(student.DaXuatHDDT)}
                          onChange={(e) => handleUpdate(student.MaDK, 'DaXuatHDDT', e.target.checked ? 1 : 0)}
                          className="w-4 h-4 accent-emerald-600 rounded cursor-pointer transition-transform hover:scale-110 disabled:cursor-not-allowed disabled:opacity-60"
                        />
                      </td>
                      
                      {isAuto && (
                        <>
                          <td className="px-3 py-3 text-center border-r border-slate-200 bg-indigo-50/10 whitespace-nowrap">
                            {(() => {
                              const uploadCount = TRAINING_ITEMS.filter(item => {
                                const v = student[item.key as keyof StudentData];
                                return Boolean(v && v !== '');
                              }).length;
                              const isFull = uploadCount === 8;
                              const isEmpty = uploadCount === 0;

                              return (
                                <div className="flex items-center justify-center gap-1.5">
                                  <button
                                    onClick={() => setUploadStudentModal(student)}
                                    className={`inline-flex items-center justify-center gap-1.5 px-3 py-1.5 font-bold text-xs rounded-lg transition-all border shadow-2xs cursor-pointer whitespace-nowrap ${
                                      isFull 
                                        ? "bg-emerald-50 text-emerald-700 hover:bg-emerald-100 border-emerald-200" 
                                        : isEmpty 
                                        ? "bg-slate-50 text-slate-700 hover:bg-slate-100 border-slate-200" 
                                        : "bg-amber-50 text-amber-800 hover:bg-amber-100 border-amber-200"
                                    }`}
                                    title="Click để xem và tick hoàn thành từng mục"
                                  >
                                    <FolderOpen className="w-3.5 h-3.5 flex-none" />
                                    <span>{canEditTraining ? "Quản lý" : "Xem"}</span>
                                    <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-extrabold ml-0.5 whitespace-nowrap ${
                                      isFull ? "bg-emerald-600 text-white" : isEmpty ? "bg-slate-200 text-slate-700" : "bg-amber-500 text-white"
                                    }`}>
                                      {uploadCount}/8
                                    </span>
                                  </button>

                                  {canEditTraining && (
                                    <button
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        handleBatchTickAll(student.MaDK, !isFull);
                                      }}
                                      className={`p-1.5 rounded-lg border transition-all cursor-pointer ${
                                        isFull
                                          ? "bg-emerald-100 text-emerald-700 hover:bg-rose-50 hover:text-rose-600 hover:border-rose-300 border-emerald-200"
                                          : "bg-white text-slate-400 hover:text-emerald-600 hover:bg-emerald-50 hover:border-emerald-300 border-slate-200 shadow-2xs"
                                      }`}
                                      title={isFull ? "Click để bỏ chọn tất cả 8 mục" : "Click để tick hoàn thành nhanh cả 8/8 mục"}
                                    >
                                      <Check className="w-3.5 h-3.5 stroke-[3]" />
                                    </button>
                                  )}
                                </div>
                              );
                            })()}
                          </td>
                          <td className="px-2 py-3 text-center border-r border-slate-100 bg-amber-50/5"><TextInputCell disabled={!canEditTraining} initialValue={student.SoHopDong_Oto} onSave={(v: any) => handleUpdate(student.MaDK, 'SoHopDong_Oto', v)} placeholder="Số HĐ" /></td>
                          <td className="px-2 py-3 text-center border-r border-slate-100 bg-amber-50/5"><TextInputCell disabled={!canEditTraining} type="date" initialValue={student.NgayKyHD_Oto} onSave={(v: any) => handleUpdate(student.MaDK, 'NgayKyHD_Oto', v)} /></td>
                          <td className="px-2 py-3 text-center border-r border-slate-100 bg-amber-50/5"><TextInputCell disabled={!canEditTraining} initialValue={student.SoTLHD_Oto} onSave={(v: any) => handleUpdate(student.MaDK, 'SoTLHD_Oto', v)} placeholder="Số TLHĐ" /></td>
                          <td className="px-2 py-3 text-center border-r border-slate-200 bg-amber-50/5"><TextInputCell disabled={!canEditTraining} type="date" initialValue={student.NgayKyTLHD_Oto} onSave={(v: any) => handleUpdate(student.MaDK, 'NgayKyTLHD_Oto', v)} /></td>
                          <td className="px-2 py-3 text-center border-r border-slate-100 bg-emerald-50/5"><TextInputCell disabled={!canEditTraining} type="date" initialValue={student.NgayThiDat_TN} onSave={(v: any) => handleUpdate(student.MaDK, 'NgayThiDat_TN', v)} /></td>
                          <td className="px-2 py-3 text-center border-r border-slate-100 bg-emerald-50/5"><TextInputCell disabled={!canEditTraining} type="date" initialValue={student.NgayThiDat_SH} onSave={(v: any) => handleUpdate(student.MaDK, 'NgayThiDat_SH', v)} /></td>
                          <td className="px-2 py-3 text-center border-r border-slate-100 bg-emerald-50/5"><TextInputCell disabled={!canEditTraining} initialValue={student.SoHieu_GPLX} onSave={(v: any) => handleUpdate(student.MaDK, 'SoHieu_GPLX', v)} placeholder="Số hiệu" /></td>
                          <td className="px-2 py-3 text-center border-r border-slate-100 bg-emerald-50/5"><TextInputCell disabled={!canEditTraining} initialValue={student.SoVaoSo_GPLX} onSave={(v: any) => handleUpdate(student.MaDK, 'SoVaoSo_GPLX', v)} placeholder="Số vào sổ" /></td>
                          <td className="px-2 py-3 text-center bg-emerald-50/5"><TextInputCell disabled={!canEditTraining} initialValue={student.SoQDCap_GPLX} onSave={(v: any) => handleUpdate(student.MaDK, 'SoQDCap_GPLX', v)} placeholder="Số QĐ" /></td>
                        </>
                      )}

                      {isMoto && (
                        <>
                          <td className="px-4 py-3 text-center">
                            <input type="checkbox" disabled={!canEditTraining} checked={student.HS_HopDong === 1} onChange={(e) => handleUpdate(student.MaDK, 'HS_HopDong', e.target.checked ? 1 : null)} className="w-4 h-4 text-indigo-600 rounded cursor-pointer transition-transform hover:scale-110 disabled:cursor-not-allowed disabled:opacity-60" />
                          </td>
                          <td className="px-4 py-3 text-center">
                            <input type="checkbox" disabled={!canEditTraining} checked={student.HS_KyTen === 1} onChange={(e) => handleUpdate(student.MaDK, 'HS_KyTen', e.target.checked ? 1 : null)} className="w-4 h-4 text-indigo-600 rounded cursor-pointer transition-transform hover:scale-110 disabled:cursor-not-allowed disabled:opacity-60" />
                          </td>
                          <td className="px-4 py-3 text-center">
                            <input type="checkbox" disabled={!canEditTraining} checked={student.HS_DiemDanhLT === 1} onChange={(e) => handleUpdate(student.MaDK, 'HS_DiemDanhLT', e.target.checked ? 1 : null)} className="w-4 h-4 text-indigo-600 rounded cursor-pointer transition-transform hover:scale-110 disabled:cursor-not-allowed disabled:opacity-60" />
                          </td>
                          <td className="px-4 py-3 text-center bg-indigo-50/30 whitespace-nowrap">
                            {motoCheckAll ? <span className="bg-emerald-100 text-emerald-700 border border-emerald-200 px-2 py-0.5 rounded-full text-xs font-bold whitespace-nowrap">Hoàn thiện</span> : <span className="text-slate-400 text-xs">-</span>}
                          </td>
                          <td className="px-4 py-3 text-center bg-slate-50/60">
                            <select 
                              disabled={!canEditTraining || !motoCheckAll}
                              value={student.SH_KetQua || ''}
                              onChange={(e) => handleUpdate(student.MaDK, 'SH_KetQua', e.target.value)}
                              className={`w-20 px-2 py-1 text-xs border rounded-md font-semibold ${canEditTraining && motoCheckAll ? 'border-amber-300 bg-white text-amber-800' : 'border-slate-200 bg-slate-100 cursor-not-allowed text-slate-400'}`}
                            >
                              <option value="">- Chọn -</option>
                              <option value="Đậu">Đậu</option>
                              <option value="Rớt">Rớt</option>
                              <option value="Vắng">Vắng</option>
                            </select>
                          </td>
                        </>
                      )}
                    </tr>
                  )
                })
              )}
            </tbody>
          </table>
        </div>
        
        {totalPages > 1 && (
          <div className="flex items-center justify-between px-5 py-3.5 border-t border-slate-200 bg-slate-50">
            <span className="text-xs sm:text-sm text-slate-600 font-medium">Trang {page} / {totalPages}</span>
            <div className="flex items-center gap-2">
              <button onClick={() => setPage(p => Math.max(1, p - 1))} disabled={page === 1} className="px-3 py-1.5 text-xs sm:text-sm font-bold border border-slate-200 rounded-lg bg-white text-slate-700 hover:bg-slate-100 disabled:opacity-50 cursor-pointer">Trước</button>
              <button onClick={() => setPage(p => Math.min(totalPages, p + 1))} disabled={page === totalPages} className="px-3 py-1.5 text-xs sm:text-sm font-bold border border-slate-200 rounded-lg bg-white text-slate-700 hover:bg-slate-100 disabled:opacity-50 cursor-pointer">Sau</button>
            </div>
          </div>
        )}
      </CardContent>
      
      {/* File Preview Modal */}
      {previewUrl && (
        <div
          className="fixed inset-0 z-[110] flex items-center justify-center p-4 md:p-8 bg-slate-900/50 backdrop-blur-sm animate-in fade-in duration-200"
          onClick={() => setPreviewUrl(null)}
        >
          <div
            className="bg-white rounded-xl border border-slate-200 w-full max-w-6xl shadow-2xl flex flex-col h-[90vh] overflow-hidden"
            onClick={e => e.stopPropagation()}
          >
            <div className="bg-slate-50 border-b border-slate-200 px-6 py-4 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="p-2 rounded-lg bg-indigo-50 text-indigo-600 border border-indigo-100 shrink-0">
                  <FileCheck className="w-5 h-5" />
                </div>
                <h3 className="text-lg font-bold text-slate-800 truncate">Xem tài liệu</h3>
              </div>
              <button
                onClick={() => setPreviewUrl(null)}
                aria-label="Đóng"
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700 transition-colors cursor-pointer shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="flex-1 bg-white p-4 overflow-hidden flex items-center justify-center">
              {previewUrl.includes('drive.google.com') ? (
                <iframe src={previewUrl.replace('/view?usp=drivesdk', '/preview').replace('/view?usp=sharing', '/preview')} className="w-full h-full border border-slate-200 rounded-lg" />
              ) : previewUrl.toLowerCase().match(/\.(jpeg|jpg|gif|png|webp|svg)$/) ? (
                <img src={previewUrl} className="max-w-full max-h-full object-contain rounded-lg" alt="Preview" />
              ) : previewUrl.toLowerCase().endsWith('.pdf') || previewUrl.startsWith('/api/files/') ? (
                <iframe src={previewUrl} className="w-full h-full border border-slate-200 rounded-lg" />
              ) : (
                <iframe src={`https://docs.google.com/viewer?url=${encodeURIComponent(previewUrl)}&embedded=true`} className="w-full h-full border border-slate-200 rounded-lg" />
              )}
            </div>
            <div className="bg-slate-50 border-t border-slate-200 px-6 py-3.5 flex items-center justify-end gap-2.5">
              <button
                onClick={() => setPreviewUrl(null)}
                className="px-5 py-2 bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 rounded-lg transition-colors font-bold text-sm cursor-pointer"
              >
                Đóng
              </button>
            </div>
          </div>
        </div>
      )}

      {uploadStudentModal && (() => {
        const currentStudent = students.find(s => s.MaDK === uploadStudentModal.MaDK) || uploadStudentModal;
        const completedCount = TRAINING_ITEMS.filter(item => {
          const v = currentStudent[item.key as keyof StudentData];
          return Boolean(v && v !== '');
        }).length;
        const isAllDone = completedCount === 8;
        const percent = Math.round((completedCount / 8) * 100);

        return (
          <div
            className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm animate-in fade-in duration-200"
            onClick={() => setUploadStudentModal(null)}
          >
            <div
              className="bg-white rounded-xl border border-slate-200 w-full max-w-4xl shadow-2xl flex flex-col max-h-[90vh] overflow-hidden"
              onClick={e => e.stopPropagation()}
            >
              {/* Header */}
              <div className="bg-slate-50 border-b border-slate-200 px-6 py-4 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="p-2 rounded-lg bg-indigo-50 text-indigo-600 border border-indigo-100 shrink-0">
                    <FileCheck className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <h2 className="text-lg font-bold text-slate-800 flex flex-wrap items-center gap-2">
                      <span>Quản lý tiến độ đào tạo (8 mục)</span>
                      <span className={`px-2 py-0.5 rounded-full text-xs font-bold whitespace-nowrap border ${isAllDone ? 'bg-emerald-100 text-emerald-700 border-emerald-200' : 'bg-amber-100 text-amber-700 border-amber-200'}`}>
                        {completedCount}/8 mục
                      </span>
                    </h2>
                    <p className="text-xs font-medium text-slate-500 mt-0.5">
                      Học viên: <strong className="text-slate-800">{currentStudent.HoTen}</strong> | <span className="whitespace-nowrap">CCCD: {currentStudent.CCCD}</span> | <span className="whitespace-nowrap">Khóa: {currentStudent.MaKhoa || '-'}</span>
                    </p>
                  </div>
                </div>
                <button 
                  onClick={() => setUploadStudentModal(null)} 
                  aria-label="Đóng"
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700 transition-colors cursor-pointer shrink-0"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Progress & Quick Actions Bar */}
              <div className="px-6 py-3 bg-white border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex-1 max-w-md">
                  <div className="flex items-center justify-between text-xs font-semibold mb-1">
                    <span className="text-slate-600">Tiến độ: <strong className="text-indigo-600 font-bold">{completedCount}/8 mục ({percent}%)</strong></span>
                    {isAllDone ? (
                      <span className="inline-flex items-center gap-1 text-emerald-700 font-bold bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200 whitespace-nowrap">
                        <Check className="w-3 h-3 stroke-[3]" /> Đủ điều kiện tốt nghiệp
                      </span>
                    ) : (
                      <span className="text-amber-600 font-medium text-[11px] whitespace-nowrap">Còn thiếu {8 - completedCount} mục</span>
                    )}
                  </div>
                  <div className="w-full bg-slate-100 h-2 rounded-full overflow-hidden border border-slate-200">
                    <div 
                      className={`h-full transition-all duration-300 rounded-full ${isAllDone ? 'bg-emerald-500' : 'bg-indigo-600'}`} 
                      style={{ width: `${percent}%` }}
                    />
                  </div>
                </div>

                {canEditTraining && (
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => handleBatchTickAll(currentStudent.MaDK, true)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-lg shadow-xs transition-all cursor-pointer whitespace-nowrap"
                    >
                      <Check className="w-3.5 h-3.5 stroke-[3]" /> Tick hoàn thành tất cả (8/8)
                    </button>
                    <button
                      onClick={() => handleBatchTickAll(currentStudent.MaDK, false)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white hover:bg-rose-50 text-slate-600 hover:text-rose-600 border border-slate-200 text-xs font-semibold rounded-lg transition-all cursor-pointer whitespace-nowrap"
                    >
                      <X className="w-3.5 h-3.5" /> Bỏ chọn tất cả
                    </button>
                  </div>
                )}
              </div>

              {/* 8 Items Grid */}
              <div className="p-6 overflow-y-auto bg-white flex-1">
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4">
                  {TRAINING_ITEMS.map(item => {
                    const val = currentStudent[item.key as keyof StudentData] as string | null;
                    const isDone = Boolean(val && val !== '');
                    const isUrl = val && (val.startsWith('http://') || val.startsWith('https://') || val.startsWith('/api/files/') || val.startsWith('/uploads/') || val.includes('drive.google.com'));

                    return (
                      <div
                        key={item.key}
                        onClick={() => {
                          if (canEditTraining) {
                            handleToggleTrainingItem(currentStudent.MaDK, item.key, val);
                          }
                        }}
                        className={`relative ${canEditTraining ? 'cursor-pointer' : 'cursor-default'} p-4 rounded-xl border transition-all select-none flex flex-col justify-between group ${
                          isDone 
                            ? 'bg-emerald-50/70 border-emerald-300 shadow-2xs hover:border-emerald-400' 
                            : 'bg-white border-slate-200 hover:border-indigo-300 hover:bg-slate-50/70'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <span className="text-2xl">{item.icon}</span>
                          <div className={`w-6 h-6 rounded-md flex items-center justify-center border transition-all ${
                            isDone 
                              ? 'bg-emerald-600 border-emerald-600 text-white shadow-2xs' 
                              : 'border-slate-300 bg-white group-hover:border-indigo-400'
                          }`}>
                            {isDone && <Check className="w-4 h-4 stroke-[3]" />}
                          </div>
                        </div>

                        <div className="mt-3">
                          <h4 className={`text-sm font-bold leading-tight ${isDone ? 'text-emerald-950' : 'text-slate-800'}`}>
                            {item.label}
                          </h4>
                          <p className="text-[11px] text-slate-500 mt-1 leading-snug">
                            {item.desc}
                          </p>
                        </div>

                        <div className="mt-4 pt-2.5 border-t border-slate-200/60 flex items-center justify-between">
                          <span className={`text-[11px] font-bold px-2 py-0.5 rounded-full whitespace-nowrap ${
                            isDone ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-500'
                          }`}>
                            {isDone ? '✓ Đã hoàn thành' : 'Chưa hoàn thành'}
                          </span>

                          {isUrl && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setPreviewUrl(val.split(',')[0]);
                              }}
                              className="text-[11px] text-indigo-600 hover:text-indigo-800 font-semibold inline-flex items-center gap-1 hover:underline ml-auto cursor-pointer whitespace-nowrap"
                              title="Xem file đã đính kèm trước đây"
                            >
                              <Eye className="w-3.5 h-3.5" /> Xem file
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Footer */}
              <div className="bg-slate-50 border-t border-slate-200 px-6 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <span className="text-xs text-slate-500">
                  * Nhấp chuột trực tiếp vào từng ô để đánh dấu hoàn thành hoặc hủy bỏ. Dữ liệu được lưu tự động.
                </span>
                <button 
                  onClick={() => setUploadStudentModal(null)} 
                  className="px-5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg transition-colors font-bold text-sm shadow-xs cursor-pointer self-end sm:self-auto"
                >
                  Đóng
                </button>
              </div>
            </div>
          </div>
        );
      })()}
    </Card>
  );
}
