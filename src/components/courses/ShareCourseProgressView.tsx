"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { QRCodeSVG } from "qrcode.react";
import {
  BookOpen,
  Calendar,
  Car,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  Flag,
  GraduationCap,
  MapPin,
  MessageCircle,
  Monitor,
  Navigation,
  RefreshCw,
  Search,
  Users,
  Award,
} from "lucide-react";
import {
  getSharedCourseByBaseAndSuffix,
  getSharedCourseProgressByCode,
  type SharedCourseProgressData,
} from "@/actions/course-share";

function parseDmyToMidnightMs(dmy?: string | null): number | null {
  if (!dmy || dmy === "-") return null;
  const clean = dmy.trim().split(" ")[0];
  const parts = clean.split(/[-/]/);
  if (parts.length !== 3) return null;
  let y: number;
  let m: number;
  let d: number;
  if (parts[0].length === 4) {
    y = Number(parts[0]);
    m = Number(parts[1]);
    d = Number(parts[2]);
  } else {
    d = Number(parts[0]);
    m = Number(parts[1]);
    y = Number(parts[2]);
  }
  if (!y || !m || !d) return null;
  const dt = new Date(y, m - 1, d);
  return Number.isNaN(dt.getTime()) ? null : dt.getTime();
}

const DAY_MS = 86_400_000;

type PhaseState = "active" | "upcoming" | "completed" | "unscheduled";

interface PhaseDescriptor {
  key: string;
  orderLabel: string;
  title: string;
  subtitle: string;
  startDmy: string;
  endDmy: string;
  isMilestone?: boolean;
  state: PhaseState;
  statusBadge: string;
  progressPct: number;
  durationDays: number | null;
  accentBg: string;
  accentBorder: string;
  accentText: string;
  barColor: string;
  icon: React.ComponentType<{ className?: string }>;
}

function evaluatePhase(params: {
  key: string;
  orderLabel: string;
  title: string;
  subtitle: string;
  startDmy: string;
  endDmy?: string;
  isMilestone?: boolean;
  todayMs: number;
  accentBg: string;
  accentBorder: string;
  accentText: string;
  barColor: string;
  icon: React.ComponentType<{ className?: string }>;
}): PhaseDescriptor {
  const startStr = (params.startDmy || "").trim();
  const endStr = (params.endDmy ?? params.startDmy ?? "").trim();
  const sMs = parseDmyToMidnightMs(startStr);
  const eMs = parseDmyToMidnightMs(endStr) ?? sMs;

  if (sMs === null || eMs === null) {
    return {
      ...params,
      startDmy: startStr || "",
      endDmy: endStr || "",
      state: "unscheduled",
      statusBadge: "Chưa xếp lịch",
      progressPct: 0,
      durationDays: null,
    };
  }

  const effectiveEnd = Math.max(sMs, eMs);
  const durationDays = Math.round((effectiveEnd - sMs) / DAY_MS) + 1;

  if (params.todayMs < sMs) {
    const daysUntil = Math.round((sMs - params.todayMs) / DAY_MS);
    return {
      ...params,
      startDmy: startStr,
      endDmy: endStr,
      state: "upcoming",
      statusBadge:
        daysUntil === 1 ? "Bắt đầu ngày mai" : `Bắt đầu sau ${daysUntil} ngày`,
      progressPct: 0,
      durationDays,
    };
  }

  if (params.todayMs > effectiveEnd) {
    return {
      ...params,
      startDmy: startStr,
      endDmy: endStr,
      state: "completed",
      statusBadge: "Đã hoàn thành",
      progressPct: 100,
      durationDays,
    };
  }

  const elapsed = Math.round((params.todayMs - sMs) / DAY_MS) + 1;
  const remaining = Math.round((effectiveEnd - params.todayMs) / DAY_MS);
  const pct = Math.min(100, Math.max(8, Math.round((elapsed / durationDays) * 100)));

  return {
    ...params,
    startDmy: startStr,
    endDmy: endStr,
    state: "active",
    statusBadge:
      params.isMilestone
        ? "Diễn ra hôm nay!"
        : remaining === 0
          ? "Đang diễn ra • Hôm nay ngày cuối"
          : `Đang diễn ra • Còn ${remaining} ngày`,
    progressPct: pct,
    durationDays,
  };
}

