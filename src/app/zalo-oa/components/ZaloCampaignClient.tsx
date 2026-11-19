"use client";

import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { useState, useEffect } from "react";
import { getStudentsForZalo, sendZaloMessage } from "@/actions/zalo";
import { Send, Users, FileText, CheckCircle2, XCircle, Clock } from "lucide-react";

type ZaloCampaignClientProps = {
  campaignType: 'MOTO' | 'OTO';
  courses: any[];
  config: any;
};

export default function ZaloCampaignClient({ campaignType, courses, config }: ZaloCampaignClientProps) {
  const [selectedCourse, setSelectedCourse] = useState("");
  const [students, setStudents] = useState<any[]>([]);
  const [courseInfo, setCourseInfo] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);

  // Template parameters
  const [params, setParams] = useState({
    dia_diem_hoc: "209 Nguyễn Thị Đành, Xã Tân Thới Hiệp, Thành Phố Hồ Chí Minh",
    dia_diem_thi: "1968/10 Lê Quang Đạo, Ấp 10, Hóc Môn, Hồ Chí Minh",
    ten_san_thi: "Trung tâm SHLX Hóc Môn",
    thoi_gian_tap_trung: "06:30 15/08/2026",
    ngay_ket_thuc_lt: "", // For OTO Stage 2 Auto-schedule
    oto_ngay_bat_dau: "",
    oto_ngay_ket_thuc: "",
    oto_ten_khoa_hoc: "",
    oto_hang: ""
  });

  const handleCourseChange = async (e: React.ChangeEvent<HTMLSelectElement>) => {
    const cid = e.target.value;
    setSelectedCourse(cid);
    if (!cid) {
      setStudents([]);
      setCourseInfo(null);
      return;
    }

    setLoading(true);
    const data = await getStudentsForZalo(cid);
    setLoading(false);

    if (data) {
      setCourseInfo(data.course);
      // Initialize student status
      const stds = data.students.map(s => {
        let status = 'Chờ gửi';
        if (!s.sdt || s.sdt.trim() === '' || s.sdt === '0' || s.sdt === '0.0') {
          status = 'Lỗi: Thiếu SĐT';
        }
        return { ...s, sendStatus: status, errorDetail: '' };
      });
      setStudents(stds);
      
      setParams(p => ({
        ...p,
        oto_ngay_bat_dau: data.course.khaiGiang || "",
        oto_ngay_ket_thuc: data.course.beGiang || "",
        oto_ten_khoa_hoc: data.course.name || "",
        oto_hang: data.course.hang || ""
      }));
    }
  };

  const startSending = async () => {
    if (!config || !config.AccessToken) {
      alert("Hệ thống chưa cấu hình Access Token Zalo OA.");
      return;
    }
    const templateId = campaignType === 'MOTO' ? config.TemplateID_Moto : config.TemplateID_Oto;
    if (!templateId) {
      alert("Chưa cấu hình Template ID cho " + campaignType);
      return;
    }

    if (!confirm(`Bạn có chắc chắn muốn gửi ${students.length} tin nhắn ZNS?`)) return;

    setSending(true);
    const newStds = [...students];
    
    for (let i = 0; i < newStds.length; i++) {
      const std = newStds[i];
      if (std.sendStatus.startsWith('Lỗi')) continue; // Skip bad data
      if (std.sendStatus === 'Thành công') continue; // Skip already sent

      std.sendStatus = 'Đang gửi...';
      setStudents([...newStds]); // trigger re-render

      const payloadData = {
        ten_hoc_vien: std.name,
        ngay_bat_dau: params.oto_ngay_bat_dau || courseInfo.khaiGiang,
        ngay_ket_thuc: params.oto_ngay_ket_thuc || courseInfo.beGiang,
        ten_khoa_hoc: params.oto_ten_khoa_hoc || courseInfo.name,
        cccd: std.cccd,
        hang: params.oto_hang || courseInfo.hang,

        // --- Bổ sung thêm các biến cũ đề phòng mẫu MOTO sử dụng ---
        ngay_khai_giang: courseInfo.khaiGiang,
        dia_diem_hoc: params.dia_diem_hoc,
        hang_dao_tao: courseInfo.hang,
        ngay_be_giang: courseInfo.beGiang,
        ngay_cap_gxn: courseInfo.satHach,
        dia_diem_thi: params.dia_diem_thi,
        thoi_gian_tap_trung: params.thoi_gian_tap_trung,
        ten_san_thi: params.ten_san_thi,
        ngay_sinh: std.dob
      };

      const res = await sendZaloMessage({
        phone: std.sdt,
        template_id: templateId,
        template_data: payloadData,
        campaignType,
        studentName: std.name,
        cccd: std.cccd,
        courseName: courseInfo.name,
        teacherName: std.gv,
        scheduleStage2Date: campaignType === 'OTO' ? params.ngay_ket_thuc_lt : undefined,
        courseType: courseInfo.hang
      });

      std.sendStatus = res.success ? 'Thành công' : 'Thất bại';
      std.errorDetail = res.success ? '' : res.error || res.message;
      setStudents([...newStds]);
    }
    
    setSending(false);
    alert("Hoàn tất chiến dịch gửi tin nhắn!");
  };

  const handleParamChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setParams({ ...params, [e.target.name]: e.target.value });
  };

  return (
    <div className="space-y-5 w-full min-w-0">
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-start">
        <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden lg:col-span-1 h-fit">
          <div className="p-4 sm:p-5 bg-slate-50/70 border-b border-slate-200 flex items-center gap-2.5">
            <div className="p-1.5 rounded-lg bg-indigo-600 text-white shadow-xs shrink-0">
              <FileText className="w-5 h-5" />
            </div>
            <h2 className="text-lg font-extrabold text-slate-900">
              Thiết lập chiến dịch
            </h2>
          </div>
          <div className="p-6 bg-white space-y-4">
            <div className="space-y-1.5">
              <label className="text-sm font-bold text-slate-700 block">Chọn khóa học</label>
              <select 
                value={selectedCourse} 
                onChange={handleCourseChange}
                className="w-full h-10 px-3 border border-slate-200 rounded-lg bg-white text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500 font-semibold text-sm"
              >
                <option value="">-- Chọn một khóa học --</option>
                {courses.map(c => (
                  <option key={c.id} value={c.id}>{c.name} ({c.khaiGiang || '?'})</option>
                ))}
              </select>
            </div>
            
            {campaignType === 'MOTO' && <hr className="border-slate-200" />}
            
            <div className="space-y-3">
              {campaignType === 'MOTO' && <h3 className="text-sm font-bold text-slate-800">Tham số cố định (Dùng cho mẫu)</h3>}
              
              {campaignType === 'MOTO' && (
                <>
                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-slate-600 block">Địa điểm học</label>
                    <input name="dia_diem_hoc" value={params.dia_diem_hoc} onChange={handleParamChange} className="w-full h-9 px-3 border border-slate-200 rounded-lg bg-white text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500" />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-slate-600 block">Địa điểm thi</label>
                    <input name="dia_diem_thi" value={params.dia_diem_thi} onChange={handleParamChange} className="w-full h-9 px-3 border border-slate-200 rounded-lg bg-white text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500" />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-slate-600 block">Tên sân thi</label>
                    <input name="ten_san_thi" value={params.ten_san_thi} onChange={handleParamChange} className="w-full h-9 px-3 border border-slate-200 rounded-lg bg-white text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500" />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-slate-600 block">Thời gian tập trung</label>
                    <input name="thoi_gian_tap_trung" value={params.thoi_gian_tap_trung} onChange={handleParamChange} className="w-full h-9 px-3 border border-slate-200 rounded-lg bg-white text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500" />
                  </div>
                </>
              )}
              
              {campaignType === 'OTO' && (
                <>
                  <h3 className="text-sm font-bold text-slate-800">Dữ liệu mẫu tin nhắn Ô Tô</h3>
                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-slate-600 block">Tên khóa học</label>
                    <input name="oto_ten_khoa_hoc" value={params.oto_ten_khoa_hoc} onChange={handleParamChange} className="w-full h-9 px-3 border border-slate-200 rounded-lg bg-white text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500" />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-slate-600 block">Hạng</label>
                    <input name="oto_hang" value={params.oto_hang} onChange={handleParamChange} className="w-full h-9 px-3 border border-slate-200 rounded-lg bg-white text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500" />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-slate-600 block">Ngày bắt đầu</label>
                    <input name="oto_ngay_bat_dau" value={params.oto_ngay_bat_dau} onChange={handleParamChange} className="w-full h-9 px-3 border border-slate-200 rounded-lg bg-white text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500" />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-slate-600 block">Ngày kết thúc</label>
                    <input name="oto_ngay_ket_thuc" value={params.oto_ngay_ket_thuc} onChange={handleParamChange} className="w-full h-9 px-3 border border-slate-200 rounded-lg bg-white text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500" />
                  </div>

                  <div className="space-y-1.5 mt-4 p-3.5 bg-indigo-50/70 border border-indigo-100 rounded-xl">
                    <label className="text-xs font-bold text-indigo-800 block">Ngày kết thúc Lý thuyết (Để tự động gửi Giai đoạn 2 - Nếu còn dùng)</label>
                    <input 
                      type="datetime-local" 
                      name="ngay_ket_thuc_lt" 
                      value={params.ngay_ket_thuc_lt} 
                      onChange={handleParamChange} 
                      className="w-full h-9 px-3 bg-white border border-indigo-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500" 
                    />
                    <p className="text-xs text-indigo-600 mt-1">
                      Sau khi GĐ1 được gửi, học viên sẽ được đưa vào hàng đợi chờ tới giờ này để tự động gửi mẫu GĐ2.
                    </p>
                  </div>
                </>
              )}
            </div>

            <button 
              onClick={startSending} 
              disabled={sending || students.length === 0}
              className="w-full h-10 mt-4 text-white text-sm font-bold rounded-lg flex justify-center items-center gap-2 shadow-xs transition-colors bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-300 disabled:cursor-not-allowed"
            >
              <Send className={`w-4 h-4 ${sending ? 'animate-pulse' : ''}`} />
              {sending ? 'Đang gửi...' : 'Phát hành chiến dịch ZNS'}
            </button>
          </div>
        </div>

        <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden lg:col-span-2">
          <div className="p-4 sm:p-5 bg-slate-50/70 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="p-1.5 rounded-lg bg-indigo-600 text-white shadow-xs shrink-0">
                <Users className="w-5 h-5" />
              </div>
              <h2 className="text-lg font-extrabold text-slate-900">
                Danh sách học viên ({students.length})
              </h2>
            </div>
            <div className="text-xs sm:text-sm font-bold flex items-center gap-3">
              <span className="text-emerald-700 bg-emerald-50 border border-emerald-200/80 px-2.5 py-1 rounded-lg whitespace-nowrap">Hợp lệ: {students.filter(s => !s.sendStatus.startsWith('Lỗi')).length}</span>
              <span className="text-rose-700 bg-rose-50 border border-rose-200/80 px-2.5 py-1 rounded-lg whitespace-nowrap">Lỗi SĐT: {students.filter(s => s.sendStatus.startsWith('Lỗi')).length}</span>
            </div>
          </div>
          <div className="p-0 bg-white">
            {loading ? (
              <div className="p-12 text-center text-slate-500 font-medium">Đang tải dữ liệu học viên...</div>
            ) : students.length === 0 ? (
              <div className="p-12 text-center text-slate-500 font-medium flex flex-col items-center">
                <Users className="w-12 h-12 text-slate-300 mb-3" />
                Vui lòng chọn khóa học để xem danh sách.
              </div>
            ) : (
              <div className="overflow-x-auto overflow-y-hidden bg-white">
                <table className="w-full text-sm text-left text-slate-600">
                  <thead className="bg-slate-50 text-xs font-bold text-slate-600 uppercase tracking-wider border-b border-slate-200">
                    <tr>
                      <th className="px-4 py-3.5">Họ và Tên</th>
                      <th className="px-4 py-3.5">Giáo Viên</th>
                      <th className="px-4 py-3.5 whitespace-nowrap">SĐT</th>
                      <th className="px-4 py-3.5 whitespace-nowrap">Trạng thái Gửi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {students.map((s, i) => (
                      <tr key={i} className="hover:bg-indigo-50/25 transition-colors bg-white">
                        <td className="px-4 py-3 font-bold text-slate-900">
                          {s.name}
                          <div className="text-xs text-slate-500 font-medium mt-0.5 whitespace-nowrap">CCCD: {s.cccd}</div>
                        </td>
                        <td className="px-4 py-3 text-slate-600 font-medium">{s.gv}</td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <span className={`inline-flex px-2.5 py-0.5 rounded-md text-xs font-bold whitespace-nowrap ${s.sendStatus.startsWith('Lỗi') ? 'bg-rose-100 text-rose-700' : 'bg-slate-100 text-slate-700'}`}>
                            {s.sdt || 'Trống'}
                          </span>
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <div className="flex items-center gap-1.5 font-bold whitespace-nowrap">
                            {s.sendStatus === 'Thành công' && <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />}
                            {s.sendStatus === 'Thất bại' && <XCircle className="w-4 h-4 text-rose-500 shrink-0" />}
                            {s.sendStatus.startsWith('Lỗi') && <XCircle className="w-4 h-4 text-rose-500 shrink-0" />}
                            {(s.sendStatus === 'Chờ gửi' || s.sendStatus === 'Đang gửi...') && <Clock className={`w-4 h-4 text-amber-500 shrink-0 ${s.sendStatus === 'Đang gửi...' ? 'animate-spin' : ''}`} />}
                            
                            <span className={
                              s.sendStatus === 'Thành công' ? 'text-emerald-600' : 
                              (s.sendStatus === 'Thất bại' || s.sendStatus.startsWith('Lỗi') ? 'text-rose-600' : 'text-amber-600')
                            }>
                              {s.sendStatus}
                            </span>
                          </div>
                          {s.errorDetail && <div className="text-xs text-rose-500 mt-1 whitespace-normal max-w-[240px]">{s.errorDetail}</div>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
