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
  } catch (error: any) {
    console.error("Error deleting document file:", error);
    return NextResponse.json({ error: "Xóa file thất bại." }, { status: 500 });
  }
}
