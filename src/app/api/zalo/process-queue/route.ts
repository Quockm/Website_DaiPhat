import { NextResponse } from "next/server";
import crypto from "crypto";
import sql from "mssql";
import { getDbConnection } from "@/lib/db";
import {
  getValidZaloAccessToken,
  refreshZaloToken,
  buildSanitizedTemplateData,
} from "@/actions/zalo";
import { runCourseGroupAutoLifecycle } from "@/actions/zalo-groups";

const GROUP_SYNC_INTERVAL_MS = 15 * 60 * 1000;
let lastGroupLifecycleSyncAt = 0;

async function maybeRunGroupLifecycle() {
  const now = Date.now();
  if (now - lastGroupLifecycleSyncAt < GROUP_SYNC_INTERVAL_MS) {
    return null;
  }
  lastGroupLifecycleSyncAt = now;
  try {
    const res = await runCourseGroupAutoLifecycle({ dryRun: false });
    if (res.createdCount > 0 || res.closedCount > 0 || res.errors.length > 0) {
      return {
        createdCount: res.createdCount,
        closedCount: res.closedCount,
        errors: res.errors,
      };
    }
    return null;
  } catch (err: any) {
    console.error("[ZaloWorker] Group lifecycle error:", err?.message || err);
    return { createdCount: 0, closedCount: 0, errors: [err?.message || "Unknown"] };
  }
}

/**
 * GET /api/zalo/process-queue
 *
 * Xử lý hàng đợi ZNS đến hạn (dùng chung cho Ô tô GĐ2, Nhắc lịch thi TN/SH hẹn trước 1-3 ngày, Thông báo trúng tuyển hẹn giờ):
 * - Tự động kiểm tra và làm mới Access Token bằng Refresh Token khi hết hạn 25 giờ
 * - Đọc đúng TemplateID & PayloadJson (đầy đủ ngay_bat_dau, ngay_ket_thuc, cccd...)
 * - Cập nhật trạng thái Sent/Failed và ghi log vào ZaloZNS_History
 */
