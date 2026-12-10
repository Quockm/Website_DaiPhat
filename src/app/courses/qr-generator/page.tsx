import { Suspense } from "react";
import { Loader2 } from "lucide-react";
import QrGeneratorClient from "./QrGeneratorClient";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Tạo mã QR — Hồ sơ Sát hạch & Mã VietQR | Đại Phát",
};

export default function QrGeneratorPage() {
  return (
    <Suspense
      fallback={
        <div className="flex items-center justify-center py-24 gap-2.5 text-slate-500">
          <Loader2 className="w-6 h-6 animate-spin text-indigo-600" />
          <span className="text-sm font-medium">
            Đang tải hệ thống Quản lý Hồ sơ Sát hạch & Mã VietQR...
          </span>
        </div>
      }
    >
      <QrGeneratorClient />
    </Suspense>
  );
}
