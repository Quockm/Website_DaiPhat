import { NextRequest, NextResponse } from "next/server";
import { getDbConnection } from "@/lib/db";
import { requireRoles } from "@/lib/auth";
import bcrypt from "bcryptjs";
import sql from "mssql";

export async function POST(req: NextRequest) {
  try {
    const session = await requireRoles(["Admin", "Đào tạo", "Lưu trữ"]);
    const body = await req.json();
    const ids: number[] = Array.isArray(body.ids)
      ? body.ids.map(Number).filter((n: number) => n > 0)
      : body.id
        ? [Number(body.id)]
        : [];

    if (ids.length === 0) {
      return NextResponse.json(
        { success: false, error: "Chưa chọn bản ghi cần reset" },
        { status: 400 }
      );
    }

    const isAdmin = session.role === "Admin";

    if (!isAdmin) {
      const password = String(body.password || "");
      if (!password) {
        return NextResponse.json(
          { success: false, error: "Vui lòng nhập mật khẩu tài khoản để xác nhận cấp in lại!" },
          { status: 401 }
        );
      }
      const userPool = await getDbConnection(process.env.SQL_DATABASE || "dp_system");
      const userRes = await userPool
        .request()
        .input("ID", sql.Int, session.id)
        .query("SELECT PasswordHash FROM App_Users WHERE ID = @ID AND IsActive = 1");
      const userRow = userRes.recordset[0];
      const validPass = userRow ? await bcrypt.compare(password, userRow.PasswordHash) : false;
      if (!validPass) {
        return NextResponse.json(
          { success: false, error: "Mật khẩu xác nhận không chính xác!" },
          { status: 401 }
        );
      }
    }

    const pool = await getDbConnection("DP_SH_System");
    const request = pool.request();
    const placeholders = ids.map((val, i) => {
      const pName = `id${i}`;
      request.input(pName, sql.Int, val);
      return `@${pName}`;
    });

    await request.query(
      `DELETE FROM DP_SH_System.dbo.print_logs WHERE id IN (${placeholders.join(",")})`
    );

    return NextResponse.json({
      success: true,
      message: `Đã cấp phép in lại cho ${ids.length} bản ghi.`,
    });
  } catch (error: any) {
    console.error("Reset print log error:", error);
    return NextResponse.json(
      { success: false, error: error?.message || "Không có quyền thực hiện." },
      { status: 403 }
    );
  }
}
