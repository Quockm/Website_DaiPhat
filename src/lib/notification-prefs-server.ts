import sql from "mssql";
import { getDbConnection } from "@/lib/db";
import {
  getDefaultUserNotificationFlags,
  parseUserNotificationFlags,
  type UserNotificationFlags,
} from "@/lib/notification-prefs";

const CACHE_TTL_MS = 15_000;
const notifFlagsCache = new Map<
  number,
  { at: number; flags: UserNotificationFlags }
>();

let notifColumnReady = false;

export function invalidateUserNotificationFlagsCache(userId?: number) {
  if (typeof userId === "number") {
    notifFlagsCache.delete(userId);
  } else {
    notifFlagsCache.clear();
  }
}

async function ensureNotifConfigColumn(pool: sql.ConnectionPool): Promise<void> {
  if (notifColumnReady) return;
  await pool.request().query(`
    IF COL_LENGTH('App_Users', 'NotifConfigJson') IS NULL
    ALTER TABLE App_Users ADD NotifConfigJson NVARCHAR(400) NULL
  `);
  notifColumnReady = true;
}

export async function getLiveUserNotificationFlags(
  session:
    | { id: number; role: string; username: string; fullName?: string }
    | null
    | undefined
): Promise<UserNotificationFlags> {
  if (!session?.id) {
    return { car: false, teacher: false, courseExam: false, zalo: false };
  }

  const now = Date.now();
  const cached = notifFlagsCache.get(session.id);
  if (cached && now - cached.at < CACHE_TTL_MS) {
    return cached.flags;
  }

  try {
    const pool = await getDbConnection(process.env.SQL_DATABASE || "dp_system");
    await ensureNotifConfigColumn(pool);

    const res = await pool
      .request()
      .input("ID", sql.Int, session.id)
      .query(`
        SELECT Role, Username, FullName, NotifConfigJson
        FROM App_Users
        WHERE ID = @ID
      `);

    const row = res.recordset[0];
    const flags = row
      ? parseUserNotificationFlags(
          row.NotifConfigJson,
          row.Role,
          row.Username,
          row.FullName
        )
      : getDefaultUserNotificationFlags(
          session.role,
          session.username,
          session.fullName
        );

    notifFlagsCache.set(session.id, { at: now, flags });
    return flags;
  } catch (err) {
    console.warn("[NotifPrefs] Không thể đọc cấu hình thông báo user:", err);
    return getDefaultUserNotificationFlags(
      session.role,
      session.username,
      session.fullName
    );
  }
}
