"use client";

import { useState } from "react";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Search, GraduationCap, Send, BellRing, Check, Loader2, Clock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useRouter } from "next/navigation";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { submitCourseForApproval, urgeCourseApproval } from "@/actions/admissions";
import { useToast } from "@/components/ui/toast";
import { notifySystemNotificationsChanged } from "@/components/SystemNotificationBell";

export default function AdmissionsListClient({ initialCourses }: { initialCourses: any[] }) {
  const [searchTerm, setSearchTerm] = useState("");
  const [hangFilter, setHangFilter] = useState("ALL");
  const [trungTamFilter, setTrungTamFilter] = useState("ALL");
  const [statusFilter, setStatusFilter] = useState<"ALL" | "PENDING" | "ENROLLING">("ALL");
  const [submitting, setSubmitting] = useState<string | null>(null);
  const [urgingId, setUrgingId] = useState<string | null>(null);
  const [urgedMap, setUrgedMap] = useState<Record<string, boolean>>({});
  const router = useRouter();
  const { toast } = useToast();

  const pendingCoursesCount = initialCourses.filter(
    (c) => c.status === "Chờ duyệt" || c.status === "Mới tạo"
  ).length;
  const enrollingCoursesCount = initialCourses.length - pendingCoursesCount;

  const filtered = initialCourses.filter((c) => {
    const matchSearch =
      (c.name || "").toLowerCase().includes(searchTerm.toLowerCase()) ||
      (c.id || "").toLowerCase().includes(searchTerm.toLowerCase());
    const matchHang = hangFilter === "ALL" || c.hangXe === hangFilter;
    const matchTrungTam = trungTamFilter === "ALL" || c.trungTam === trungTamFilter;
    const isPending = c.status === "Chờ duyệt" || c.status === "Mới tạo";
    const matchStatus =
      statusFilter === "ALL" ||
      (statusFilter === "PENDING" && isPending) ||
      (statusFilter === "ENROLLING" && !isPending);
    return matchSearch && matchHang && matchTrungTam && matchStatus;
  });

  const handleSubmitApproval = async (maKhoa: string) => {
    if (!confirm("Bạn có chắc chắn muốn trình duyệt khóa này sang Phòng Đào tạo & Ban Giám đốc?")) return;
    setSubmitting(maKhoa);
    const res = await submitCourseForApproval(maKhoa);
    setSubmitting(null);
    if (res.success) {
      toast({
        type: "success",
        title: "Đã gửi trình duyệt khóa",
        description: "Phòng Đào tạo và Ban Giám đốc đã nhận được thông báo duyệt khóa.",
      });
      notifySystemNotificationsChanged();
      router.refresh();
    } else {
      alert("Lỗi: " + res.error);
    }
  };

  const handleUrgeApproval = async (course: any) => {
    const isPending = course.status === "Chờ duyệt" || course.status === "Mới tạo";
    let autoSubmitIfEnrolling = false;

    if (!isPending && (course.soHocVienDaNhap || 0) > 0) {
      const wantSubmitAndUrge = confirm(
        `Khóa "${course.name}" đang ở trạng thái Đang tuyển sinh (${course.soHocVienDaNhap}/${course.luuLuong} HV, chưa gửi sang Chờ duyệt).\n\nBấm OK để chuyển sang Chờ duyệt và gửi thông báo HỐI DUYỆT ngay cho Phòng Đào tạo & Ban Giám đốc.`
      );
      if (!wantSubmitAndUrge) return;
      autoSubmitIfEnrolling = true;
    }

    setUrgingId(course.id);
    const res = await urgeCourseApproval(course.id, { autoSubmitIfEnrolling });
    setUrgingId(null);

    if (res.success) {
      setUrgedMap((prev) => ({ ...prev, [course.id]: true }));
      toast({
        type: res.alreadyUrgedRecently ? "info" : "success",
        title: res.alreadyUrgedRecently ? "Đã nhắc duyệt gần đây" : "Đã gửi thông báo Hối duyệt!",
        description:
          res.message ||
          `Đã gửi thông báo nhắc Phòng Đào tạo và Ban Giám đốc duyệt khóa ${course.name}.`,
      });
      notifySystemNotificationsChanged();
      if (res.transitionedToPending) {
        router.refresh();
      }
    } else {
      toast({
        type: "error",
        title: "Không thể gửi hối duyệt",
        description: res.error || "Vui lòng thử lại.",
      });
    }
  };

  const handleUrgeAllPending = async () => {
    setUrgingId("ALL_PENDING");
    const res = await urgeCourseApproval("ALL_PENDING");
    setUrgingId(null);
    if (res.success) {
      setUrgedMap((prev) => ({ ...prev, ALL_PENDING: true }));
      toast({
        type: res.alreadyUrgedRecently ? "info" : "success",
        title: res.alreadyUrgedRecently ? "Đã nhắc duyệt tổng hợp gần đây" : "Đã hối duyệt tất cả khóa chờ!",
        description: res.message,
      });
      notifySystemNotificationsChanged();
    } else {
      toast({
        type: "error",
        title: "Không thể gửi hối duyệt",
        description: res.error,
      });
    }
  };

  return (
    <div className="w-full">
      <Card className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden">
        <CardHeader className="p-3.5 sm:p-4 bg-white border-b border-slate-200/80 flex flex-col xl:flex-row gap-3 items-start xl:items-center justify-between">
          <div className="flex flex-wrap items-center gap-2.5 min-w-0">
            <div className="inline-flex bg-slate-100 p-0.5 rounded-lg border border-slate-200/70">
              {[
                { key: "ALL", label: "Tất cả", count: initialCourses.length },
                { key: "Đại Phát", label: "Đại Phát", count: initialCourses.filter(c => c.trungTam === "Đại Phát").length },
                { key: "Tiến Thành", label: "Tiến Thành", count: initialCourses.filter(c => c.trungTam === "Tiến Thành").length },
              ].map(tab => (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setTrungTamFilter(tab.key)}
                  className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-all flex items-center gap-1.5 cursor-pointer tabular-nums ${
                    trungTamFilter === tab.key
                      ? "bg-white text-slate-900 shadow-2xs"
                      : "text-slate-500 hover:text-slate-800"
                  }`}
                >
                  <span>{tab.label}</span>
                  <span className={`text-[11px] font-bold ${trungTamFilter === tab.key ? "text-indigo-600" : "text-slate-400"}`}>
                    {tab.count}
                  </span>
                </button>
              ))}
            </div>
            <div className="inline-flex bg-slate-100 p-0.5 rounded-lg border border-slate-200/70">
              {[
                { key: "ALL" as const, label: "Tất cả TT", count: initialCourses.length },
                { key: "PENDING" as const, label: "Chờ duyệt", count: pendingCoursesCount },
                { key: "ENROLLING" as const, label: "Đang tuyển sinh", count: enrollingCoursesCount },
              ].map((st) => (
                <button
                  key={st.key}
                  type="button"
                  onClick={() => setStatusFilter(st.key)}
                  className={`px-2.5 py-1.5 rounded-md text-xs font-semibold transition-all flex items-center gap-1 cursor-pointer tabular-nums ${
                    statusFilter === st.key
                      ? "bg-white text-slate-900 shadow-2xs"
                      : "text-slate-500 hover:text-slate-800"
                  }`}
                >
                  <span>{st.label}</span>
                  <span
                    className={`text-[11px] font-bold ${
                      statusFilter === st.key
                        ? st.key === "PENDING"
                          ? "text-amber-600"
                          : "text-indigo-600"
                        : "text-slate-400"
                    }`}
                  >
                    {st.count}
                  </span>
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 w-full xl:w-auto">
            {pendingCoursesCount > 0 && (
              <Button
                type="button"
                size="sm"
                onClick={handleUrgeAllPending}
                disabled={urgingId === "ALL_PENDING"}
                className="h-9 bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-xs gap-1.5 shadow-2xs cursor-pointer"
                title="Gửi thông báo nhắc Phòng Đào tạo và Ban Giám đốc duyệt tất cả các khóa đang chờ duyệt"
              >
                {urgingId === "ALL_PENDING" ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : urgedMap.ALL_PENDING ? (
                  <Check className="w-3.5 h-3.5" />
                ) : (
                  <BellRing className="w-3.5 h-3.5" />
                )}
                <span>
                  {urgedMap.ALL_PENDING
                    ? `Đã hối duyệt (${pendingCoursesCount})`
                    : `Hối duyệt khóa chờ (${pendingCoursesCount})`}
                </span>
              </Button>
            )}
            <div className="relative w-full sm:w-56">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                placeholder="Tìm mã hoặc tên khóa..."
                className="w-full h-9 pl-9 pr-3 border border-slate-200/90 rounded-lg bg-white text-xs sm:text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition-all"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
              />
            </div>
            <Select value={hangFilter} onValueChange={setHangFilter}>
              <SelectTrigger className="w-full sm:w-36 h-9 bg-white border-slate-200/90">
                <SelectValue placeholder="Hạng xe" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">Tất cả hạng</SelectItem>
                <SelectItem value="A1">Hạng A1</SelectItem>
                <SelectItem value="A">Hạng A</SelectItem>
                <SelectItem value="B-TD">Hạng B-TD</SelectItem>
                <SelectItem value="B-SS">Hạng B-SS</SelectItem>
                <SelectItem value="C1">Hạng C1</SelectItem>
                <SelectItem value="C">Hạng C</SelectItem>
                <SelectItem value="D2">Hạng D2</SelectItem>
                <SelectItem value="D">Hạng D</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          <div className="isolate max-h-[72dvh] overflow-auto bg-white">
            <table className="w-full text-sm text-left">
              <thead className="sticky top-0 z-10 bg-slate-50 text-xs font-bold text-slate-600 uppercase tracking-wider border-b border-slate-200 shadow-[0_1px_0_0_#e2e8f0]">
                <tr>
                  <th className="px-4 py-3 whitespace-nowrap">Mã Khóa</th>
                  <th className="px-4 py-3 whitespace-nowrap">Trung Tâm</th>
                  <th className="px-4 py-3 whitespace-nowrap">Hạng Xe</th>
                  <th className="px-4 py-3 whitespace-nowrap">Khai Giảng</th>
                  <th className="px-4 py-3 whitespace-nowrap">Trạng Thái</th>
                  <th className="px-4 py-3 text-center whitespace-nowrap">Tiến Độ Nhập Hồ Sơ</th>
                  <th className="px-4 py-3 text-right whitespace-nowrap">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {filtered.map((c) => {
                  const isMoto = ["A1", "A"].includes(c.hangXe);
                  const isFull = (c.soHocVienDaNhap || 0) >= (c.luuLuong || 1);
                  const isPending = c.status === "Chờ duyệt" || c.status === "Mới tạo";
                  const isUrging = urgingId === c.id;
                  const hasUrged = Boolean(urgedMap[c.id]);
                  const pendingBadgeText =
                    (c.soHocVienDaNhap || 0) > 0
                      ? "Chờ duyệt hồ sơ"
                      : "Chờ duyệt mở tuyển sinh";

                  return (
                    <tr key={c.id} className="hover:bg-indigo-50/25 transition-colors">
                      <td className="px-4 py-3.5 whitespace-nowrap">
                        <div className="font-bold text-slate-900">{c.name}</div>
                        <div className="text-xs text-slate-500 whitespace-nowrap">{c.id}</div>
                      </td>
                      <td className="px-4 py-3.5 text-slate-700 font-medium whitespace-nowrap">
                        {c.trungTam || "Đại Phát"}
                      </td>
                      <td className="px-4 py-3.5 font-bold text-indigo-600 whitespace-nowrap">
                        Hạng {c.hangXe}
                      </td>
                      <td className="px-4 py-3.5 text-slate-600 whitespace-nowrap">
                        {c.khaiGiang}
                      </td>
                      <td className="px-4 py-3.5 whitespace-nowrap">
                        {isPending ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-amber-100 text-amber-900 border border-amber-300 whitespace-nowrap">
                            <Clock className="w-3 h-3 text-amber-700" />
                            {pendingBadgeText}
                          </span>
                        ) : (
                          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold bg-emerald-100 text-emerald-800 border border-emerald-200 whitespace-nowrap">
                            {c.status}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3.5 whitespace-nowrap">
                        <div className="flex flex-col items-center gap-1">
                          <span className="text-sm font-bold text-slate-900 whitespace-nowrap tabular-nums">
                            {c.soHocVienDaNhap} / {c.luuLuong}
                          </span>
                          <div className="w-32 h-2 bg-slate-100 rounded-full overflow-hidden">
                            <div
                              className={`h-full rounded-full ${
                                isFull ? "bg-emerald-500" : isPending ? "bg-amber-500" : "bg-indigo-500"
                              }`}
                              style={{
                                width: `${Math.min(
                                  100,
                                  (c.soHocVienDaNhap / (c.luuLuong || 1)) * 100
                                )}%`,
                              }}
                            />
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-2">
                          {(!isPending || (c.soHocVienDaNhap || 0) > 0) && (
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() =>
                                router.push(
                                  `${isMoto ? "/admissions/moto" : "/admissions/oto"}?courseId=${encodeURIComponent(
                                    c.id
                                  )}&center=${encodeURIComponent(c.trungTam || "Đại Phát")}`
                                )
                              }
                              className="gap-1.5 whitespace-nowrap cursor-pointer"
                            >
                              <GraduationCap className="w-4 h-4" />
                              {isPending || isFull ? "Xem HS" : "Nhập HS"}
                            </Button>
                          )}

                          {isPending ? (
                            <Button
                              type="button"
                              size="sm"
                              onClick={() => handleUrgeApproval(c)}
                              disabled={isUrging}
                              title="Gửi thông báo nhắc Phòng Đào tạo và Ban Giám đốc ưu tiên duyệt khóa tuyển sinh này"
                              className={`gap-1.5 font-bold whitespace-nowrap cursor-pointer ${
                                hasUrged
                                  ? "bg-amber-100 hover:bg-amber-200 text-amber-900 border border-amber-300"
                                  : "bg-amber-500 hover:bg-amber-600 text-slate-950 shadow-2xs"
                              }`}
                            >
                              {isUrging ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : hasUrged ? (
                                <Check className="w-3.5 h-3.5 text-emerald-700" />
                              ) : (
                                <BellRing className="w-3.5 h-3.5" />
                              )}
                              <span>{hasUrged ? "Đã hối duyệt" : "Hối duyệt"}</span>
                            </Button>
                          ) : (
                            (isFull || (c.soHocVienDaNhap || 0) > 0) && (
                              <Button
                                size="sm"
                                className={`gap-1.5 text-white font-bold whitespace-nowrap cursor-pointer ${
                                  isFull
                                    ? "bg-emerald-600 hover:bg-emerald-700"
                                    : "bg-indigo-600 hover:bg-indigo-700"
                                }`}
                                onClick={() => handleSubmitApproval(c.id)}
                                disabled={submitting === c.id}
                              >
                                <Send className="w-3.5 h-3.5" />
                                Gửi Duyệt
                              </Button>
                            )
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {filtered.length === 0 && (
                  <tr>
                    <td colSpan={7} className="px-4 py-8 text-center text-slate-500 font-medium">
                      Không có khóa tuyển sinh nào khớp bộ lọc hiện tại.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
