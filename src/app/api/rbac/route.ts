import { NextRequest, NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { requireAuth, requireRoles } from "@/lib/auth";
import {
  getLiveRbacMatrixWithMeta,
  resetRbacMatrixToDefault,
  saveRbacMatrixToDb,
} from "@/lib/rbac-server";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    await requireAuth();
    const data = await getLiveRbacMatrixWithMeta();
    return NextResponse.json({ ok: true, ...data });
  } catch (err: any) {
    return NextResponse.json(
      { ok: false, message: err?.message || "Unauthorized" },
      { status: 401 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const admin = await requireRoles(["Admin"]);
    const body = await request.json();
    const actorLabel = `${admin.fullName} (${admin.username})`;

    if (body?.action === "reset") {
      const reset = await resetRbacMatrixToDefault(actorLabel);
      revalidatePath("/", "layout");
      revalidatePath("/settings");
      return NextResponse.json({ ok: true, ...reset });
    }

    const saved = await saveRbacMatrixToDb(body?.matrix || {}, actorLabel);
    revalidatePath("/", "layout");
    revalidatePath("/settings");
    return NextResponse.json({ ok: true, ...saved });
  } catch (err: any) {
    return NextResponse.json(
      { ok: false, message: err?.message || "Forbidden" },
      { status: 403 }
    );
  }
}
