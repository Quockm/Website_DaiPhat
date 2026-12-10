"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  getZaloAiDashboardData,
  saveZaloAiConfig,
  upsertZaloKnowledgeItem,
  deleteZaloKnowledgeItem,
  testZaloAiPlayground,
  sendTestAdminZaloAlert,
  updateZaloTechTicketStatus,
  deleteZaloTechTicket,
} from "@/actions/zalo-ai";
import { syncRecentZaloFollowers } from "@/actions/zalo-chat";
import type { ReasoningLevel } from "@/lib/zalo-ai-engine";
import {
  Bot,
  Save,
  BookOpen,
  Sparkles,
  Settings2,
  Plus,
  Pencil,
  Trash2,
  Eye,
  EyeOff,
  Send,
  RotateCcw,
  Search,
  Wrench,
  X,
  CheckCircle2,
  AlertCircle,
  ExternalLink,
  BrainCircuit,
  Headset,
  ChevronDown,
  ChevronUp,
} from "lucide-react";

type TabKey = "CONFIG" | "KB" | "TECH" | "PLAYGROUND";

const MODE_OPTIONS: Array<{
  value: "OFF" | "SUGGEST_ONLY" | "AFTER_HOURS" | "AUTO";
  label: string;
  tag: string;
}> = [
  { value: "OFF", label: "Tắt AI", tag: "Thủ công" },
  { value: "SUGGEST_ONLY", label: "Chỉ gợi ý trả lời", tag: "Copilot" },
  { value: "AFTER_HOURS", label: "Tự động ngoài giờ", tag: "Ngoài giờ HC" },
  { value: "AUTO", label: "Tự động 24/7", tag: "Toàn thời gian" },
];

const REASONING_OPTIONS: Array<{
  value: ReasoningLevel;
  label: string;
  desc: string;
}> = [
  { value: "FAST", label: "Nhanh", desc: "Phản hồi tức thì" },
  { value: "BALANCED", label: "Cân bằng", desc: "Suy luận chuẩn (Khuyên dùng)" },
  { value: "DEEP", label: "Suy luận sâu", desc: "Phân tích kỹ câu hỏi phức tạp" },
];

const TOOL_LABELS: Record<string, string> = {
  search_knowledge_base: "📚 Tra cứu Cẩm nang & Học Online",
  get_training_fees_and_info: "📚 Tra cứu Quy định & FAQ",
  report_online_learning_tech_issue: "🛠️ Báo Hỗ trợ Kỹ thuật Học Online",
  notify_admin_money_issue: "💰 Báo Quản trị viên (Tiền bạc)",
  get_upcoming_courses_and_exams: "📅 Tra cứu Khóa mở & Lịch thi",
  lookup_student_progress_by_phone: "🎓 Tra cứu Hồ sơ Học viên 360°",
  save_admission_lead: "📝 Lưu Lead Tuyển sinh",
  update_customer_memory: "🧠 Ghi nhớ Ngữ cảnh Khách hàng",
  request_human_support: "🙋 Báo Quản trị viên (Cần người hỗ trợ)",
};

const SAMPLE_PROMPTS = [
  "Hướng dẫn giúp em cách đăng nhập học lý thuyết online trên điện thoại?",
  "Em bấm link học trên Zalo báo trình duyệt không được hỗ trợ thì làm sao?",
  "Em mở Safari nhập CCCD 079099001234 khóa B01_K23 với mật khẩu 123456 mà vẫn báo lỗi không vào được",
  "Sao em học xong bài 1 rồi mà chưa bấm được Bài kế tiếp và Bài kiểm tra cuối môn?",
  "Học phí bằng B số tự động bao nhiêu và cho xin số tài khoản chuyển khoản?",
];

const CATEGORY_PRESETS = [
  "Học Lý thuyết Online",
  "Hồ sơ & Thủ tục",
  "Lịch học & Địa điểm",
  "Học phí & Ưu đãi",
  "Thi & Cấp bằng",
  "Chung",
];