export default function ShareCourseProgressView({
  initialData,
  baseCode,
  courseSuffix,
  shareCode,
}: {
  initialData: SharedCourseProgressData;
  baseCode?: string;
  courseSuffix?: string;
  shareCode?: string;
}) {
  const [data, setData] = useState<SharedCourseProgressData>(initialData);
  const [refreshing, setRefreshing] = useState(false);
  const [copiedSummary, setCopiedSummary] = useState(false);
  const [copiedGroupLink, setCopiedGroupLink] = useState(false);

  const effectiveBase = baseCode || initialData.baseCode || "tiendo";

  const fetchFresh = useCallback(async () => {
    if (baseCode && courseSuffix) {
      const res = await getSharedCourseByBaseAndSuffix(baseCode, courseSuffix);
      return res.course;
    }
    if (shareCode) {
      return await getSharedCourseProgressByCode(shareCode);
    }
    const res = await getSharedCourseByBaseAndSuffix(effectiveBase, initialData.maKhoa);
    return res.course;
  }, [baseCode, courseSuffix, shareCode, effectiveBase, initialData.maKhoa]);

  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      const fresh = await fetchFresh();
      if (fresh) setData(fresh);
    } finally {
      setRefreshing(false);
    }
  }, [fetchFresh]);

  useEffect(() => {
    const timer = setInterval(() => {
      fetchFresh().then((fresh) => {
        if (fresh) setData(fresh);
      });
    }, 30_000);
    return () => clearInterval(timer);
  }, [fetchFresh]);

  const todayMs = useMemo(() => {
    return parseDmyToMidnightMs(data.todayIso) ?? 0;
  }, [data.todayIso]);

  const phases = useMemo<PhaseDescriptor[]>(() => {
    const list: PhaseDescriptor[] = [
      evaluatePhase({
        key: "khai_giang",
        orderLabel: "Mốc mở khóa",
        title: "Khai giảng khóa đào tạo",
        subtitle: "Ngày chính thức bắt đầu khóa học theo Quyết định mở khóa",
        startDmy: data.khaiGiang,
        isMilestone: true,
        todayMs,
        accentBg: "bg-indigo-50",
        accentBorder: "border-indigo-200",
        accentText: "text-indigo-800",
        barColor: "bg-indigo-600",
        icon: Flag,
      }),
      evaluatePhase({
        key: "ly_thuyet",
        orderLabel: "Phần 1",
        title: "Học Lý thuyết",
        subtitle: "Pháp luật giao thông đường bộ, cấu tạo xe, đạo đức & mô phỏng tình huống",
        startDmy: data.lt.bd,
        endDmy: data.lt.kt,
        todayMs,
        accentBg: "bg-emerald-50",
        accentBorder: "border-emerald-200",
        accentText: "text-emerald-800",
        barColor: "bg-emerald-500",
        icon: BookOpen,
      }),
      evaluatePhase({
        key: "sa_hinh",
        orderLabel: "Phần 2",
        title: "Thực hành lái xe (Sa hình & Kỹ năng cơ bản)",
        subtitle: "Tập lái thực hành trong sân tập và bài thi liên hoàn trong hình",
        startDmy: data.sh.bd,
        endDmy: data.sh.kt,
        todayMs,
        accentBg: "bg-amber-50",
        accentBorder: "border-amber-200",
        accentText: "text-amber-900",
        barColor: "bg-amber-500",
        icon: Car,
      }),
    ];

    if (!data.isMoto) {
      list.push(
        evaluatePhase({
          key: "cabin",
          orderLabel: "Phần 3",
          title: "Học Cabin điện tử mô phỏng",
          subtitle: "Thực hành đủ số giờ bắt buộc trên buồng lái Cabin mô phỏng",
          startDmy: data.cb.bd,
          endDmy: data.cb.kt,
          todayMs,
          accentBg: "bg-orange-50",
          accentBorder: "border-orange-200",
          accentText: "text-orange-900",
          barColor: "bg-orange-500",
          icon: Monitor,
        }),
        evaluatePhase({
          key: "dat",
          orderLabel: "Phần 4",
          title: "Chạy đường trường DAT (Giám sát thời gian & Km)",
          subtitle: "Hoàn thành đủ số giờ & số km đường trường thực tế (gồm ban đêm / số tự động)",
          startDmy: data.dat.bd,
          endDmy: data.dat.kt,
          todayMs,
          accentBg: "bg-sky-50",
          accentBorder: "border-sky-200",
          accentText: "text-sky-900",
          barColor: "bg-sky-500",
          icon: Navigation,
        })
      );
    }

    list.push(
      evaluatePhase({
        key: "be_giang",
        orderLabel: "Mốc kết khóa",
        title: "Bế giảng khóa đào tạo",
        subtitle: "Chốt hoàn thành chương trình đào tạo và điều kiện dự thi",
        startDmy: data.beGiang,
        isMilestone: true,
        todayMs,
        accentBg: "bg-violet-50",
        accentBorder: "border-violet-200",
        accentText: "text-violet-900",
        barColor: "bg-violet-600",
        icon: GraduationCap,
      }),
      evaluatePhase({
        key: "tot_nghiep",
        orderLabel: "Kỳ thi 1",
        title: "Thi Tốt nghiệp cấp Chứng chỉ sơ cấp",
        subtitle: "Kiểm tra kết thúc khóa tại Trung tâm trước kỳ thi Sát hạch",
        startDmy: data.totNghiep,
        isMilestone: true,
        todayMs,
        accentBg: "bg-blue-50",
        accentBorder: "border-blue-200",
        accentText: "text-blue-900",
        barColor: "bg-blue-600",
        icon: Award,
      }),
      evaluatePhase({
        key: "sat_hach",
        orderLabel: "Kỳ thi 2",
        title: "Thi Sát hạch cấp Giấy phép lái xe",
        subtitle: "Kỳ thi Sát hạch chính thức (dự kiến / theo Quyết định Sở)",
        startDmy: data.satHach,
        isMilestone: true,
        todayMs,
        accentBg: "bg-rose-50",
        accentBorder: "border-rose-200",
        accentText: "text-rose-900",
        barColor: "bg-rose-600",
        icon: Flag,
      })
    );

    return list;
  }, [data, todayMs]);

  const overallCourseProgress = useMemo(() => {
    const kgMs = parseDmyToMidnightMs(data.khaiGiang);
    const bgMs = parseDmyToMidnightMs(data.beGiang);
    const activePhases = phases.filter((p) => p.state === "active" && !p.isMilestone);

    let currentHeadline = "Đang cập nhật lịch đào tạo";
    if (activePhases.length > 0) {
      currentHeadline = `Hiện tại: ${activePhases.map((p) => p.title.split(" (")[0]).join(" + ")}`;
    } else if (kgMs !== null && todayMs < kgMs) {
      const waitDays = Math.round((kgMs - todayMs) / DAY_MS);
      currentHeadline = `Chưa khai giảng (còn ${waitDays} ngày tới ngày Khai giảng)`;
    } else if (bgMs !== null && todayMs > bgMs) {
      const shMs = parseDmyToMidnightMs(data.satHach);
      if (shMs !== null && todayMs <= shMs) {
        const toExam = Math.round((shMs - todayMs) / DAY_MS);
        currentHeadline =
          toExam === 0
            ? "Đã bế giảng • Hôm nay thi Sát hạch!"
            : `Đã bế giảng • Còn ${toExam} ngày tới kỳ thi Sát hạch`;
      } else {
        currentHeadline = "Khóa học đã bế giảng";
      }
    }

    let pct = 0;
    let totalSpanDays: number | null = null;
    if (kgMs !== null && bgMs !== null && bgMs >= kgMs) {
      totalSpanDays = Math.round((bgMs - kgMs) / DAY_MS) + 1;
      if (todayMs < kgMs) pct = 0;
      else if (todayMs >= bgMs) pct = 100;
      else pct = Math.min(99, Math.max(3, Math.round(((todayMs - kgMs + DAY_MS) / (bgMs - kgMs + DAY_MS)) * 100)));
    }

    return { currentHeadline, pct, totalSpanDays };
  }, [data.khaiGiang, data.beGiang, data.satHach, phases, todayMs]);

  const handleCopyScheduleText = async () => {
    const lines = [
      `📅 LỊCH TIẾN ĐỘ ĐÀO TẠO — ${data.tenKhoa} (${data.maKhoa})`,
      `• Cơ sở: Trung tâm ${data.trungTam} | Hạng ${data.hangXe}`,
      `• Khai giảng: ${data.khaiGiang || "Chưa xếp"}`,
      `• Phần 1 - Lý thuyết: ${data.lt.bd || "—"} → ${data.lt.kt || "—"}`,
      `• Phần 2 - Thực hành Sa hình: ${data.sh.bd || "—"} → ${data.sh.kt || "—"}`,
      ...(!data.isMoto
        ? [
            `• Phần 3 - Học Cabin: ${data.cb.bd || "—"} → ${data.cb.kt || "—"}`,
            `• Phần 4 - Chạy DAT: ${data.dat.bd || "—"} → ${data.dat.kt || "—"}`,
          ]
        : []),
      `• Bế giảng: ${data.beGiang || "Chưa xếp"}`,
      ...(data.totNghiep ? [`• Thi Tốt nghiệp: ${data.totNghiep}`] : []),
      `• Thi Sát hạch: ${data.satHach || "Đang cập nhật"}`,
      ...(data.zaloGroup?.link ? [`💬 Nhóm Zalo lớp: ${data.zaloGroup.link}`] : []),
      typeof window !== "undefined" ? `🔗 Theo dõi trực tuyến: ${window.location.href}` : "",
    ].filter(Boolean);

    try {
      await navigator.clipboard.writeText(lines.join("\n"));
      setCopiedSummary(true);
      setTimeout(() => setCopiedSummary(false), 2500);
    } catch {
      // Ignore clipboard failure
    }
  };

  const todayDmy = useMemo(() => {
    const [y, m, d] = (data.todayIso || "").split("-");
    return y && m && d ? `${d}-${m}-${y}` : data.todayIso;
  }, [data.todayIso]);

  return (
    <div className="min-h-screen bg-slate-100/80 text-slate-900 pb-12">
      {/* Thanh đầu trang cố định gọn gàng cho điện thoại Giáo viên */}
      <div className="bg-slate-900 text-white sticky top-0 z-30 border-b border-slate-800 shadow-md">
        <div className="max-w-4xl mx-auto px-4 py-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-indigo-600 flex items-center justify-center shrink-0 shadow-xs">
              <GraduationCap className="w-5 h-5 text-white" />
            </div>
            <div className="min-w-0">
              <div className="text-[11px] font-bold uppercase tracking-wider text-indigo-300 truncate">
                Tiến độ đào tạo dành cho Giáo viên • {data.trungTam}
              </div>
              <h1 className="text-sm sm:text-base font-extrabold truncate">
                {data.tenKhoa}{" "}
                <span className="text-xs font-mono font-normal text-slate-400">
                  [{data.maKhoa}]
                </span>
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <Link
              href={`/s/${encodeURIComponent(effectiveBase)}`}
              className="h-8 px-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-bold inline-flex items-center gap-1.5 transition-colors"
              title="Nhập mã khóa khác để tra cứu"
            >
              <Search className="w-3.5 h-3.5 text-sky-400" />
              <span className="hidden sm:inline">Đổi mã khóa</span>
            </Link>
            <button
              type="button"
              onClick={handleCopyScheduleText}
              className="h-8 px-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
              title="Sao chép tóm tắt lịch đào tạo"
            >
              {copiedSummary ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                  <span className="hidden sm:inline text-emerald-300">Đã chép</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5 text-slate-300" />
                  <span className="hidden sm:inline">Chép lịch</span>
                </>
              )}
            </button>
            <button
              type="button"
              onClick={handleRefresh}
              disabled={refreshing}
              className="h-8 px-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-60"
              title="Cập nhật lịch mới nhất từ Phòng Đào tạo"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? "animate-spin" : ""}`} />
              <span className="hidden sm:inline">Làm mới</span>
            </button>
          </div>
        </div>
      </div>

      <div className="max-w-4xl mx-auto px-3.5 sm:px-5 pt-4 sm:pt-6 space-y-5">
        {/* Khối Tổng quan Khóa học & Thanh Tiến độ Tổng */}
        <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs p-4 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="px-2.5 py-0.5 rounded-md bg-indigo-600 text-white text-xs font-extrabold">
                  Hạng {data.hangXe}
                </span>
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md bg-slate-100 border border-slate-200 text-slate-700 text-xs font-bold">
                  <MapPin className="w-3 h-3 text-indigo-600" />
                  Cơ sở {data.trungTam}
                </span>
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold">
                  <Calendar className="w-3 h-3 text-emerald-600" />
                  Hôm nay: {todayDmy}
                </span>
              </div>
              <h2 className="text-lg sm:text-xl font-black text-slate-900 pt-1">
                {data.tenKhoa}
              </h2>
              <p className="text-xs sm:text-sm font-semibold text-indigo-700">
                {overallCourseProgress.currentHeadline}
              </p>
            </div>

            <div className="text-right text-[11px] text-slate-400">
              <div>Đồng bộ trực tiếp từ Phòng Đào tạo</div>
              <div className="font-mono font-semibold text-slate-600 mt-0.5">
                Cập nhật: {data.fetchedAtDisplay}
              </div>
            </div>
          </div>

          {/* Thanh tiến độ tổng từ Khai giảng -> Bế giảng */}
          <div className="bg-slate-50 rounded-xl border border-slate-200/80 p-3.5 space-y-2">
            <div className="flex items-center justify-between text-xs font-bold">
              <span className="text-slate-600">
                Tiến độ khóa học ({data.khaiGiang || "—"} → {data.beGiang || "—"})
              </span>
              <span className="text-indigo-700 tabular-nums">
                {overallCourseProgress.pct}%
                {overallCourseProgress.totalSpanDays
                  ? ` • ${overallCourseProgress.totalSpanDays} ngày`
                  : data.tongNgay
                    ? ` • ${data.tongNgay} ngày`
                    : ""}
              </span>
            </div>
            <div className="w-full h-2.5 rounded-full bg-slate-200 overflow-hidden">
              <div
                className="h-full rounded-full bg-gradient-to-r from-indigo-600 via-sky-500 to-emerald-500 transition-all duration-500"
                style={{ width: `${overallCourseProgress.pct}%` }}
              />
            </div>
          </div>

          {/* 4 Thẻ chỉ số nhanh */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 px-3.5 py-2.5">
              <div className="text-[11px] font-bold text-slate-500 uppercase">Khai giảng</div>
              <div className="text-sm sm:text-base font-extrabold text-slate-900 mt-0.5 tabular-nums">
                {data.khaiGiang || "Chưa xếp"}
              </div>
            </div>
            <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 px-3.5 py-2.5">
              <div className="text-[11px] font-bold text-slate-500 uppercase">Bế giảng</div>
              <div className="text-sm sm:text-base font-extrabold text-slate-900 mt-0.5 tabular-nums">
                {data.beGiang || "Chưa xếp"}
              </div>
            </div>
            <div className="rounded-xl border border-rose-200/80 bg-rose-50/60 px-3.5 py-2.5">
              <div className="text-[11px] font-bold text-rose-700 uppercase">Thi Sát hạch</div>
              <div className="text-sm sm:text-base font-extrabold text-rose-700 mt-0.5 tabular-nums">
                {data.satHach || "Đang cập nhật"}
              </div>
            </div>
            <div className="rounded-xl border border-indigo-200/80 bg-indigo-50/60 px-3.5 py-2.5">
              <div className="text-[11px] font-bold text-indigo-700 uppercase">Quy mô khóa</div>
              <div className="text-sm sm:text-base font-extrabold text-indigo-900 mt-0.5 tabular-nums">
                {data.soHocVien || data.luuLuong} HV
                {!data.isMoto && data.soXe > 0 ? ` • ${data.soXe} Xe` : ""}
              </div>
            </div>
          </div>

          {data.ghiChu && (
            <div className="rounded-xl bg-amber-50/80 border border-amber-200 px-3.5 py-2.5 text-xs text-amber-950">
              <span className="font-extrabold">Ghi chú Phòng Đào tạo: </span>
              <span>{data.ghiChu}</span>
            </div>
          )}
        </div>

        {/* Nhóm Zalo Lớp Học (nếu Phòng Đào tạo đã gắn link nhóm) */}
        {data.zaloGroup?.link && (
          <div className="bg-white rounded-2xl border border-sky-200/90 shadow-xs p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1.5 min-w-0 flex-1">
              <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-sky-50 border border-sky-200 text-sky-800 text-[11px] font-extrabold">
                <MessageCircle className="w-3.5 h-3.5 text-sky-600" />
                <span>Nhóm Zalo Lớp Học</span>
              </div>
              <h3 className="text-base font-extrabold text-slate-900 truncate">
                {data.zaloGroup.name}
              </h3>
              <p className="text-xs text-slate-500">
                Học viên & Giáo viên bấm nút hoặc quét mã QR để tham gia nhóm nhận thông báo lịch học, lịch chạy DAT và lịch thi.
              </p>
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <a
                  href={data.zaloGroup.link}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="h-9 px-3.5 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-xs font-extrabold inline-flex items-center gap-1.5 shadow-2xs transition-colors"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Tham gia Nhóm Zalo lớp</span>
                </a>
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(data.zaloGroup!.link);
                      setCopiedGroupLink(true);
                      setTimeout(() => setCopiedGroupLink(false), 2000);
                    } catch {
                      // ignore
                    }
                  }}
                  className="h-9 px-3 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                >
                  {copiedGroupLink ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                      <span className="text-emerald-700">Đã chép link</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>Sao chép link</span>
                    </>
                  )}
                </button>
              </div>
            </div>
            <div className="shrink-0 flex flex-col items-center gap-1 bg-slate-50 border border-slate-200 rounded-xl p-2.5 self-start sm:self-center">
              <QRCodeSVG value={data.zaloGroup.link} size={88} level="M" />
              <span className="text-[10px] font-bold text-slate-500">
                Quét Zalo để vào nhóm
              </span>
            </div>
          </div>
        )}

        {/* Khối Trọng Tâm: LỘ TRÌNH THỜI GIAN TỪNG PHẦN CỦA KHÓA */}
        <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs overflow-hidden">
          <div className="px-4 sm:px-6 py-4 bg-slate-50/80 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm sm:text-base font-extrabold text-slate-900">
                Thời gian chi tiết từng phần của khóa học
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Tất cả mốc ngày được cập nhật tự động khi Phòng Đào tạo điều chỉnh tiến độ
              </p>
            </div>
            <div className="flex items-center gap-2 text-[11px] font-bold">
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-600 animate-pulse" />
                Đang học
              </span>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-100 text-amber-800">
                Sắp tới
              </span>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-200 text-slate-700">
                Đã xong
              </span>
            </div>
          </div>

          <div className="p-4 sm:p-6 space-y-3.5">
            {phases.map((phase) => {
              const Icon = phase.icon;
              const isActive = phase.state === "active";
              const isDone = phase.state === "completed";
              const isUpcoming = phase.state === "upcoming";

              return (
                <div
                  key={phase.key}
                  className={`rounded-xl border p-3.5 sm:p-4 transition-all ${
                    isActive
                      ? `${phase.accentBg} ${phase.accentBorder} ring-2 ring-indigo-500/25 shadow-xs`
                      : isDone
                        ? "bg-slate-50/70 border-slate-200/80"
                        : isUpcoming
                          ? "bg-white border-slate-200 hover:border-slate-300"
                          : "bg-slate-50/40 border-dashed border-slate-200 opacity-75"
                  }`}
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-start gap-3 min-w-0">
                      <div
                        className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border ${
                          isActive
                            ? `${phase.barColor} text-white border-transparent shadow-xs`
                            : isDone
                              ? "bg-emerald-100 text-emerald-700 border-emerald-200"
                              : `${phase.accentBg} ${phase.accentText} ${phase.accentBorder}`
                        }`}
                      >
                        {isDone ? (
                          <CheckCircle2 className="w-5 h-5" />
                        ) : (
                          <Icon className="w-5 h-5" />
                        )}
                      </div>

                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-[10.5px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded bg-white/90 border border-slate-200 text-slate-600">
                            {phase.orderLabel}
                          </span>
                          <span
                            className={`inline-flex items-center gap-1 text-[11px] font-extrabold px-2.5 py-0.5 rounded-full ${
                              isActive
                                ? "bg-indigo-600 text-white shadow-2xs"
                                : isDone
                                  ? "bg-emerald-100 text-emerald-800"
                                  : isUpcoming
                                    ? "bg-amber-100 text-amber-900"
                                    : "bg-slate-200 text-slate-600"
                            }`}
                          >
                            {isActive && (
                              <span className="w-1.5 h-1.5 rounded-full bg-white animate-ping" />
                            )}
                            {phase.statusBadge}
                          </span>
                        </div>
                        <h4 className="text-sm sm:text-[15px] font-extrabold text-slate-900 mt-1">
                          {phase.title}
                        </h4>
                        <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
                          {phase.subtitle}
                        </p>
                      </div>
                    </div>

                    {/* Khung Ngày Bắt đầu -> Kết thúc rõ ràng bên phải */}
                    <div className="sm:text-right shrink-0 pl-13 sm:pl-0">
                      {phase.startDmy ? (
                        <div className="inline-flex sm:flex-col items-center sm:items-end gap-2 sm:gap-1">
                          <div className="px-3 py-1.5 rounded-lg bg-white border border-slate-200/90 shadow-2xs font-mono text-xs sm:text-sm font-black text-slate-900 tabular-nums whitespace-nowrap">
                            {phase.isMilestone || !phase.endDmy || phase.endDmy === phase.startDmy
                              ? phase.startDmy
                              : `${phase.startDmy} → ${phase.endDmy}`}
                          </div>
                          {!phase.isMilestone && phase.durationDays !== null && (
                            <span className="text-[11px] font-bold text-slate-500 inline-flex items-center gap-1 tabular-nums">
                              <Clock className="w-3 h-3 text-slate-400" />
                              Tổng {phase.durationDays} ngày
                            </span>
                          )}
                        </div>
                      ) : (
                        <span className="text-xs italic text-slate-400">
                          Chưa có lịch cụ thể
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Thanh tiến độ con cho các Phần học kéo dài nhiều ngày */}
                  {!phase.isMilestone && phase.state !== "unscheduled" && (
                    <div className="mt-3 pl-13">
                      <div className="w-full h-1.5 rounded-full bg-slate-200/80 overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all duration-500 ${
                            isDone ? "bg-emerald-500" : phase.barColor
                          }`}
                          style={{ width: `${phase.progressPct}%` }}
                        />
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Danh sách Xe & Giáo viên phân công trong khóa (nếu có) */}
        {(data.cars.length > 0 || data.teachers.length > 0) && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {data.teachers.length > 0 && (
              <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs p-4 sm:p-5">
                <div className="flex items-center justify-between mb-3">
                  <h4 className="text-xs sm:text-sm font-extrabold text-slate-900 uppercase tracking-wide flex items-center gap-2">
                    <Users className="w-4 h-4 text-indigo-600" />
                    Giáo viên phân công ({data.teachers.length})
                  </h4>
                </div>
                <div className="flex flex-wrap gap-2">
                  {data.teachers.map((t, idx) => (
                    <span
                      key={`${t.name}-${idx}`}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-50 border border-slate-200 text-xs font-bold text-slate-800"
                    >
                      <span>{t.name}</span>
                      {t.hangGplx && (
                        <span className="text-[10px] font-semibold px-1.5 py-0.2 rounded bg-indigo-50 text-indigo-700">
                          {t.hangGplx}
                        </span>
                      )}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {data.cars.length > 0 && (
              <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs p-4 sm:p-5">
                <div className="flex items-center justify-between mb-3">
                  <h4 className="text-xs sm:text-sm font-extrabold text-slate-900 uppercase tracking-wide flex items-center gap-2">
                    <Car className="w-4 h-4 text-teal-600" />
                    Xe tập lái phân công ({data.cars.length})
                  </h4>
                </div>
                <div className="flex flex-wrap gap-2">
                  {data.cars.map((c, idx) => (
                    <span
                      key={`${c.bienSo}-${idx}`}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-teal-50/60 border border-teal-200/80 text-xs font-bold text-teal-950 font-mono"
                    >
                      <span>{c.bienSo}</span>
                      {c.brand && (
                        <span className="font-sans text-[11px] font-medium text-slate-600">
                          ({c.brand})
                        </span>
                      )}
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
