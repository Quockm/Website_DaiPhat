"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { notifyZaloUnreadChanged } from "@/components/ZaloUnreadNotifier";
import {
  getZaloConversations,
  getZaloConversationThread,
  sendZaloChatReply,
  sendZaloChatImage,
  updateZaloConversationMeta,
  syncRecentZaloFollowers,
  createDemoZaloMessage,
  addZaloQuickReply,
  deleteZaloQuickReply,
  getZaloQuickReplies,
  deleteZaloConversation,
} from "@/actions/zalo-chat";
import {
  toggleConversationAi,
  suggestZaloAiReplyForConversation,
  upsertZaloKnowledgeItem,
} from "@/actions/zalo-ai";
import {
  Search,
  Send,
  Image as ImageIcon,
  RefreshCw,
  UserRound,
  PanelRight,
  Plus,
  Trash2,
  CheckCircle2,
  Clock,
  Sparkles,
  Bot,
  MessageSquarePlus,
  Users,
  Save,
  X,
  ArrowLeft,
  ExternalLink,
} from "lucide-react";

const TAG_OPTIONS = [
  "Chưa phân loại",
  "Hỗ trợ kỹ thuật Online",
  "Liên quan tiền bạc",
  "Cần nhân viên hỗ trợ",
  "Tư vấn khóa mới",
  "Học viên đang học",
  "Hỏi lịch thi",
  "Đã xử lý",
];

const TAG_STYLES: Record<string, string> = {
  "Chưa phân loại": "bg-slate-100 text-slate-600 border-slate-200",
  "Hỗ trợ kỹ thuật Online": "bg-sky-50 text-sky-800 border-sky-200",
  "Liên quan tiền bạc": "bg-amber-100 text-amber-900 border-amber-300",
  "Cần nhân viên hỗ trợ": "bg-rose-50 text-rose-700 border-rose-200",
  "Tư vấn khóa mới": "bg-indigo-50 text-indigo-700 border-indigo-200",
  "Học viên đang học": "bg-emerald-50 text-emerald-700 border-emerald-200",
  "Hỏi lịch thi": "bg-amber-50 text-amber-700 border-amber-200",
  "Đã xử lý": "bg-slate-100 text-slate-500 border-slate-200",
};

function getRemaining48hHours(lastUserMessageAt: string | null): number | null {
  if (!lastUserMessageAt) return null;
  const elapsedMs = Date.now() - new Date(lastUserMessageAt).getTime();
  const remainHours = 48 - elapsedMs / (1000 * 60 * 60);
  return remainHours > 0 ? Math.ceil(remainHours) : 0;
}

function formatShortTime(dateStr: string | null) {
  if (!dateStr) return "";
  const dt = new Date(dateStr);
  if (isNaN(dt.getTime())) return "";
  const now = new Date();
  const sameDay =
    dt.getDate() === now.getDate() &&
    dt.getMonth() === now.getMonth() &&
    dt.getFullYear() === now.getFullYear();
  if (sameDay) {
    return dt.toLocaleTimeString("vi-VN", {
      hour: "2-digit",
      minute: "2-digit",
    });
  }
  return dt.toLocaleDateString("vi-VN", {
    day: "2-digit",
    month: "2-digit",
  });
}