export default function AiBotClient({ initialData }: { initialData: any }) {
  const searchParams = useSearchParams();
  const initialTabParam = searchParams?.get("tab");

  const [activeTab, setActiveTab] = useState<TabKey>(
    initialTabParam === "tech"
      ? "TECH"
      : initialTabParam === "kb"
        ? "KB"
        : initialTabParam === "playground"
          ? "PLAYGROUND"
          : "CONFIG"
  );
  const [stats, setStats] = useState(
    initialData?.stats || {
      TotalAiReplies: 0,
      PendingHandoffs: 0,
      MoneyAlerts: 0,
      CapturedLeads: 0,
      PendingTechTickets: 0,
    }
  );
  const [followers, setFollowers] = useState<any[]>(
    initialData?.followers || []
  );
  const [techTickets, setTechTickets] = useState<any[]>(
    initialData?.techTickets || []
  );
  const [techFilter, setTechFilter] = useState<"ALL" | "PENDING" | "RESOLVED">(
    "ALL"
  );
  const [syncingFollowers, setSyncingFollowers] = useState(false);

  useEffect(() => {
    if (initialTabParam === "tech") setActiveTab("TECH");
  }, [initialTabParam]);

  // State Cấu hình AI
  const initCfg = initialData?.config || {};
  const [form, setForm] = useState({
    OperatingMode: (initCfg.OperatingMode || "OFF") as
      | "OFF"
      | "SUGGEST_ONLY"
      | "AFTER_HOURS"
      | "AUTO",
    Provider: (initCfg.Provider || "gemini") as "gemini" | "openai",
    ModelName: initCfg.ModelName || "gemini-3.8-flash",
    ReasoningLevel: (initCfg.ReasoningLevel || "BALANCED") as ReasoningLevel,
    ApiKey: initCfg.ApiKey || "",
    ApiBaseUrl: initCfg.ApiBaseUrl || "",
    AdminZaloUserId: initCfg.AdminZaloUserId || "",
    WorkStartHour: initCfg.WorkStartHour || "07:30",
    WorkEndHour: initCfg.WorkEndHour || "17:30",
    WorkSunday: Boolean(initCfg.WorkSunday),
    HumanTakeoverMinutes: Number(initCfg.HumanTakeoverMinutes ?? 60),
    DebounceSeconds: Number(initCfg.DebounceSeconds ?? 4),
    ShareStudentFee: false,
    SystemPrompt: initCfg.SystemPrompt || "",
  });

  const [testingAdminAlert, setTestingAdminAlert] = useState(false);
  const [showApiKey, setShowApiKey] = useState(false);
  const [savingConfig, setSavingConfig] = useState(false);
  const [saveNotice, setSaveNotice] = useState<{
    ok: boolean;
    text: string;
  } | null>(null);

  // State Kho kiến thức (FAQ)
  const [kbItems, setKbItems] = useState<any[]>(
    initialData?.knowledgeBase || []
  );
  const [kbSearch, setKbSearch] = useState("");
  const [kbCategory, setKbCategory] = useState("ALL");
  const [kbModalOpen, setKbModalOpen] = useState(false);
  const [savingKb, setSavingKb] = useState(false);
  const [kbDraft, setKbDraft] = useState<{
    id?: number;
    category: string;
    question: string;
    answer: string;
    isActive: boolean;
  }>({
    category: "Học Lý thuyết Online",
    question: "",
    answer: "",
    isActive: true,
  });

  // State Phòng thử nghiệm Chat AI
  const [playMessages, setPlayMessages] = useState<
    Array<{
      role: "user" | "assistant";
      content: string;
      toolsUsed?: string[];
      thoughtSummary?: string;
      error?: boolean;
    }>
  >([]);
  const [expandedThoughts, setExpandedThoughts] = useState<Record<number, boolean>>({});
  const [playInput, setPlayInput] = useState("");
  const [playLoading, setPlayLoading] = useState(false);
  const playEndRef = useRef<HTMLDivElement>(null);

  // Popup xử lý & phản hồi tự động Zalo OA cho Phiếu Hỗ trợ Kỹ thuật Học Online
  const [resolvingTicket, setResolvingTicket] = useState<any | null>(null);
  const [resolveNoteInput, setResolveNoteInput] = useState("");
  const [resolveSendZalo, setResolveSendZalo] = useState(true);
  const [resolvingBusy, setResolvingBusy] = useState(false);

  const reloadDashboard = async () => {
    const fresh = await getZaloAiDashboardData();
    setKbItems(fresh.knowledgeBase || []);
    setFollowers(fresh.followers || []);
    setTechTickets(fresh.techTickets || []);
    setStats(
      fresh.stats || {
        TotalAiReplies: 0,
        PendingHandoffs: 0,
        MoneyAlerts: 0,
        CapturedLeads: 0,
        PendingTechTickets: 0,
      }
    );
  };

  const handleSyncFollowersForAdmin = async () => {
    setSyncingFollowers(true);
    await syncRecentZaloFollowers();
    await reloadDashboard();
    setSyncingFollowers(false);
  };

  useEffect(() => {
    if (followers.length === 0) {
      handleSyncFollowersForAdmin();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSaveConfig = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setSavingConfig(true);
    setSaveNotice(null);
    const res = await saveZaloAiConfig(form);
    setSavingConfig(false);
    if (res.success) {
      setSaveNotice({ ok: true, text: "Đã lưu cấu hình Trợ lý AI" });
      setTimeout(() => setSaveNotice(null), 3000);
    } else {
      setSaveNotice({
        ok: false,
        text: res.error || "Không thể lưu cấu hình",
      });
    }
  };

  const categories = useMemo(() => {
    const set = new Set<string>(CATEGORY_PRESETS);
    kbItems.forEach((it) => {
      if (it.Category) set.add(it.Category);
    });
    return Array.from(set);
  }, [kbItems]);

  const filteredKb = useMemo(() => {
    const q = kbSearch.trim().toLowerCase();
    return kbItems.filter((it) => {
      if (kbCategory !== "ALL" && it.Category !== kbCategory) return false;
      if (q) {
        return (
          (it.Question || "").toLowerCase().includes(q) ||
          (it.Answer || "").toLowerCase().includes(q) ||
          (it.Category || "").toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [kbItems, kbCategory, kbSearch]);

  const filteredTechTickets = useMemo(() => {
    return techTickets.filter((t) => {
      if (techFilter === "PENDING") return t.Status === "PENDING";
      if (techFilter === "RESOLVED") return t.Status === "RESOLVED";
      return true;
    });
  }, [techTickets, techFilter]);

  const openAddKb = () => {
    setKbDraft({
      category: "Học Lý thuyết Online",
      question: "",
      answer: "",
      isActive: true,
    });
    setKbModalOpen(true);
  };

  const openEditKb = (row: any) => {
    setKbDraft({
      id: row.ID,
      category: row.Category || "Chung",
      question: row.Question || "",
      answer: row.Answer || "",
      isActive: row.IsActive !== false && row.IsActive !== 0,
    });
    setKbModalOpen(true);
  };

  const handleSaveKb = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!kbDraft.question.trim() || !kbDraft.answer.trim()) return;
    setSavingKb(true);
    const res = await upsertZaloKnowledgeItem(kbDraft);
    setSavingKb(false);
    if (res.success) {
      setKbModalOpen(false);
      await reloadDashboard();
    } else {
      alert("Lỗi lưu câu hỏi: " + res.error);
    }
  };

  const handleToggleKbActive = async (row: any) => {
    const current = row.IsActive !== false && row.IsActive !== 0;
    await upsertZaloKnowledgeItem({
      id: row.ID,
      category: row.Category,
      question: row.Question,
      answer: row.Answer,
      isActive: !current,
    });
    await reloadDashboard();
  };

  const handleDeleteKb = async (row: any) => {
    if (!confirm(`Xóa mục kiến thức: "${row.Question}"?`)) return;
    await deleteZaloKnowledgeItem(row.ID);
    await reloadDashboard();
  };

  const handleToggleTechTicket = async (row: any) => {
    if (row.Status === "PENDING") {
      setResolvingTicket(row);
      setResolveNoteInput(
        row.ResolvedNote ||
          "Đã kiểm tra & kích hoạt/đặt lại mật khẩu mặc định 123456"
      );
      setResolveSendZalo(Boolean(row.ZaloUserId));
      return;
    }
    const res = await updateZaloTechTicketStatus({
      id: row.ID,
      status: "PENDING",
    });
    if (res.success) {
      await reloadDashboard();
    } else {
      alert("Lỗi mở lại phiếu: " + res.error);
    }
  };

  const handleConfirmResolveTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resolvingTicket) return;
    setResolvingBusy(true);
    const res = await updateZaloTechTicketStatus({
      id: resolvingTicket.ID,
      status: "RESOLVED",
      resolvedNote: resolveNoteInput,
      sendZaloReply: resolveSendZalo && Boolean(resolvingTicket.ZaloUserId),
    });
    setResolvingBusy(false);
    if (res.success) {
      setResolvingTicket(null);
      await reloadDashboard();
    } else {
      alert("Lỗi cập nhật phiếu: " + res.error);
    }
  };

  const handleDeleteTicket = async (row: any) => {
    if (!confirm(`Xóa phiếu hỗ trợ kỹ thuật #${row.ID} (CCCD: ${row.CCCD})?`))
      return;
    await deleteZaloTechTicket(row.ID);
    await reloadDashboard();
  };

  const sendPlaygroundPrompt = async (customPrompt?: string) => {
    const text = (customPrompt ?? playInput).trim();
    if (!text || playLoading) return;

    const cleanHistory: Array<{ role: "user" | "assistant"; content: string }> =
      [];
    for (let i = 0; i < playMessages.length; i++) {
      const cur = playMessages[i];
      if (cur.error) {
        if (
          cleanHistory.length > 0 &&
          cleanHistory[cleanHistory.length - 1].role === "user"
        ) {
          cleanHistory.pop();
        }
        continue;
      }
      cleanHistory.push({ role: cur.role, content: cur.content });
    }
    const nextHistory = [
      ...cleanHistory,
      { role: "user" as const, content: text },
    ];

    setPlayMessages((prev) => [...prev, { role: "user", content: text }]);
    if (!customPrompt) setPlayInput("");
    setPlayLoading(true);

    const res = await testZaloAiPlayground(nextHistory);
    setPlayLoading(false);

    if (res.success && res.reply) {
      setPlayMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          content: res.reply!,
          toolsUsed: res.toolsUsed || [],
          thoughtSummary: res.thoughtSummary,
        },
      ]);
    } else {
      setPlayMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          content: res.error || "Không nhận được phản hồi từ AI.",
          error: true,
        },
      ]);
    }
    setTimeout(
      () => playEndRef.current?.scrollIntoView({ behavior: "smooth" }),
      50
    );
  };

  const modelPresets =
    form.Provider === "gemini"
      ? ["gemini-3.8-flash", "gemini-3.5-flash-lite", "gemini-3.1-pro-preview"]
      : ["gpt-4o-mini", "gpt-4o", "gpt-4.1-mini"];

  const pendingTechCount = Number(stats.PendingTechTickets) || 0;

  return (
    <div className="space-y-4 w-full min-w-0">
      {/* THANH ĐIỀU KHIỂN & THỐNG KÊ NHANH */}
      <div className="bg-white rounded-xl border border-slate-200/85 shadow-2xs p-3 sm:px-4 flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex flex-wrap items-center gap-1 bg-slate-100 p-1 rounded-lg">
          <button
            type="button"
            onClick={() => setActiveTab("CONFIG")}
            className={`h-8 px-3 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 transition-all cursor-pointer whitespace-nowrap shrink-0 ${
              activeTab === "CONFIG"
                ? "bg-white text-slate-900 shadow-2xs"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <Settings2 className="w-3.5 h-3.5 shrink-0" />
            Cấu hình & Tư duy
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("KB")}
            className={`h-8 px-3 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 transition-all cursor-pointer whitespace-nowrap shrink-0 ${
              activeTab === "KB"
                ? "bg-white text-slate-900 shadow-2xs"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <BookOpen className="w-3.5 h-3.5 shrink-0" />
            Kho Kiến thức ({kbItems.length})
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("TECH")}
            className={`h-8 px-3 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 transition-all cursor-pointer whitespace-nowrap shrink-0 ${
              activeTab === "TECH"
                ? "bg-white text-slate-900 shadow-2xs"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <Headset className="w-3.5 h-3.5 shrink-0 text-sky-600" />
            Hỗ trợ Kỹ thuật Online
            {pendingTechCount > 0 && (
              <span className="px-1.5 py-0.5 rounded-full bg-rose-600 text-white text-[10px] font-bold tabular-nums leading-none">
                {pendingTechCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("PLAYGROUND")}
            className={`h-8 px-3 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 transition-all cursor-pointer whitespace-nowrap shrink-0 ${
              activeTab === "PLAYGROUND"
                ? "bg-white text-slate-900 shadow-2xs"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <Sparkles className="w-3.5 h-3.5 shrink-0" />
            Thử nghiệm Chat AI
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2 tabular-nums">
          <span className="h-7 px-2.5 rounded-lg bg-slate-50 text-slate-700 border border-slate-200/90 text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0">
            <Bot className="w-3.5 h-3.5 text-slate-500 shrink-0" />
            AI phản hồi:{" "}
            <b className="text-slate-900">{stats.TotalAiReplies || 0}</b>
          </span>

          <button
            type="button"
            onClick={() => setActiveTab("TECH")}
            className={`h-7 px-2.5 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
              pendingTechCount > 0
                ? "bg-sky-50 text-sky-800 border-sky-200 hover:bg-sky-100"
                : "bg-slate-50 text-slate-700 border-slate-200/90 hover:bg-slate-100"
            }`}
          >
            <Headset className="w-3.5 h-3.5 shrink-0" />
            Lỗi Online: <b>{pendingTechCount}</b>
          </button>

          <span className="h-7 px-2.5 rounded-lg bg-slate-50 text-slate-700 border border-slate-200/90 text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0">
            Lead mới:{" "}
            <b className="text-slate-900">{stats.CapturedLeads || 0}</b>
          </span>

          <Link
            href="/zalo-oa/inbox"
            className={`h-7 px-2.5 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
              Number(stats.PendingHandoffs) > 0
                ? "bg-slate-900 text-white border-slate-900"
                : "bg-slate-50 text-slate-700 border-slate-200/90 hover:bg-slate-100"
            }`}
          >
            Cần hỗ trợ: <b>{stats.PendingHandoffs || 0}</b>
            <ExternalLink className="w-3 h-3 shrink-0" />
          </Link>
        </div>
      </div>

      {/* TAB 1: CẤU HÌNH & QUY TẮC VẬN HÀNH */}
      {activeTab === "CONFIG" && (
        <form onSubmit={handleSaveConfig} className="space-y-4">
          <div className="bg-white rounded-xl border border-slate-200/85 shadow-2xs p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-slate-900">
                Chế độ vận hành Trợ lý AI
              </h3>

              <div className="flex flex-wrap items-center gap-2">
                {saveNotice && (
                  <span
                    className={`inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-1 rounded-lg ${
                      saveNotice.ok
                        ? "bg-emerald-50 text-emerald-700"
                        : "bg-rose-50 text-rose-700"
                    }`}
                  >
                    {saveNotice.ok ? (
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                    ) : (
                      <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                    )}
                    {saveNotice.text}
                  </span>
                )}

                <button
                  type="submit"
                  disabled={savingConfig}
                  className="h-9 px-4 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-300 text-white text-xs font-semibold inline-flex items-center gap-1.5 shadow-2xs cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Save className="w-3.5 h-3.5 shrink-0" />
                  {savingConfig ? "Đang lưu..." : "Lưu cấu hình"}
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-2.5">
              {MODE_OPTIONS.map((m) => {
                const active = form.OperatingMode === m.value;
                return (
                  <button
                    key={m.value}
                    type="button"
                    onClick={() =>
                      setForm((prev) => ({ ...prev, OperatingMode: m.value }))
                    }
                    className={`p-3 rounded-xl border text-left transition-all cursor-pointer flex items-center justify-between gap-2 ${
                      active
                        ? "border-indigo-600 bg-indigo-50/70 ring-2 ring-indigo-500/15"
                        : "border-slate-200 bg-white hover:bg-slate-50"
                    }`}
                  >
                    <span
                      className={`text-xs sm:text-sm font-bold ${
                        active ? "text-indigo-950" : "text-slate-800"
                      }`}
                    >
                      {m.label}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-md text-[10px] font-semibold whitespace-nowrap shrink-0 ${
                        active
                          ? "bg-indigo-600 text-white"
                          : "bg-slate-100 text-slate-600"
                      }`}
                    >
                      {m.tag}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Kết nối Mô hình AI & Mức độ Tư duy */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="bg-white rounded-xl border border-slate-200/85 shadow-2xs p-4 space-y-3">
              <h3 className="text-sm font-bold text-slate-900">
                Mô hình AI, Độ sâu Tư duy & Khóa kết nối
              </h3>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-slate-700 block">
                    Nhà cung cấp AI
                  </label>
                  <select
                    value={form.Provider}
                    onChange={(e) => {
                      const nextProv = e.target.value as "gemini" | "openai";
                      setForm((prev) => ({
                        ...prev,
                        Provider: nextProv,
                        ModelName:
                          nextProv === "gemini"
                            ? "gemini-3.8-flash"
                            : "gpt-4o-mini",
                      }));
                    }}
                    className="w-full h-9 px-3 border border-slate-200 rounded-lg text-xs font-semibold bg-white"
                  >
                    <option value="gemini">Google Gemini API</option>
                    <option value="openai">OpenAI / Tương thích OpenAI</option>
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-semibold text-slate-700 block">
                    Tên Model
                  </label>
                  <input
                    type="text"
                    value={form.ModelName}
                    onChange={(e) =>
                      setForm((prev) => ({
                        ...prev,
                        ModelName: e.target.value,
                      }))
                    }
                    className="w-full h-9 px-3 border border-slate-200 rounded-lg text-xs font-mono"
                    placeholder="gemini-3.8-flash"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {modelPresets.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() =>
                      setForm((prev) => ({ ...prev, ModelName: preset }))
                    }
                    className={`h-6 px-2 rounded-md text-[11px] font-mono border cursor-pointer whitespace-nowrap shrink-0 ${
                      form.ModelName === preset
                        ? "bg-indigo-50 border-indigo-300 text-indigo-700 font-semibold"
                        : "bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100"
                    }`}
                  >
                    {preset}
                  </button>
                ))}
              </div>

              {form.Provider === "gemini" && (
                <div className="space-y-1.5 pt-1">
                  <label className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
                    <BrainCircuit className="w-3.5 h-3.5 text-indigo-600" />
                    Mức độ suy luận của AI (Thinking Budget)
                  </label>
                  <div className="grid grid-cols-3 gap-2">
                    {REASONING_OPTIONS.map((opt) => {
                      const active = form.ReasoningLevel === opt.value;
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() =>
                            setForm((prev) => ({
                              ...prev,
                              ReasoningLevel: opt.value,
                            }))
                          }
                          className={`p-2 rounded-lg border text-left transition-all cursor-pointer ${
                            active
                              ? "border-indigo-600 bg-indigo-50/70 text-indigo-950"
                              : "border-slate-200 bg-slate-50/50 hover:bg-slate-100 text-slate-700"
                          }`}
                        >
                          <div className="text-xs font-bold">{opt.label}</div>
                          <div className="text-[10px] text-slate-500 leading-tight mt-0.5">
                            {opt.desc}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-700 block">
                  API Key
                </label>
                <div className="relative">
                  <input
                    type={showApiKey ? "text" : "password"}
                    value={form.ApiKey}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, ApiKey: e.target.value }))
                    }
                    placeholder="Nhập API Key (hoặc để trống nếu đã khai báo trong .env)..."
                    className="w-full h-9 pl-3 pr-9 border border-slate-200 rounded-lg text-xs font-mono"
                  />
                  <button
                    type="button"
                    onClick={() => setShowApiKey((s) => !s)}
                    className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                  >
                    {showApiKey ? (
                      <EyeOff className="w-3.5 h-3.5" />
                    ) : (
                      <Eye className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>
              </div>

              {form.Provider === "openai" && (
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-slate-700 block">
                    Base URL (Tùy chọn)
                  </label>
                  <input
                    type="text"
                    value={form.ApiBaseUrl}
                    onChange={(e) =>
                      setForm((prev) => ({
                        ...prev,
                        ApiBaseUrl: e.target.value,
                      }))
                    }
                    placeholder="https://api.openai.com/v1"
                    className="w-full h-9 px-3 border border-slate-200 rounded-lg text-xs font-mono"
                  />
                </div>
              )}
            </div>

            <div className="bg-white rounded-xl border border-slate-200/85 shadow-2xs p-4 space-y-3">
              <h3 className="text-sm font-bold text-slate-900">
                Khung giờ làm việc & Nhận thông báo Quản trị / Kỹ thuật
              </h3>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-slate-700 block">
                    Giờ bắt đầu HC
                  </label>
                  <input
                    type="time"
                    value={form.WorkStartHour}
                    onChange={(e) =>
                      setForm((prev) => ({
                        ...prev,
                        WorkStartHour: e.target.value,
                      }))
                    }
                    className="w-full h-9 px-2.5 border border-slate-200 rounded-lg text-xs font-mono"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-semibold text-slate-700 block">
                    Giờ kết thúc HC
                  </label>
                  <input
                    type="time"
                    value={form.WorkEndHour}
                    onChange={(e) =>
                      setForm((prev) => ({
                        ...prev,
                        WorkEndHour: e.target.value,
                      }))
                    }
                    className="w-full h-9 px-2.5 border border-slate-200 rounded-lg text-xs font-mono"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-semibold text-slate-700 block">
                    Tạm dừng khi NV nhắn
                  </label>
                  <div className="relative">
                    <input
                      type="number"
                      min={0}
                      max={1440}
                      value={form.HumanTakeoverMinutes}
                      onChange={(e) =>
                        setForm((prev) => ({
                          ...prev,
                          HumanTakeoverMinutes: Number(e.target.value),
                        }))
                      }
                      className="w-full h-9 pl-2.5 pr-10 border border-slate-200 rounded-lg text-xs font-mono"
                    />
                    <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[11px] text-slate-400">
                      phút
                    </span>
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-semibold text-slate-700 block">
                    Chờ gom tin (1-15s)
                  </label>
                  <div className="relative">
                    <input
                      type="number"
                      min={1}
                      max={15}
                      value={form.DebounceSeconds}
                      onChange={(e) =>
                        setForm((prev) => ({
                          ...prev,
                          DebounceSeconds: Number(e.target.value),
                        }))
                      }
                      className="w-full h-9 pl-2.5 pr-9 border border-slate-200 rounded-lg text-xs font-mono"
                    />
                    <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[11px] text-slate-400">
                      giây
                    </span>
                  </div>
                </div>
              </div>

              <div className="pt-1 space-y-2.5 border-t border-slate-100">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-700 block">
                    Zalo nhận cảnh báo (Tiền bạc, Lỗi Học Online & Cần người hỗ trợ)
                  </label>
                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      value=""
                      onChange={(e) => {
                        const picked = e.target.value;
                        if (!picked) return;
                        setForm((prev) => ({
                          ...prev,
                          AdminZaloUserId: prev.AdminZaloUserId
                            ? `${prev.AdminZaloUserId}, ${picked}`
                            : picked,
                        }));
                      }}
                      className="h-9 px-2.5 border border-slate-200 rounded-lg text-xs bg-slate-50 text-slate-700 max-w-[220px]"
                    >
                      <option value="">
                        {syncingFollowers
                          ? "Đang tải từ Zalo OA..."
                          : `+ Chọn tài khoản đã nhắn OA (${followers.length})`}
                      </option>
                      {followers.map((f) => (
                        <option key={f.ZaloUserId} value={f.ZaloUserId}>
                          {f.DisplayName} ({f.ZaloUserId.slice(-6)})
                        </option>
                      ))}
                    </select>

                    <button
                      type="button"
                      onClick={handleSyncFollowersForAdmin}
                      disabled={syncingFollowers}
                      className="h-9 w-9 inline-flex items-center justify-center rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 cursor-pointer shrink-0"
                      title="Tải danh sách người vừa nhắn tin vào Zalo OA"
                    >
                      <RotateCcw
                        className={`w-3.5 h-3.5 ${syncingFollowers ? "animate-spin" : ""}`}
                      />
                    </button>

                    <input
                      type="text"
                      value={form.AdminZaloUserId}
                      onChange={(e) =>
                        setForm((prev) => ({
                          ...prev,
                          AdminZaloUserId: e.target.value,
                        }))
                      }
                      placeholder="Nhập Zalo User ID của Admin / Kỹ thuật..."
                      className="flex-1 min-w-[160px] h-9 px-3 border border-slate-200 rounded-lg text-xs font-mono"
                    />

                    <button
                      type="button"
                      disabled={
                        testingAdminAlert || !form.AdminZaloUserId.trim()
                      }
                      onClick={async () => {
                        setTestingAdminAlert(true);
                        const r = await sendTestAdminZaloAlert(
                          form.AdminZaloUserId
                        );
                        setTestingAdminAlert(false);
                        if (r.success) {
                          alert(
                            "Đã gửi tin cảnh báo thử nghiệm tới Zalo của Admin thành công!"
                          );
                        } else {
                          alert("Không gửi được: " + r.error);
                        }
                      }}
                      className="h-9 px-3 rounded-lg border border-amber-200 bg-amber-50 hover:bg-amber-100 disabled:opacity-50 text-amber-800 text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0"
                    >
                      {testingAdminAlert ? "Đang gửi..." : "Gửi thử cho Admin"}
                    </button>
                  </div>
                </div>

                <label className="flex items-center gap-2.5 text-xs font-medium text-slate-700 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={form.WorkSunday}
                    onChange={(e) =>
                      setForm((prev) => ({
                        ...prev,
                        WorkSunday: e.target.checked,
                      }))
                    }
                    className="w-4 h-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                  />
                  Tính Chủ nhật là ngày làm việc hành chính
                </label>
              </div>
            </div>
          </div>

          {/* Chỉ dẫn hệ thống (System Prompt) */}
          <div className="bg-white rounded-xl border border-slate-200/85 shadow-2xs p-4 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-slate-900">
                Kịch bản Tư duy, Hướng dẫn Học Online & Quy tắc Xưng hô (System Prompt)
              </h3>
              <span className="text-[11px] font-medium text-slate-400">
                Tự động gắn kèm 8 công cụ nghiệp vụ & đọc hiểu ảnh chụp màn hình
              </span>
            </div>

            <textarea
              rows={9}
              value={form.SystemPrompt}
              onChange={(e) =>
                setForm((prev) => ({ ...prev, SystemPrompt: e.target.value }))
              }
              className="w-full p-3 border border-slate-200 rounded-xl text-xs sm:text-sm leading-relaxed focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
            />
          </div>
        </form>
      )}

      {/* TAB 2: KHO KIẾN THỨC TƯ VẤN (FAQ & CẨM NANG HỌC ONLINE) */}
      {activeTab === "KB" && (
        <div className="bg-white rounded-xl border border-slate-200/85 shadow-2xs overflow-hidden">
          <div className="p-3 sm:px-4 border-b border-slate-200/80 flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[220px]">
              <div className="relative flex-1 min-w-[180px] max-w-sm">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={kbSearch}
                  onChange={(e) => setKbSearch(e.target.value)}
                  placeholder="Tìm câu hỏi, từ khóa..."
                  className="w-full h-8 pl-8 pr-3 border border-slate-200 rounded-lg text-xs"
                />
              </div>

              <select
                value={kbCategory}
                onChange={(e) => setKbCategory(e.target.value)}
                className="h-8 px-2.5 border border-slate-200 rounded-lg text-xs font-semibold bg-white text-slate-700"
              >
                <option value="ALL">Tất cả chủ đề</option>
                {categories.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              onClick={openAddKb}
              className="h-8 px-3 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5 shrink-0" />
              Thêm câu hỏi
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50/80 border-b border-slate-200/80 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  <th className="py-2.5 px-4 w-44">Chủ đề</th>
                  <th className="py-2.5 px-4 w-72">Câu hỏi thường gặp</th>
                  <th className="py-2.5 px-4">Nội dung trả lời chuẩn</th>
                  <th className="py-2.5 px-4 w-28 text-center">Trạng thái</th>
                  <th className="py-2.5 px-4 w-28 text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {filteredKb.length === 0 ? (
                  <tr>
                    <td
                      colSpan={5}
                      className="py-10 text-center text-slate-400"
                    >
                      Chưa có dữ liệu kiến thức phù hợp.
                    </td>
                  </tr>
                ) : (
                  filteredKb.map((row) => {
                    const active = row.IsActive !== false && row.IsActive !== 0;
                    const isOnlineTopic =
                      row.Category === "Học Lý thuyết Online";
                    return (
                      <tr
                        key={row.ID}
                        className="hover:bg-slate-50/70 transition-colors align-top"
                      >
                        <td className="py-3 px-4">
                          <span
                            className={`inline-flex px-2 py-0.5 rounded-md font-semibold text-[11px] whitespace-nowrap ${
                              isOnlineTopic
                                ? "bg-sky-50 text-sky-800 border border-sky-200"
                                : "bg-slate-100 text-slate-700"
                            }`}
                          >
                            {row.Category}
                          </span>
                        </td>
                        <td className="py-3 px-4 font-semibold text-slate-900">
                          {row.Question}
                        </td>
                        <td className="py-3 px-4 text-slate-600 whitespace-pre-wrap leading-relaxed">
                          {row.Answer}
                        </td>
                        <td className="py-3 px-4 text-center">
                          <button
                            type="button"
                            onClick={() => handleToggleKbActive(row)}
                            className={`h-6 px-2.5 rounded-full text-[11px] font-semibold border cursor-pointer whitespace-nowrap ${
                              active
                                ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                                : "bg-slate-100 text-slate-500 border-slate-200"
                            }`}
                          >
                            {active ? "Đang bật" : "Đã tắt"}
                          </button>
                        </td>
                        <td className="py-3 px-4 text-right">
                          <div className="inline-flex items-center justify-end gap-1">
                            <button
                              type="button"
                              onClick={() => openEditKb(row)}
                              className="h-7 w-7 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 inline-flex items-center justify-center cursor-pointer"
                              title="Chỉnh sửa"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteKb(row)}
                              className="h-7 w-7 rounded-lg border border-slate-200 bg-white hover:bg-rose-50 text-slate-400 hover:text-rose-600 inline-flex items-center justify-center cursor-pointer"
                              title="Xóa"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 3: DANH SÁCH PHIẾU HỖ TRỢ KỸ THUẬT HỌC ONLINE */}
      {activeTab === "TECH" && (
        <div className="bg-white rounded-xl border border-slate-200/85 shadow-2xs overflow-hidden">
          <div className="p-3 sm:px-4 border-b border-slate-200/80 flex flex-wrap items-center justify-between gap-2.5">
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Phiếu Hỗ trợ Kỹ thuật Học Lý thuyết Online (portal.gdnndaiphat.edu.vn)
              </h3>
              <p className="text-xs text-slate-500">
                Tự động ghi nhận khi học viên báo lỗi truy cập / đăng nhập và để lại Số CCCD + Khóa học trên Zalo OA.
              </p>
            </div>

            <div className="inline-flex items-center gap-1 bg-slate-100 p-1 rounded-lg">
              {(
                [
                  { id: "ALL", label: `Tất cả (${techTickets.length})` },
                  { id: "PENDING", label: `Chờ xử lý (${pendingTechCount})` },
                  {
                    id: "RESOLVED",
                    label: `Đã xử lý (${techTickets.length - pendingTechCount})`,
                  },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setTechFilter(tab.id)}
                  className={`h-7 px-2.5 rounded-md text-xs font-semibold cursor-pointer ${
                    techFilter === tab.id
                      ? "bg-white text-slate-900 shadow-2xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50/80 border-b border-slate-200/80 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  <th className="py-2.5 px-4 w-20">Mã</th>
                  <th className="py-2.5 px-4 w-52">Học viên & Liên hệ</th>
                  <th className="py-2.5 px-4 w-36">Số CCCD</th>
                  <th className="py-2.5 px-4 w-44">Khóa học</th>
                  <th className="py-2.5 px-4">Nội dung lỗi gặp phải</th>
                  <th className="py-2.5 px-4 w-36 text-center">Trạng thái</th>
                  <th className="py-2.5 px-4 w-40 text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {filteredTechTickets.length === 0 ? (
                  <tr>
                    <td
                      colSpan={7}
                      className="py-12 text-center text-slate-400"
                    >
                      Hiện chưa có phiếu báo lỗi kỹ thuật Học Online nào.
                    </td>
                  </tr>
                ) : (
                  filteredTechTickets.map((t) => {
                    const isPending = t.Status === "PENDING";
                    return (
                      <tr
                        key={t.ID}
                        className="hover:bg-slate-50/70 transition-colors align-top"
                      >
                        <td className="py-3 px-4 font-mono font-semibold text-slate-500">
                          #{t.ID}
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-semibold text-slate-900">
                            {t.MatchedStudentName || t.CustomerName || "Học viên Zalo"}
                          </div>
                          {t.MatchedStudentName &&
                            t.CustomerName &&
                            t.MatchedStudentName !== t.CustomerName && (
                              <div className="text-[11px] text-slate-400">
                                Zalo: {t.CustomerName}
                              </div>
                            )}
                          {t.MatchedPhone && (
                            <div className="text-[11px] font-mono text-slate-500 mt-0.5">
                              SĐT: {t.MatchedPhone}
                            </div>
                          )}
                          <div className="text-[10px] text-slate-400 mt-0.5 tabular-nums">
                            {t.CreatedAt
                              ? new Date(t.CreatedAt).toLocaleString("vi-VN")
                              : ""}
                          </div>
                        </td>
                        <td className="py-3 px-4 font-mono font-bold text-indigo-700">
                          {t.CCCD}
                        </td>
                        <td className="py-3 px-4">
                          <span className="inline-flex px-2 py-0.5 rounded-md bg-slate-100 text-slate-800 font-semibold text-[11px]">
                            {t.CourseCode || "Chưa rõ khóa"}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-slate-700 leading-relaxed">
                          <div>{t.IssueSummary}</div>
                          {t.RawMessage && t.RawMessage !== t.IssueSummary && (
                            <div className="text-[11px] text-slate-400 italic mt-1">
                              Tin gốc: &ldquo;{t.RawMessage}&rdquo;
                            </div>
                          )}
                          {t.ResolvedNote && (
                            <div className="text-[11px] text-emerald-700 font-medium mt-1">
                              ✓ Xử lý ({t.ResolvedBy || "KT"}): {t.ResolvedNote}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-4 text-center">
                          <button
                            type="button"
                            onClick={() => handleToggleTechTicket(t)}
                            className={`h-6 px-2.5 rounded-full text-[11px] font-semibold border cursor-pointer whitespace-nowrap ${
                              isPending
                                ? "bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100"
                                : "bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100"
                            }`}
                          >
                            {isPending ? "⏳ Chờ xử lý" : "✓ Đã xử lý"}
                          </button>
                        </td>
                        <td className="py-3 px-4 text-right">
                          <div className="inline-flex items-center justify-end gap-1.5">
                            {t.ZaloUserId && (
                              <Link
                                href={`/zalo-oa/inbox?user=${encodeURIComponent(t.ZaloUserId)}`}
                                className="h-7 px-2.5 rounded-lg border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap"
                              >
                                Mở Zalo
                                <ExternalLink className="w-3 h-3" />
                              </Link>
                            )}
                            <button
                              type="button"
                              onClick={() => handleDeleteTicket(t)}
                              className="h-7 w-7 rounded-lg border border-slate-200 bg-white hover:bg-rose-50 text-slate-400 hover:text-rose-600 inline-flex items-center justify-center cursor-pointer"
                              title="Xóa phiếu"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 4: PHÒNG THỬ NGHIỆM CHAT AI (PLAYGROUND) */}
      {activeTab === "PLAYGROUND" && (
        <div className="bg-white rounded-xl border border-slate-200/85 shadow-2xs overflow-hidden flex flex-col h-[calc(100dvh-11rem)] min-h-[480px]">
          <div className="p-3 sm:px-4 border-b border-slate-200/80 flex flex-wrap items-center justify-between gap-2 bg-slate-50/60">
            <div className="flex flex-wrap items-center gap-1.5">
              {SAMPLE_PROMPTS.map((sp, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => sendPlaygroundPrompt(sp)}
                  disabled={playLoading}
                  className="h-7 px-2.5 rounded-lg bg-white hover:bg-indigo-50 hover:text-indigo-700 border border-slate-200 text-xs font-medium text-slate-700 cursor-pointer transition-colors truncate max-w-[270px]"
                  title={sp}
                >
                  {sp}
                </button>
              ))}
            </div>

            {playMessages.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setPlayMessages([]);
                  setExpandedThoughts({});
                }}
                className="h-7 px-2.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-xs font-semibold text-slate-600 inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
              >
                <RotateCcw className="w-3 h-3 shrink-0" />
                Làm mới
              </button>
            )}
          </div>

          <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-slate-50/40">
            {playMessages.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center p-6 gap-2">
                <div className="w-11 h-11 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
                  <Bot className="w-6 h-6" />
                </div>
                <div className="text-sm font-semibold text-slate-700">
                  Bấm vào một câu hỏi mẫu phía trên (bao gồm Học Online & Báo lỗi CCCD) hoặc nhập tin nhắn bên dưới để kiểm tra AI
                </div>
              </div>
            ) : (
              playMessages.map((m, idx) => {
                const isUser = m.role === "user";
                const showThought = Boolean(expandedThoughts[idx]);
                return (
                  <div
                    key={idx}
                    className={`flex flex-col ${
                      isUser ? "items-end" : "items-start"
                    }`}
                  >
                    {!isUser &&
                      ((m.toolsUsed && m.toolsUsed.length > 0) ||
                        m.thoughtSummary) && (
                        <div className="flex flex-wrap items-center gap-1 mb-1">
                          {m.toolsUsed?.map((t, i) => (
                            <span
                              key={i}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-50 text-amber-800 border border-amber-200 text-[10px] font-semibold"
                            >
                              <Wrench className="w-2.5 h-2.5 shrink-0" />
                              {TOOL_LABELS[t] || t}
                            </span>
                          ))}

                          {m.thoughtSummary && (
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedThoughts((p) => ({
                                  ...p,
                                  [idx]: !p[idx],
                                }))
                              }
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 text-[10px] font-semibold cursor-pointer"
                            >
                              <BrainCircuit className="w-2.5 h-2.5 shrink-0" />
                              Luồng suy nghĩ AI
                              {showThought ? (
                                <ChevronUp className="w-2.5 h-2.5" />
                              ) : (
                                <ChevronDown className="w-2.5 h-2.5" />
                              )}
                            </button>
                          )}
                        </div>
                      )}

                    {!isUser && m.thoughtSummary && showThought && (
                      <div className="max-w-[82%] sm:max-w-[70%] mb-1.5 rounded-xl bg-indigo-50/60 border border-indigo-200/80 px-3 py-2 text-[11px] text-slate-600 whitespace-pre-wrap leading-relaxed">
                        {m.thoughtSummary}
                      </div>
                    )}

                    <div
                      className={`max-w-[82%] sm:max-w-[70%] rounded-2xl px-3.5 py-2.5 text-xs sm:text-sm shadow-2xs whitespace-pre-wrap leading-relaxed ${
                        isUser
                          ? "bg-indigo-600 text-white rounded-br-sm"
                          : m.error
                            ? "bg-rose-50 text-rose-800 border border-rose-200 rounded-bl-sm"
                            : "bg-white text-slate-900 border border-slate-200/90 rounded-bl-sm"
                      }`}
                    >
                      {m.content}
                    </div>
                  </div>
                );
              })
            )}

            {playLoading && (
              <div className="flex items-start">
                <div className="px-3.5 py-2 rounded-2xl bg-white border border-slate-200 text-xs text-slate-500 font-medium animate-pulse">
                  🤖 Trợ lý AI đang suy luận & tra cứu dữ liệu...
                </div>
              </div>
            )}
            <div ref={playEndRef} />
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              sendPlaygroundPrompt();
            }}
            className="p-3 bg-white border-t border-slate-200/80 flex items-center gap-2"
          >
            <input
              type="text"
              value={playInput}
              onChange={(e) => setPlayInput(e.target.value)}
              placeholder="Nhập câu hỏi giả lập của học viên..."
              className="flex-1 h-9 px-3 border border-slate-200 rounded-lg text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
            />
            <button
              type="submit"
              disabled={playLoading || !playInput.trim()}
              className="h-9 px-4 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-300 text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
            >
              <Send className="w-3.5 h-3.5 shrink-0" />
              Gửi thử
            </button>
          </form>
        </div>
      )}

      {/* MODAL THÊM / SỬA CÂU HỎI KHO KIẾN THỨC */}
      {kbModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/45 backdrop-blur-[2px]"
          onClick={() => setKbModalOpen(false)}
        >
          <form
            onSubmit={handleSaveKb}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg bg-white rounded-2xl border border-slate-200 shadow-2xl overflow-hidden animate-ui-in"
          >
            <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200/80 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">
                {kbDraft.id
                  ? "Chỉnh sửa mục kiến thức"
                  : "Thêm câu hỏi thường gặp"}
              </h3>
              <button
                type="button"
                onClick={() => setKbModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-700 rounded cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-3">
              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-700 block">
                  Chủ đề
                </label>
                <input
                  type="text"
                  list="kb-category-presets"
                  value={kbDraft.category}
                  onChange={(e) =>
                    setKbDraft((p) => ({ ...p, category: e.target.value }))
                  }
                  className="w-full h-9 px-3 border border-slate-200 rounded-lg text-xs font-semibold"
                  placeholder="VD: Học Lý thuyết Online"
                />
                <datalist id="kb-category-presets">
                  {CATEGORY_PRESETS.map((c) => (
                    <option key={c} value={c} />
                  ))}
                </datalist>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-700 block">
                  Câu hỏi / Tình huống khách hỏi
                </label>
                <input
                  type="text"
                  required
                  value={kbDraft.question}
                  onChange={(e) =>
                    setKbDraft((p) => ({ ...p, question: e.target.value }))
                  }
                  className="w-full h-9 px-3 border border-slate-200 rounded-lg text-xs"
                  placeholder="VD: Cách đăng nhập học Lý thuyết Online như thế nào?"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-700 block">
                  Câu trả lời chuẩn cho AI tham chiếu
                </label>
                <textarea
                  rows={5}
                  required
                  value={kbDraft.answer}
                  onChange={(e) =>
                    setKbDraft((p) => ({ ...p, answer: e.target.value }))
                  }
                  className="w-full p-3 border border-slate-200 rounded-lg text-xs leading-relaxed resize-none"
                  placeholder="Nhập nội dung chính xác để AI trả lời khách hàng..."
                />
              </div>
            </div>

            <div className="px-5 py-3 bg-slate-50 border-t border-slate-200/80 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setKbModalOpen(false)}
                className="h-8 px-3 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-xs font-semibold text-slate-700 cursor-pointer whitespace-nowrap"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={savingKb}
                className="h-8 px-4 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
              >
                {savingKb ? "Đang lưu..." : "Lưu kiến thức"}
              </button>
            </div>
          </form>
        </div>
      )}

      {resolvingTicket && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-4">
          <form
            onSubmit={handleConfirmResolveTicket}
            className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-md overflow-hidden"
          >
            <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200/80 flex items-center justify-between">
              <div>
                <h4 className="text-sm font-extrabold text-slate-900">
                  Hoàn tất xử lý Phiếu Hỗ trợ Học Online #{resolvingTicket.ID}
                </h4>
                <p className="text-xs text-slate-500 mt-0.5">
                  {resolvingTicket.MatchedStudentName ||
                    resolvingTicket.CustomerName ||
                    "Học viên"}{" "}
                  &bull; CCCD: {resolvingTicket.CCCD}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setResolvingTicket(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-3.5 text-xs">
              <div className="space-y-1">
                <label className="font-bold text-slate-700 block">
                  Kết quả xử lý kỹ thuật
                </label>
                <textarea
                  rows={3}
                  value={resolveNoteInput}
                  onChange={(e) => setResolveNoteInput(e.target.value)}
                  placeholder="VD: Đã kích hoạt lại tài khoản & đặt mật khẩu mặc định 123456"
                  className="w-full p-2.5 border border-slate-300 rounded-lg text-xs leading-relaxed"
                />
              </div>

              {resolvingTicket.ZaloUserId && (
                <label className="flex items-start gap-2.5 p-3 rounded-xl bg-indigo-50/70 border border-indigo-200/80 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={resolveSendZalo}
                    onChange={(e) => setResolveSendZalo(e.target.checked)}
                    className="mt-0.5 w-4 h-4 rounded accent-indigo-600"
                  />
                  <span className="text-indigo-950 font-semibold leading-snug">
                    Tự động gửi tin nhắn báo kết quả xử lý qua Zalo OA cho học
                    viên để đăng nhập học lại ngay
                  </span>
                </label>
              )}
            </div>

            <div className="px-5 py-3 bg-slate-50 border-t border-slate-200/80 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setResolvingTicket(null)}
                className="h-8 px-3 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-xs font-semibold text-slate-700 cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={resolvingBusy}
                className="h-8 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer shadow-2xs disabled:opacity-50"
              >
                {resolvingBusy
                  ? "Đang lưu & gửi..."
                  : "Xác nhận Hoàn tất"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
