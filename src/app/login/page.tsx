"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { loginAction } from "@/actions/auth";
import {
  Loader2,
  ArrowRight,
  Eye,
  EyeOff,
  ShieldCheck,
  Laptop,
  Copy,
  Check,
  RefreshCw,
  ArrowLeft,
  Clock,
  CheckCircle2,
  XCircle,
  KeyRound,
} from "lucide-react";
import Image from "next/image";
import logoImage from "../../../public/logodp.png";

interface DeviceOtpChallenge {
  requestId: number;
  username: string;
  fullName: string;
  role: string;
  deviceCode: string;
  lanMac?: string | null;
  clientIp: string;
  deviceInfo: string;
  status: string;
  otpValid?: boolean;
  otpExpiresAtDisplay?: string | null;
  reviewedBy?: string | null;
  reviewNote?: string | null;
  cooldownRemainingSec?: number;
}

export default function LoginPage() {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [infoNotice, setInfoNotice] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  // Trạng thái Bước 2: Chờ Admin duyệt & nhập OTP thiết bị mới
  const [challenge, setChallenge] = useState<DeviceOtpChallenge | null>(null);
  const [otpCode, setOtpCode] = useState("");
  const [verifyingOtp, setVerifyingOtp] = useState(false);
  const [resending, setResending] = useState(false);
  const [cooldownSec, setCooldownSec] = useState(0);
  const [copiedMac, setCopiedMac] = useState(false);

  const otpInputRef = useRef<HTMLInputElement>(null);
  const prevStatusRef = useRef<string>("");
  const router = useRouter();

  // Khôi phục phiên chờ OTP (nếu F5) hoặc đọc cảnh báo thiết bị bị thu hồi từ URL
  useEffect(() => {
    if (typeof window !== "undefined") {
      const sp = new URLSearchParams(window.location.search);
      if (sp.get("reason") === "device_untrusted") {
        setInfoNotice(
          "Thiết bị hiện tại chưa được cấp OTP hoặc đã bị Admin thu hồi quyền truy cập. Vui lòng đăng nhập để xin cấp mã OTP."
        );
      }
    }

    fetch("/api/auth/device-otp", { cache: "no-store" })
      .then((r) => r.json())
      .then((data) => {
        if (data?.active && data?.challenge) {
          setChallenge(data.challenge);
          setCooldownSec(Number(data.challenge.cooldownRemainingSec || 0));
          prevStatusRef.current = data.challenge.status;
        }
      })
      .catch(() => {});
  }, []);

  // Đếm ngược thời gian chờ gửi lại yêu cầu tới Admin
  useEffect(() => {
    if (cooldownSec <= 0) return;
    const t = setInterval(() => {
      setCooldownSec((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(t);
  }, [cooldownSec]);

  // Tự động kiểm tra trạng thái Admin duyệt mỗi 4 giây khi đang ở Bước 2
  useEffect(() => {
    if (!challenge) return;
    let cancelled = false;

    const poll = async () => {
      try {
        const res = await fetch("/api/auth/device-otp", { cache: "no-store" });
        const data = await res.json();
        if (cancelled) return;
        if (!data?.active || !data?.challenge) return;

        const nextChallenge = data.challenge as DeviceOtpChallenge;
        setChallenge(nextChallenge);

        if (
          nextChallenge.status === "OTP_ISSUED" &&
          prevStatusRef.current !== "OTP_ISSUED"
        ) {
          setError("");
          setTimeout(() => otpInputRef.current?.focus(), 100);
        }

        // Nếu Admin khôi phục thẳng quyền TRUSTED trên trang quản trị -> tự hoàn tất đăng nhập
        if (nextChallenge.status === "TRUSTED") {
          const claimRes = await fetch("/api/auth/device-otp", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ action: "claim_trusted" }),
          });
          const claimJson = await claimRes.json();
          if (claimJson?.success) {
            router.push(claimJson.redirectTo || "/");
            router.refresh();
            return;
          }
        }

        prevStatusRef.current = nextChallenge.status;
      } catch {
        // Ignore transient network hiccup
      }
    };

    const timer = setInterval(poll, 4000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [challenge, router]);

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setLoading(true);
    setError("");
    setInfoNotice("");

    const formData = new FormData(e.currentTarget);
    const res: any = await loginAction(formData);

    if (res.success) {
      router.push(res.redirectTo || "/");
      router.refresh();
      return;
    }

    if (res.requireDeviceOtp && res.challenge) {
      setChallenge(res.challenge);
      setOtpCode("");
      setCooldownSec(Number(res.challenge.cooldownRemainingSec || 60));
      prevStatusRef.current = res.challenge.status;
      setLoading(false);
      setTimeout(() => otpInputRef.current?.focus(), 150);
      return;
    }

    setError(res.error || "Đã xảy ra lỗi không xác định.");
    setLoading(false);
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = otpCode.replace(/\D/g, "");
    if (cleaned.length !== 6) {
      setError("Vui lòng nhập đủ 6 chữ số mã OTP do Admin cung cấp.");
      return;
    }

    setVerifyingOtp(true);
    setError("");
    setInfoNotice("");

    try {
      const res = await fetch("/api/auth/device-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "verify", otpCode: cleaned }),
      });
      const json = await res.json();

      if (json.success) {
        router.push(json.redirectTo || "/");
        router.refresh();
        return;
      }

      if (json.expiredChallenge) {
        setChallenge(null);
        setOtpCode("");
      }
      setError(json.error || "Không thể xác thực mã OTP.");
    } catch {
      setError("Lỗi kết nối máy chủ khi kiểm tra OTP. Vui lòng thử lại.");
    } finally {
      setVerifyingOtp(false);
    }
  };

  const handleResendRequest = async () => {
    if (resending || cooldownSec > 0) return;
    setResending(true);
    setError("");
    setInfoNotice("");

    try {
      const res = await fetch("/api/auth/device-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "resend" }),
      });
      const json = await res.json();
      if (json.cooldownRemainingSec) {
        setCooldownSec(Number(json.cooldownRemainingSec));
      }
      if (json.success) {
        setInfoNotice("Đã gửi lại thông báo xin cấp OTP tới Admin!");
        setOtpCode("");
        setChallenge((prev) =>
          prev ? { ...prev, status: json.status || "PENDING" } : null
        );
      } else {
        setError(json.error || "Chưa thể gửi lại yêu cầu lúc này.");
      }
    } catch {
      setError("Không thể kết nối máy chủ.");
    } finally {
      setResending(false);
    }
  };

  const handleBackToLogin = async () => {
    await fetch("/api/auth/device-otp", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "cancel" }),
    }).catch(() => {});
    setChallenge(null);
    setOtpCode("");
    setError("");
    setInfoNotice("");
  };

  const handleCopyMacId = () => {
    if (!challenge?.deviceCode) return;
    navigator.clipboard?.writeText(challenge.deviceCode);
    setCopiedMac(true);
    setTimeout(() => setCopiedMac(false), 2000);
  };

  return (
    <div className="min-h-screen bg-[#f8fafc] relative flex flex-col justify-center py-10 px-4 sm:px-6 lg:px-8 overflow-hidden">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(#cbd5e1_1px,transparent_1px)] [background-size:20px_20px] opacity-40"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-32 left-1/2 -translate-x-1/2 w-[560px] h-[280px] rounded-full bg-indigo-500/10 blur-3xl"
      />

      <div
        className={`relative sm:mx-auto sm:w-full transition-all ${
          challenge ? "sm:max-w-[460px]" : "sm:max-w-[400px]"
        }`}
      >
        <div className="bg-white/95 backdrop-blur-sm py-8 px-6 sm:px-9 rounded-2xl border border-slate-200/90 shadow-[0_16px_40px_-12px_rgba(15,23,42,0.1)]">
          <div className="flex flex-col items-center text-center mb-6">
            <div className="w-16 h-16 rounded-2xl bg-slate-50 border border-slate-200/80 p-2 flex items-center justify-center shadow-2xs mb-4">
              <Image
                src={logoImage}
                alt="Logo Đại Phát"
                className="w-full h-full object-contain"
              />
            </div>
            <h1 className="text-xl font-bold text-slate-900 tracking-tight">
              {challenge
                ? "Xác thực Thiết bị Truy cập"
                : "Đăng nhập hệ thống"}
            </h1>
            <p className="mt-1 text-xs sm:text-sm text-slate-500">
              {challenge
                ? "Yêu cầu OTP bảo mật khi đăng nhập lần đầu hoặc đổi máy tính"
                : "Hệ thống Quản trị Đào tạo & Sát hạch Đại Phát"}
            </p>
          </div>

          {!challenge ? (
            <form className="space-y-4" onSubmit={handleSubmit}>
              {infoNotice && (
                <div className="px-3.5 py-2.5 rounded-xl bg-amber-50 text-amber-800 text-xs font-medium border border-amber-200/90 leading-relaxed">
                  {infoNotice}
                </div>
              )}

              {error && (
                <div className="px-3.5 py-2.5 rounded-xl bg-rose-50 text-rose-700 text-xs sm:text-sm font-medium border border-rose-200/80 text-center">
                  {error}
                </div>
              )}

              <div>
                <label
                  htmlFor="username"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  Tên đăng nhập
                </label>
                <input
                  id="username"
                  name="username"
                  type="text"
                  autoComplete="username"
                  required
                  className="block w-full h-10 px-3.5 border border-slate-200/90 rounded-xl bg-white placeholder-slate-400 text-sm text-slate-900 hover:border-slate-300 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition-all"
                  placeholder="Nhập tài khoản..."
                />
              </div>

              <div>
                <label
                  htmlFor="password"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  Mật khẩu
                </label>
                <div className="relative">
                  <input
                    id="password"
                    name="password"
                    type={showPassword ? "text" : "password"}
                    autoComplete="current-password"
                    required
                    className="block w-full h-10 pl-3.5 pr-10 border border-slate-200/90 rounded-xl bg-white placeholder-slate-400 text-sm text-slate-900 hover:border-slate-300 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition-all"
                    placeholder="••••••••"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
                    className="absolute inset-y-0 right-0 flex items-center px-3 text-slate-400 hover:text-slate-600 focus:outline-none cursor-pointer"
                  >
                    {showPassword ? (
                      <EyeOff className="w-4 h-4" />
                    ) : (
                      <Eye className="w-4 h-4" />
                    )}
                  </button>
                </div>
              </div>

              <div className="pt-2">
                <button
                  type="submit"
                  disabled={loading}
                  className="w-full h-10 flex justify-center items-center gap-2 px-4 rounded-xl shadow-[0_1px_2px_rgba(15,23,42,0.08)] text-sm font-semibold text-white bg-indigo-600 hover:bg-indigo-600/90 active:scale-[0.99] focus:outline-none focus:ring-2 focus:ring-indigo-500/30 disabled:opacity-60 transition-all cursor-pointer"
                >
                  {loading ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <>
                      Đăng nhập <ArrowRight className="w-4 h-4" />
                    </>
                  )}
                </button>
              </div>
            </form>
          ) : (
            <form className="space-y-4" onSubmit={handleVerifyOtp}>
              {/* Thẻ thông tin tài khoản & định danh máy tính */}
              <div className="rounded-xl bg-slate-50 border border-slate-200/90 p-3.5 space-y-2.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-500 font-medium">Tài khoản:</span>
                  <span className="font-bold text-slate-900">
                    {challenge.fullName}{" "}
                    <span className="text-indigo-600">
                      ({challenge.username} • {challenge.role})
                    </span>
                  </span>
                </div>

                <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-200/70">
                  <span className="text-slate-500 font-medium flex items-center gap-1.5">
                    <Laptop className="w-3.5 h-3.5 text-slate-400" />
                    MAC-ID Máy:
                  </span>
                  <button
                    type="button"
                    onClick={handleCopyMacId}
                    title="Sao chép mã máy gửi cho Admin"
                    className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-white border border-slate-200 font-mono font-bold text-slate-800 hover:border-indigo-300 hover:text-indigo-700 transition-colors cursor-pointer"
                  >
                    {challenge.deviceCode}
                    {copiedMac ? (
                      <Check className="w-3 h-3 text-emerald-600" />
                    ) : (
                      <Copy className="w-3 h-3 text-slate-400" />
                    )}
                  </button>
                </div>

                <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500">
                  <span>{challenge.deviceInfo}</span>
                  <span className="font-mono">IP: {challenge.clientIp}</span>
                </div>
              </div>

              {/* Trạng thái thời gian thực từ Admin / Telegram */}
              {challenge.status === "OTP_ISSUED" &&
              challenge.otpValid !== false ? (
                <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3.5 flex items-start gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  <div className="text-xs text-emerald-900 leading-relaxed">
                    <p className="font-bold">
                      Admin đã xác nhận và cấp mã OTP!
                    </p>
                    <p className="text-emerald-700 mt-0.5">
                      Vui lòng nhập mã 6 số do Admin gửi cho bạn vào ô bên dưới
                      {challenge.otpExpiresAtDisplay
                        ? ` (hết hạn lúc ${challenge.otpExpiresAtDisplay})`
                        : ""}
                      .
                    </p>
                  </div>
                </div>
              ) : challenge.status === "REJECTED" ||
                challenge.status === "REVOKED" ? (
                <div className="rounded-xl bg-rose-50 border border-rose-200 p-3.5 flex items-start gap-2.5">
                  <XCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                  <div className="text-xs text-rose-800 leading-relaxed">
                    <p className="font-bold">
                      Admin đã từ chối yêu cầu truy cập thiết bị này.
                    </p>
                    <p className="mt-0.5">
                      Nếu đây là máy làm việc chính thức, hãy liên hệ Admin và
                      bấm <b>Gửi lại yêu cầu</b>.
                    </p>
                  </div>
                </div>
              ) : (
                <div className="rounded-xl bg-amber-50/90 border border-amber-200 p-3.5 flex items-start gap-2.5">
                  <Clock className="w-4 h-4 text-amber-600 shrink-0 mt-0.5 animate-pulse" />
                  <div className="text-xs text-amber-900 leading-relaxed">
                    <p className="font-bold">
                      Đã gửi thông báo đến Telegram Admin — Đang chờ duyệt...
                    </p>
                    <p className="text-amber-800/90 mt-0.5">
                      Khi Admin bấm <b>Xác nhận &amp; Cấp OTP</b> và gửi mã 6 số
                      cho bạn, hãy nhập vào bên dưới để mở khóa máy này vĩnh
                      viễn.
                    </p>
                  </div>
                </div>
              )}

              {infoNotice && (
                <div className="px-3.5 py-2 rounded-xl bg-indigo-50 text-indigo-800 text-xs font-medium border border-indigo-200 text-center">
                  {infoNotice}
                </div>
              )}

              {error && (
                <div className="px-3.5 py-2.5 rounded-xl bg-rose-50 text-rose-700 text-xs font-medium border border-rose-200/80 text-center">
                  {error}
                </div>
              )}

              <div>
                <label
                  htmlFor="otpCode"
                  className="flex items-center justify-between text-xs font-semibold text-slate-700 mb-1.5"
                >
                  <span className="flex items-center gap-1.5">
                    <KeyRound className="w-3.5 h-3.5 text-indigo-600" />
                    Mã OTP truy cập (6 chữ số từ Admin)
                  </span>
                </label>
                <input
                  ref={otpInputRef}
                  id="otpCode"
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  value={otpCode}
                  onChange={(e) =>
                    setOtpCode(e.target.value.replace(/\D/g, "").slice(0, 6))
                  }
                  placeholder="000000"
                  className="block w-full h-12 px-4 border border-slate-300 rounded-xl bg-white text-center font-mono text-2xl font-extrabold tracking-[0.45em] text-slate-900 placeholder-slate-300 focus:outline-none focus:ring-2 focus:ring-indigo-500/25 focus:border-indigo-600 transition-all"
                />
              </div>

              <button
                type="submit"
                disabled={verifyingOtp || otpCode.length !== 6}
                className="w-full h-10 flex justify-center items-center gap-2 px-4 rounded-xl shadow-[0_1px_2px_rgba(15,23,42,0.08)] text-sm font-semibold text-white bg-indigo-600 hover:bg-indigo-700 disabled:bg-indigo-300 transition-all cursor-pointer"
              >
                {verifyingOtp ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <>
                    <ShieldCheck className="w-4 h-4" />
                    Xác nhận OTP &amp; Đăng nhập
                  </>
                )}
              </button>

              <div className="flex items-center justify-between gap-2 pt-1">
                <button
                  type="button"
                  onClick={handleBackToLogin}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-slate-800 transition-colors cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  Đổi tài khoản
                </button>

                <button
                  type="button"
                  onClick={handleResendRequest}
                  disabled={resending || cooldownSec > 0}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-600 hover:text-indigo-800 disabled:text-slate-400 transition-colors cursor-pointer"
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 ${resending ? "animate-spin" : ""}`}
                  />
                  {cooldownSec > 0
                    ? `Gửi lại sau (${cooldownSec}s)`
                    : "Gửi lại thông báo Admin"}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
