"use server";

import sql from "mssql";
import { getDbConnection } from "@/lib/db";
import bcrypt from "bcryptjs";
import { revalidatePath } from "next/cache";
import { invalidateUserSessionCache, requireRoles } from "@/lib/auth";
import { normalizeRole, ROLE_META, ROLES } from "@/lib/permissions";
import {
  getDefaultUserNotificationFlags,
  parseUserNotificationFlags,
  type UserNotificationFlags,
} from "@/lib/notification-prefs";
import { invalidateUserNotificationFlagsCache } from "@/lib/notification-prefs-server";

async function ensureUsersColumns(pool: sql.ConnectionPool) {
  await pool.request().query(`
    IF COL_LENGTH('App_Users', 'BoPhanNhap') IS NULL
    ALTER TABLE App_Users ADD BoPhanNhap NVARCHAR(100) NULL;

    IF COL_LENGTH('App_Users', 'NotifConfigJson') IS NULL
    ALTER TABLE App_Users ADD NotifConfigJson NVARCHAR(400) NULL;
  `);
}

export async function getUsers() {
  try {
    await requireRoles(["Admin"]);
    const pool = await getDbConnection(process.env.SQL_DATABASE || "dp_system");
    await ensureUsersColumns(pool);
    const result = await pool.request().query(`
      SELECT ID, Username, FullName, Role, BoPhanNhap, NotifConfigJson, IsActive, CreatedAt
      FROM App_Users
      ORDER BY IsActive DESC, ID ASC
    `);
    return result.recordset.map((r: any) => ({
      ...r,
      notifFlags: parseUserNotificationFlags(
        r.NotifConfigJson,
        r.Role,
        r.Username,
        r.FullName
      ),
    }));
  } catch (err) {
    console.error("Error getUsers:", err);
    return [];
  }
}

export async function createUser(formData: FormData) {
  try {
    await requireRoles(["Admin"]);

    const username = (formData.get("username") as string)?.trim();
    const password = formData.get("password") as string;
    const fullName = (formData.get("fullName") as string)?.trim();
    const rawRole = (formData.get("role") as string)?.trim();
    const role = normalizeRole(rawRole);
    const rawBoPhan = ((formData.get("boPhanNhap") as string) || "").trim();

    if (!username || !password || !fullName || !role) {
      return { success: false, error: "Vui lòng nhập đầy đủ thông tin!" };
    }

    if (!/^[a-zA-Z0-9._-]{3,50}$/.test(username)) {
      return {
        success: false,
        error: "Tên đăng nhập gồm 3–50 ký tự chữ không dấu, số, dấu chấm, gạch ngang hoặc gạch dưới.",
      };
    }

    if (password.length < 6) {
      return {
        success: false,
        error: "Mật khẩu phải có tối thiểu 6 ký tự!",
      };
    }

    if (!(ROLES as readonly string[]).includes(role)) {
      return { success: false, error: "Nhóm quyền không hợp lệ!" };
    }

    const boPhanNhap =
      rawBoPhan || ROLE_META[role]?.defaultBoPhan || "Văn phòng";

    const pool = await getDbConnection(process.env.SQL_DATABASE || "dp_system");
    await ensureUsersColumns(pool);

    const check = await pool
      .request()
      .input("Username", sql.NVarChar(100), username)
      .query(`SELECT ID FROM App_Users WHERE Username = @Username`);
    if (check.recordset.length > 0) {
      return { success: false, error: "Tên đăng nhập đã tồn tại!" };
    }

    const hash = await bcrypt.hash(password, 10);
    const defaultNotifJson = JSON.stringify(
      getDefaultUserNotificationFlags(role, username, fullName)
    );

    await pool
      .request()
      .input("Username", sql.NVarChar(100), username)
      .input("PasswordHash", sql.NVarChar(255), hash)
      .input("FullName", sql.NVarChar(150), fullName)
      .input("Role", sql.NVarChar(50), role)
      .input("BoPhanNhap", sql.NVarChar(100), boPhanNhap)
      .input("NotifConfigJson", sql.NVarChar(400), defaultNotifJson)
      .query(`
        INSERT INTO App_Users (Username, PasswordHash, FullName, Role, BoPhanNhap, NotifConfigJson, IsActive)
        VALUES (@Username, @PasswordHash, @FullName, @Role, @BoPhanNhap, @NotifConfigJson, 1)
      `);

    revalidatePath("/settings");
    return { success: true };
  } catch (err: any) {
    console.error("Error createUser:", err);
    return { success: false, error: err?.message || "Không thể tạo tài khoản." };
  }
}

