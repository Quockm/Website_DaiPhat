"use client";

import { useEffect, useState } from "react";
import {
  updateZaloConfig,
  refreshZaloToken,
  checkZaloConnection,
  checkZaloTemplate,
  generateZaloOAuthUrl,
  exchangeZaloAuthCode,
} from "@/actions/zalo";
import {
  Save,
  RefreshCw,
  Key,
  Activity,
  FileCheck,
  ExternalLink,
  CheckCircle2,
  AlertTriangle,
  Eye,
  EyeOff,
  ChevronDown,
  Copy,
  Check,
} from "lucide-react";

export default function ConfigClient({ initialConfig }: { initialConfig: any }) {
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [checking, setChecking] = useState(false);
  const [generatingUrl, setGeneratingUrl] = useState(false);
  const [exchangingCode, setExchangingCode] = useState(false);
  const [showSecret, setShowSecret] = useState(false);
  const [copiedWebhook, setCopiedWebhook] = useState(false);

  const [banner, setBanner] = useState<{
    type: "success" | "error" | "info";
    text: string;
  } | null>(null);

  const [config, setConfig] = useState({
    AppID: initialConfig?.AppID || "",
    SecretKey: initialConfig?.SecretKey || "",
    AccessToken: initialConfig?.AccessToken || "",
    RefreshToken: initialConfig?.RefreshToken || "",
    TemplateID_Moto: initialConfig?.TemplateID_Moto || "591410",
    TemplateID_Oto: initialConfig?.TemplateID_Oto || "592002",
    TemplateID_Oto_Stage2: initialConfig?.TemplateID_Oto_Stage2 || "591528",
    TemplateID_SaHinh: initialConfig?.TemplateID_SaHinh || "681215",
    TemplateID_Admission: initialConfig?.TemplateID_Admission || "631653",
    TemplateID_Exam_SH: initialConfig?.TemplateID_Exam_SH || "591410",
    TemplateID_Exam_TN: initialConfig?.TemplateID_Exam_TN || "681200",
    OAuthRedirectUri:
      initialConfig?.OAuthRedirectUri ||
      "https://www.quantridaiphat.com.vn/api/zalo/callback",
  });

  const [tokenExpiresAt, setTokenExpiresAt] = useState<string | null>(
    initialConfig?.TokenExpiresAt || null
  );
  const [pastedCodeOrUrl, setPastedCodeOrUrl] = useState("");

  useEffect(() => {
    if (typeof window !== "undefined") {
      const origin = window.location.origin;
      if (!config.OAuthRedirectUri && origin.startsWith("https://")) {
        setConfig((prev) => ({
          ...prev,
          OAuthRedirectUri: `${origin}/api/zalo/callback`,
        }));
      }

      const params = new URLSearchParams(window.location.search);
      const oauthState = params.get("oauth");
      const msg = params.get("msg");
      if (oauthState === "success") {
        setBanner({
          type: "success",
          text: msg || "Đã cấp quyền Zalo OA và lưu Token thành công!",
        });
        window.history.replaceState({}, "", "/zalo-oa/config");
      } else if (oauthState === "error") {
        setBanner({
          type: "error",
          text: msg || "Cấp quyền Zalo OA không thành công.",
        });
        window.history.replaceState({}, "", "/zalo-oa/config");
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setConfig({ ...config, [e.target.name]: e.target.value });
  };

  const handleSave = async () => {
    setLoading(true);
    setBanner(null);
    const res = await updateZaloConfig(config);
    setLoading(false);
    if (res.success) {
      setBanner({
        type: "success",
        text: "Đã lưu cấu hình Zalo OA.",
      });
    } else {
      setBanner({ type: "error", text: "Lỗi lưu cấu hình: " + res.error });
    }
  };

  const handleOpenOAuthPermission = async () => {
    setGeneratingUrl(true);
    setBanner(null);
    const res = await generateZaloOAuthUrl({
      appId: config.AppID,
      secretKey: config.SecretKey,
      redirectUri: config.OAuthRedirectUri,
    });
    setGeneratingUrl(false);

    if (!res.success || !res.authUrl) {
      setBanner({
        type: "error",
        text: res.error || "Không thể khởi tạo liên kết cấp quyền Zalo OA.",
      });
      return;
    }

    window.open(res.authUrl, "_blank", "noopener,noreferrer");
    setBanner({
      type: "info",
      text: "Đã mở trang cấp quyền Zalo OA ở tab mới.",
    });
  };

  const handleExchangeCode = async () => {
    if (!pastedCodeOrUrl.trim()) {
      setBanner({
        type: "error",
        text: "Vui lòng dán URL chứa ?code=... hoặc mã Authorization Code.",
      });
      return;
    }
    setExchangingCode(true);
    setBanner(null);
    const res = await exchangeZaloAuthCode(pastedCodeOrUrl);
    setExchangingCode(false);

    if (res.success && res.accessToken && res.refreshToken) {
      setConfig((prev) => ({
        ...prev,
        AccessToken: res.accessToken!,
        RefreshToken: res.refreshToken!,
      }));
      if (res.expiresAt) setTokenExpiresAt(res.expiresAt);
      setPastedCodeOrUrl("");
      setBanner({
        type: "success",
        text: `Đã đổi Token thành công! ${res.oaMessage || ""}`,
      });
    } else {
      setBanner({
        type: "error",
        text: res.error || "Không thể đổi Authorization Code.",
      });
    }
  };

  const handleRefresh = async () => {
    await updateZaloConfig(config);
    setRefreshing(true);
    setBanner(null);
    const res = await refreshZaloToken();
    setRefreshing(false);

    if (res.success && res.accessToken && res.refreshToken) {
      setConfig((prev) => ({
        ...prev,
        AccessToken: res.accessToken!,
        RefreshToken: res.refreshToken!,
      }));
      if (res.expiresAt) setTokenExpiresAt(res.expiresAt);
      setBanner({
        type: "success",
        text: "Đã làm mới Access Token & Refresh Token thành công!",
      });
    } else {
      setBanner({
        type: "error",
        text: res.error || "Lỗi làm mới Token.",
      });
    }
  };

  const handleCheckConnection = async () => {
    setChecking(true);
    setBanner(null);

    await updateZaloConfig(config);

    const messages: string[] = [];
    let hasError = false;

    const resConn = await checkZaloConnection();
    if (resConn.success) {
      messages.push(`✅ OA: ${resConn.message}`);
      if ((resConn as any).refreshedToken) {
        setConfig((prev) => ({
          ...prev,
          AccessToken: (resConn as any).refreshedToken,
          RefreshToken:
            (resConn as any).refreshedRefreshToken || prev.RefreshToken,
        }));
      }
    } else {
      messages.push(`❌ OA: ${resConn.error}`);
      hasError = true;
    }

    const checks: Array<[string, string]> = [
      ["Trúng tuyển", config.TemplateID_Admission],
      ["Ô tô GĐ1", config.TemplateID_Oto],
      ["Ô tô GĐ2", config.TemplateID_Oto_Stage2],
      ["Học Sa hình", config.TemplateID_SaHinh],
      ["Thi TN", config.TemplateID_Exam_TN],
      ["Thi SH v2", config.TemplateID_Exam_SH],
      ["Mô tô", config.TemplateID_Moto],
    ];

    for (const [label, tplId] of checks) {
      if (!hasError && tplId) {
        const r = await checkZaloTemplate(tplId);
        if (r.success) messages.push(`✅ ${label}: OK`);
        else {
          messages.push(`❌ ${label}: ${r.error}`);
          hasError = true;
        }
      }
    }

    setChecking(false);
    setBanner({
      type: hasError ? "error" : "success",
      text: messages.join("  •  "),
    });
  };

  const handleCheckTemplate = async (templateId: string) => {
    if (!templateId) {
      setBanner({ type: "error", text: "Chưa nhập ID Mẫu." });
      return;
    }
    setChecking(true);
    const res = await checkZaloTemplate(templateId);
    setChecking(false);
    setBanner({
      type: res.success ? "success" : "error",
      text: res.success ? res.message! : res.error!,
    });
  };

  const isExpired = tokenExpiresAt
    ? new Date(tokenExpiresAt).getTime() < Date.now()
    : false;

  return (
    <div className="space-y-4 w-full min-w-0">
      {banner && (
        <div
          className={`p-3 rounded-xl border text-xs sm:text-sm font-medium flex items-start gap-2 ${
            banner.type === "success"
              ? "bg-emerald-50 border-emerald-200 text-emerald-900"
              : banner.type === "error"
                ? "bg-rose-50 border-rose-200 text-rose-900"
                : "bg-indigo-50 border-indigo-200 text-indigo-900"
          }`}
        >
          {banner.type === "success" ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
          ) : (
            <AlertTriangle
              className={`w-4 h-4 shrink-0 mt-0.5 ${
                banner.type === "error" ? "text-rose-600" : "text-indigo-600"
              }`}
            />
          )}
          <div className="flex-1 min-w-0">{banner.text}</div>
        </div>
      )}

      {/* KHỐI 1: THÔNG SỐ XÁC THỰC & TOKEN */}
      <div className="bg-white rounded-xl shadow-2xs border border-slate-200/85 overflow-hidden">
        <div className="px-4 py-3 bg-slate-50/70 border-b border-slate-200/80 flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <span className="text-sm font-semibold text-slate-900 whitespace-nowrap">
              Xác thực Zalo OA
            </span>
            {tokenExpiresAt && (
              <span
                className={`text-xs font-semibold px-2 py-0.5 rounded-md border tabular-nums whitespace-nowrap ${
                  isExpired
                    ? "bg-rose-50 text-rose-700 border-rose-200"
                    : "bg-emerald-50 text-emerald-700 border-emerald-200"
                }`}
              >
                Hạn Token: {new Date(tokenExpiresAt).toLocaleString("vi-VN")}
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <a
              href="https://developers.zalo.me/tools/explorer"
              target="_blank"
              rel="noopener noreferrer"
              className="h-8 px-3 bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              API Explorer <ExternalLink className="w-3 h-3 shrink-0" />
            </a>
            <button
              type="button"
              onClick={handleRefresh}
              disabled={refreshing}
              className="h-8 px-3 bg-indigo-50 border border-indigo-200 text-indigo-700 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 hover:bg-indigo-100 cursor-pointer whitespace-nowrap shrink-0"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 shrink-0 ${
                  refreshing ? "animate-spin" : ""
                }`}
              />
              Làm mới Token
            </button>
            <button
              type="button"
              onClick={handleCheckConnection}
              disabled={checking}
              className="h-8 px-3 bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 hover:bg-emerald-100 cursor-pointer whitespace-nowrap shrink-0"
            >
              <Activity
                className={`w-3.5 h-3.5 shrink-0 ${
                  checking ? "animate-pulse" : ""
                }`}
              />
              Kiểm tra
            </button>
            <button
              type="button"
              onClick={handleSave}
              disabled={loading}
              className="h-8 px-3.5 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 shadow-2xs cursor-pointer whitespace-nowrap shrink-0"
            >
              <Save className="w-3.5 h-3.5 shrink-0" />
              {loading ? "Đang lưu..." : "Lưu cấu hình"}
            </button>
          </div>
        </div>

        <div className="p-4 space-y-3">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div className="space-y-1 min-w-0">
              <label className="text-xs font-medium text-slate-600 block">
                App ID
              </label>
              <input
                name="AppID"
                value={config.AppID}
                onChange={handleChange}
                className="w-full h-9 px-3 border border-slate-200 rounded-lg bg-white font-mono text-sm"
                placeholder="1658707960913166421"
              />
            </div>

            <div className="space-y-1 min-w-0">
              <label className="text-xs font-medium text-slate-600 block">
                Secret Key
              </label>
              <div className="relative">
                <input
                  type={showSecret ? "text" : "password"}
                  name="SecretKey"
                  value={config.SecretKey}
                  onChange={handleChange}
                  className="w-full h-9 pl-3 pr-9 border border-slate-200 rounded-lg bg-white font-mono text-sm"
                />
                <button
                  type="button"
                  onClick={() => setShowSecret((p) => !p)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                  aria-label="Hiện/ẩn khóa bí mật"
                >
                  {showSecret ? (
                    <EyeOff className="w-4 h-4" />
                  ) : (
                    <Eye className="w-4 h-4" />
                  )}
                </button>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div className="space-y-1 min-w-0">
              <label className="text-xs font-medium text-slate-600 block">
                Refresh Token
              </label>
              <input
                name="RefreshToken"
                value={config.RefreshToken}
                onChange={handleChange}
                className="w-full h-9 px-3 border border-slate-200 rounded-lg bg-slate-50/60 focus:bg-white font-mono text-xs"
              />
            </div>

            <div className="space-y-1 min-w-0">
              <label className="text-xs font-medium text-slate-600 block">
                OA Access Token
              </label>
              <input
                name="AccessToken"
                value={config.AccessToken}
                onChange={handleChange}
                className="w-full h-9 px-3 border border-slate-200 rounded-lg bg-slate-50/60 focus:bg-white font-mono text-xs"
              />
            </div>
          </div>
        </div>
      </div>

      {/* KHỐI 2: CẤU HÌNH MẪU TIN ZNS */}
      <div className="bg-white rounded-xl shadow-2xs border border-slate-200/85 overflow-hidden">
        <div className="px-4 py-3 bg-slate-50/70 border-b border-slate-200/80">
          <span className="text-sm font-semibold text-slate-900">
            Mẫu tin ZNS (Template ID)
          </span>
        </div>

        <div className="p-4 grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3.5">
          {[
            {
              name: "TemplateID_Admission",
              label: "1. Thông báo Trúng tuyển",
              placeholder: "631653",
            },
            {
              name: "TemplateID_Oto",
              label: "2. Học Online v1 (Ô tô GĐ1)",
              placeholder: "592002",
            },
            {
              name: "TemplateID_Oto_Stage2",
              label: "3. Học Online v2 (Ô tô GĐ2)",
              placeholder: "591528",
            },
            {
              name: "TemplateID_SaHinh",
              label: "4. Thông báo Học Sa hình",
              placeholder: "681215",
            },
            {
              name: "TemplateID_Exam_TN",
              label: "5. Thông báo Thi Tốt nghiệp",
              placeholder: "681200",
            },
            {
              name: "TemplateID_Exam_SH",
              label: "6. Thông báo Thi Sát hạch v2",
              placeholder: "591410",
            },
            {
              name: "TemplateID_Moto",
              label: "Chiến dịch Mô tô",
              placeholder: "591410",
            },
          ].map((item) => {
            const val = (config as any)[item.name] || "";
            return (
              <div key={item.name} className="space-y-1 min-w-0">
                <label className="text-xs font-medium text-slate-600 block truncate">
                  {item.label}
                </label>
                <div className="flex gap-1.5">
                  <input
                    name={item.name}
                    value={val}
                    onChange={handleChange}
                    placeholder={item.placeholder}
                    className="flex-1 min-w-0 h-9 px-3 border border-slate-200 rounded-lg bg-white font-mono text-sm"
                  />
                  <button
                    type="button"
                    onClick={() => handleCheckTemplate(val)}
                    disabled={checking}
                    className="shrink-0 h-9 px-2.5 bg-slate-100 border border-slate-200 text-slate-700 rounded-lg hover:bg-slate-200 cursor-pointer"
                    title="Kiểm tra mẫu"
                  >
                    <FileCheck className="w-4 h-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* KHỐI 2.5: ĐƯỜNG DẪN WEBHOOK NHẬN TIN NHẮN HỘP THƯ TƯ VẤN */}
      <div className="bg-white rounded-xl shadow-2xs border border-slate-200/85 overflow-hidden">
        <div className="px-4 py-3 bg-slate-50/70 border-b border-slate-200/80 flex flex-wrap items-center justify-between gap-2">
          <span className="text-sm font-semibold text-slate-900">
            Webhook Nhận tin nhắn Hộp thư Tư vấn
          </span>
          <span className="text-xs font-medium text-slate-500">
            Sự kiện khuyên bật: user_send_text, user_send_image, oa_send_text, follow
          </span>
        </div>
        <div className="p-4 flex flex-wrap items-center gap-2">
          <input
            readOnly
            value="https://www.quantridaiphat.com.vn/api/zalo/webhook"
            className="flex-1 min-w-[240px] h-9 px-3 border border-slate-200 rounded-lg bg-slate-50 font-mono text-xs sm:text-sm text-slate-800"
          />
          <button
            type="button"
            onClick={() => {
              navigator.clipboard?.writeText(
                "https://www.quantridaiphat.com.vn/api/zalo/webhook"
              );
              setCopiedWebhook(true);
              setTimeout(() => setCopiedWebhook(false), 2000);
            }}
            className="h-9 px-3.5 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 shadow-2xs cursor-pointer whitespace-nowrap shrink-0"
          >
            {copiedWebhook ? (
              <>
                <Check className="w-3.5 h-3.5 shrink-0" /> Đã sao chép
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5 shrink-0" /> Sao chép Webhook URL
              </>
            )}
          </button>
        </div>
      </div>

      {/* KHỐI 3: OAUTH V4 PKCE (THU GỌN MẶC ĐỊNH) */}
      <details className="group bg-white rounded-xl shadow-2xs border border-slate-200/85 overflow-hidden">
        <summary className="px-4 py-3 cursor-pointer list-none flex items-center justify-between gap-3 hover:bg-slate-50/70 transition-colors">
          <span className="text-sm font-semibold text-slate-800">
            Cấp quyền OAuth v4 (Callback URL)
          </span>
          <ChevronDown className="w-4 h-4 text-slate-400 transition-transform group-open:rotate-180 shrink-0" />
        </summary>

        <div className="p-4 border-t border-slate-100 space-y-3">
          <div className="space-y-1 min-w-0">
            <label className="text-xs font-medium text-slate-600 block">
              Callback URL
            </label>
            <input
              name="OAuthRedirectUri"
              value={config.OAuthRedirectUri}
              onChange={handleChange}
              className="w-full h-9 px-3 border border-slate-200 rounded-lg bg-white font-mono text-xs sm:text-sm"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleOpenOAuthPermission}
              disabled={generatingUrl}
              className="h-9 px-3.5 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 shadow-2xs shrink-0 cursor-pointer whitespace-nowrap"
            >
              <ExternalLink className="w-3.5 h-3.5 shrink-0" />
              {generatingUrl ? "Đang tạo..." : "Mở trang cấp quyền"}
            </button>

            <input
              type="text"
              value={pastedCodeOrUrl}
              onChange={(e) => setPastedCodeOrUrl(e.target.value)}
              placeholder="Dán URL ?code=... hoặc mã code..."
              className="flex-1 min-w-[200px] h-9 px-3 border border-slate-200 rounded-lg bg-white text-xs sm:text-sm"
            />

            <button
              type="button"
              onClick={handleExchangeCode}
              disabled={exchangingCode}
              className="h-9 px-3.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 shadow-2xs shrink-0 cursor-pointer whitespace-nowrap"
            >
              <Key className="w-3.5 h-3.5 shrink-0" />
              {exchangingCode ? "Đang đổi..." : "Đổi Token"}
            </button>
          </div>
        </div>
      </details>
    </div>
  );
}