export default function InboxClient({
  initialConversations,
  initialQuickReplies,
}: {
  initialConversations: any[];
  initialQuickReplies: any[];
}) {
  const searchParams = useSearchParams();
  const targetUserParam = searchParams?.get("user") || "";

  const [conversations, setConversations] = useState<any[]>(
    initialConversations || []
  );
  const [quickReplies, setQuickReplies] = useState<any[]>(
    initialQuickReplies || []
  );

  const [selectedUserId, setSelectedUserId] = useState<string>(
    targetUserParam || initialConversations?.[0]?.ZaloUserId || ""
  );
  const [listFilter, setListFilter] = useState<
    "ALL" | "UNREAD" | "HANDOFF" | "ACTIVE48"
  >("ALL");
  const [searchQuery, setSearchQuery] = useState("");

  const [activeConv, setActiveConv] = useState<any | null>(null);
  const [messages, setMessages] = useState<any[]>([]);
  const [matchedStudents, setMatchedStudents] = useState<any[]>([]);
  const [loadingThread, setLoadingThread] = useState(false);

  const [draftText, setDraftText] = useState("");
  const [sending, setSending] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [suggestingAi, setSuggestingAi] = useState(false);
  const [togglingAi, setTogglingAi] = useState(false);

  // Panel hồ sơ bên phải (mặc định mở trên màn hình rộng >= 1280px, thu gọn trên màn nhỏ)
  const [showProfilePane, setShowProfilePane] = useState(false);
  const [metaForm, setMetaForm] = useState({
    linkedPhone: "",
    linkedCCCD: "",
    customerTag: "Chưa phân loại",
    notes: "",
  });
  const [savingMeta, setSavingMeta] = useState(false);

  // Modal quản lý câu trả lời nhanh
  const [showQrModal, setShowQrModal] = useState(false);
  const [newQrTitle, setNewQrTitle] = useState("");
  const [newQrContent, setNewQrContent] = useState("");

  // Mobile: ẩn danh sách khi đã bấm vào 1 hội thoại
  const [mobileChatOpen, setMobileChatOpen] = useState(Boolean(targetUserParam));

  const imageInputRef = useRef<HTMLInputElement>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (targetUserParam && targetUserParam !== selectedUserId) {
      setSelectedUserId(targetUserParam);
      setMobileChatOpen(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [targetUserParam]);

  const loadListSilent = async () => {
    const fresh = await getZaloConversations();
    setConversations(fresh || []);
  };

  const loadThread = async (userId: string, showSpinner = true) => {
    if (!userId) {
      setActiveConv(null);
      setMessages([]);
      setMatchedStudents([]);
      return;
    }
    if (showSpinner) setLoadingThread(true);
    const data = await getZaloConversationThread(userId);
    if (showSpinner) setLoadingThread(false);

    if (data.conversation) {
      setActiveConv(data.conversation);
      setMessages(data.messages || []);
      setMatchedStudents(data.matchedStudents || []);
      setMetaForm({
        linkedPhone: data.conversation.LinkedPhone || "",
        linkedCCCD: data.conversation.LinkedCCCD || "",
        customerTag: data.conversation.CustomerTag || "Chưa phân loại",
        notes: data.conversation.Notes || "",
      });
      // Xóa số chưa đọc trên danh sách bên trái & cập nhật chuông Header/Sidebar ngay lập tức
      setConversations((prev) =>
        prev.map((c) =>
          c.ZaloUserId === userId ? { ...c, UnreadCount: 0 } : c
        )
      );
      notifyZaloUnreadChanged();
    }
  };

  useEffect(() => {
    if (selectedUserId) {
      loadThread(selectedUserId, true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedUserId]);

  // Tự cuộn xuống cuối khi có tin nhắn mới
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length, selectedUserId]);

  // Polling tự động mỗi 4 giây để nhận tin nhắn mới tức thời
  useEffect(() => {
    const timer = setInterval(async () => {
      const freshList = await getZaloConversations();
      setConversations(freshList || []);
      if (selectedUserId) {
        const data = await getZaloConversationThread(selectedUserId);
        if (data.conversation) {
          setActiveConv(data.conversation);
          setMessages(data.messages || []);
          setMatchedStudents(data.matchedStudents || []);
        }
      }
    }, 4000);
    return () => clearInterval(timer);
  }, [selectedUserId]);

  const unreadTotal = useMemo(
    () =>
      conversations.reduce(
        (sum, c) => sum + (Number(c.UnreadCount) > 0 ? 1 : 0),
        0
      ),
    [conversations]
  );

  const handoffTotal = useMemo(
    () =>
      conversations.reduce(
        (sum, c) =>
          sum +
          (c.CustomerTag === "Cần nhân viên hỗ trợ" ||
          c.CustomerTag === "Liên quan tiền bạc" ||
          c.CustomerTag === "Hỗ trợ kỹ thuật Online"
            ? 1
            : 0),
        0
      ),
    [conversations]
  );

  const filteredConversations = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return conversations.filter((c) => {
      if (listFilter === "UNREAD" && !(Number(c.UnreadCount) > 0)) return false;
      if (
        listFilter === "HANDOFF" &&
        c.CustomerTag !== "Cần nhân viên hỗ trợ" &&
        c.CustomerTag !== "Liên quan tiền bạc" &&
        c.CustomerTag !== "Hỗ trợ kỹ thuật Online"
      ) {
        return false;
      }
      if (listFilter === "ACTIVE48") {
        const rem = getRemaining48hHours(c.LastUserMessageAt);
        if (!rem || rem <= 0) return false;
      }
      if (q) {
        return (
          (c.DisplayName || "").toLowerCase().includes(q) ||
          (c.LinkedPhone || "").toLowerCase().includes(q) ||
          (c.LinkedCCCD || "").toLowerCase().includes(q) ||
          (c.LastMessagePreview || "").toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [conversations, listFilter, searchQuery]);

  const handleSendText = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!selectedUserId || !draftText.trim() || sending) return;

    const textToSend = draftText.trim();
    setDraftText("");
    setSending(true);

    const res = await sendZaloChatReply({
      zaloUserId: selectedUserId,
      text: textToSend,
    });
    setSending(false);

    await Promise.all([loadThread(selectedUserId, false), loadListSilent()]);
    if (!res.success) {
      alert("Chưa gửi được tới Zalo: " + (res.error || "Lỗi không xác định"));
    }
  };

  const handleSendImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || !selectedUserId) return;

    setSending(true);
    const fd = new FormData();
    fd.append("zaloUserId", selectedUserId);
    fd.append("file", file);
    const res = await sendZaloChatImage(fd);
    setSending(false);

    await Promise.all([loadThread(selectedUserId, false), loadListSilent()]);
    if (!res.success) {
      alert("Lỗi gửi ảnh: " + (res.error || "Không xác định"));
    }
  };

  const handleSaveMeta = async (overrideTag?: string) => {
    if (!selectedUserId) return;
    setSavingMeta(true);
    const nextTag = overrideTag ?? metaForm.customerTag;
    const res = await updateZaloConversationMeta({
      zaloUserId: selectedUserId,
      linkedPhone: metaForm.linkedPhone,
      linkedCCCD: metaForm.linkedCCCD,
      customerTag: nextTag,
      notes: metaForm.notes,
    });
    setSavingMeta(false);
    if (res.success) {
      await Promise.all([loadThread(selectedUserId, false), loadListSilent()]);
    } else {
      alert("Lỗi lưu thông tin: " + res.error);
    }
  };

  const handleSyncFollowers = async () => {
    setSyncing(true);
    const res = await syncRecentZaloFollowers();
    setSyncing(false);
    await loadListSilent();
    if (res.success) {
      alert(
        `Đã đồng bộ ${res.totalReturned} khách hàng vừa nhắn tin với Zalo OA (${res.synced} hội thoại mới).`
      );
    } else {
      alert(res.error || "Không thể đồng bộ danh sách hội thoại Zalo OA.");
    }
  };

  const handleCreateDemo = async (customText?: string) => {
    await createDemoZaloMessage(customText);
    const fresh = await getZaloConversations();
    setConversations(fresh || []);
    setSelectedUserId("demo_hoc_vien_01");
    setMobileChatOpen(true);
    await loadThread("demo_hoc_vien_01", false);
  };

  const handleSimulateCustomerAsk = async () => {
    const q = window.prompt(
      "Nhập tin nhắn giả lập từ khách hàng để kiểm tra Trợ lý AI:",
      "Học phí bằng B số tự động hiện tại bao nhiêu ạ?"
    );
    if (!q || !q.trim()) return;
    await handleCreateDemo(q.trim());
  };

  const handleToggleAi = async () => {
    if (!selectedUserId || !activeConv || togglingAi) return;
    const currentEnabled =
      activeConv.AiEnabled !== false && activeConv.AiEnabled !== 0;
    setTogglingAi(true);
    const res = await toggleConversationAi(selectedUserId, !currentEnabled);
    setTogglingAi(false);
    if (res.success) {
      await Promise.all([loadThread(selectedUserId, false), loadListSilent()]);
    } else {
      alert("Lỗi cập nhật trạng thái AI: " + res.error);
    }
  };

  const handleSuggestAiReply = async () => {
    if (!selectedUserId || suggestingAi) return;
    setSuggestingAi(true);
    const res = await suggestZaloAiReplyForConversation(selectedUserId);
    setSuggestingAi(false);
    if (res.success && "reply" in res && res.reply) {
      setDraftText(res.reply);
    } else {
      alert(
        res.error ||
          "Chưa thể tạo gợi ý AI (hãy kiểm tra API Key tại mục Trợ lý AI Tự động)."
      );
    }
  };

  const handleDeleteConv = async () => {
    if (!selectedUserId || !activeConv) return;
    if (!confirm(`Xóa hội thoại của "${activeConv.DisplayName}" khỏi hộp thư?`))
      return;
    await deleteZaloConversation(selectedUserId);
    const fresh = await getZaloConversations();
    setConversations(fresh || []);
    setSelectedUserId(fresh?.[0]?.ZaloUserId || "");
    setMobileChatOpen(false);
  };

  const handleAddQr = async () => {
    if (!newQrTitle.trim() || !newQrContent.trim()) return;
    await addZaloQuickReply(newQrTitle, newQrContent);
    setNewQrTitle("");
    setNewQrContent("");
    setQuickReplies(await getZaloQuickReplies());
  };

  const handleDeleteQr = async (id: number) => {
    await deleteZaloQuickReply(id);
    setQuickReplies(await getZaloQuickReplies());
  };

  const remain48h = activeConv
    ? getRemaining48hHours(activeConv.LastUserMessageAt)
    : null;

  return (
    <div className="bg-white rounded-xl border border-slate-200/85 shadow-2xs overflow-hidden flex h-[calc(100dvh-6.75rem)] min-h-[540px] w-full min-w-0">
      <input
        ref={imageInputRef}
        type="file"
        accept="image/png,image/jpeg,image/jpg"
        onChange={handleSendImage}
        className="hidden"
      />

      {/* CỘT 1: DANH SÁCH HỘI THOẠI */}
      <div
        className={`${
          mobileChatOpen ? "hidden md:flex" : "flex"
        } w-full md:w-72 lg:w-80 shrink-0 flex-col border-r border-slate-200/85 bg-slate-50/40`}
      >
        <div className="p-3 border-b border-slate-200/80 bg-white space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="inline-flex flex-wrap items-center gap-1 bg-slate-100 p-0.5 rounded-lg">
              {[
                { key: "ALL", label: "Tất cả" },
                {
                  key: "UNREAD",
                  label: unreadTotal > 0 ? `Chưa đọc (${unreadTotal})` : "Chưa đọc",
                },
                ...(handoffTotal > 0 || listFilter === "HANDOFF"
                  ? [
                      {
                        key: "HANDOFF",
                        label: `Cần hỗ trợ (${handoffTotal})`,
                      },
                    ]
                  : []),
                { key: "ACTIVE48", label: "Còn 48h" },
              ].map((t) => (
                <button
                  key={t.key}
                  type="button"
                  onClick={() => setListFilter(t.key as any)}
                  className={`h-7 px-2 rounded-md text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
                    listFilter === t.key
                      ? "bg-white text-slate-900 shadow-2xs"
                      : "text-slate-500 hover:text-slate-800"
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={handleSyncFollowers}
                disabled={syncing}
                className="h-7 w-7 inline-flex items-center justify-center rounded-md border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 cursor-pointer"
                title="Đồng bộ người quan tâm từ Zalo OA"
              >
                <Users
                  className={`w-3.5 h-3.5 ${syncing ? "animate-pulse" : ""}`}
                />
              </button>
              <button
                type="button"
                onClick={loadListSilent}
                className="h-7 w-7 inline-flex items-center justify-center rounded-md border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 cursor-pointer"
                title="Làm mới hộp thư"
              >
                <RefreshCw className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Tìm tên Zalo, SĐT..."
              className="w-full h-8 pl-8 pr-2.5 bg-slate-50 focus:bg-white border border-slate-200 rounded-lg text-xs"
            />
          </div>
        </div>

        {/* Danh sách cuộn */}
        <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
          {filteredConversations.length === 0 ? (
            <div className="p-6 text-center space-y-3">
              <p className="text-xs text-slate-400">
                Chưa có cuộc trò chuyện nào trong bộ lọc này.
              </p>
              <button
                type="button"
                onClick={() => handleCreateDemo()}
                className="h-8 px-3 bg-indigo-50 text-indigo-700 border border-indigo-200 hover:bg-indigo-100 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5 shrink-0" />
                Tạo hội thoại thử nghiệm
              </button>
            </div>
          ) : (
            filteredConversations.map((c) => {
              const isSelected = c.ZaloUserId === selectedUserId;
              const unread = Number(c.UnreadCount) || 0;
              return (
                <button
                  key={c.ZaloUserId}
                  type="button"
                  onClick={() => {
                    setSelectedUserId(c.ZaloUserId);
                    setMobileChatOpen(true);
                  }}
                  className={`w-full text-left p-3 flex items-start gap-2.5 transition-colors cursor-pointer ${
                    isSelected
                      ? "bg-indigo-50/80"
                      : "bg-white hover:bg-slate-50"
                  }`}
                >
                  {c.AvatarUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={c.AvatarUrl}
                      alt={c.DisplayName}
                      className="w-10 h-10 rounded-full object-cover border border-slate-200 shrink-0"
                    />
                  ) : (
                    <div className="w-10 h-10 rounded-full bg-indigo-100 text-indigo-700 font-bold text-sm flex items-center justify-center shrink-0">
                      {(c.DisplayName || "Z").charAt(0).toUpperCase()}
                    </div>
                  )}

                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-1.5">
                      <span
                        className={`text-xs sm:text-sm truncate ${
                          unread > 0
                            ? "font-bold text-slate-950"
                            : "font-semibold text-slate-800"
                        }`}
                      >
                        {c.DisplayName}
                      </span>
                      <span className="text-[11px] text-slate-400 tabular-nums shrink-0">
                        {formatShortTime(c.LastMessageAt)}
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-2 mt-0.5">
                      <p
                        className={`text-xs truncate ${
                          unread > 0
                            ? "font-semibold text-slate-800"
                            : "text-slate-500"
                        }`}
                      >
                        {c.LastMessagePreview || "Chưa có tin nhắn"}
                      </p>
                      {unread > 0 && (
                        <span className="h-4 min-w-4 px-1 rounded-full bg-rose-600 text-white text-[10px] font-bold flex items-center justify-center shrink-0 tabular-nums">
                          {unread}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5 mt-1.5">
                      {c.CustomerTag && c.CustomerTag !== "Chưa phân loại" && (
                        <span
                          className={`inline-flex px-1.5 py-0.2 rounded text-[10px] font-semibold border ${
                            TAG_STYLES[c.CustomerTag] || TAG_STYLES["Chưa phân loại"]
                          }`}
                        >
                          {c.CustomerTag}
                        </span>
                      )}
                      {c.LinkedPhone && (
                        <span className="text-[10px] font-mono text-slate-400">
                          {c.LinkedPhone}
                        </span>
                      )}
                    </div>
                  </div>
                </button>
              );
            })
          )}
        </div>
      </div>

      {/* CỘT 2: KHUNG TRÒ CHUYỆN TRỰC TIẾP */}
      <div
        className={`${
          !mobileChatOpen ? "hidden md:flex" : "flex"
        } flex-1 min-w-0 flex-col bg-slate-50/50`}
      >
        {!activeConv ? (
          <div className="flex-1 flex flex-col items-center justify-center p-8 text-center gap-3">
            <div className="w-12 h-12 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
              <UserRound className="w-6 h-6" />
            </div>
            <div className="text-sm font-semibold text-slate-700">
              Chọn một cuộc trò chuyện ở cột bên trái để bắt đầu tư vấn
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                onClick={() => handleCreateDemo()}
                className="h-8 px-3 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5" />
                Tạo tin nhắn thử nghiệm
              </button>
              <Link
                href="/zalo-oa/config"
                className="h-8 px-3 bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5"
              >
                Lấy URL Webhook <ExternalLink className="w-3 h-3" />
              </Link>
            </div>
          </div>
        ) : (
          <>
            {/* Thanh tiêu đề hội thoại */}
            <div className="px-4 py-2.5 bg-white border-b border-slate-200/80 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <button
                  type="button"
                  onClick={() => setMobileChatOpen(false)}
                  className="md:hidden p-1.5 rounded-lg hover:bg-slate-100 text-slate-600 cursor-pointer"
                >
                  <ArrowLeft className="w-4 h-4" />
                </button>

                {activeConv.AvatarUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={activeConv.AvatarUrl}
                    alt={activeConv.DisplayName}
                    className="w-9 h-9 rounded-full object-cover border border-slate-200 shrink-0"
                  />
                ) : (
                  <div className="w-9 h-9 rounded-full bg-indigo-100 text-indigo-700 font-bold text-sm flex items-center justify-center shrink-0">
                    {(activeConv.DisplayName || "Z").charAt(0).toUpperCase()}
                  </div>
                )}

                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-bold text-slate-900 truncate">
                      {activeConv.DisplayName}
                    </span>
                    {activeConv.ZaloUserId?.startsWith("demo_") && (
                      <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-bold">
                        DEMO
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-2 text-[11px]">
                    {remain48h !== null && remain48h > 0 ? (
                      <span className="text-emerald-600 font-medium inline-flex items-center gap-1">
                        <CheckCircle2 className="w-3 h-3" />
                        Còn {remain48h}h trả lời miễn phí
                      </span>
                    ) : (
                      <span className="text-amber-600 font-medium inline-flex items-center gap-1">
                        <Clock className="w-3 h-3" />
                        Ngoài khung 48h tư vấn
                      </span>
                    )}
                    {matchedStudents.length > 0 && (
                      <span className="text-indigo-600 font-semibold">
                        • Học viên {matchedStudents[0].MaKhoa}
                      </span>
                    )}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                {(() => {
                  const aiOn =
                    activeConv.AiEnabled !== false &&
                    activeConv.AiEnabled !== 0;
                  const takeoverActive =
                    aiOn &&
                    activeConv.HumanTakeoverUntil &&
                    new Date(activeConv.HumanTakeoverUntil).getTime() >
                      Date.now();
                  return (
                    <button
                      type="button"
                      onClick={handleToggleAi}
                      disabled={togglingAi}
                      className={`h-8 px-2.5 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
                        !aiOn
                          ? "bg-slate-100 text-slate-500 border-slate-200 hover:bg-slate-200/70"
                          : takeoverActive
                            ? "bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100"
                            : "bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100"
                      }`}
                      title={
                        takeoverActive
                          ? "AI đang tạm dừng vì nhân viên vừa trực tiếp trả lời (Bấm để tắt/bật lại ngay)"
                          : "Bật hoặc tắt Trợ lý AI riêng cho cuộc hội thoại này"
                      }
                    >
                      <Bot className="w-3.5 h-3.5 shrink-0" />
                      {!aiOn
                        ? "AI: Tắt"
                        : takeoverActive
                          ? "AI: Tạm nhường NV"
                          : "AI: Bật"}
                    </button>
                  );
                })()}

                <select
                  value={metaForm.customerTag}
                  onChange={(e) => {
                    const v = e.target.value;
                    setMetaForm((p) => ({ ...p, customerTag: v }));
                    handleSaveMeta(v);
                  }}
                  className="h-8 px-2 border border-slate-200 rounded-lg bg-white text-xs font-semibold text-slate-700"
                >
                  {TAG_OPTIONS.map((tag) => (
                    <option key={tag} value={tag}>
                      {tag}
                    </option>
                  ))}
                </select>

                <button
                  type="button"
                  onClick={() => setShowProfilePane((p) => !p)}
                  className={`h-8 px-2.5 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                    showProfilePane
                      ? "bg-indigo-50 text-indigo-700 border-indigo-200"
                      : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
                  }`}
                >
                  <PanelRight className="w-3.5 h-3.5 shrink-0" />
                  Hồ sơ HV
                </button>

                <button
                  type="button"
                  onClick={handleDeleteConv}
                  className="h-8 w-8 inline-flex items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                  title="Xóa hội thoại"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* Luồng tin nhắn */}
            <div className="flex-1 overflow-y-auto p-4 space-y-3">
              {loadingThread ? (
                <div className="py-12 text-center text-xs text-slate-400">
                  Đang tải tin nhắn...
                </div>
              ) : messages.length === 0 ? (
                <div className="py-12 text-center text-xs text-slate-400">
                  Chưa có tin nhắn nào trong cuộc trò chuyện này.
                </div>
              ) : (
                messages.map((m, msgIdx) => {
                  if (m.MsgType === "system") {
                    return (
                      <div key={m.ID} className="flex justify-center">
                        <span className="px-3 py-1 rounded-full bg-slate-200/70 text-[11px] text-slate-600 font-medium">
                          {m.Content}
                        </span>
                      </div>
                    );
                  }

                  const isOut = m.Direction === "OUT";
                  const isFailed = m.Status === "failed";
                  const isAiBot =
                    isOut && String(m.StaffName || "").includes("AI");

                  return (
                    <div
                      key={m.ID}
                      className={`flex flex-col ${
                        isOut ? "items-end" : "items-start"
                      }`}
                    >
                      <div
                        className={`max-w-[78%] sm:max-w-[70%] rounded-2xl px-3.5 py-2.5 text-xs sm:text-sm shadow-2xs ${
                          isOut
                            ? isFailed
                              ? "bg-rose-50 text-rose-900 border border-rose-200 rounded-br-sm"
                              : isAiBot
                                ? "bg-teal-700 text-white rounded-br-sm"
                                : "bg-indigo-600 text-white rounded-br-sm"
                            : "bg-white text-slate-900 border border-slate-200/90 rounded-bl-sm"
                        }`}
                      >
                        {m.AttachmentUrl &&
                          (m.MsgType === "image" || m.MsgType === "sticker") && (
                            <a
                              href={m.AttachmentUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="block mb-1.5"
                            >
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img
                                src={m.AttachmentUrl}
                                alt={m.AttachmentName || "Ảnh đính kèm"}
                                className="max-h-56 rounded-lg object-contain bg-white/10"
                              />
                            </a>
                          )}

                        {m.AttachmentUrl && m.MsgType === "file" && (
                          <a
                            href={m.AttachmentUrl}
                            target="_blank"
                            rel="noreferrer"
                            className={`underline font-semibold block mb-1 ${
                              isOut ? "text-white" : "text-indigo-600"
                            }`}
                          >
                            📎 {m.AttachmentName || "Tải tệp đính kèm"}
                          </a>
                        )}

                        {m.Content &&
                          !(
                            m.AttachmentUrl &&
                            (m.Content === "[Hình ảnh]" ||
                              m.Content === "[Nhãn dán]")
                          ) && (
                            <div className="whitespace-pre-wrap break-words leading-relaxed">
                              {m.Content}
                            </div>
                          )}
                      </div>

                      <div className="mt-1 px-1 flex items-center gap-1.5 text-[10px] text-slate-400">
                        {isOut && m.StaffName && (
                          <span className="font-medium text-slate-500">
                            {m.StaffName} •
                          </span>
                        )}
                        <span className="tabular-nums">
                          {m.CreatedAt
                            ? new Date(m.CreatedAt).toLocaleTimeString("vi-VN", {
                                hour: "2-digit",
                                minute: "2-digit",
                              })
                            : ""}
                        </span>
                        {isFailed && (
                          <span className="text-rose-600 font-semibold">
                            • Lỗi: {m.ErrorDetail}
                          </span>
                        )}
                        {isOut && !isAiBot && m.Content && !isFailed && (
                          <button
                            type="button"
                            onClick={async () => {
                              let prevCustomerQ = "";
                              for (let k = msgIdx - 1; k >= 0; k--) {
                                if (
                                  messages[k].Direction === "IN" &&
                                  messages[k].MsgType !== "system" &&
                                  messages[k].Content
                                ) {
                                  prevCustomerQ = messages[k].Content;
                                  break;
                                }
                              }
                              const q = window.prompt(
                                "Câu hỏi của khách để dạy cho Trợ lý AI:",
                                prevCustomerQ || "Tình huống học viên hỏi"
                              );
                              if (!q || !q.trim()) return;
                              const res = await upsertZaloKnowledgeItem({
                                category:
                                  metaForm.customerTag === "Hỗ trợ kỹ thuật Online"
                                    ? "Học Lý thuyết Online"
                                    : "Chung",
                                question: q.trim(),
                                answer: String(m.Content).trim(),
                                isActive: true,
                              });
                              if (res.success) {
                                alert("Đã lưu câu trả lời này vào Kho Kiến thức AI!");
                              } else {
                                alert("Không thể lưu: " + res.error);
                              }
                            }}
                            className="ml-1 text-[10px] font-semibold text-indigo-500 hover:text-indigo-700 hover:underline cursor-pointer"
                            title="Lưu cặp Câu hỏi - Câu trả lời này vào Kho kiến thức để AI tự học"
                          >
                            • Dạy AI
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
              <div ref={messagesEndRef} />
            </div>

            {/* Thanh Mẫu câu nhanh + Ô nhập trả lời */}
            <div className="bg-white border-t border-slate-200/80 p-3 space-y-2">
              <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 scrollbar-none">
                <button
                  type="button"
                  onClick={handleSuggestAiReply}
                  disabled={suggestingAi}
                  className="h-6 px-2.5 rounded-full bg-indigo-600 hover:bg-indigo-700 disabled:bg-indigo-300 text-white text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer shadow-2xs"
                >
                  <Sparkles className="w-3 h-3 shrink-0" />
                  {suggestingAi ? "Đang soạn..." : "Gợi ý AI"}
                </button>

                {activeConv.ZaloUserId?.startsWith("demo_") && (
                  <button
                    type="button"
                    onClick={handleSimulateCustomerAsk}
                    className="h-6 px-2.5 rounded-full bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <MessageSquarePlus className="w-3 h-3 shrink-0" />
                    Giả lập khách hỏi
                  </button>
                )}

                {quickReplies.map((qr) => (
                  <button
                    key={qr.ID}
                    type="button"
                    onClick={() => setDraftText(qr.Content)}
                    className="h-6 px-2.5 rounded-full bg-slate-100 hover:bg-indigo-50 hover:text-indigo-700 text-[11px] font-medium text-slate-700 border border-slate-200/80 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
                  >
                    {qr.Title}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => setShowQrModal(true)}
                  className="h-6 px-2 rounded-full bg-white hover:bg-slate-50 text-[11px] font-semibold text-indigo-600 border border-indigo-200 inline-flex items-center gap-0.5 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Plus className="w-3 h-3" /> Mẫu câu
                </button>
              </div>

              <form onSubmit={handleSendText} className="flex items-end gap-2">
                <button
                  type="button"
                  onClick={() => imageInputRef.current?.click()}
                  disabled={sending}
                  className="h-9 w-9 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-600 inline-flex items-center justify-center shrink-0 cursor-pointer"
                  title="Gửi hình ảnh"
                >
                  <ImageIcon className="w-4 h-4" />
                </button>

                <textarea
                  rows={1}
                  value={draftText}
                  onChange={(e) => setDraftText(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.shiftKey) {
                      e.preventDefault();
                      handleSendText();
                    }
                  }}
                  placeholder="Nhập tin nhắn trả lời lên Zalo OA (Enter để gửi, Shift+Enter xuống dòng)..."
                  className="flex-1 min-h-9 max-h-28 py-2 px-3 border border-slate-200 rounded-lg text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 resize-none"
                />

                <button
                  type="submit"
                  disabled={sending || !draftText.trim()}
                  className="h-9 px-4 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-300 text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 shadow-2xs shrink-0 whitespace-nowrap cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5 shrink-0" />
                  {sending ? "Đang gửi..." : "Gửi"}
                </button>
              </form>
            </div>
          </>
        )}
      </div>

      {/* CỘT 3: HỒ SƠ HỌC VIÊN LIÊN KẾT & GHI CHÚ */}
      {showProfilePane && activeConv && (
        <div className="w-72 xl:w-80 shrink-0 border-l border-slate-200/85 bg-white flex flex-col overflow-y-auto">
          <div className="px-4 py-3 border-b border-slate-200/80 flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-600">
              Liên kết Hồ sơ Học viên
            </span>
            <button
              type="button"
              onClick={() => setShowProfilePane(false)}
              className="p-1 text-slate-400 hover:text-slate-700 rounded cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="p-4 space-y-3">
            <div className="space-y-1">
              <label className="text-xs font-medium text-slate-600 block">
                Số điện thoại học viên
              </label>
              <input
                type="text"
                value={metaForm.linkedPhone}
                onChange={(e) =>
                  setMetaForm({ ...metaForm, linkedPhone: e.target.value })
                }
                placeholder="VD: 0909123456"
                className="w-full h-8 px-2.5 border border-slate-200 rounded-lg text-xs font-mono"
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-medium text-slate-600 block">
                Số CCCD
              </label>
              <input
                type="text"
                value={metaForm.linkedCCCD}
                onChange={(e) =>
                  setMetaForm({ ...metaForm, linkedCCCD: e.target.value })
                }
                placeholder="Nhập 12 số CCCD..."
                className="w-full h-8 px-2.5 border border-slate-200 rounded-lg text-xs font-mono"
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-medium text-slate-600 block">
                Ghi chú tư vấn nội bộ
              </label>
              <textarea
                rows={3}
                value={metaForm.notes}
                onChange={(e) =>
                  setMetaForm({ ...metaForm, notes: e.target.value })
                }
                placeholder="Ghi chú nhu cầu học viên..."
                className="w-full p-2.5 border border-slate-200 rounded-lg text-xs resize-none"
              />
            </div>

            <button
              type="button"
              onClick={() => handleSaveMeta()}
              disabled={savingMeta}
              className="w-full h-8 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold rounded-lg inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Save className="w-3.5 h-3.5 shrink-0" />
              {savingMeta ? "Đang lưu..." : "Lưu & Đối chiếu Học viên"}
            </button>

            <hr className="border-slate-100" />

            {/* Kết quả khớp hồ sơ từ App_HocVien_V2 */}
            <div className="space-y-2">
              <span className="text-xs font-bold text-slate-700 block">
                Hồ sơ tìm thấy ({matchedStudents.length})
              </span>

              {matchedStudents.length === 0 ? (
                <div className="rounded-lg bg-slate-50 border border-slate-200/70 p-3 text-xs text-slate-400">
                  Nhập SĐT hoặc CCCD rồi bấm Lưu để tự động tra cứu khóa học của học viên.
                </div>
              ) : (
                matchedStudents.map((st) => (
                  <div
                    key={st.MaDK}
                    className="rounded-xl border border-emerald-200 bg-emerald-50/30 p-3 space-y-1.5 text-xs"
                  >
                    <div className="font-bold text-slate-900">{st.HoTen}</div>
                    <div className="flex items-center gap-1.5">
                      <span className="px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-800 font-bold text-[11px]">
                        {st.MaKhoa}
                      </span>
                      {st.Hang && (
                        <span className="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 font-semibold text-[11px]">
                          Hạng {st.Hang}
                        </span>
                      )}
                    </div>
                    <div className="text-slate-600 space-y-0.5 pt-1">
                      <div>
                        GV: <b className="text-slate-800">{st.GiaoVien || "—"}</b>
                      </div>
                      <div>
                        Khai giảng:{" "}
                        <b className="text-slate-800">{st.KhaiGiang || "—"}</b>
                      </div>
                      <div>
                        Bế giảng:{" "}
                        <b className="text-slate-800">{st.BeGiang || "—"}</b>
                      </div>
                      {st.NgaySatHach && (
                        <div>
                          Sát hạch:{" "}
                          <b className="text-rose-700">{st.NgaySatHach}</b>
                        </div>
                      )}
                      {Number(st.ConNo) > 0 && (
                        <div className="text-rose-600 font-semibold">
                          Còn nợ: {Number(st.ConNo).toLocaleString("vi-VN")} đ
                        </div>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* POPUP QUẢN LÝ MẪU CÂU TRẢ LỜI NHANH */}
      {showQrModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/45 backdrop-blur-[2px]"
          onClick={() => setShowQrModal(false)}
        >
          <div
            className="w-full max-w-lg bg-white rounded-2xl border border-slate-200 shadow-2xl overflow-hidden animate-ui-in"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200/80 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">
                Mẫu câu trả lời nhanh
              </h3>
              <button
                type="button"
                onClick={() => setShowQrModal(false)}
                className="p-1 text-slate-400 hover:text-slate-700 rounded cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-3 max-h-[65vh] overflow-y-auto">
              <div className="space-y-2 bg-slate-50 p-3 rounded-xl border border-slate-200/80">
                <input
                  type="text"
                  value={newQrTitle}
                  onChange={(e) => setNewQrTitle(e.target.value)}
                  placeholder="Tiêu đề ngắn (VD: Học phí B tự động)..."
                  className="w-full h-8 px-3 bg-white border border-slate-200 rounded-lg text-xs font-semibold"
                />
                <textarea
                  rows={2}
                  value={newQrContent}
                  onChange={(e) => setNewQrContent(e.target.value)}
                  placeholder="Nội dung câu trả lời mẫu..."
                  className="w-full p-2.5 bg-white border border-slate-200 rounded-lg text-xs resize-none"
                />
                <button
                  type="button"
                  onClick={handleAddQr}
                  className="h-8 px-3 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" /> Thêm mẫu câu
                </button>
              </div>

              <div className="space-y-2">
                {quickReplies.map((qr) => (
                  <div
                    key={qr.ID}
                    className="p-3 rounded-xl border border-slate-200 flex items-start justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-slate-900">
                        {qr.Title}
                      </div>
                      <p className="text-xs text-slate-600 mt-0.5">
                        {qr.Content}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleDeleteQr(qr.ID)}
                      className="p-1 text-slate-400 hover:text-rose-600 rounded cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