export async function updateUserDepartmentAndRole(
  id: number,
  rawRole: string,
  boPhanNhap: string
) {
  try {
    const session = await requireRoles(["Admin"]);
    const role = normalizeRole(rawRole);

    if (!(ROLES as readonly string[]).includes(role)) {
      return { success: false, error: "Nhóm quyền không hợp lệ!" };
    }

    if (session.id === id && role !== "Admin") {
      return {
        success: false,
        error: "Không thể tự hạ quyền Admin của chính tài khoản đang đăng nhập!",
      };
    }

    const pool = await getDbConnection(process.env.SQL_DATABASE || "dp_system");
    await ensureUsersColumns(pool);

    const existingRes = await pool
      .request()
      .input("ID", sql.Int, id)
      .query("SELECT Username, FullName FROM App_Users WHERE ID = @ID");
    const existingRow = existingRes.recordset[0];
    const nextNotifJson = JSON.stringify(
      getDefaultUserNotificationFlags(
        role,
        existingRow?.Username,
        existingRow?.FullName
      )
    );

    await pool
      .request()
      .input("ID", sql.Int, id)
      .input("Role", sql.NVarChar(50), role)
      .input(
        "BoPhanNhap",
        sql.NVarChar(100),
        (boPhanNhap || "").trim() || ROLE_META[role]?.defaultBoPhan || "Văn phòng"
      )
      .input("NotifConfigJson", sql.NVarChar(400), nextNotifJson)
      .query(`
        UPDATE App_Users
        SET Role = @Role, BoPhanNhap = @BoPhanNhap, NotifConfigJson = @NotifConfigJson
        WHERE ID = @ID
      `);

    invalidateUserSessionCache(id);
    invalidateUserNotificationFlagsCache(id);
    revalidatePath("/settings");
    return { success: true };
  } catch (err: any) {
    console.error("Error updateUserDepartmentAndRole:", err);
    return { success: false, error: err?.message || "Không thể cập nhật quyền." };
  }
}

export async function updateUserNotificationFlags(
  id: number,
  flags: UserNotificationFlags
) {
  try {
    await requireRoles(["Admin"]);
    const sanitized: UserNotificationFlags = {
      car: Boolean(flags.car),
      teacher: Boolean(flags.teacher),
      courseExam: Boolean(flags.courseExam),
      zalo: Boolean(flags.zalo),
    };

    const pool = await getDbConnection(process.env.SQL_DATABASE || "dp_system");
    await ensureUsersColumns(pool);
    await pool
      .request()
      .input("ID", sql.Int, id)
      .input("NotifConfigJson", sql.NVarChar(400), JSON.stringify(sanitized))
      .query(`
        UPDATE App_Users
        SET NotifConfigJson = @NotifConfigJson
        WHERE ID = @ID
      `);

    invalidateUserNotificationFlagsCache(id);
    revalidatePath("/settings");
    return { success: true, flags: sanitized };
  } catch (err: any) {
    console.error("Error updateUserNotificationFlags:", err);
    return {
      success: false,
      error: err?.message || "Không thể cập nhật cấu hình thông báo.",
    };
  }
}

export async function toggleUserActive(id: number, isActive: boolean) {
  try {
    const session = await requireRoles(["Admin"]);
    if (session.id === id && !isActive) {
      return {
        success: false,
        error: "Không thể tự khóa tài khoản Admin đang đăng nhập!",
      };
    }

    const pool = await getDbConnection(process.env.SQL_DATABASE || "dp_system");
    await pool
      .request()
      .input("ID", sql.Int, id)
      .input("IsActive", sql.Bit, isActive ? 1 : 0)
      .query(`UPDATE App_Users SET IsActive = @IsActive WHERE ID = @ID`);

    invalidateUserSessionCache(id);
    revalidatePath("/settings");
    return { success: true };
  } catch (err: any) {
    console.error("Error toggleUserActive:", err);
    return { success: false, error: err?.message || "Không thể thay đổi trạng thái." };
  }
}

export async function resetUserPassword(id: number, newPassword: string) {
  try {
    await requireRoles(["Admin"]);
    if (!newPassword || newPassword.length < 6) {
      return {
        success: false,
        error: "Mật khẩu mới phải có tối thiểu 6 ký tự!",
      };
    }

    const hash = await bcrypt.hash(newPassword, 10);
    const pool = await getDbConnection(process.env.SQL_DATABASE || "dp_system");
    await pool
      .request()
      .input("ID", sql.Int, id)
      .input("PasswordHash", sql.NVarChar(255), hash)
      .query(`UPDATE App_Users SET PasswordHash = @PasswordHash WHERE ID = @ID`);

    invalidateUserSessionCache(id);
    revalidatePath("/settings");
    return { success: true };
  } catch (err: any) {
    console.error("Error resetUserPassword:", err);
    return { success: false, error: err?.message || "Không thể đặt lại mật khẩu." };
  }
}
