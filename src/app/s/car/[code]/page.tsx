import YardCarScanView from "@/components/yard-practice/YardCarScanView";

export const dynamic = "force-dynamic";

export default async function YardCarQrScanPage({
  params,
}: {
  params: Promise<{ code: string }>;
}) {
  const { code } = await params;
  const cleanCode = decodeURIComponent((code || "").trim());

  return <YardCarScanView qrCode={cleanCode} />;
}