export async function GET(request: Request) {
  const authHeader = request.headers.get("x-worker-secret") || "";
  const workerSecret = process.env.WORKER_SECRET || "";

  const isValidSecret =
    workerSecret.length > 0 &&
    authHeader.length === workerSecret.length &&
    crypto.timingSafeEqual(Buffer.from(authHeader), Buffer.from(workerSecret));

  if (!isValidSecret) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const pool = await getDbConnection(process.env.SQL_DATABASE || "dp_system");

    const dueItemsResult = await pool.request().query(`
      SELECT
        ID, StudentName, CCCD, Phone, CourseName, CourseType, Stage,
        ScheduledTime, Status, TemplateID, CampaignType, TeacherName, PayloadJson
      FROM ZaloZNS_Queue
      WHERE Status = 'Pending'
        AND ScheduledTime <= GETDATE()
      ORDER BY ScheduledTime ASC
    `);

    const dueItems = dueItemsResult.recordset;

    if (dueItems.length === 0) {
      const groupSync = await maybeRunGroupLifecycle();
      return NextResponse.json({
        success: true,
        message: "Không có tin nhắn nào trong hàng đợi cần gửi.",
        processed: 0,
        ...(groupSync ? { groupSync } : {}),
      });
    }

    const configResult = await pool.request().query(`
      SELECT TOP 1 TemplateID_Oto_Stage2
      FROM ZaloZNS_Config
      ORDER BY ID ASC
    `);
    const config = configResult.recordset[0];

    const tokenState = await getValidZaloAccessToken();
    if (!tokenState.token) {
      return NextResponse.json(
        {
          success: false,
          error:
            tokenState.error ||
            "Chưa cấu hình hoặc không thể làm mới Zalo Access Token.",
          processed: 0,
        },
        { status: 500 }
      );
    }

    let activeToken = tokenState.token;
    const results = { sent: 0, failed: 0, errors: [] as string[] };

    for (const item of dueItems) {
      try {
        let phone = (item.Phone || "").replace(/\D/g, "");
        if (phone.startsWith("0")) {
          phone = "84" + phone.substring(1);
        }

        if (!phone || phone.length < 10) {
          throw new Error(`Số điện thoại không hợp lệ: ${item.Phone}`);
        }

        const tplId = String(
          item.TemplateID || config?.TemplateID_Oto_Stage2 || "591528"
        ).trim();

        let rawData: Record<string, any> = {
          ten_hoc_vien: item.StudentName || "",
          cccd: item.CCCD || "",
          hang: item.CourseType || "",
          ten_khoa_hoc: item.CourseName || "",
        };

        if (item.PayloadJson) {
          try {
            const parsed = JSON.parse(item.PayloadJson);
            rawData = { ...rawData, ...parsed };
          } catch {
            // giữ rawData cơ bản
          }
        }

        const templateData = await buildSanitizedTemplateData(tplId, rawData);
        const zaloBody = {
          phone,
          template_id: tplId,
          template_data: templateData,
        };

        let zaloRes = await fetch(
          "https://business.openapi.zalo.me/message/template",
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              access_token: activeToken,
            },
            body: JSON.stringify(zaloBody),
          }
        );

        let zaloData = await zaloRes.json();

        if (zaloData.error === -216 || zaloData.error === -124) {
          const refreshed = await refreshZaloToken();
          if (refreshed.success && refreshed.accessToken) {
            activeToken = refreshed.accessToken;
            zaloRes = await fetch(
              "https://business.openapi.zalo.me/message/template",
              {
                method: "POST",
                headers: {
                  "Content-Type": "application/json",
                  access_token: activeToken,
                },
                body: JSON.stringify(zaloBody),
              }
            );
            zaloData = await zaloRes.json();
          }
        }

        const isSuccess = zaloData.error === 0;
        const statusMsg = isSuccess
          ? "Thành công"
          : `Mã lỗi ${zaloData.error}: ${zaloData.message || "Không xác định"}`;

        await pool
          .request()
          .input("ID", sql.Int, item.ID)
          .input("Status", sql.NVarChar(50), isSuccess ? "Sent" : "Failed")
          .input("ErrorDetail", sql.NVarChar(sql.MAX), isSuccess ? null : statusMsg)
          .query(`
            UPDATE ZaloZNS_Queue
            SET Status = @Status,
                ErrorDetail = @ErrorDetail,
                UpdatedAt = GETDATE()
            WHERE ID = @ID
          `);

        await pool
          .request()
          .input(
            "CampaignType",
            sql.NVarChar(50),
            item.CampaignType || "OTO_GD2"
          )
          .input("StudentName", sql.NVarChar(255), item.StudentName || "")
          .input("CCCD", sql.NVarChar(50), item.CCCD || "")
          .input("Phone", sql.NVarChar(50), item.Phone || "")
          .input("CourseName", sql.NVarChar(255), item.CourseName || "")
          .input(
            "Status",
            sql.NVarChar(50),
            isSuccess ? "Thành công" : "Thất bại"
          )
          .input("ErrorDetail", sql.NVarChar(sql.MAX), statusMsg)
          .input("TemplateID", sql.NVarChar(50), tplId)
          .input("TeacherName", sql.NVarChar(255), item.TeacherName || "")
          .input(
            "PayloadJson",
            sql.NVarChar(sql.MAX),
            JSON.stringify(zaloBody)
          )
          .query(`
            INSERT INTO ZaloZNS_History
            (CampaignType, StudentName, CCCD, Phone, CourseName, SentTime, Status, ErrorDetail, TemplateID, TeacherName, PayloadJson)
            VALUES (@CampaignType, @StudentName, @CCCD, @Phone, @CourseName, GETDATE(), @Status, @ErrorDetail, @TemplateID, @TeacherName, @PayloadJson)
          `);

        if (isSuccess) {
          results.sent++;
        } else {
          results.failed++;
          results.errors.push(
            `ID ${item.ID} (${item.StudentName}): ${statusMsg}`
          );
        }
      } catch (itemErr: any) {
        console.error(
          `[ZaloWorker] Error processing queue item ID ${item.ID}:`,
          itemErr
        );
        results.failed++;
        results.errors.push(
          `ID ${item.ID} (${item.StudentName}): ${itemErr.message}`
        );

        try {
          await pool
            .request()
            .input("ID", sql.Int, item.ID)
            .input("ErrorDetail", sql.NVarChar(sql.MAX), itemErr.message)
            .query(`
              UPDATE ZaloZNS_Queue
              SET Status = 'Failed',
                  ErrorDetail = @ErrorDetail,
                  UpdatedAt = GETDATE()
              WHERE ID = @ID
            `);
        } catch (_) {
          /* bỏ qua */
        }
      }
    }

    const groupSync = await maybeRunGroupLifecycle();

    return NextResponse.json({
      success: true,
      message: `Đã xử lý ${dueItems.length} tin nhắn trong hàng đợi.`,
      processed: dueItems.length,
      sent: results.sent,
      failed: results.failed,
      errors: results.errors.length > 0 ? results.errors : undefined,
      ...(groupSync ? { groupSync } : {}),
    });
  } catch (err: any) {
    console.error("[ZaloWorker] Fatal error in process-queue API:", err);
    return NextResponse.json(
      { success: false, error: "Lỗi xử lý hàng đợi ZNS." },
      { status: 500 }
    );
  }
}
