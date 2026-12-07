"use client";

import React, { useEffect, useRef, useState } from "react";
import jsQR from "jsqr";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Camera, CameraOff, Loader2, QrCode, Send } from "lucide-react";

export default function YardQuickQrScannerDialog({
  open,
  onOpenChange,
  onScanCode,
  processing,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onScanCode: (rawCode: string) => Promise<void>;
  processing: boolean;
}) {
  const [manualCode, setManualCode] = useState("");
  const [cameraOn, setCameraOn] = useState(false);
  const [cameraError, setCameraError] = useState("");

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const lastScannedRef = useRef<{ code: string; ts: number }>({
    code: "",
    ts: 0,
  });
  const inputRef = useRef<HTMLInputElement | null>(null);

  const stopCamera = () => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraOn(false);
  };

  useEffect(() => {
    if (!open) {
      stopCamera();
      setManualCode("");
      setCameraError("");
      return;
    }
    setTimeout(() => inputRef.current?.focus(), 100);
    return () => stopCamera();
  }, [open]);

  const startCamera = async () => {
    setCameraError("");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "environment" },
        audio: false,
      });
      streamRef.current = stream;
      setCameraOn(true);

      setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.setAttribute("playsinline", "true");
          videoRef.current.play().catch(() => {});
        }
      }, 50);

      const tick = () => {
        const video = videoRef.current;
        const canvas = canvasRef.current;
        if (
          video &&
          canvas &&
          video.readyState === video.HAVE_ENOUGH_DATA &&
          video.videoWidth > 0
        ) {
          canvas.width = video.videoWidth;
          canvas.height = video.videoHeight;
          const ctx = canvas.getContext("2d", { willReadFrequently: true });
          if (ctx) {
            ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
            const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
            const code = jsQR(img.data, img.width, img.height, {
              inversionAttempts: "dontInvert",
            });
            if (code?.data) {
              const now = Date.now();
              if (
                code.data !== lastScannedRef.current.code ||
                now - lastScannedRef.current.ts > 5000
              ) {
                lastScannedRef.current = { code: code.data, ts: now };
                stopCamera();
                void onScanCode(code.data);
                return;
              }
            }
          }
        }
        rafRef.current = requestAnimationFrame(tick);
      };

      rafRef.current = requestAnimationFrame(tick);
    } catch (err: any) {
      setCameraError(
        "Không thể mở Camera trên trình duyệt này (hãy cấp quyền Camera hoặc dùng súng bắn QR / nhập mã bên dưới)."
      );
      setCameraOn(false);
    }
  };

  const handleManualSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = manualCode.trim();
    if (!cleaned || processing) return;
    setManualCode("");
    await onScanCode(cleaned);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md rounded-2xl border border-slate-200 p-0 overflow-hidden shadow-2xl">
        <div className="bg-slate-900 text-white px-5 py-4">
          <DialogHeader>
            <DialogTitle className="text-base font-extrabold flex items-center gap-2 text-white">
              <QrCode className="w-5 h-5 text-emerald-400" />
              Quét Mã QR Xe Tập Sân
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-300 mt-1">
              Quét lần 1: <b>Tự động Bắt đầu tập</b> • Quét lần 2:{" "}
              <b>Tự động Check-out</b>
            </DialogDescription>
          </DialogHeader>
        </div>

        <div className="p-5 space-y-4 bg-white">
          <form onSubmit={handleManualSubmit} className="space-y-2">
            <label className="block text-xs font-bold text-slate-700">
              Bắn súng QR vào đây (hoặc nhập Mã QR / Biển số xe):
            </label>
            <div className="flex gap-2">
              <input
                ref={inputRef}
                type="text"
                value={manualCode}
                onChange={(e) => setManualCode(e.target.value)}
                placeholder="VD: yxdn9j5j hoặc 51N07303..."
                className="flex-1 h-10 px-3.5 border border-slate-300 rounded-xl text-sm font-mono focus:outline-none focus:ring-2 focus:ring-indigo-500/25 focus:border-indigo-600"
              />
              <Button
                type="submit"
                disabled={processing || !manualCode.trim()}
                className="h-10 bg-indigo-600 hover:bg-indigo-700 text-white font-bold"
              >
                {processing ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Send className="w-4 h-4" />
                )}
                <span>Thực hiện</span>
              </Button>
            </div>
          </form>

          <div className="border-t border-slate-100 pt-3 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-600">
                Hoặc quét bằng Camera trực tiếp:
              </span>
              {!cameraOn ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={startCamera}
                  className="text-xs font-bold border-emerald-300 text-emerald-700 hover:bg-emerald-50"
                >
                  <Camera className="w-3.5 h-3.5" />
                  Bật Camera quét QR
                </Button>
              ) : (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={stopCamera}
                  className="text-xs font-bold border-rose-200 text-rose-700 hover:bg-rose-50"
                >
                  <CameraOff className="w-3.5 h-3.5" />
                  Tắt Camera
                </Button>
              )}
            </div>

            {cameraError && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700">
                {cameraError}
              </div>
            )}

            {cameraOn && (
              <div className="relative rounded-xl overflow-hidden bg-black aspect-4/3 border-2 border-emerald-500">
                <video
                  ref={videoRef}
                  className="w-full h-full object-cover"
                  muted
                />
                <canvas ref={canvasRef} className="hidden" />
                <div className="pointer-events-none absolute inset-6 border-2 border-emerald-400/80 rounded-xl" />
              </div>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
