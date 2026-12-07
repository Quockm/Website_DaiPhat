import { Suspense } from "react";
import { Loader2 } from "lucide-react";
import NasExplorerClient from "./NasExplorerClient";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Ổ NAS - Lưu trữ & Backup | Đại Phát",
};

export default function NasPage() {
  return (
    <Suspense
      fallback={
        <div className="flex items-center justify-center py-24 text-slate-400 gap-2.5">
          <Loader2 className="w-6 h-6 animate-spin text-indigo-600" />
          <span className="text-sm font-medium text-slate-600">
            Đang kết nối tới ổ đĩa Synology NAS...
          </span>
        </div>
      }
    >
      <NasExplorerClient />
    </Suspense>
  );
}
