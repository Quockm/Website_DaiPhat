import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { getOrCreateYardShareToken } from "@/actions/yard-practice/yard-share.actions";

export const dynamic = "force-dynamic";

export default async function YardCarQrScanPage({
  params,
}: {
  params: Promise<{ code: string }>;
}) {
  const { code } = await params;
  const cleanCode = encodeURIComponent((code || "").trim());

  // 1. Nếu thiết bị đang đăng nhập hệ thống -> Mở thẳng trang Thuê xe tập sân kèm Popup chọn GV Check-in / Check-out
  const session = await getSession();
  if (session) {
    redirect(`/yard-practice?scan_qr=${cleanCode}`);
  }

  // 2. Nếu chưa đăng nhập nội bộ (VD Giáo viên quét bằng điện thoại ngoài sân) -> Mở thẳng Bảng Lịch Tập Sân chia sẻ kèm Popup chọn GV Check-in / Check-out
  const share = await getOrCreateYardShareToken();
  if (share.success && share.token) {
    redirect(
      `/share/yard-practice?token=${encodeURIComponent(
        share.token
      )}&scan_qr=${cleanCode}`
    );
  }

  redirect(`/yard-practice?scan_qr=${cleanCode}`);
}
