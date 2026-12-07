import { NextResponse } from "next/server";

export async function GET() {
  return NextResponse.json(
    {
      success: false,
      error: "Chức năng nhập điểm nhanh đã ngừng sử dụng. Vui lòng cập nhật kết quả từ File Excel KQSH.",
    },
    { status: 410 }
  );
}

export async function POST() {
  return NextResponse.json(
    {
      success: false,
      error: "Chức năng nhập điểm nhanh đã ngừng sử dụng. Vui lòng cập nhật kết quả từ File Excel KQSH.",
    },
    { status: 410 }
  );
}
