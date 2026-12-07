"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  getYardCarScanState,
  checkInYardCarByQr,
  checkOutYardCarByQr,
  toggleYardCarByQrScan,
  updateActiveSessionRegistrantByQr,
  YardCarScanState,
} from "@/actions/yard-practice/yard-checkin.actions";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { Button } from "@/components/ui/button";
import {
  Car,
  MapPin,
  Play,
  Square,
  CheckCircle2,
  AlertTriangle,
  Loader2,
  RefreshCw,
  User,
  CalendarClock,
  ShieldAlert,
} from "lucide-react";
import { formatDateFullVN, formatMinutesHumanVN, hangBadgeColor } from "./yard-grid-utils";

const QR_TEACHER_STORAGE_KEY = "dp_yard_qr_teacher_v1";

type SavedTeacherIdentity = {
  id: number;
  name: string;
};

export default function YardCarScanView({ qrCode }: { qrCode: string }) {
  const [state, setState] = useState<YardCarScanState | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Thông báo hành động tự động vừa thực thi ngay khi quét QR
  const [autoActionBanner, setAutoActionBanner] = useState<{
    type: "in" | "out";
    text: string;
  } | null>(null);

  // Giáo viên đã lưu trên điện thoại (tùy chọn — không bắt buộc trước khi bắt đầu tập)
  const [savedTeacher, setSavedTeacher] = useState<SavedTeacherIdentity | null>(null);
  const [editingTeacher, setEditingTeacher] = useState(false);
  const [selectedTeacherKey, setSelectedTeacherKey] = useState("");
  const [customTeacherName, setCustomTeacherName] = useState("");
  const [useCustomName, setUseCustomName] = useState(false);

  // Đồng hồ bấm giờ trực tiếp khi xe đang tập
  const [nowTick, setNowTick] = useState(() => Date.now());

  // Kết quả vừa Check-out xong
  const [checkoutReceipt, setCheckoutReceipt] = useState<{
    registrantName: string;
    checkInHM: string;
    checkOutHM: string;
    actualMinutes: number;
    billedHours: number;
    gridStartHour: number;
    gridEndHour: number;
  } | null>(null);

  const autoExecutedRef = useRef(false);

  const loadScanState = async (silent = false) => {
    if (!silent) setLoading(true);
    const res = await getYardCarScanState(qrCode);
    if (res.success && res.data) {
      setState(res.data);
      setErrorMsg(null);
    } else {
      setErrorMsg(res.error || "Không thể tải thông tin xe");
    }
    if (!silent) setLoading(false);
  };

  // NGAY KHI MỞ TRANG TỪ QUÉT MÃ QR:
  // - Nếu xe đang rảnh -> Tự động BẮT ĐẦU TẬP ngay cho xe đó
  // - Nếu xe đang tập -> Tự động CHECK-OUT kết thúc ca tập ngay
  useEffect(() => {
    if (autoExecutedRef.current) return;
    autoExecutedRef.current = true;

    let initialTeacher: SavedTeacherIdentity | null = null;
    try {
      const raw = localStorage.getItem(QR_TEACHER_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed?.name) {
          initialTeacher = {
            id: Number(parsed.id) || -1,
            name: String(parsed.name),
          };
          setSavedTeacher(initialTeacher);
          if (parsed.id && Number(parsed.id) > 0) {
            setSelectedTeacherKey(String(parsed.id));
          } else {
            setUseCustomName(true);
            setCustomTeacherName(String(parsed.name));
          }
        }
      }
    } catch {
      // ignore
    }

    const runAutoQrToggle = async () => {
      setLoading(true);

      // Chống trường hợp người dùng đang nhìn màn hình đồng hồ mà vuốt F5 tải lại trang trong 12 giây đầu
      const sessionGuardKey = `dp_qr_autotoggle_${qrCode.toLowerCase()}`;
      let skipAutoBecauseReload = false;
      try {
        const lastAutoTs = Number(sessionStorage.getItem(sessionGuardKey) || 0);
        if (lastAutoTs > 0 && Date.now() - lastAutoTs < 12_000) {
          skipAutoBecauseReload = true;
        } else {
          sessionStorage.setItem(sessionGuardKey, String(Date.now()));
        }
      } catch {
        // ignore
      }

      if (skipAutoBecauseReload) {
        await loadScanState(false);
        return;
      }

      const res = await toggleYardCarByQrScan({
        qrCode,
        registrantName: initialTeacher?.name || "",
        registrantId: initialTeacher?.id,
        debounceSeconds: 8,
      });

      if (!res.success) {
        if (res.scanState) {
          setState(res.scanState);
          setErrorMsg(null);
          alert(res.error || "Không thể tự động chuyển trạng thái xe.");
        } else {
          setErrorMsg(res.error || "Mã QR xe không hợp lệ.");
        }
        setLoading(false);
        return;
      }

      if (res.scanState) {
        setState(res.scanState);
      }

      if (
        res.actionPerformed === "CHECK_IN" ||
        res.actionPerformed === "ALREADY_JUST_CHECKED_IN"
      ) {
        setCheckoutReceipt(null);
        setAutoActionBanner({
          type: "in",
          text: `Đã tự động BẮT ĐẦU TẬP xe ${
            res.car?.so_xe ? `Số ${res.car.so_xe}` : res.car?.bien_so || ""
          } lúc ${res.checkInHM || ""}! Quét mã QR lần nữa khi kết thúc để Check-out.`,
        });
      } else if (
        res.actionPerformed === "CHECK_OUT" ||
        res.actionPerformed === "ALREADY_JUST_CHECKED_OUT"
      ) {
        if (res.checkoutSummary) {
          setCheckoutReceipt(res.checkoutSummary);
        }
        setAutoActionBanner({
          type: "out",
          text: `Đã tự động CHECK-OUT trả xe ${
            res.car?.so_xe ? `Số ${res.car.so_xe}` : res.car?.bien_so || ""
          } thành công!`,
        });
      }

      setLoading(false);
    };

    void runAutoQrToggle();

    const poll = setInterval(() => {
      if (document.visibilityState === "visible") {
        loadScanState(true);
      }
    }, 10000);
    return () => clearInterval(poll);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [qrCode]);

  useEffect(() => {
    if (!state?.activeSession) return;
    const t = setInterval(() => setNowTick(Date.now()), 1000);
    return () => clearInterval(t);
  }, [state?.activeSession]);

  const persistTeacher = (identity: SavedTeacherIdentity) => {
    setSavedTeacher(identity);
    setEditingTeacher(false);
    try {
      localStorage.setItem(QR_TEACHER_STORAGE_KEY, JSON.stringify(identity));
    } catch {
      // ignore
    }
  };

  const teacherOptions = useMemo(() => {
    return (state?.teachers || []).map((t) => ({
      value: String(t.id),
      label: t.name,
      sublabel: t.sdt || undefined,
    }));
  }, [state?.teachers]);

  const resolvePickedTeacher = (): SavedTeacherIdentity | null => {
    if (useCustomName) {
      const clean = customTeacherName.trim().replace(/\s+/g, " ");
      if (!clean) return null;
      return { id: -1, name: clean };
    }
    const found = state?.teachers.find(
      (t) => String(t.id) === selectedTeacherKey
    );
    if (!found) return null;
    return { id: found.id, name: found.name };
  };

  const handleSaveAndApplyTeacher = async () => {
    const resolved = resolvePickedTeacher();
    if (!resolved) {
      alert("Vui lòng chọn hoặc nhập họ tên Giáo viên!");
      return;
    }
    persistTeacher(resolved);

    // Nếu xe đang trong ca tập vừa tự động mở -> cập nhật luôn tên Giáo viên vào ca đang chạy!
    if (state?.activeSession) {
      setSubmitting(true);
      await updateActiveSessionRegistrantByQr({
        qrCode,
        scheduleId: state.activeSession.id,
        registrantName: resolved.name,
        registrantId: resolved.id,
      });
      await loadScanState(true);
      setSubmitting(false);
    }
  };

  const handleManualStart = async () => {
    setCheckoutReceipt(null);
    setSubmitting(true);
    const res = await checkInYardCarByQr({
      qrCode,
      registrantName: savedTeacher?.name || "",
      registrantId: savedTeacher?.id || -1,
      expectedDurationHours: 1,
      reservationId: state?.matchingReservation?.id || null,
    });
    setSubmitting(false);

    if (res.success) {
      setAutoActionBanner({
        type: "in",
        text: "Đã bắt đầu ca tập mới! Quét lại mã QR khi trả xe để Check-out.",
      });
      await loadScanState(true);
    } else {
      alert(res.error || "Không thể bắt đầu tập xe!");
      await loadScanState(true);
    }
  };

  const handleManualCheckOut = async () => {
    if (!state?.activeSession) return;
    setSubmitting(true);
    const res = await checkOutYardCarByQr({
      qrCode,
      scheduleId: state.activeSession.id,
    });
    setSubmitting(false);

    if (res.success) {
      if (res.summary) {
        setCheckoutReceipt(res.summary);
      }
      setAutoActionBanner({
        type: "out",
        text: `Đã kết thúc ca tập và Check-out xe ${state.car.bien_so}!`,
      });
      await loadScanState(true);
    } else {
      alert(res.error || "Không thể Check-out trả xe!");
      await loadScanState(true);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-100 flex items-center justify-center p-6">
        <div className="text-center space-y-2.5">
          <Loader2 className="w-9 h-9 animate-spin text-indigo-600 mx-auto" />
          <p className="text-sm font-extrabold text-slate-800">
            Đang xử lý quét QR xe tập sân...
          </p>
          <p className="text-xs text-slate-500">
            Tự động Bắt đầu tập (lần 1) / Check-out (lần 2)
          </p>
        </div>
      </div>
    );
  }

  if (errorMsg || !state) {
    return (
      <div className="min-h-screen bg-slate-100 flex items-center justify-center p-6">
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-7 max-w-sm text-center space-y-3">
          <ShieldAlert className="w-11 h-11 text-rose-500 mx-auto" />
          <h1 className="text-lg font-extrabold text-slate-900">
            Mã QR xe không hợp lệ
          </h1>
          <p className="text-sm text-slate-500">{errorMsg}</p>
        </div>
      </div>
    );
  }

  let liveTimerText = "";
  if (state.activeSession) {
    const startMs = new Date(state.activeSession.check_in_at).getTime();
    const diffSec = Math.max(0, Math.floor((nowTick - startMs) / 1000));
    const hh = Math.floor(diffSec / 3600);
    const mm = Math.floor((diffSec % 3600) / 60);
    const ss = diffSec % 60;
    liveTimerText = `${String(hh).padStart(2, "0")}:${String(mm).padStart(
      2,
      "0"
    )}:${String(ss).padStart(2, "0")}`;
  }

  return (
    <div className="min-h-screen bg-slate-100 py-4 px-3.5 sm:py-8">
      <div className="max-w-md mx-auto space-y-4">
        {/* BANNER KẾT QUẢ TỰ ĐỘNG SAU KHI QUÉT QR */}
        {autoActionBanner && (
          <div
            className={`rounded-2xl p-4 border-2 shadow-sm flex items-start gap-2.5 text-sm font-bold ${
              autoActionBanner.type === "in"
                ? "bg-emerald-600 border-emerald-700 text-white"
                : "bg-indigo-600 border-indigo-700 text-white"
            }`}
          >
            <CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5" />
            <span>{autoActionBanner.text}</span>
          </div>
        )}

        {/* THẺ THÔNG TIN XE */}
        <div className="bg-slate-900 text-white rounded-2xl p-5 shadow-lg space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-400 uppercase tracking-wider">
              <MapPin className="w-3.5 h-3.5" />
              {state.site.ten_san}
            </span>
            <button
              type="button"
              onClick={() => loadScanState(false)}
              className="inline-flex items-center gap-1 text-xs text-slate-300 hover:text-white px-2 py-1 rounded-lg bg-slate-800 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Làm mới
            </button>
          </div>

          <div className="flex items-center justify-between gap-3 flex-wrap">
            <div>
              <div className="text-2xl font-black tracking-tight">
                {state.car.so_xe ? `XE SỐ ${state.car.so_xe}` : state.car.bien_so}
              </div>
              <div className="text-sm text-slate-300 font-semibold mt-0.5">
                Biển số: <b className="text-white">{state.car.bien_so}</b>
              </div>
            </div>
            <span
              className={`px-3 py-1 rounded-xl border text-sm font-extrabold ${hangBadgeColor(
                state.car.hang_xe
              )}`}
            >
              HẠNG {state.car.hang_xe}
            </span>
          </div>

          <div className="pt-2 border-t border-slate-800 flex items-center justify-between text-xs text-slate-400">
            <span>{formatDateFullVN(state.todayISO)}</span>
            <span>
              Giờ sân: {state.site.start_hour}:00 – {state.site.end_hour}:00
            </span>
          </div>
        </div>

        {/* PHIẾU XÁC NHẬN VỪA CHECK-OUT THÀNH CÔNG */}
        {checkoutReceipt && (
          <div className="bg-emerald-50 border-2 border-emerald-400 rounded-2xl p-5 shadow-sm space-y-2.5">
            <div className="flex items-center gap-2 text-emerald-800 font-extrabold text-base">
              <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
              <span>Đã Check-out kết thúc ca tập!</span>
            </div>
            <div className="text-xs text-emerald-900 space-y-1.5 bg-white/90 rounded-xl p-3.5 border border-emerald-200">
              <div className="flex justify-between">
                <span className="text-slate-500">Người tập / Ghi nhận:</span>
                <b>{checkoutReceipt.registrantName}</b>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Giờ vào → Giờ ra:</span>
                <b className="font-mono">
                  {checkoutReceipt.checkInHM} → {checkoutReceipt.checkOutHM}
                </b>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Thời gian tập thực tế:</span>
                <b>{formatMinutesHumanVN(checkoutReceipt.actualMinutes)}</b>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Giờ tính tiền / Khung lịch:</span>
                <b className="text-indigo-700">
                  {checkoutReceipt.billedHours} giờ ({checkoutReceipt.gridStartHour}
                  h-{checkoutReceipt.gridEndHour}h)
                </b>
              </div>
            </div>
          </div>
        )}

        {/* KHỐI TRẠNG THÁI CHÍNH */}
        {!state.car.is_active ||
        !state.site.is_active ||
        state.isSiteClosedToday ||
        state.isCutToday ? (
          <div className="bg-rose-50 border-2 border-rose-300 rounded-2xl p-6 text-center space-y-2">
            <AlertTriangle className="w-10 h-10 text-rose-600 mx-auto" />
            <h2 className="text-base font-extrabold text-rose-900">
              {state.isCutToday
                ? "Xe hôm nay đang cắt lịch nghỉ bảo dưỡng"
                : "Sân hoặc xe hiện đang tạm ngưng hoạt động"}
            </h2>
            <p className="text-xs text-rose-700">
              Vui lòng chọn xe khác đang mở tập trong sân hoặc liên hệ bộ phận
              Điều hành.
            </p>
          </div>
        ) : state.activeSession ? (
          <div className="bg-white border-2 border-emerald-400 rounded-2xl p-5 shadow-md space-y-4">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-100 text-emerald-900 text-xs font-extrabold">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-ping" />
                ĐANG TẬP TRÊN SÂN
              </span>
              <span className="text-xs font-mono font-bold text-slate-500">
                Vào lúc {state.activeSession.check_in_hm}
              </span>
            </div>

            <div className="text-center py-4 bg-slate-900 text-white rounded-2xl space-y-1">
              <div className="text-xs text-slate-400 uppercase font-semibold">
                Thời gian đang chạy
              </div>
              <div className="text-4xl font-mono font-black tracking-wider text-emerald-400">
                {liveTimerText}
              </div>
              <div className="text-sm font-bold text-slate-200 pt-1">
                {state.activeSession.registrant_name}
              </div>
            </div>

            <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 text-center font-medium">
              📱 Khi tập xong, bạn chỉ cần <b>quét lại mã QR này lần nữa</b>{" "}
              (hoặc bấm nút bên dưới) để tự động <b>Check-out</b>.
            </div>

            <button
              type="button"
              disabled={submitting}
              onClick={handleManualCheckOut}
              className="w-full py-3.5 px-5 rounded-2xl bg-rose-600 hover:bg-rose-700 active:scale-[0.99] text-white font-extrabold text-sm shadow-md flex items-center justify-center gap-2 transition-all cursor-pointer disabled:opacity-60"
            >
              {submitting ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Square className="w-4 h-4 fill-current" />
              )}
              <span>CHECK-OUT KẾT THÚC NGAY</span>
            </button>
          </div>
        ) : (
          <div className="bg-white border-2 border-slate-200 rounded-2xl p-5 shadow-xs space-y-3.5 text-center">
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-slate-100 text-slate-700 text-xs font-extrabold">
              <Car className="w-3.5 h-3.5 text-emerald-600" />
              XE ĐANG RẢNH ({state.nowHM})
            </div>

            <button
              type="button"
              disabled={submitting}
              onClick={handleManualStart}
              className="w-full py-4 px-5 rounded-2xl bg-emerald-600 hover:bg-emerald-700 active:scale-[0.99] text-white font-extrabold text-base shadow-md flex items-center justify-center gap-2.5 transition-all cursor-pointer disabled:opacity-60"
            >
              {submitting ? (
                <Loader2 className="w-5 h-5 animate-spin" />
              ) : (
                <Play className="w-5 h-5 fill-current" />
              )}
              <span>BẮT ĐẦU TẬP XE NÀY NGAY</span>
            </button>
          </div>
        )}

        {/* TÙY CHỌN GẮN / ĐỔI TÊN GIÁO VIÊN (KHÔNG BẮT BUỘC) */}
        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs space-y-3">
          {savedTeacher && !editingTeacher ? (
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-full bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
                  <User className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="text-[11px] text-slate-400 font-semibold uppercase">
                    Tên Giáo viên gắn trên máy này
                  </div>
                  <div className="text-sm font-extrabold text-slate-900 truncate">
                    {savedTeacher.name}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setEditingTeacher(true)}
                className="text-xs font-bold text-indigo-600 hover:text-indigo-800 px-2.5 py-1.5 rounded-lg bg-indigo-50 shrink-0 cursor-pointer"
              >
                Đổi tên GV
              </button>
            </div>
          ) : (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <label className="text-xs font-bold text-slate-700">
                  Gắn tên Giáo viên cho ca tập (tùy chọn)
                </label>
                <button
                  type="button"
                  onClick={() => setUseCustomName((v) => !v)}
                  className="text-xs font-semibold text-indigo-600 underline cursor-pointer"
                >
                  {useCustomName ? "Chọn từ DS Giáo viên" : "Tự nhập tên"}
                </button>
              </div>

              {useCustomName ? (
                <input
                  type="text"
                  value={customTeacherName}
                  onChange={(e) => setCustomTeacherName(e.target.value)}
                  placeholder="Nhập họ tên Giáo viên..."
                  className="w-full h-10 border border-slate-300 rounded-xl px-3.5 text-sm font-semibold"
                />
              ) : (
                <SearchableSelect
                  options={teacherOptions}
                  value={selectedTeacherKey}
                  onChange={setSelectedTeacherKey}
                  placeholder="-- Chọn tên Giáo viên (nếu cần) --"
                  searchPlaceholder="Gõ tên hoặc số điện thoại..."
                />
              )}

              <div className="flex justify-end gap-2">
                {savedTeacher && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setEditingTeacher(false)}
                  >
                    Hủy
                  </Button>
                )}
                <Button
                  type="button"
                  size="sm"
                  disabled={submitting}
                  onClick={handleSaveAndApplyTeacher}
                  className="bg-indigo-600 hover:bg-indigo-700 text-white"
                >
                  Lưu &amp; Áp dụng tên GV
                </Button>
              </div>
            </div>
          )}
        </div>

        {/* LỊCH HÔM NAY CỦA CHIẾC XE */}
        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs space-y-2.5">
          <div className="flex items-center gap-2 text-xs font-extrabold text-slate-700 uppercase">
            <CalendarClock className="w-4 h-4 text-indigo-600" />
            <span>Lịch hôm nay của xe {state.car.bien_so}</span>
          </div>

          {state.todayBookings.length === 0 ? (
            <p className="text-xs text-slate-400 py-2">
              Hôm nay xe chưa có ca nào.
            </p>
          ) : (
            <div className="divide-y divide-slate-100">
              {state.todayBookings.map((bk) => (
                <div
                  key={bk.id}
                  className="py-2 flex items-center justify-between gap-2 text-xs"
                >
                  <div>
                    <div className="font-bold text-slate-800">
                      {bk.registrant_name}
                    </div>
                    <div className="text-slate-500">
                      Khung {bk.start_hour}:00 –{" "}
                      {bk.start_hour + bk.duration_hours}:00
                      {bk.check_in_hm ? ` · Vào ${bk.check_in_hm}` : ""}
                      {bk.check_out_hm ? ` → Ra ${bk.check_out_hm}` : ""}
                    </div>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded-md font-bold text-[11px] shrink-0 ${
                      bk.status === "Đang tập"
                        ? "bg-emerald-100 text-emerald-800"
                        : bk.status === "Đã tập"
                        ? "bg-slate-100 text-slate-700"
                        : "bg-indigo-50 text-indigo-700"
                    }`}
                  >
                    {bk.status}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
