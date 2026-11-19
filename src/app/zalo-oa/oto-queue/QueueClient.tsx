"use client";

import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Clock, Search, Trash2, Calendar, CheckCircle2, XCircle } from "lucide-react";
import { useState } from "react";
import { deleteZaloQueueItem, updateZaloQueueTime } from "@/actions/zalo";

export default function QueueClient({ initialQueue }: { initialQueue: any[] }) {
  const [queue, setQueue] = useState(initialQueue);
  const [searchTerm, setSearchTerm] = useState("");

  const filtered = queue.filter(q => 
    q.StudentName.toLowerCase().includes(searchTerm.toLowerCase()) ||
    q.CCCD.toLowerCase().includes(searchTerm.toLowerCase()) ||
    q.CourseName.toLowerCase().includes(searchTerm.toLowerCase())
  );

  const handleDelete = async (id: number) => {
    if (!confirm("Bạn có chắc muốn xoá học viên này khỏi hàng đợi tự động?")) return;
    const res = await deleteZaloQueueItem(id);
    if (res.success) {
      setQueue(queue.filter(q => q.ID !== id));
    } else {
      alert("Lỗi xoá: " + res.error);
    }
  };

  const handleUpdateTime = async (id: number, currentVal: string) => {
    const val = prompt("Nhập thời gian gửi mới (YYYY-MM-DDTHH:mm):", currentVal.split('Z')[0]);
    if (!val) return;
    
    const res = await updateZaloQueueTime(id, val);
    if (res.success) {
      setQueue(queue.map(q => q.ID === id ? { ...q, ScheduledTime: new Date(val).toISOString() } : q));
    } else {
      alert("Lỗi cập nhật: " + res.error);
    }
  };

  return (
    <div className="space-y-5 w-full min-w-0">
      <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden">
        <div className="p-4 sm:p-5 bg-slate-50/70 border-b border-slate-200 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <div className="p-1.5 rounded-lg bg-indigo-600 text-white shadow-xs shrink-0">
              <Calendar className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg font-extrabold text-slate-900">Lịch trình tự động ({filtered.length})</h2>
              <p className="text-xs sm:text-sm text-slate-500 mt-0.5">Các tin nhắn có trạng thái Pending và đến giờ hẹn sẽ được gửi đi tự động mỗi 30 phút.</p>
            </div>
          </div>

          <div className="relative w-full md:w-64 shrink-0">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input 
              type="text" 
              placeholder="Tìm tên, CCCD, khóa học..." 
              value={searchTerm}
              onChange={e => setSearchTerm(e.target.value)}
              className="w-full h-9 pl-9 pr-4 border border-slate-200 rounded-lg bg-white text-xs sm:text-sm font-medium focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>
        </div>
        <div className="p-0 bg-white">
          <div className="overflow-x-auto overflow-y-hidden bg-white">
            <table className="w-full text-sm text-left text-slate-600">
              <thead className="bg-slate-50 text-xs font-bold text-slate-600 uppercase tracking-wider border-b border-slate-200">
                <tr>
                  <th className="px-4 py-3.5">Học viên</th>
                  <th className="px-4 py-3.5">Khóa học / Hạng</th>
                  <th className="px-4 py-3.5 whitespace-nowrap">Lịch Gửi</th>
                  <th className="px-4 py-3.5 whitespace-nowrap">Trạng thái</th>
                  <th className="px-4 py-3.5 text-right whitespace-nowrap">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-10 text-center text-slate-500 font-medium">
                      Không có tin nhắn nào trong hàng đợi.
                    </td>
                  </tr>
                ) : (
                  filtered.map(q => (
                    <tr key={q.ID} className="hover:bg-indigo-50/25 transition-colors bg-white">
                      <td className="px-4 py-3 font-bold text-slate-900">
                        {q.StudentName}
                        <div className="text-xs text-slate-500 font-medium mt-0.5 whitespace-nowrap">CCCD: {q.CCCD} • SĐT: {q.Phone}</div>
                      </td>
                      <td className="px-4 py-3 text-slate-700 font-medium">
                        {q.CourseName}
                        <div className="text-xs text-indigo-600 font-bold mt-0.5 whitespace-nowrap">{q.CourseType}</div>
                      </td>
                      <td className="px-4 py-3 text-slate-700 font-semibold whitespace-nowrap">
                        {new Date(q.ScheduledTime).toLocaleString('vi-VN')}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <div className="flex items-center gap-1.5 font-bold whitespace-nowrap">
                          {q.Status === 'Sent' && <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />}
                          {q.Status === 'Failed' && <XCircle className="w-4 h-4 text-rose-500 shrink-0" />}
                          {q.Status === 'Pending' && <Clock className="w-4 h-4 text-amber-500 shrink-0" />}
                          
                          <span className={
                            q.Status === 'Sent' ? 'text-emerald-600' : 
                            (q.Status === 'Failed' ? 'text-rose-600' : 'text-amber-600')
                          }>
                            {q.Status}
                          </span>
                        </div>
                        {q.ErrorDetail && <div className="text-xs text-rose-500 mt-1 max-w-[200px] truncate" title={q.ErrorDetail}>{q.ErrorDetail}</div>}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        {q.Status === 'Pending' && (
                          <div className="flex justify-end items-center gap-2">
                            <button 
                              onClick={() => handleUpdateTime(q.ID, q.ScheduledTime)}
                              className="px-2.5 py-1 text-xs text-indigo-700 bg-indigo-50 border border-indigo-100 hover:bg-indigo-100 rounded-md font-bold transition-colors whitespace-nowrap"
                            >
                              Sửa giờ
                            </button>
                            <button 
                              onClick={() => handleDelete(q.ID)}
                              className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
