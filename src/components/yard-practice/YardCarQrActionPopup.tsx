"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { SearchableSelect } from "@/components/ui/searchable-select";
import {
  getYardCarScanState,
  checkInYardCarByQr,
  checkOutYardCarByQr,
  YardCarScanState,
} from "@/actions/yard-practice/yard-checkin.actions";
import {
  formatMinutesHumanVN,
  hangBadgeColor,
} from "./yard-grid-utils";
import {
  Car,
  CheckCircle2,
  Clock,
  Loader2,
  MapPin,
  Play,
  Square,
  AlertTriangle,
} from "lucide-react";

type PersonItem = { id: number; name: string; sub?: string };

export default function YardCarQrActionPopup({
  qrCode,
  onClose,
  onCompleted,
  agents = [],
  allowAgents = false,
}: {
  qrCode: string | null;
  onClose: () => void;
  onCompleted: (info?: { message: string; kind: "in" | "out" }) => void;
  agents?: PersonItem[];
  allowAgents?: boolean;
}) {
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [scanState, setScanState] = useState<YardCarScanState | null>(null);

  // Form chọn Giáo viên / Đầu mối khi Quét Lần 1 (Check-in bắt đầu giờ tập)
  const [registrantType, setRegistrantType] = useState<"teacher" | "agent">(
    "teacher"
  );
  const [selectedPersonKey, setSelectedPersonKey] = useState("");
  const [useCustomName, setUseCustomName] = useState(false);
  const [customName, setCustomName] = useState("");
  const [expectedHours, setExpectedHours] = useState(1);
  const [useMatchingReservation, setUseMatchingReservation] = useState(false);
  const [note, setNote] = useState("");

  // Kết quả khi Quét Lần 2 (Tự động Check-out kết thúc giờ tập)
  const [checkoutSummary, setCheckoutSummary] = useState<{
    registrantName: string;
    checkInHM: string;
    checkOutHM: string;
    actualMinutes: number;
    billedHours: number;
    gridStartHour: number;
    gridEndHour: number;
  } | null>(null);
  const [justCheckedInGuard, setJustCheckedInGuard] = useState(false);

  const handledScanKeyRef = useRef<string>("");

  useEffect(() => {
    if (!qrCode) {
      setScanState(null);
      setErrorMsg(null);
      setCheckoutSummary(null);
      setJustCheckedInGuard(false);
      handledScanKeyRef.current = "";
      return;
    }

    const scanKey = `${qrCode}::${Date.now()}`;
    handledScanKeyRef.current = scanKey;

    const loadAndInspect = async () => {
      setLoading(true);
      setErrorMsg(null);
      setCheckoutSummary(null);
      setJustCheckedInGuard(false);
      setNote("");

      const res = await getYardCarScanState(qrCode);
      if (!res.success || !res.data) {
        setErrorMsg(res.error || "Không tìm thấy xe tập tương ứng với mã QR này!");
        setLoading(false);
        return;
      }

      const st = res.data;
      setScanState(st);

      // TRƯỜNG HỢP QUÉT LẦN 2: Xe ĐANG TẬP -> Mặc định tự động CHECK-OUT ngay!
      if (st.activeSession) {
        const checkInMs = new Date(st.activeSession.check_in_at).getTime();
        // Chống quét đúp ngoài ý muốn trong 8 giây đầu sau khi vừa Check-in
        if (Date.now() - checkInMs >= 0 && Date.now() - checkInMs < 8_000) {
          setJustCheckedInGuard(true);
          setLoading(false);
          return;
        }

        const outRes = await checkOutYardCarByQr({
          qrCode: st.car.qr_code,
          scheduleId: st.activeSession.id,
        });

        if (!outRes.success) {
          setErrorMsg(outRes.error || "Không thể Check-out kết thúc giờ tập!");
          setLoading(false);
          return;
        }

        if (outRes.summary) {
          setCheckoutSummary(outRes.summary);
        }
        const carLabel = st.car.so_xe
          ? `Xe số ${st.car.so_xe} (${st.car.bien_so})`
          : st.car.bien_so;
        onCompleted({
          kind: "out",
          message: `✅ Đã Check-out ${carLabel} — GV: ${
            outRes.summary?.registrantName || st.activeSession.registrant_name
          } (${outRes.summary?.checkInHM || ""} → ${
            outRes.summary?.checkOutHM || ""
          })`,
        });
        setLoading(false);
        return;
      }

      // TRƯỜNG HỢP QUÉT LẦN 1: Xe ĐANG RẢNH -> Chuẩn bị Popup Chọn Giáo viên để Check-in giờ tập
      setRegistrantType("teacher");
      setExpectedHours(1);

      if (st.matchingReservation) {
        setUseMatchingReservation(true);
        const matchTeacher = st.teachers.find(
          (t) =>
            t.name.trim().toLowerCase() ===
            st.matchingReservation!.registrant_name.trim().toLowerCase()
        );
        if (matchTeacher) {
          setUseCustomName(false);
          setSelectedPersonKey(String(matchTeacher.id));
        } else {
          setUseCustomName(true);
          setCustomName(st.matchingReservation.registrant_name);
        }
      } else {
        setUseMatchingReservation(false);
        setUseCustomName(false);
        setSelectedPersonKey("");
        setCustomName("");
      }

      setLoading(false);
    };

    void loadAndInspect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [qrCode]);

  const personOptions = useMemo(() => {
    if (registrantType === "agent") {
      return agents.map((a) => ({
        value: String(a.id),
        label: a.name,
        sublabel: a.sub,
      }));
    }
    return (scanState?.teachers || []).map((t) => ({
      value: String(t.id),
      label: t.name,
      sublabel: t.sdt || undefined,
    }));
  }, [registrantType, agents, scanState?.teachers]);

  const handleConfirmCheckIn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!scanState) return;

    let regName = "";
    let regId = -1;

    if (useMatchingReservation && scanState.matchingReservation) {
      regName = scanState.matchingReservation.registrant_name;
    } else if (useCustomName) {
      regName = customName.trim().replace(/\s+/g, " ");
      if (!regName) {
        alert("Vui lòng nhập họ tên Giáo viên!");
        return;
      }
    } else {
      if (!selectedPersonKey) {
        alert(
          registrantType === "agent"
            ? "Vui lòng chọn Đầu mối!"
            : "Vui lòng chọn Giáo viên để Check-in giờ tập!"
        );
        return;
      }
      if (registrantType === "agent") {
        const found = agents.find((a) => String(a.id) === selectedPersonKey);
        if (!found) return;
        regId = found.id;
        regName = found.name;
      } else {
        const found = scanState.teachers.find(
          (t) => String(t.id) === selectedPersonKey
        );
        if (!found) return;
        regId = found.id;
        regName = found.name;
      }
    }

    setSubmitting(true);
    const res = await checkInYardCarByQr({
      qrCode: scanState.car.qr_code,
      registrantName: regName,
      registrantId: regId,
      registrantType,
      expectedDurationHours: expectedHours,
      reservationId:
        useMatchingReservation && scanState.matchingReservation
          ? scanState.matchingReservation.id
          : null,
      note,
    });
    setSubmitting(false);

    if (!res.success) {
      alert(res.error || "Không thể Check-in bắt đầu tập!");
      return;
    }

    const carLabel = scanState.car.so_xe
      ? `Xe số ${scanState.car.so_xe} (${scanState.car.bien_so})`
      : scanState.car.bien_so;
    onCompleted({
      kind: "in",
      message: `🟢 Đã Check-in bắt đầu tập ${carLabel} cho ${regName} (lúc ${
        (res as any).checkInHM || scanState.nowHM
      })`,
    });
    onClose();
  };

  const handleForceCheckOutImmediate = async () => {
    if (!scanState?.activeSession) return;
    setSubmitting(true);
    const outRes = await checkOutYardCarByQr({
      qrCode: scanState.car.qr_code,
      scheduleId: scanState.activeSession.id,
    });
    setSubmitting(false);
    if (!outRes.success) {
      alert(outRes.error || "Không thể Check-out!");
      return;
    }
    setJustCheckedInGuard(false);
    if (outRes.summary) {
      setCheckoutSummary(outRes.summary);
    }
    onCompleted({
      kind: "out",
      message: `✅ Đã Check-out xe ${scanState.car.bien_so}!`,
    });
  };

  return (
    <Dialog open={Boolean(qrCode)} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-md rounded-2xl border border-slate-200 p-0 overflow-hidden shadow-2xl">
        {/* HEADER THÔNG TIN XE VỪA QUÉT */}
        <div className="bg-slate-900 text-white px-5 py-4">
          <DialogHeader>
            <DialogTitle className="text-base font-extrabold flex items-center justify-between gap-2 text-white pr-6">
              <span className="flex items-center gap-2">
                <Car className="w-5 h-5 text-emerald-400 shrink-0" />
                {scanState
                  ? scanState.car.so_xe
                    ? `XE SỐ ${scanState.car.so_xe} · ${scanState.car.bien_so}`
                    : `XE ${scanState.car.bien_so}`
                  : "Quét QR Xe Tập Sân"}
              </span>
              {scanState && (
                <span
                  className={`px-2.5 py-0.5 rounded-lg border text-xs font-extrabold ${hangBadgeColor(
                    scanState.car.hang_xe
                  )}`}
                >
                  HẠNG {scanState.car.hang_xe}
                </span>
              )}
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-300 mt-1 flex items-center justify-between">
              <span className="inline-flex items-center gap-1">
                <MapPin className="w-3.5 h-3.5 text-emerald-400" />
                {scanState?.site.ten_san || "Đang kiểm tra xe..."}
              </span>
              {scanState && (
                <span className="font-mono text-emerald-300 font-bold">
                  Giờ hiện tại: {scanState.nowHM}
                </span>
              )}
            </DialogDescription>
          </DialogHeader>
        </div>

        <div className="p-5 bg-white">
          {loading ? (
            <div className="py-10 text-center space-y-2.5">
              <Loader2 className="w-8 h-8 animate-spin text-indigo-600 mx-auto" />
              <p className="text-sm font-bold text-slate-700">
                Đang kiểm tra trạng thái xe...
              </p>
            </div>
          ) : errorMsg ? (
            <div className="space-y-4 text-center py-4">
              <AlertTriangle className="w-10 h-10 text-rose-500 mx-auto" />
              <p className="text-sm font-bold text-rose-700">{errorMsg}</p>
              <Button variant="outline" onClick={onClose} className="w-full">
                Đóng
              </Button>
            </div>
          ) : checkoutSummary ? (
            /* HIỂN THỊ KẾT QUẢ QUÉT LẦN 2: ĐÃ TỰ ĐỘNG CHECK-OUT XONG */
            <div className="space-y-4">
              <div className="rounded-xl bg-emerald-50 border-2 border-emerald-400 p-4 space-y-2.5">
                <div className="flex items-center gap-2 text-emerald-800 font-extrabold text-sm">
                  <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
                  <span>ĐÃ CHECK-OUT KẾT THÚC GIỜ TẬP!</span>
                </div>

                <div className="bg-white rounded-lg border border-emerald-200 p-3 text-xs space-y-1.5">
                  <div className="flex justify-between">
                    <span className="text-slate-500">Giáo viên / Đầu mối:</span>
                    <b className="text-slate-900">
                      {checkoutSummary.registrantName}
                    </b>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Giờ Check-in → Check-out:</span>
                    <b className="font-mono text-slate-900">
                      {checkoutSummary.checkInHM} → {checkoutSummary.checkOutHM}
                    </b>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Thời gian tập thực tế:</span>
                    <b className="text-slate-900">
                      {formatMinutesHumanVN(checkoutSummary.actualMinutes)}
                    </b>
                  </div>
                  <div className="flex justify-between pt-1 border-t border-slate-100">
                    <span className="text-slate-500">Giờ quy đổi tính tiền:</span>
                    <b className="text-indigo-700 text-sm">
                      {checkoutSummary.billedHours} giờ ({checkoutSummary.gridStartHour}
                      h-{checkoutSummary.gridEndHour}h)
                    </b>
                  </div>
                </div>
              </div>

              <Button
                type="button"
                onClick={onClose}
                className="w-full h-10 bg-indigo-600 hover:bg-indigo-700 text-white font-bold"
              >
                Hoàn tất &amp; Đóng
              </Button>
            </div>
          ) : justCheckedInGuard && scanState?.activeSession ? (
            /* CHỐNG QUÉT ĐÚP TRONG 8 GIÂY ĐẦU SAU KHI VỪA CHECK-IN */
            <div className="space-y-4">
              <div className="rounded-xl bg-amber-50 border border-amber-300 p-4 text-xs text-amber-900 space-y-1.5">
                <div className="font-extrabold text-sm flex items-center gap-1.5">
                  <Clock className="w-4 h-4 text-amber-600" />
                  Xe vừa mới bắt đầu tập cách đây vài giây!
                </div>
                <p>
                  Ca tập của <b>{scanState.activeSession.registrant_name}</b> vừa
                  được Check-in lúc <b>{scanState.activeSession.check_in_hm}</b>.
                </p>
              </div>

              <div className="flex gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={onClose}
                  className="flex-1"
                >
                  Giữ ca đang tập
                </Button>
                <Button
                  type="button"
                  disabled={submitting}
                  onClick={handleForceCheckOutImmediate}
                  className="flex-1 bg-rose-600 hover:bg-rose-700 text-white font-bold"
                >
                  {submitting ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Square className="w-4 h-4 fill-current" />
                  )}
                  Check-out ngay
                </Button>
              </div>
            </div>
          ) : scanState ? (
            /* HIỂN THỊ POPUP QUÉT LẦN 1: CHỌN GIÁO VIÊN ĐỂ CHECK-IN BẮT ĐẦU GIỜ TẬP */
            <form onSubmit={handleConfirmCheckIn} className="space-y-4">
              {scanState.isCutToday ||
              scanState.isSiteClosedToday ||
              !scanState.car.is_active ? (
                <div className="rounded-xl bg-rose-50 border border-rose-200 p-4 text-center space-y-2">
                  <AlertTriangle className="w-8 h-8 text-rose-600 mx-auto" />
                  <p className="text-xs font-bold text-rose-800">
                    Xe hôm nay đang cắt lịch nghỉ bảo dưỡng hoặc sân đóng cửa.
                  </p>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={onClose}
                    className="w-full mt-2"
                  >
                    Đóng
                  </Button>
                </div>
              ) : (
                <>
                  {scanState.matchingReservation && (
                    <div className="rounded-xl bg-indigo-50 border border-indigo-200 p-3 text-xs space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-extrabold text-indigo-950">
                          📅 Có lịch đặt trước: {scanState.matchingReservation.registrant_name}
                        </span>
                        <span className="font-mono font-bold text-indigo-700">
                          {scanState.matchingReservation.start_hour}:00–
                          {scanState.matchingReservation.start_hour +
                            scanState.matchingReservation.duration_hours}
                          :00
                        </span>
                      </div>
                      <label className="inline-flex items-center gap-2 cursor-pointer font-semibold text-indigo-800">
                        <input
                          type="checkbox"
                          checked={useMatchingReservation}
                          onChange={(e) =>
                            setUseMatchingReservation(e.target.checked)
                          }
                          className="rounded border-indigo-300 text-indigo-600"
                        />
                        Check-in vào đúng ca đặt trước này
                      </label>
                    </div>
                  )}

                  {!useMatchingReservation && (
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs font-extrabold text-slate-800 uppercase">
                            Chọn người nhận xe Check-in:
                          </span>
                          {allowAgents && agents.length > 0 && !useCustomName && (
                            <div className="inline-flex rounded-lg bg-slate-100 p-0.5 text-[11px] font-bold">
                              <button
                                type="button"
                                onClick={() => {
                                  setRegistrantType("teacher");
                                  setSelectedPersonKey("");
                                }}
                                className={`px-2 py-0.5 rounded-md cursor-pointer ${
                                  registrantType === "teacher"
                                    ? "bg-white text-indigo-700 shadow-2xs"
                                    : "text-slate-500"
                                }`}
                              >
                                Giáo viên
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setRegistrantType("agent");
                                  setSelectedPersonKey("");
                                }}
                                className={`px-2 py-0.5 rounded-md cursor-pointer ${
                                  registrantType === "agent"
                                    ? "bg-white text-indigo-700 shadow-2xs"
                                    : "text-slate-500"
                                }`}
                              >
                                Đầu mối
                              </button>
                            </div>
                          )}
                        </div>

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
                          value={customName}
                          onChange={(e) => setCustomName(e.target.value)}
                          placeholder="Nhập họ tên Giáo viên..."
                          autoFocus
                          className="w-full h-10 px-3.5 border border-slate-300 rounded-xl text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-indigo-500/25 focus:border-indigo-600"
                        />
                      ) : (
                        <SearchableSelect
                          options={personOptions}
                          value={selectedPersonKey}
                          onChange={setSelectedPersonKey}
                          placeholder={
                            registrantType === "agent"
                              ? "-- Bấm chọn Đầu mối --"
                              : "-- Bấm chọn Giáo viên bắt đầu tập --"
                          }
                          searchPlaceholder="Gõ tên hoặc số điện thoại..."
                        />
                      )}
                    </div>
                  )}

                  {!useMatchingReservation && (
                    <div className="space-y-1.5">
                      <label className="text-xs font-bold text-slate-600 block">
                        Thời lượng tạm giữ ô lịch (lúc Check-out sẽ tự chốt theo
                        phút thực tế):
                      </label>
                      <div className="grid grid-cols-4 gap-2">
                        {[1, 2, 3, 4].map((h) => (
                          <button
                            key={h}
                            type="button"
                            onClick={() => setExpectedHours(h)}
                            className={`h-9 rounded-xl border text-xs font-extrabold transition-all cursor-pointer ${
                              expectedHours === h
                                ? "bg-indigo-600 border-indigo-600 text-white shadow-2xs"
                                : "bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100"
                            }`}
                          >
                            {h} giờ
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="space-y-1">
                    <label className="text-xs font-bold text-slate-600 block">
                      Ghi chú (tùy chọn):
                    </label>
                    <input
                      type="text"
                      value={note}
                      onChange={(e) => setNote(e.target.value)}
                      placeholder="Ghi chú thêm nếu cần..."
                      className="w-full h-9 px-3 border border-slate-200 rounded-xl text-xs"
                    />
                  </div>

                  <div className="pt-1 flex items-center gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      onClick={onClose}
                      className="h-11 px-4 rounded-xl text-xs font-bold"
                    >
                      Hủy
                    </Button>
                    <button
                      type="submit"
                      disabled={submitting}
                      className="flex-1 h-11 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-sm shadow-sm inline-flex items-center justify-center gap-2 transition-all cursor-pointer disabled:opacity-60"
                    >
                      {submitting ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <Play className="w-4 h-4 fill-current" />
                      )}
                      <span>BẮT ĐẦU TẬP (CHECK-IN {scanState.nowHM})</span>
                    </button>
                  </div>
                </>
              )}
            </form>
          ) : null}
        </div>
      </DialogContent>
    </Dialog>
  );
}
