import { normalizeRole } from "@/lib/permissions";

export interface UserNotificationFlags {
  car: boolean;
  teacher: boolean;
  courseExam: boolean;
  zalo: boolean;
}

function foldVietnameseAscii(raw?: string | null): string {
  return String(raw || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");
}

export function isLeHaMyAccount(
  username?: string | null,
  fullName?: string | null
): boolean {
  const uname = String(username || "").trim().toLowerCase();
  if (uname === "lehamy") return true;
  return foldVietnameseAscii(fullName) === "le ha my";
}

export function getDefaultUserNotificationFlags(
  rawRole?: string | null,
  username?: string | null,
  fullName?: string | null
): UserNotificationFlags {
  const role = normalizeRole(rawRole);

  switch (role) {
    case "Admin":
      return { car: true, teacher: true, courseExam: true, zalo: true };
    case "Ban Giám đốc":
      return { car: true, teacher: true, courseExam: true, zalo: false };
    case "Đào tạo":
    case "Đào tạo - Tuyển sinh":
      return {
        car: true,
        teacher: true,
        courseExam: true,
        zalo: isLeHaMyAccount(username, fullName),
      };
    case "Tuyển sinh Văn phòng":
    case "Tuyển sinh Sân":
      return { car: false, teacher: false, courseExam: true, zalo: true };
    case "Nhân sự":
      return { car: false, teacher: true, courseExam: false, zalo: false };
    case "Đội xe":
      return { car: true, teacher: false, courseExam: false, zalo: false };
    case "Khảo thí":
    case "Kế toán":
      return { car: false, teacher: false, courseExam: true, zalo: false };
    case "Tư vấn":
      return { car: false, teacher: false, courseExam: false, zalo: true };
    case "Tiến Thành (Ô tô)":
    case "Lưu trữ":
    default:
      return { car: false, teacher: false, courseExam: false, zalo: false };
  }
}

export function parseUserNotificationFlags(
  rawJson: string | null | undefined,
  rawRole?: string | null,
  username?: string | null,
  fullName?: string | null
): UserNotificationFlags {
  const defaults = getDefaultUserNotificationFlags(rawRole, username, fullName);
  if (!rawJson || typeof rawJson !== "string" || !rawJson.trim()) {
    return defaults;
  }

  try {
    const parsed = JSON.parse(rawJson);
    if (!parsed || typeof parsed !== "object") {
      return defaults;
    }
    return {
      car: typeof parsed.car === "boolean" ? parsed.car : defaults.car,
      teacher:
        typeof parsed.teacher === "boolean" ? parsed.teacher : defaults.teacher,
      courseExam:
        typeof parsed.courseExam === "boolean"
          ? parsed.courseExam
          : defaults.courseExam,
      zalo: typeof parsed.zalo === "boolean" ? parsed.zalo : defaults.zalo,
    };
  } catch {
    return defaults;
  }
}
