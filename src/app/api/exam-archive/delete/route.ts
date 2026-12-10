import { NextRequest, NextResponse } from "next/server";
import { deleteStorageFile } from "@/lib/storage";

export async function DELETE(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const fileId = searchParams.get("fileId");

    if (!fileId) {
      return NextResponse.json({ error: "Missing fileId" }, { status: 400 });
    }

    await deleteStorageFile(fileId);
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Exam archive delete error:", error);
    return NextResponse.json({ error: "Xóa tệp thất bại." }, { status: 500 });
  }
}
