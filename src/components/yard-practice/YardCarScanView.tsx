"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  getYardCarScanState,
  checkInYardCarByQr,
  checkOutYardCarByQr,
  updateActiveSessionRegistrantByQr,
  YardCarScanState,
  YardCheckoutSummary,
} from "@/actions/yard-practice/yard-checkin.actions";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { Button } from "@/components/ui/button";
import {
  Car,
  MapPin,
  Play,
  Square,
  CheckCircle2,
  Loader2,
  RefreshCw,
  User,
  ShieldAlert,
  Wallet,
  Clock,
} from "lucide-react";
import {
  formatDateFullVN,
  formatMinutesHumanVN,
  hangBadgeColor,
} from "./yard-grid-utils";

const QR_TEACHER_STORAGE_KEY = "dp_yard_qr_teacher_v1";

type SavedTeacherIdentity = {
  id: number;
  name: string;
};

function formatVnd(amount?: number | null): string {
  return `${Math.round(Number(amount || 0)).toLocaleString("vi-VN")} đ`;
}

export default function YardCarScanView({ qrCode }: { qrCode: string }) {
  const [state, setState] = useState<YardCarScanState | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Thông báo trạng thái sau khi Check-in / Check-out
  const [banner, setBanner] = useState<{
    type: "in" | "out";
    text: string;
  } | null>(null);

  // Tên Giáo viên (chọn từ danh sách hoặc tự nhập)
  const [savedTeacher, setSavedTeacher] = useState<SavedTeacherIdentity | null>(null);
  const [editingTeacher, setEditingTeacher] = useState(false);
  const [selectedTeacherKey, setSelectedTeacherKey] = useState("");
  const [customTeacherName, setCustomTeacherName] = useState("");
  const [useCustomName, setUseCustomName] = useState(false);

  // Đồng hồ đếm trực tiếp khi xe ĐANG TẬP
  const [nowTick, setNowTick] = useState(() => Date.now());

  // Phiếu kết quả Check-out & Tính tiền
  const [checkoutReceipt, setCheckoutReceipt] = useState<YardCheckoutSummary | null>(
    null
  );

  const initExecutedRef = useRef(false);

  const prefillTeacherInputs = (
    st: YardCarScanState,
    stored: SavedTeacherIdentity | null
  ) => {
    const preferredName =
      st.matchingReservation?.registrant_name?.trim() || stored?.name?.trim() || "";
    if (!preferredName) return;

    const matchedInList = st.teachers.find(
      (t) => t.name.trim().toLowerCase() === preferredName.toLowerCase()
    );
    if (matchedInList) {
      setUseCustomName(false);
      setSelectedTeacherKey(String(matchedInList.id));
    } else if (stored && stored.id > 0 && stored.name === preferredName) {
      setUseCustomName(false);
      setSelectedTeacherKey(String(stored.id));
    } else {
      setUseCustomName(true);
      setCustomTeacherName(preferredName);
    }
  };

  const loadScanState = async (silent = false) => {
    if (!silent) setLoading(true);
    const res = await getYardCarScanState(qrCode);
    if (res.success && res.data) {
      setState(res.data);
      setErrorMsg(null);
    } else {
      setErrorMsg(res.error || "Không thể tải thông tin xe tập");
    }
    if (!silent) setLoading(false);
  };

  // KHI QUÉT MÃ QR MỞ TRANG:
  // - Lần 1 (Xe đang rảnh): Mở ngay form chỉ nhập Tên GV + nút BẮT ĐẦU CHECK-IN (không chọn giờ).
  // - Lần 2 (Xe đang tập, > 8 giây từ lúc nhận xe): Tự động CHECK-OUT & TÍNH TIỀN TẬP ngay lập tức!
  useEffect(() => {
    if (initExecutedRef.current) return;
    initExecutedRef.current = true;

    let storedTeacher: SavedTeacherIdentity | null = null;
    try {
      const raw = localStorage.getItem(QR_TEACHER_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed?.name) {
          storedTeacher = {
            id: Number(parsed.id) || -1,
            name: String(parsed.name),
          };
          setSavedTeacher(storedTeacher);
        }
      }
    } catch {
      // ignore
    }

    const inspectAndActOnOpen = async () => {
      setLoading(true);
      const res = await getYardCarScanState(qrCode);
      if (!res.success || !res.data) {
        setErrorMsg(res.error || "Không tìm thấy xe tập tương ứng với mã QR này!");
        setLoading(false);
        return;
      }

      const st = res.data;
      setState(st);
      setErrorMsg(null);
      prefillTeacherInputs(st, storedTeacher);

      // Xe ĐANG TẬP -> Quét mã QR lần nữa để CHECK-OUT & TÍNH TIỀN TẬP
      if (st.activeSession) {
        const checkInMs = new Date(st.activeSession.check_in_at).getTime();
        const elapsedMs = Date.now() - checkInMs;

        // Chống F5 / quét đúp ngoài ý muốn trong 8 giây đầu sau khi vừa bấm Check-in
        if (elapsedMs >= 0 && elapsedMs < 8_000) {
          setBanner({
            type: "in",
            text: `Xe đang trong ca tập của ${st.activeSession.registrant_name} (vừa Check-in lúc ${st.activeSession.check_in_hm}).`,
          });
          setLoading(false);
          return;
        }

        const outRes = await checkOutYardCarByQr({
          qrCode: st.car.qr_code,
          scheduleId: st.activeSession.id,
        });

        if (!outRes.success) {
          alert(outRes.error || "Không thể Check-out trả xe!");
          setLoading(false);
          return;
        }

        if (outRes.summary) {
          setCheckoutReceipt(outRes.summary);
        }
        setBanner({
          type: "out",
          text: `Đã Check-out trả xe ${st.car.bien_so} và tính tiền tập thành công!`,
        });

        const fresh = await getYardCarScanState(st.car.qr_code);
        if (fresh.success && fresh.data) {
          setState(fresh.data);
          prefillTeacherInputs(fresh.data, storedTeacher);
        }
      }

      setLoading(false);
    };

    void inspectAndActOnOpen();

    const poll = setInterval(() => {
      if (document.visibilityState === "visible") {
        void loadScanState(true);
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

  const handleStartCheckIn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!state) return;

    const resolved = resolvePickedTeacher();
    if (!resolved) {
      alert("Vui lòng chọn hoặc nhập họ tên Giáo viên trước khi Check-in!");
      return;
    }

    persistTeacher(resolved);
    setCheckoutReceipt(null);
    setSubmitting(true);

    const matchingSameTeacher =
      state.matchingReservation &&
      state.matchingReservation.registrant_name.trim().toLowerCase() ===
        resolved.name.trim().toLowerCase()
        ? state.matchingReservation.id
        : null;

    const res = await checkInYardCarByQr({
      qrCode: state.car.qr_code,
      registrantName: resolved.name,
      registrantId: resolved.id,
      registrantType: "teacher",
      reservationId: matchingSameTeacher,
    });
    setSubmitting(false);

    if (!res.success) {
      alert(res.error || "Không thể Check-in bắt đầu tập!");
      await loadScanState(true);
      return;
    }

    setBanner({
      type: "in",
      text: `Đã Check-in bắt đầu tập xe ${state.car.bien_so} cho GV ${resolved.name}. Khi trả xe chỉ cần quét lại mã QR này để Check-out & tính tiền.`,
    });
    await loadScanState(true);
  };

  const handleUpdateActiveTeacher = async () => {
    if (!state?.activeSession) return;
    const resolved = resolvePickedTeacher();
    if (!resolved) {
      alert("Vui lòng chọn hoặc nhập họ tên Giáo viên!");
      return;
    }
    persistTeacher(resolved);
    setSubmitting(true);
    await updateActiveSessionRegistrantByQr({
      qrCode: state.car.qr_code,
      scheduleId: state.activeSession.id,
      registrantName: resolved.name,
      registrantId: resolved.id,
    });
    await loadScanState(true);
    setSubmitting(false);
  };

  const handleManualCheckOut = async () => {
    if (!state?.activeSession) return;
    setSubmitting(true);
    const res = await checkOutYardCarByQr({
      qrCode: state.car.qr_code,
      scheduleId: state.activeSession.id,
    });
    setSubmitting(false);

    if (res.success) {
      if (res.summary) {
        setCheckoutReceipt(res.summary);
      }
      setBanner({
        type: "out",
        text: `Đã Check-out trả xe ${state.car.bien_so} và tính tiền tập!`,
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
            Đang kiểm tra trạng thái xe tập sân...
          </p>
          <p className="text-xs text-slate-500">
            Lần 1: Nhập tên GV &amp; Check-in • Lần 2: Check-out &amp; Tính tiền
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
  let liveElapsedMinutes = 0;
  if (state.activeSession) {
    const startMs = new Date(state.activeSession.check_in_at).getTime();
    const diffSec = Math.max(0, Math.floor((nowTick - startMs) / 1000));
    liveElapsedMinutes = Math.max(1, Math.round(diffSec / 60));
    const hh = Math.floor(diffSec / 3600);
    const mm = Math.floor((diffSec % 3600) / 60);
    const ss = diffSec % 60;
    liveTimerText = `${String(hh).padStart(2, "0")}:${String(mm).padStart(
      2,
      "0"
    )}:${String(ss).padStart(2, "0")}`;
  }

  const isUnavailable =
    !state.car.is_active ||
    !state.site.is_active ||
    state.isSiteClosedToday ||
    state.isCutToday;

  return (
    <div className="min-h-screen bg-slate-100 py-4 px-3.5 sm:py-8">
      <div className="max-w-md mx-auto space-y-4">
        {/* BANNER KẾT QUẢ */}
        {banner && (
          <div
            className={`rounded-2xl p-4 border-2 shadow-sm flex items-start gap-2.5 text-sm font-bold ${
              banner.type === "in"
                ? "bg-emerald-600 border-emerald-700 text-white"
                : "bg-indigo-600 border-indigo-700 text-white"
            }`}
          >
            <CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5" />
            <span>{banner.text}</span>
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
                {state.car.ten_xe ? (
                  <span className="text-emerald-300 font-bold">
                    {" "}
                    · {state.car.ten_xe}
                  </span>
                ) : null}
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

          <div className="pt-2 border-t border-slate-800 flex items-center justify-between text-xs text-slate-300">
            <span>{formatDateFullVN(state.todayISO)}</span>
            <span className="font-bold text-amber-300">
              Đơn giá: {formatVnd(state.unitPricePerHour)} / giờ
            </span>
          </div>
        </div>

        {/* PHIẾU CHECK-OUT & TÍNH TIỀN SAU KHI QUÉT LẦN 2 */}
        {checkoutReceipt && !state.activeSession && (
          <div className="bg-white border-2 border-emerald-500 rounded-2xl p-5 shadow-md space-y-3.5">
            <div className="flex items-center gap-2 text-emerald-700 font-extrabold text-base">
              <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
              <span>PHIẾU CHECK-OUT &amp; TÍNH TIỀN TẬP</span>
            </div>

            <div className="rounded-xl bg-emerald-600 text-white p-4 text-center space-y-1 shadow-xs">
              <div className="text-xs uppercase font-bold text-emerald-100 flex items-center justify-center gap-1.5">
                <Wallet className="w-3.5 h-3.5" />
                Tổng tiền thuê xe tập sân
              </div>
              <div className="text-3xl font-black tracking-tight tabular-nums">
                {formatVnd(checkoutReceipt.totalAmount)}
              </div>
              <div className="text-xs text-emerald-100 font-medium">
                {checkoutReceipt.billedHours} giờ ×{" "}
                {formatVnd(checkoutReceipt.unitPricePerHour)}/giờ
              </div>
            </div>

            <div className="text-xs text-slate-700 space-y-2 bg-slate-50 rounded-xl p-3.5 border border-slate-200">
              <div className="flex justify-between gap-2">
                <span className="text-slate-500">Giáo viên tập:</span>
                <b className="text-slate-900 text-right">
                  {checkoutReceipt.registrantName}
                </b>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-500">Giờ Check-in → Check-out:</span>
                <b className="font-mono text-slate-900">
                  {checkoutReceipt.checkInHM} → {checkoutReceipt.checkOutHM}
                </b>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-500">Thời gian tập thực tế:</span>
                <b className="text-slate-900">
                  {formatMinutesHumanVN(checkoutReceipt.actualMinutes)} (
                  {checkoutReceipt.actualMinutes} phút)
                </b>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-500">Giờ quy đổi tính tiền:</span>
                <b className="text-indigo-700">
                  {checkoutReceipt.billedHours} giờ
                </b>
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                setCheckoutReceipt(null);
                setBanner(null);
              }}
              className="w-full py-3 px-4 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 font-bold text-xs cursor-pointer"
            >
              Nhận xe cho ca tập mới
            </button>
          </div>
        )}

        {/* KHỐI TRẠNG THÁI CHÍNH */}
        {isUnavailable ? (
          <div className="bg-rose-50 border-2 border-rose-300 rounded-2xl p-6 text-center space-y-2">
            <ShieldAlert className="w-10 h-10 text-rose-600 mx-auto" />
            <h2 className="text-base font-extrabold text-rose-900">
              {state.isCutToday
                ? "Xe hôm nay đang cắt lịch nghỉ bảo dưỡng"
                : "Sân hoặc xe hiện đang tạm ngưng hoạt động"}
            </h2>
            <p className="text-xs text-rose-700">
              Vui lòng chọn xe khác đang mở tập trong sân hoặc liên hệ bộ phận Điều hành.
            </p>
          </div>
        ) : state.activeSession ? (
          /* TRẠNG THÁI ĐANG TẬP -> CHỜ QUÉT LẦN 2 HOẶC CHECK-OUT THỦ CÔNG */
          <div className="bg-white border-2 border-emerald-400 rounded-2xl p-5 shadow-md space-y-4">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-100 text-emerald-900 text-xs font-extrabold">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-ping" />
                ĐANG TẬP TRÊN SÂN
              </span>
              <span className="text-xs font-mono font-bold text-slate-500 inline-flex items-center gap-1">
                <Clock className="w-3.5 h-3.5" />
                Vào lúc {state.activeSession.check_in_hm}
              </span>
            </div>

            <div className="text-center py-4 bg-slate-900 text-white rounded-2xl space-y-1.5">
              <div className="text-xs text-slate-400 uppercase font-semibold">
                Thời gian đang chạy ({liveElapsedMinutes} phút)
              </div>
              <div className="text-4xl font-mono font-black tracking-wider text-emerald-400">
                {liveTimerText}
              </div>
              <div className="text-sm font-bold text-slate-100 pt-1">
                GV: {state.activeSession.registrant_name}
              </div>
            </div>

            {/* Đổi tên GV nếu quét nhầm / cần sửa khi đang tập */}
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-2.5">
              {!editingTeacher ? (
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0 text-xs">
                    <User className="w-4 h-4 text-indigo-600 shrink-0" />
                    <span className="text-slate-600 truncate">
                      Giáo viên: <b className="text-slate-900">{state.activeSession.registrant_name}</b>
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setEditingTeacher(true)}
                    className="text-xs font-bold text-indigo-600 hover:text-indigo-800 px-2 py-1 rounded-md bg-indigo-50 shrink-0 cursor-pointer"
                  >
                    Đổi tên GV
                  </button>
                </div>
              ) : (
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-700">
                      Cập nhật Giáo viên đang tập:
                    </span>
                    <button
                      type="button"
                      onClick={() => setUseCustomName((v) => !v)}
                      className="text-xs font-semibold text-indigo-600 underline cursor-pointer"
                    >
                      {useCustomName ? "Chọn từ danh sách" : "Tự nhập tên"}
                    </button>
                  </div>
                  {useCustomName ? (
                    <input
                      type="text"
                      value={customTeacherName}
                      onChange={(e) => setCustomTeacherName(e.target.value)}
                      placeholder="Nhập họ tên Giáo viên..."
                      className="w-full h-9 border border-slate-300 rounded-lg px-3 text-xs font-semibold bg-white"
                    />
                  ) : (
                    <SearchableSelect
                      options={teacherOptions}
                      value={selectedTeacherKey}
                      onChange={setSelectedTeacherKey}
                      placeholder="-- Chọn Giáo viên --"
                      searchPlaceholder="Gõ tên hoặc SĐT..."
                    />
                  )}
                  <div className="flex justify-end gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setEditingTeacher(false)}
                    >
                      Hủy
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      disabled={submitting}
                      onClick={handleUpdateActiveTeacher}
                      className="bg-indigo-600 hover:bg-indigo-700 text-white"
                    >
                      Lưu tên GV
                    </Button>
                  </div>
                </div>
              )}
            </div>

            <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 text-center font-medium">
              📱 Khi trả xe, quét lại mã QR này <b>1 lần nữa</b> (hoặc bấm nút bên dưới) để <b>Check-out &amp; tính tiền tập</b>.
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
              <span>CHECK-OUT TRẢ XE &amp; TÍNH TIỀN</span>
            </button>
          </div>
        ) : !checkoutReceipt ? (
          /* TRẠNG THÁI XE ĐANG RẢNH (QUÉT LẦN 1): CHỈ NHẬP TÊN GV VÀ BẮT ĐẦU CHECK-IN */
          <form
            onSubmit={handleStartCheckIn}
            className="bg-white border-2 border-slate-200 rounded-2xl p-5 shadow-sm space-y-4"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-extrabold">
                <Car className="w-3.5 h-3.5 text-emerald-600" />
                XE ĐANG RẢNH • {state.nowHM}
              </div>
              {savedTeacher && (
                <span className="text-[11px] font-semibold text-slate-500 truncate">
                  Lần trước: {savedTeacher.name}
                </span>
              )}
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-extrabold text-slate-800 uppercase">
                  Tên Giáo viên nhận xe <span className="text-rose-500">*</span>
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
                  autoFocus
                  className="w-full h-11 border border-slate-300 rounded-xl px-3.5 text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-indigo-500/25 focus:border-indigo-600"
                />
              ) : (
                <SearchableSelect
                  options={teacherOptions}
                  value={selectedTeacherKey}
                  onChange={setSelectedTeacherKey}
                  placeholder="-- Bấm chọn tên Giáo viên --"
                  searchPlaceholder="Gõ tên hoặc số điện thoại..."
                />
              )}
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-4 px-5 rounded-2xl bg-emerald-600 hover:bg-emerald-700 active:scale-[0.99] text-white font-extrabold text-base shadow-md flex items-center justify-center gap-2.5 transition-all cursor-pointer disabled:opacity-60"
            >
              {submitting ? (
                <Loader2 className="w-5 h-5 animate-spin" />
              ) : (
                <Play className="w-5 h-5 fill-current" />
              )}
              <span>BẮT ĐẦU CHECK-IN ({state.nowHM})</span>
            </button>
          </form>
        ) : null}
      </div>
    </div>
  );
}
