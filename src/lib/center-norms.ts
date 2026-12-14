// Định mức riêng theo Trung tâm (Đại Phát / Tiến Thành) cho từng hạng.
// Giá trị 0 nghĩa là "dùng mức chung" (App_CauHinh_Khoa) hoặc "không giới hạn riêng".

export const CENTER_NORM_CENTERS = ["Đại Phát", "Tiến Thành"] as const;
export type CenterNormCenter = (typeof CENTER_NORM_CENTERS)[number];

// Các hạng đang có định mức riêng theo trung tâm
export const CENTER_NORM_HANGS = ["D2"] as const;

export type CenterNormRow = {
  trungTam: string;
  hang: string;
  soHocVienTrenXe: number; // Định mức HV / 1 xe & 1 GV
  luuLuongToiDa: number; // Lưu lượng đào tạo tối đa của hạng tại trung tâm (0 = không giới hạn riêng)
  hocPhi: number; // Học phí chuẩn riêng (0 = dùng học phí chung)
  updatedAt?: string | null;
  updatedBy?: string | null;
};

export const DEFAULT_CENTER_NORMS: CenterNormRow[] = [
  { trungTam: "Đại Phát", hang: "D2", soHocVienTrenXe: 8, luuLuongToiDa: 40, hocPhi: 0 },
  { trungTam: "Tiến Thành", hang: "D2", soHocVienTrenXe: 8, luuLuongToiDa: 40, hocPhi: 0 },
];

export function normalizeCenterName(trungTam?: string | null): CenterNormCenter {
  return String(trungTam || "").toLowerCase().includes("tiến thành") ? "Tiến Thành" : "Đại Phát";
}
