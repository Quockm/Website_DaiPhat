"use client";

import { useEffect, useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import {
  Send,
  Loader2,
  CheckCircle2,
  Search,
  HelpCircle,
  Save,
  Bell,
} from "lucide-react";
import {
  getTelegramPracticeSettings,
  saveTelegramPracticeSettings,
  detectTelegramChats,
  sendTestTelegramPracticeMessage,
  DetectedTelegramChat,
} from "@/actions/testing/practice-telegram.actions";

export default function TelegramNotifyDialog({
  open,
  onOpenChange,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSaved?: (enabled: boolean) => void;
}) {
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [detecting, setDetecting] = useState(false);

  const [enabled, setEnabled] = useState(true);
  const [botToken, setBotToken] = useState("");
  const [chatId, setChatId] = useState("");
  const [onlyShareLink, setOnlyShareLink] = useState(false);

  const [detectedChats, setDetectedChats] = useState<DetectedTelegramChat[]>([]);
  const [botUsername, setBotUsername] = useState<string | null>(null);
  const [showGuide, setShowGuide] = useState(false);
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; msg: string } | null>(null);

  useEffect(() => {
    if (!open) return;
    setFeedback(null);
    setDetectedChats([]);
    setBotUsername(null);
    let cancelled = false;

    const load = async () => {
      setLoading(true);
      const res = await getTelegramPracticeSettings();
      if (!cancelled && res.success && res.data) {
        setEnabled(res.data.enabled || (!res.data.bot_token && !res.data.chat_id));
        setBotToken(res.data.bot_token);
        setChatId(res.data.chat_id);
        setOnlyShareLink(res.data.only_share_link);
      }
      if (!cancelled) setLoading(false);
    };
    load();
    return () => {
      cancelled = true;
    };
  }, [open]);

  const handleDetectChats = async () => {
    setFeedback(null);
    setDetecting(true);
    const res = await detectTelegramChats(botToken);
    setDetecting(false);

    if (!res.success) {
      setFeedback({ type: "err", msg: res.error || "Không thể lấy Chat ID" });
      return;
    }

    setBotUsername(res.botUsername || null);
    const list = res.chats || [];
    setDetectedChats(list);

    if (list.length === 0) {
      setFeedback({
        type: "err",
        msg: `Chưa thấy tin nhắn nào gửi tới bot${res.botUsername ? ` @${res.botUsername}` : ""}. Hãy mở Telegram nhắn "/start" hoặc "hello" cho Bot (hoặc thêm Bot vào nhóm rồi nhắn 1 tin), sau đó bấm lại nút này!`,
      });
    } else if (list.length === 1 && !chatId) {
      setChatId(list[0].chatId);
      setFeedback({ type: "ok", msg: `Đã tự động điền Chat ID của "${list[0].title}"!` });
    }
  };

  const handleTest = async () => {
    if (!botToken.trim() || !chatId.trim()) {
      setFeedback({ type: "err", msg: "Vui lòng nhập đủ Bot Token và Chat ID trước khi gửi thử!" });
      return;
    }
    setFeedback(null);
    setTesting(true);
    const res = await sendTestTelegramPracticeMessage(botToken, chatId);
    setTesting(false);
    if (res.success) {
      setFeedback({ type: "ok", msg: "Đã gửi tin nhắn thử thành công! Bạn hãy kiểm tra ứng dụng Telegram." });
    } else {
      setFeedback({ type: "err", msg: "Gửi thử thất bại: " + res.error });
    }
  };

  const handleSave = async () => {
    setFeedback(null);
    setSaving(true);
    const res = await saveTelegramPracticeSettings({
      enabled,
      bot_token: botToken,
      chat_id: chatId,
      only_share_link: onlyShareLink,
    });
    setSaving(false);
    if (res.success) {
      onSaved?.(enabled && Boolean(botToken.trim()) && Boolean(chatId.trim()));
      onOpenChange(false);
    } else {
      setFeedback({ type: "err", msg: res.error || "Lỗi lưu cấu hình" });
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg max-h-[90vh] grid grid-rows-[auto_minmax(0,1fr)_auto] p-0 overflow-hidden rounded-xl border border-slate-200 shadow-2xl">
        {/* Header chuẩn đồng nhất */}
        <div className="bg-slate-50 border-b border-slate-200 px-6 py-4">
          <DialogHeader>
            <div className="flex items-center gap-3">
              <div className="p-2 rounded-lg bg-sky-50 text-sky-600 border border-sky-100 shrink-0">
                <Send className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <DialogTitle className="text-lg font-bold text-slate-800">
                  Thông báo Telegram cho Admin
                </DialogTitle>
                <DialogDescription className="text-xs text-slate-500 mt-0.5">
                  Tự động báo về điện thoại/nhóm Telegram ngay khi có người đăng ký lịch tập xe mới.
                </DialogDescription>
              </div>
            </div>
          </DialogHeader>
        </div>

        {/* Nội dung cuộn */}
        <div className="overflow-y-auto min-h-0 p-6 bg-white space-y-4">
          {loading ? (
            <div className="py-10 flex items-center justify-center text-slate-400">
              <Loader2 className="w-5 h-5 animate-spin" />
            </div>
          ) : (
            <>
              {/* Công tắc Bật / Tắt */}
              <div className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                <div className="flex items-center gap-2.5">
                  <Bell className={`w-4 h-4 shrink-0 ${enabled ? "text-emerald-600" : "text-slate-400"}`} />
                  <div>
                    <div className="text-sm font-bold text-slate-800">Kích hoạt gửi thông báo tự động</div>
                    <div className="text-xs text-slate-500">Gửi tin nhắn tức thì mỗi khi có ca tập mới</div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setEnabled((v) => !v)}
                  className={`relative inline-flex h-6 w-11 shrink-0 rounded-full border-2 border-transparent transition-colors cursor-pointer ${
                    enabled ? "bg-emerald-600" : "bg-slate-300"
                  }`}
                >
                  <span
                    className={`inline-block h-5 w-5 transform rounded-full bg-white shadow-sm transition-transform ${
                      enabled ? "translate-x-5" : "translate-x-0"
                    }`}
                  />
                </button>
              </div>

              {/* Hướng dẫn tạo Bot nhanh trong 30 giây */}
              <div className="rounded-xl border border-sky-100 bg-sky-50/50 px-3.5 py-2.5">
                <button
                  type="button"
                  onClick={() => setShowGuide((v) => !v)}
                  className="w-full flex items-center justify-between text-xs font-bold text-sky-800 cursor-pointer"
                >
                  <span className="inline-flex items-center gap-1.5">
                    <HelpCircle className="w-3.5 h-3.5 text-sky-600" />
                    Hướng dẫn lấy Bot Token &amp; Chat ID trong 30 giây
                  </span>
                  <span className="text-sky-600">{showGuide ? "Thu gọn" : "Xem hướng dẫn"}</span>
                </button>
                {showGuide && (
                  <ol className="mt-2.5 space-y-1.5 text-xs text-slate-700 list-decimal pl-4 border-t border-sky-100 pt-2">
                    <li>
                      Mở Telegram tìm <strong>@BotFather</strong> → gửi lệnh <code>/newbot</code> → đặt tên Bot → nhận mã{" "}
                      <strong>Bot Token</strong> dán vào ô bên dưới.
                    </li>
                    <li>
                      Bấm vào link Bot vừa tạo rồi bấm <strong>Start</strong> (hoặc thêm Bot vào <strong>Nhóm Telegram Admin</strong> và gửi 1 tin nhắn bất kỳ trong nhóm).
                    </li>
                    <li>
                      Quay lại đây bấm nút <strong>&ldquo;Tự tìm Chat ID&rdquo;</strong> để hệ thống tự điền mã phòng chat mà không cần tra thủ công!
                    </li>
                  </ol>
                )}
              </div>

              {/* 1. Bot Token */}
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-700 uppercase tracking-wider block">
                  1. Telegram Bot Token <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  value={botToken}
                  onChange={(e) => setBotToken(e.target.value)}
                  placeholder="Ví dụ: 7123456789:AAHxyz..."
                  className="w-full h-10 border border-slate-300 rounded-lg px-3 text-sm font-mono text-slate-900 bg-white focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
              </div>

              {/* 2. Chat ID + Nút tự động dò tìm */}
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs font-bold text-slate-700 uppercase tracking-wider">
                    2. Chat ID nhận thông báo (Cá nhân hoặc Nhóm) <span className="text-rose-500">*</span>
                  </label>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={chatId}
                    onChange={(e) => setChatId(e.target.value)}
                    placeholder="Ví dụ: 123456789 hoặc -100987654321"
                    className="flex-1 h-10 border border-slate-300 rounded-lg px-3 text-sm font-mono text-slate-900 bg-white focus:outline-none focus:ring-2 focus:ring-sky-500"
                  />
                  <Button
                    type="button"
                    variant="outline"
                    onClick={handleDetectChats}
                    disabled={detecting || !botToken.trim()}
                    className="shrink-0 text-xs font-semibold border-sky-200 text-sky-700 hover:bg-sky-50"
                  >
                    {detecting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Search className="w-3.5 h-3.5" />}
                    <span>Tự tìm Chat ID</span>
                  </Button>
                </div>

                {detectedChats.length > 0 && (
                  <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
                    <div className="text-[11px] font-bold text-slate-500">
                      Chọn người nhận / nhóm vừa nhắn với Bot{botUsername ? ` @${botUsername}` : ""}:
                    </div>
                    <div className="flex flex-col gap-1.5">
                      {detectedChats.map((c) => {
                        const selected = chatId.trim() === c.chatId;
                        return (
                          <button
                            key={c.chatId}
                            type="button"
                            onClick={() => setChatId(c.chatId)}
                            className={`flex items-center justify-between px-3 py-2 rounded-lg border text-left text-xs transition-colors cursor-pointer ${
                              selected
                                ? "bg-sky-50 border-sky-400 text-sky-900 font-bold"
                                : "bg-white border-slate-200 text-slate-700 hover:bg-slate-100"
                            }`}
                          >
                            <span className="truncate">
                              {c.title} <span className="text-slate-400 font-normal">({c.type})</span>
                            </span>
                            <span className="font-mono text-[11px] text-slate-500 shrink-0 ml-2">{c.chatId}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>

              {/* 3. Phạm vi nhận thông báo */}
              <div className="space-y-2 pt-1">
                <label className="text-xs font-bold text-slate-700 uppercase tracking-wider block">
                  3. Phạm vi gửi thông báo
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setOnlyShareLink(false)}
                    className={`p-2.5 rounded-xl border text-left text-xs transition-all cursor-pointer ${
                      !onlyShareLink
                        ? "bg-indigo-50 border-indigo-500 text-indigo-900 font-bold"
                        : "bg-white border-slate-200 text-slate-600 hover:bg-slate-50"
                    }`}
                  >
                    <div>Tất cả lượt đăng ký mới</div>
                    <div className="text-[11px] font-normal opacity-75 mt-0.5">Báo cả khi GV tự đặt &amp; Admin đặt</div>
                  </button>
                  <button
                    type="button"
                    onClick={() => setOnlyShareLink(true)}
                    className={`p-2.5 rounded-xl border text-left text-xs transition-all cursor-pointer ${
                      onlyShareLink
                        ? "bg-indigo-50 border-indigo-500 text-indigo-900 font-bold"
                        : "bg-white border-slate-200 text-slate-600 hover:bg-slate-50"
                    }`}
                  >
                    <div>Chỉ khi đặt qua Link chia sẻ</div>
                    <div className="text-[11px] font-normal opacity-75 mt-0.5">Chỉ báo khi giáo viên tự đăng ký</div>
                  </button>
                </div>
              </div>

              {feedback && (
                <div
                  className={`flex items-start gap-2 rounded-xl px-3.5 py-2.5 text-xs font-medium border ${
                    feedback.type === "ok"
                      ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                      : "bg-rose-50 text-rose-700 border-rose-200"
                  }`}
                >
                  {feedback.type === "ok" && <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600 mt-0.5" />}
                  <span>{feedback.msg}</span>
                </div>
              )}
            </>
          )}
        </div>

        {/* Footer chuẩn đồng nhất */}
        <div className="bg-slate-50 border-t border-slate-200 px-6 py-3.5 flex flex-wrap items-center justify-between gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleTest}
            disabled={testing || loading || !botToken.trim() || !chatId.trim()}
            className="text-sky-700 border-sky-200 bg-white hover:bg-sky-50 font-semibold"
          >
            {testing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4 text-sky-600" />}
            <span>Gửi tin nhắn thử</span>
          </Button>
          <div className="flex items-center gap-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Đóng
            </Button>
            <Button
              type="button"
              onClick={handleSave}
              disabled={saving || loading}
              className="bg-indigo-600 hover:bg-indigo-700 text-white font-semibold"
            >
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
              <span>Lưu cấu hình</span>
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
