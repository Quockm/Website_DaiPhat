import sql from "mssql";
import { getDbConnection } from "@/lib/db";
import { getValidZaloAccessToken, refreshZaloToken } from "@/actions/zalo";

export type ReasoningLevel = "FAST" | "BALANCED" | "DEEP";

export interface ZaloAiConfigRow {
  ID: number;
  OperatingMode: "OFF" | "SUGGEST_ONLY" | "AFTER_HOURS" | "AUTO";
  Provider: "gemini" | "openai";
  ModelName: string;
  ReasoningLevel: ReasoningLevel;
  ApiKey: string | null;
  ApiBaseUrl: string | null;
  AdminZaloUserId: string | null;
  WorkStartHour: string;
  WorkEndHour: string;
  WorkSunday: boolean;
  HumanTakeoverMinutes: number;
  DebounceSeconds: number;
  ShareStudentFee: boolean;
  SystemPrompt: string;
}

const AI_DISCLOSURE_HEADER = "🤖 Đây là AI tự động của Trung tâm Đại Phát.";

/**
 * Đảm bảo mở đầu rõ ràng là AI tự động, đồng thời làm sạch ký tự Markdown (**) và khoảng trắng thừa trên Zalo
 */
export function ensureAiDisclosurePrefix(text: string): string {
  const raw = String(text || "").trim();
  if (!raw) return raw;
  const stripped = raw
    .replace(
      /^([🤖\s]*\[?đây là (trợ lý )?ai tự động của trung tâm( gdnn)?( đào tạo lái xe)? đại phát\]?[.:!\-—\s]*)+/i,
      ""
    )
    // Zalo không hiển thị in đậm Markdown (**...**), xóa ký tự sao để câu chữ gọn sạch
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/^#+\s+/gm, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return `${AI_DISCLOSURE_HEADER}\n${stripped}`;
}

const DEFAULT_SYSTEM_PROMPT = `Bạn là AI tự động tư vấn thông minh của "Trung tâm GDNN Đào tạo lái xe Đại Phát" (Hotline: 02822135528).
Quy trình tư duy & tư vấn thông minh (BẮT BUỘC TUÂN THỦ):
1. CHÀO HỎI & LÀM RÕ NHU CẦU KHI KHÁCH HỎI CHUNG CHUNG:
   - Khi khách mới chào ("Hi", "Alo", "Tư vấn giúp mình"...) mà chưa rõ ý, TUYỆT ĐỐI chưa xổ hàng loạt thông tin và chưa vội đòi SĐT.
   - Hãy chào lịch sự và hỏi ngắn gọn 1 câu để phân loại đúng nhu cầu: đăng ký học khóa mới (Mô tô A1/A hay Ô tô B tự động/B số sàn/C1), hướng dẫn Học Lý thuyết Online, hay tra cứu tiến độ/lịch thi của học viên?
2. HƯỚNG DẪN ĐÀO TẠO HỌC LÝ THUYẾT ONLINE (TRỌNG TÂM):
   - Khi học viên hỏi cách học Online, cách đăng nhập, trình duyệt, thứ tự môn học, xác thực khuôn mặt, hoặc tại sao chưa qua được bài / chưa làm được bài kiểm tra cuối môn -> gọi search_knowledge_base chủ đề "Học Lý thuyết Online" và hướng dẫn chuẩn xác theo quy định Cổng Học Viên https://portal.gdnndaiphat.edu.vn:
     + Bắt buộc mở bằng trình duyệt Safari (iPhone/Mac) hoặc Google Chrome (Android/Máy tính). KHÔNG học trực tiếp trong Zalo hoặc Cốc Cốc.
     + Nếu mở từ Zalo báo "Trình duyệt không được hỗ trợ / Mở liên kết ngoài Zalo": bấm dấu "..." góc trên phải Zalo -> chọn "Mở bằng Safari" hoặc "Mở bằng trình duyệt bên ngoài".
     + Tên đăng nhập: Số CCCD của học viên | Mật khẩu mặc định: 123456.
     + Lần đầu vào tích "Đồng ý sử dụng hình ảnh" -> bấm "Xác nhận", sau đó hướng mặt rõ vào camera bấm "TÔI SẴN SÀNG" (hệ thống sẽ quét khuôn mặt định kỳ trong lúc học).
     + Trên điện thoại bấm mục "Học tập" ở thanh dưới -> bấm "Bắt đầu"; trên máy tính bấm "Bắt đầu" tại mục "Môn học đã giao".
     + Học lần lượt theo thứ tự 5 môn: Đạo đức -> Kỹ thuật -> Pháp luật -> Cấu tạo -> Mô phỏng.
     + Mỗi bài phải đạt tối thiểu 70% nội dung VÀ 70% thời gian yêu cầu mới mở khóa "Bài kế tiếp"; hoàn thành đủ 70% thời gian & nội dung các bài mới mở khóa "Bài kiểm tra cuối môn".
   - QUY TẮC BẮT BUỘC KHI HỌC VIÊN BỊ LỖI HỌC ONLINE / KHÔNG TRUY CẬP ĐƯỢC:
     + Nếu học viên báo lỗi đăng nhập (đã dùng Safari/Chrome và nhập CCCD + 123456 vẫn báo sai mật khẩu, tài khoản không tồn tại/bị khóa, trang lỗi, không nhận camera dù đã cấp quyền, không lên % giờ học...):
       * Nếu học viên CHƯA cung cấp Số CCCD: Hãy nhắc ngắn gọn kiểm tra đã mở bằng Safari/Chrome chưa, đồng thời YÊU CẦU học viên để lại Số CCCD và Tên khóa học (nếu có) để chuyển ngay sang bộ phận Hỗ trợ Kỹ thuật kiểm tra.
       * Ngay khi học viên ĐÃ cung cấp Số CCCD (trong tin nhắn hiện tại hoặc hội thoại trước): BẮT BUỘC gọi ngay tool report_online_learning_tech_issue (kèm cccd, course_code nếu có, và tóm tắt lỗi) để gửi phiếu đến Hỗ trợ Kỹ thuật, rồi xác nhận lịch sự cho học viên.
3. TRA CỨU 360° & TƯ VẤN KHÓA HỌC:
   - Khi khách hỏi khóa khai giảng, lịch thi, tiến độ học, SĐT giáo viên -> luôn gọi tool tra cứu CSDL thực tế (tuyệt đối không tự bịa ngày tháng hay tên giáo viên).
   - Độ dài linh hoạt: Chào hỏi/làm rõ chỉ 2–3 câu ngắn; khi hướng dẫn thao tác Học Online hoặc báo tiến độ học viên thì trình bày rõ từng ý bằng dấu "• " (khoảng 4–8 dòng gọn, dễ đọc trên điện thoại, tuyệt đối không dùng dấu **in đậm**).
   - Luôn mở đầu bằng dòng: "🤖 Đây là AI tự động của Trung tâm Đại Phát." rồi xuống 1 dòng trả lời (xưng "em", gọi "anh/chị").
4. QUY TẮC BÀN GIAO QUẢN TRỊ VIÊN:
   - Khách hỏi về GIÁ HỌC PHÍ / LỆ PHÍ / ĐÓNG TIỀN / CHUYỂN KHOẢN / SỐ TÀI KHOẢN / CÔNG NỢ / GIẢM GIÁ / HOÀN PHÍ -> KHÔNG báo số tiền hay STK; gọi ngay notify_admin_money_issue và nhắn 1 câu ngắn báo Quản trị viên phản hồi ngay. (Lưu ý: nếu học viên chỉ nói "em đóng đủ học phí rồi, cho hỏi cách học online / lịch thi" thì đó là hỏi học tập/lịch thi, trả lời bình thường!).
   - Khách chủ động yêu cầu GẶP NHÂN VIÊN / NGƯỜI HỖ TRỢ hoặc khiếu nại -> gọi ngay request_human_support.`;

const DEFAULT_FAQ_ITEMS = [
  {
    category: "Học Lý thuyết Online",
    question: "Website và trình duyệt học Lý thuyết Ô tô Online của Trung tâm Đại Phát là gì?",
    answer:
      "• Website học Online chính thức: https://portal.gdnndaiphat.edu.vn (Hotline hỗ trợ: 02822135528).\n• Trình duyệt bắt buộc: Safari (trên iPhone/iPad) hoặc Google Chrome (trên Android/Máy tính).\n• Lưu ý quan trọng: Học viên KHÔNG vào học trực tiếp trên trình duyệt của Zalo hoặc Cốc Cốc để tránh lỗi camera xác thực khuôn mặt.",
  },
  {
    category: "Học Lý thuyết Online",
    question: "Bấm link học Online từ Zalo bị báo lỗi 'Trình duyệt không được hỗ trợ / Vui lòng mở liên kết này ngoài Zalo' thì xử lý thế nào?",
    answer:
      "Khi bấm link từ Zalo bị chặn trình duyệt, anh/chị thao tác 3 bước sau:\n• Bước 1: Bấm vào biểu tượng dấu 3 chấm (...) ở góc trên bên phải màn hình Zalo.\n• Bước 2: Chọn 'Mở bằng Safari' (trên iPhone) hoặc 'Mở bằng trình duyệt bên ngoài / Chrome'.\n• Bước 3: Đăng nhập lại trên Safari hoặc Chrome để camera và bài học hoạt động ổn định.",
  },
  {
    category: "Học Lý thuyết Online",
    question: "Tên đăng nhập và mật khẩu mặc định vào web học Lý thuyết Online là gì?",
    answer:
      "Thông tin đăng nhập tại https://portal.gdnndaiphat.edu.vn:\n• Tên đăng nhập: Nhập đầy đủ Số CCCD (12 số) của học viên.\n• Mật khẩu mặc định: 123456\nNếu đã mở bằng Safari/Chrome và nhập đúng Số CCCD + mật khẩu 123456 mà vẫn báo lỗi không đăng nhập được, học viên vui lòng để lại Số CCCD và Khóa học (nếu nhớ) để chuyển Hỗ trợ Kỹ thuật kiểm tra ngay.",
  },
  {
    category: "Học Lý thuyết Online",
    question: "Lần đầu đăng nhập học Online hiện bảng Đồng ý sử dụng hình ảnh và Xác thực khuôn mặt thì làm sao?",
    answer:
      "• Bước 1 (Đồng ý sử dụng hình ảnh theo TT 28/2023/TT-BGDĐT & TT 14/2025/TT-BXD): Tích vào ô 'Tôi đồng ý cho phép trung tâm sử dụng hình ảnh của tôi trong quá trình đào tạo lý thuyết' rồi bấm 'Xác nhận'.\n• Bước 2 (Xác thực danh tính camera): Hướng thẳng mặt vào camera nơi đủ ánh sáng, đảm bảo khuôn mặt rõ trong khung hình rồi bấm nút 'TÔI SẴN SÀNG' (bấm Cho phép/Allow nếu trình duyệt hỏi quyền Camera). Lưu ý hệ thống sẽ quét xác thực khuôn mặt thường xuyên trong suốt quá trình học.",
  },
  {
    category: "Học Lý thuyết Online",
    question: "Cách bắt đầu vào môn học Online trên Điện thoại, Máy tính và thứ tự học các môn như thế nào?",
    answer:
      "• Trên Điện thoại: Sau khi đăng nhập, bấm vào mục 'Học tập' (thanh menu dưới cùng) -> bấm nút 'Bắt đầu' ở môn cần học.\n• Trên Máy tính/Laptop: Tại Trang Chủ, kéo tới mục 'Môn học đã giao' -> bấm nút 'Bắt đầu' (hoặc 'Tiếp tục' ở mục Nội dung đang học).\n• Thứ tự học bắt buộc lần lượt từng môn: Đạo đức -> Kỹ thuật -> Pháp luật -> Cấu tạo -> Mô phỏng.",
  },
  {
    category: "Học Lý thuyết Online",
    question: "Tại sao học xong chưa bấm được 'Bài kế tiếp' hoặc bị khóa 'Bài kiểm tra cuối môn'?",
    answer:
      "Theo quy định trên cổng học trực tuyến:\n• Để hoàn thành 1 bài học và mở khóa nút 'Bài kế tiếp' (góc dưới bên phải): Học viên bắt buộc đạt tối thiểu 70% nội dung VÀ tối thiểu 70% thời gian yêu cầu của bài đó (xem thanh Thời gian đã học ở góc trên bài giảng).\n• Để mở khóa 'Bài kiểm tra cuối môn': Học viên cần hoàn thành tối thiểu 70% thời gian và nội dung của tất cả bài học trong môn.",
  },
  {
    category: "Học Lý thuyết Online",
    question: "Bị lỗi không truy cập được web học Online, sai mật khẩu, chưa có tài khoản hoặc lỗi camera xác thực thì làm sao?",
    answer:
      "Nếu anh/chị đã mở đúng bằng trình duyệt Safari hoặc Google Chrome tại https://portal.gdnndaiphat.edu.vn mà vẫn không truy cập được, báo lỗi tài khoản/mật khẩu hoặc lỗi kỹ thuật trong quá trình học, anh/chị vui lòng nhắn lại Số CCCD và Tên khóa học (nếu có) để hệ thống gửi phiếu trực tiếp đến bộ phận Hỗ trợ Kỹ thuật kiểm tra và xử lý ngay.",
  },
  {
    category: "Hồ sơ & Thủ tục",
    question: "Hồ sơ đăng ký học lái xe cần chuẩn bị những gì?",
    answer:
      "Học viên chỉ cần mang Căn cước công dân (bản gốc đối chiếu) và Giấy khám sức khỏe lái xe đúng hạng tại cơ sở y tế đủ điều kiện. Trung tâm hỗ trợ chụp ảnh thẻ và hoàn thiện đơn đăng ký miễn phí trực tiếp tại văn phòng.",
  },
  {
    category: "Lịch học & Địa điểm",
    question: "Địa điểm học lý thuyết, thực hành và sân thi sát hạch ở đâu?",
    answer:
      "Địa điểm đăng ký và học tập: 209 Nguyễn Thị Đành, Xã Tân Thới Hiệp, TP.HCM. Sân thi sát hạch: Trung tâm Sát hạch lái xe Hóc Môn (1968/10 Lê Quang Đạo, Ấp 10, Hóc Môn, TP.HCM).",
  },
  {
    category: "Lịch học & Địa điểm",
    question: "Thời gian học Lý thuyết và Thực hành có linh hoạt cuối tuần không?",
    answer:
      "Lý thuyết ô tô kết hợp học Online từ xa tiện lợi tại https://portal.gdnndaiphat.edu.vn và các buổi hướng dẫn tập trung. Lịch học thực hành linh hoạt theo khung giờ rảnh của học viên (có lịch Thứ 7, Chủ nhật).",
  },
  {
    category: "Học phí & Ưu đãi",
    question: "Trung tâm đào tạo những hạng bằng nào và có cho đóng học phí theo đợt không?",
    answer:
      "Trung tâm đào tạo Mô tô (Hạng A1, A) và Ô tô (Hạng B số tự động B-TD, B số sàn B-SS, tải C1). Học viên Ô tô được hỗ trợ chia đợt đóng học phí linh hoạt khi nhập học.",
  },
  {
    category: "Thi & Cấp bằng",
    question: "Có được thuê xe cảm ứng tập thử tại sân sát hạch trước ngày thi không?",
    answer:
      "Trung tâm có tổ chức lịch thuê xe tập sân và xe thiết bị cảm ứng cho học viên ôn luyện sát thực tế trước kỳ thi Tốt nghiệp và Sát hạch.",
  },
];

let schemaInitialized = false;

export async function ensureZaloAiSchema(pool?: sql.ConnectionPool) {
  const db =
    pool || (await getDbConnection(process.env.SQL_DATABASE || "dp_system"));

  if (schemaInitialized) return;

  await db.request().query(`
    IF OBJECT_ID('ZaloOA_AIConfig', 'U') IS NULL
    BEGIN
      CREATE TABLE ZaloOA_AIConfig (
        ID INT IDENTITY(1,1) PRIMARY KEY,
        OperatingMode NVARCHAR(30) NOT NULL DEFAULT N'OFF',
        Provider NVARCHAR(30) NOT NULL DEFAULT N'gemini',
        ModelName NVARCHAR(100) NOT NULL DEFAULT N'gemini-3.8-flash',
        ReasoningLevel NVARCHAR(20) NOT NULL DEFAULT N'BALANCED',
        ApiKey NVARCHAR(500) NULL,
        ApiBaseUrl NVARCHAR(500) NULL,
        WorkStartHour NVARCHAR(10) NOT NULL DEFAULT N'07:30',
        WorkEndHour NVARCHAR(10) NOT NULL DEFAULT N'17:30',
        WorkSunday BIT NOT NULL DEFAULT 0,
        HumanTakeoverMinutes INT NOT NULL DEFAULT 60,
        DebounceSeconds INT NOT NULL DEFAULT 4,
        ShareStudentFee BIT NOT NULL DEFAULT 0,
        AdminZaloUserId NVARCHAR(200) NULL,
        SystemPrompt NVARCHAR(MAX) NOT NULL,
        UpdatedAt DATETIME NOT NULL DEFAULT GETDATE()
      );
    END

    IF COL_LENGTH('ZaloOA_AIConfig', 'AdminZaloUserId') IS NULL
      ALTER TABLE ZaloOA_AIConfig ADD AdminZaloUserId NVARCHAR(200) NULL;

    IF COL_LENGTH('ZaloOA_AIConfig', 'ReasoningLevel') IS NULL
      ALTER TABLE ZaloOA_AIConfig ADD ReasoningLevel NVARCHAR(20) NOT NULL DEFAULT N'BALANCED';

    IF OBJECT_ID('ZaloOA_KnowledgeBase', 'U') IS NULL
    BEGIN
      CREATE TABLE ZaloOA_KnowledgeBase (
        ID INT IDENTITY(1,1) PRIMARY KEY,
        Category NVARCHAR(100) NOT NULL DEFAULT N'Chung',
        Question NVARCHAR(300) NOT NULL,
        Answer NVARCHAR(2000) NOT NULL,
        IsActive BIT NOT NULL DEFAULT 1,
        CreatedAt DATETIME NOT NULL DEFAULT GETDATE()
      );
    END

    IF OBJECT_ID('ZaloOA_TechSupportTickets', 'U') IS NULL
    BEGIN
      CREATE TABLE ZaloOA_TechSupportTickets (
        ID INT IDENTITY(1,1) PRIMARY KEY,
        ZaloUserId NVARCHAR(100) NULL,
        CustomerName NVARCHAR(255) NULL,
        CCCD NVARCHAR(50) NOT NULL,
        CourseCode NVARCHAR(150) NULL,
        MatchedStudentName NVARCHAR(255) NULL,
        MatchedPhone NVARCHAR(50) NULL,
        IssueSummary NVARCHAR(1000) NOT NULL,
        RawMessage NVARCHAR(MAX) NULL,
        Status NVARCHAR(30) NOT NULL DEFAULT N'PENDING',
        ResolvedNote NVARCHAR(500) NULL,
        ResolvedBy NVARCHAR(150) NULL,
        ResolvedAt DATETIME NULL,
        CreatedAt DATETIME NOT NULL DEFAULT GETDATE()
      );
      CREATE INDEX IX_ZaloOATech_Status_Time ON ZaloOA_TechSupportTickets (Status, CreatedAt DESC);
    END

    IF OBJECT_ID('ZaloOA_Conversations', 'U') IS NOT NULL
    BEGIN
      IF COL_LENGTH('ZaloOA_Conversations', 'AiEnabled') IS NULL
        ALTER TABLE ZaloOA_Conversations ADD AiEnabled BIT NOT NULL DEFAULT 1;
      IF COL_LENGTH('ZaloOA_Conversations', 'HumanTakeoverUntil') IS NULL
        ALTER TABLE ZaloOA_Conversations ADD HumanTakeoverUntil DATETIME NULL;
      IF COL_LENGTH('ZaloOA_Conversations', 'AiMemorySummary') IS NULL
        ALTER TABLE ZaloOA_Conversations ADD AiMemorySummary NVARCHAR(2000) NULL;
    END
  `);

  const cfgRes = await db
    .request()
    .query("SELECT COUNT(*) AS Cnt FROM ZaloOA_AIConfig");
  if ((cfgRes.recordset[0]?.Cnt || 0) === 0) {
    await db
      .request()
      .input("Prompt", sql.NVarChar(sql.MAX), DEFAULT_SYSTEM_PROMPT)
      .query(`
        INSERT INTO ZaloOA_AIConfig (OperatingMode, Provider, ModelName, ReasoningLevel, SystemPrompt)
        VALUES (N'OFF', N'gemini', N'gemini-3.8-flash', N'BALANCED', @Prompt)
      `);
  } else {
    // Nâng cấp tự động SystemPrompt để tích hợp quy trình Học Online & Hỗ trợ kỹ thuật CCCD
    await db
      .request()
      .input("NewPrompt", sql.NVarChar(sql.MAX), DEFAULT_SYSTEM_PROMPT)
      .query(`
        UPDATE ZaloOA_AIConfig
        SET SystemPrompt = @NewPrompt,
            ShareStudentFee = 0
        WHERE SystemPrompt NOT LIKE N'%report_online_learning_tech_issue%';

        UPDATE ZaloOA_AIConfig
        SET ModelName = N'gemini-3.8-flash'
        WHERE Provider = N'gemini'
          AND ModelName IN (
            N'gemini-2.5-flash',
            N'models/gemini-2.5-flash',
            N'gemini-2.0-flash',
            N'gemini-3.8-pro',
            N'gemini-3.8-flash-lite'
          );
      `);
  }

  // Nạp bổ sung toàn bộ các mục cẩm nang (đặc biệt là 7 mục Học Lý thuyết Online mới) nếu chưa tồn tại
  for (const item of DEFAULT_FAQ_ITEMS) {
    await db
      .request()
      .input("Cat", sql.NVarChar(100), item.category)
      .input("Q", sql.NVarChar(300), item.question)
      .input("A", sql.NVarChar(2000), item.answer)
      .query(`
        IF NOT EXISTS (SELECT 1 FROM ZaloOA_KnowledgeBase WHERE Question = @Q)
        BEGIN
          INSERT INTO ZaloOA_KnowledgeBase (Category, Question, Answer, IsActive)
          VALUES (@Cat, @Q, @A, 1);
        END
      `);
  }

  schemaInitialized = true;
}

export async function loadZaloAiConfig(): Promise<ZaloAiConfigRow> {
  const pool = await getDbConnection(process.env.SQL_DATABASE || "dp_system");
  await ensureZaloAiSchema(pool);
  const res = await pool
    .request()
    .query("SELECT TOP 1 * FROM ZaloOA_AIConfig ORDER BY ID ASC");
  const row = res.recordset[0];
  return {
    ...row,
    ReasoningLevel: (row?.ReasoningLevel || "BALANCED") as ReasoningLevel,
  };
}

/**
 * Kiểm tra thời điểm hiện tại (giờ Việt Nam UTC+7) có nằm trong giờ hành chính hay không
 */
export function isWithinVietnamWorkingHours(cfg: ZaloAiConfigRow): boolean {
  const nowUtcMs = Date.now();
  const vnDate = new Date(nowUtcMs + 7 * 60 * 60 * 1000);
  const dayOfWeek = vnDate.getUTCDay(); // 0 = Chủ nhật
  if (dayOfWeek === 0 && !cfg.WorkSunday) {
    return false;
  }

  const curMinutes = vnDate.getUTCHours() * 60 + vnDate.getUTCMinutes();
  const parseHm = (hm: string, fallback: number) => {
    const m = String(hm || "").match(/^(\d{1,2}):(\d{2})$/);
    if (!m) return fallback;
    return parseInt(m[1], 10) * 60 + parseInt(m[2], 10);
  };

  const startMin = parseHm(cfg.WorkStartHour, 7 * 60 + 30);
  const endMin = parseHm(cfg.WorkEndHour, 17 * 60 + 30);
  return curMinutes >= startMin && curMinutes <= endMin;
}

function normalizeAsciiVi(text: string): string {
  return String(text || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase();
}

/**
 * Nhận diện thông minh tin nhắn thực sự hỏi về tiền bạc / học phí / thanh toán / công nợ
 * (Tránh bắt nhầm học viên chỉ nói "em đóng đủ học phí rồi, cho hỏi cách học online / lịch thi")
 */
export function isMoneyRelatedMessage(text: string): boolean {
  const norm = normalizeAsciiVi(text);
  if (!norm) return false;

  // Các cụm chắc chắn là hỏi giao dịch tài chính / STK / công nợ / hoàn phí / báo giá
  const directFinancialPatterns = [
    /\bchuyen\s*khoan\b/,
    /\bso\s*tai\s*khoan\b/,
    /\bstk\b/,
    /\bqr\s*thanh\s*toan\b/,
    /\bhoan\s*(tien|phi)\b/,
    /\b(con\s*no|cong\s*no|no\s*hoc\s*phi)\b/,
    /\b(giam\s*gia|uu\s*dai\s*hoc\s*phi|khuyen\s*mai)\b/,
    /\b(bao\s*nhieu\s*tien|gia\s*bao\s*nhieu|bao\s*gia|het\s*bao\s*nhieu)\b/,
    /\b(hoc\s*phi|le\s*phi|chi\s*phi|tien\s*hoc|tien\s*thi)\s*(nhu\s*the\s*nao|sao|bao\s*nhieu|khoang|tam|bang|hang|hien\s*tai|la\s*bao)\b/,
  ];
  if (directFinancialPatterns.some((re) => re.test(norm))) {
    return true;
  }

  // Nếu học viên chỉ kể ngữ cảnh "đã đóng đủ học phí / nộp tiền rồi" để hỏi lịch học, học online, lịch thi -> KHÔNG phải hỏi tiền!
  const paidContextOnly =
    /\b(da\s*dong|dong\s*du|dong\s*xong|nop\s*du|hoan\s*tat)\s*(hoc\s*phi|tien|le\s*phi)\b/.test(
      norm
    ) &&
    /\b(hoc\s*online|lich\s*hoc|lich\s*thi|khi\s*nao|bao\s*gio|tai\s*khoan|dang\s*nhap|tot\s*nghiep|sat\s*hach|cabin|dat)\b/.test(
      norm
    );
  if (paidContextOnly) {
    return false;
  }

  const generalMoneyPatterns = [
    /\bhoc\s*phi\b/,
    /\bhphi\b/,
    /\ble\s*phi\b/,
    /\bdong\s*tien\b/,
    /\bnop\s*tien\b/,
    /\bthanh\s*toan\b/,
    /\bbien\s*lai\b/,
    /\bhoa\s*don\b/,
  ];

  return generalMoneyPatterns.some((re) => re.test(norm));
}

/**
 * Nhận diện tin nhắn học viên chủ động yêu cầu gặp người thật / nhân viên hỗ trợ / quản trị viên
 */
export function isHumanSupportRequest(text: string): boolean {
  const norm = normalizeAsciiVi(text);

  const humanPatterns = [
    /\bgap\s*(nhan\s*vien|nguoi|tu\s*van|quan\s*tri|admin|thay|co|chuyen\s*vien)\b/,
    /\bcan\s*(nhan\s*vien|nguoi)\s*ho\s*tro\b/,
    /\bnguoi\s*ho\s*tro\b/,
    /\bnhan\s*vien\s*ho\s*tro\b/,
    /\bnguoi\s*that\b/,
    /\btu\s*van\s*truc\s*tiep\b/,
    /\bchuyen\s*(cho\s*)?(nhan\s*vien|quan\s*tri|nguoi)\b/,
    /\bkhong\s*(muon\s*)?(chat|nc|noi\s*chuyen)\s*voi\s*(ai|bot|may)\b/,
    /\bcho\s*minh\s*gap\b/,
    /\bcho\s*em\s*gap\b/,
  ];

  return humanPatterns.some((re) => re.test(norm));
}

/**
 * Trích xuất số CCCD (9–12 chữ số, ưu tiên 12 số CCCD gắn chip — loại trừ SĐT di động 10 số bắt đầu bằng 03/05/07/08/09)
 */
export function extractCccdFromText(text: string): string | null {
  const raw = String(text || "");
  const matches12 = raw.match(/\b\d{12}\b/g);
  if (matches12 && matches12.length > 0) return matches12[0];

  const matches9 = raw.match(/\b\d{9}\b/g);
  if (matches9 && matches9.length > 0) return matches9[0];

  return null;
}

/**
 * Gửi tin nhắn cảnh báo trực tiếp qua Zalo OA tới Zalo cá nhân của Admin
 */
export async function sendZaloAlertToAdmin(
  alertText: string,
  overrideAdminIds?: string | null,
  excludeUserId?: string
): Promise<{ sentCount: number; errors: string[] }> {
  const cfg = await loadZaloAiConfig();
  const rawIds = String(overrideAdminIds ?? cfg?.AdminZaloUserId ?? "").trim();
  const adminIds = rawIds
    .split(/[,;\s]+/)
    .map((s) => s.trim())
    .filter((id) => id && id !== excludeUserId && !id.startsWith("demo_"));

  if (adminIds.length === 0) {
    return { sentCount: 0, errors: ["Chưa cấu hình Zalo User ID của Admin."] };
  }

  const valid = await getValidZaloAccessToken();
  if (!valid.token) {
    return {
      sentCount: 0,
      errors: [valid.error || "Chưa có Access Token Zalo OA hợp lệ."],
    };
  }

  let token = valid.token;
  let sentCount = 0;
  const errors: string[] = [];

  for (const adminId of adminIds) {
    const postOnce = async (tk: string) => {
      const r = await fetch("https://openapi.zalo.me/v3.0/oa/message/cs", {
        method: "POST",
        headers: { "Content-Type": "application/json", access_token: tk },
        body: JSON.stringify({
          recipient: { user_id: adminId },
          message: { text: alertText },
        }),
        cache: "no-store",
      });
      return r.json();
    };

    try {
      let res = await postOnce(token);
      if (res?.error === -216 || res?.error === -124) {
        const ref = await refreshZaloToken();
        if (ref.success && ref.accessToken) {
          token = ref.accessToken;
          res = await postOnce(token);
        }
      }
      if (res?.error === 0) {
        sentCount += 1;
      } else {
        errors.push(
          `Admin ${adminId}: Mã ${res?.error} (${res?.message || "Không gửi được - Admin cần nhắn 1 tin vào OA trong 48h"})`
        );
      }
    } catch (e: any) {
      errors.push(`Admin ${adminId}: ${e.message}`);
    }
  }

  return { sentCount, errors };
}

/**
 * Đánh dấu hội thoại Liên quan tiền bạc, tắt AI hội thoại đó, ghi log hệ thống và bắn tin báo Admin Zalo OA
 */
export async function escalateMoneyIssueToAdmin(params: {
  zaloUserId?: string;
  customerName?: string;
  linkedPhone?: string | null;
  summary: string;
  rawCustomerMessage?: string;
}) {
  const pool = await getDbConnection(process.env.SQL_DATABASE || "dp_system");
  const cleanSummary =
    String(params.summary || "").trim() ||
    "Khách hỏi vấn đề học phí / thanh toán tiền bạc";

  let displayName = params.customerName || "Khách hàng Zalo";
  let phone = params.linkedPhone || "";

  if (params.zaloUserId && !params.zaloUserId.startsWith("playground")) {
    const convRes = await pool
      .request()
      .input("UserId", sql.NVarChar(100), params.zaloUserId)
      .query(
        "SELECT TOP 1 DisplayName, LinkedPhone FROM ZaloOA_Conversations WHERE ZaloUserId = @UserId"
      );
    if (convRes.recordset[0]) {
      displayName = convRes.recordset[0].DisplayName || displayName;
      phone = phone || convRes.recordset[0].LinkedPhone || "";
    }

    const noteLine = `[💰 Báo Admin - Tiền bạc]: ${cleanSummary}`;
    const sysMsg = `💰 Cảnh báo Tiền bạc: Đã tạm dừng AI và báo cho Admin Zalo OA (${cleanSummary})`;

    await pool
      .request()
      .input("UserId", sql.NVarChar(100), params.zaloUserId)
      .input("Phone", sql.NVarChar(50), phone || null)
      .input("NoteLine", sql.NVarChar(400), noteLine)
      .input("SysMsg", sql.NVarChar(500), sysMsg)
      .query(`
        UPDATE ZaloOA_Conversations
        SET CustomerTag = N'Liên quan tiền bạc',
            LinkedPhone = COALESCE(NULLIF(@Phone, N''), LinkedPhone),
            AiEnabled = 0,
            UnreadCount = CASE WHEN UnreadCount = 0 THEN 1 ELSE UnreadCount END,
            Notes = CASE
              WHEN Notes IS NULL OR LTRIM(RTRIM(Notes)) = N'' THEN @NoteLine
              ELSE LEFT(Notes + CHAR(10) + @NoteLine, 1000)
            END,
            UpdatedAt = GETUTCDATE()
        WHERE ZaloUserId = @UserId;

        INSERT INTO ZaloOA_Messages (ZaloUserId, Direction, MsgType, Content, Status, CreatedAt)
        VALUES (@UserId, N'IN', N'system', @SysMsg, N'received', GETUTCDATE());
      `);
  }

  const alertLines = [
    "💰 [BÁO ADMIN - VẤN ĐỀ TIỀN BẠC / HỌC PHÍ]",
    `• Khách hàng: ${displayName}`,
    phone ? `• SĐT: ${phone}` : null,
    `• Nội dung: ${cleanSummary}`,
    params.rawCustomerMessage
      ? `• Tin khách nhắn: "${params.rawCustomerMessage.slice(0, 180)}"`
      : null,
    "👉 Hệ thống đã tạm dừng AI ở hội thoại này để Admin trực tiếp phản hồi trên Zalo OA / Web.",
  ]
    .filter(Boolean)
    .join("\n");

  const alertRes = await sendZaloAlertToAdmin(
    alertLines,
    undefined,
    params.zaloUserId
  );

  return {
    escalated_to_admin: true,
    admin_zalo_notified_count: alertRes.sentCount,
    summary: cleanSummary,
  };
}

/**
 * Đánh dấu hội thoại Cần nhân viên hỗ trợ, tạm dừng AI, ghi log hệ thống và báo ngay cho Quản trị viên Zalo OA
 */
export async function escalateHumanSupportToAdmin(params: {
  zaloUserId?: string;
  customerName?: string;
  linkedPhone?: string | null;
  reason: string;
  rawCustomerMessage?: string;
}) {
  const pool = await getDbConnection(process.env.SQL_DATABASE || "dp_system");
  const cleanReason =
    String(params.reason || "").trim() ||
    "Học viên yêu cầu gặp người hỗ trợ trực tiếp";

  let displayName = params.customerName || "Khách hàng Zalo";
  let phone = params.linkedPhone || "";

  if (params.zaloUserId && !params.zaloUserId.startsWith("playground")) {
    const convRes = await pool
      .request()
      .input("UserId", sql.NVarChar(100), params.zaloUserId)
      .query(
        "SELECT TOP 1 DisplayName, LinkedPhone FROM ZaloOA_Conversations WHERE ZaloUserId = @UserId"
      );
    if (convRes.recordset[0]) {
      displayName = convRes.recordset[0].DisplayName || displayName;
      phone = phone || convRes.recordset[0].LinkedPhone || "";
    }

    const noteLine = `[🙋 Báo Quản trị viên - Cần hỗ trợ]: ${cleanReason}`;
    const sysMsg = `🙋 Học viên yêu cầu người hỗ trợ: Đã tạm dừng AI và báo Quản trị viên Zalo OA (${cleanReason})`;

    await pool
      .request()
      .input("UserId", sql.NVarChar(100), params.zaloUserId)
      .input("NoteLine", sql.NVarChar(400), noteLine)
      .input("SysMsg", sql.NVarChar(500), sysMsg)
      .query(`
        UPDATE ZaloOA_Conversations
        SET CustomerTag = N'Cần nhân viên hỗ trợ',
            AiEnabled = 0,
            UnreadCount = CASE WHEN UnreadCount = 0 THEN 1 ELSE UnreadCount END,
            Notes = CASE
              WHEN Notes IS NULL OR LTRIM(RTRIM(Notes)) = N'' THEN @NoteLine
              ELSE LEFT(Notes + CHAR(10) + @NoteLine, 1000)
            END,
            UpdatedAt = GETUTCDATE()
        WHERE ZaloUserId = @UserId;

        INSERT INTO ZaloOA_Messages (ZaloUserId, Direction, MsgType, Content, Status, CreatedAt)
        VALUES (@UserId, N'IN', N'system', @SysMsg, N'received', GETUTCDATE());
      `);
  }

  const alertLines = [
    "🙋 [BÁO QUẢN TRỊ VIÊN - HỌC VIÊN CẦN NGƯỜI HỖ TRỢ]",
    `• Khách hàng: ${displayName}`,
    phone ? `• SĐT: ${phone}` : null,
    `• Lý do: ${cleanReason}`,
    params.rawCustomerMessage
      ? `• Tin khách nhắn: "${params.rawCustomerMessage.slice(0, 180)}"`
      : null,
    "👉 Hệ thống đã tạm dừng AI ở hội thoại này để Quản trị viên trực tiếp phản hồi trên Zalo OA / Web.",
  ]
    .filter(Boolean)
    .join("\n");

  const alertRes = await sendZaloAlertToAdmin(
    alertLines,
    undefined,
    params.zaloUserId
  );

  return {
    handed_off: true,
    admin_zalo_notified_count: alertRes.sentCount,
    reason: cleanReason,
  };
}

/**
 * Tạo phiếu Hỗ trợ Kỹ thuật Học Online (kèm tự động đối chiếu CCCD trên CSDL học viên, báo Chuông hệ thống + Zalo Admin + Telegram Admin)
 */
export async function createOnlineLearningTechSupportTicket(params: {
  zaloUserId?: string;
  customerName?: string;
  linkedPhone?: string | null;
  cccd: string;
  courseCode?: string | null;
  issueSummary: string;
  rawCustomerMessage?: string;
}) {
  const pool = await getDbConnection(process.env.SQL_DATABASE || "dp_system");
  await ensureZaloAiSchema(pool);

  const cleanCccd = String(params.cccd || "").replace(/\D/g, "");
  const cleanCourseInput = String(params.courseCode || "").trim();
  const cleanIssue =
    String(params.issueSummary || "").trim() ||
    "Học viên báo lỗi không truy cập / đăng nhập được hệ thống Học Lý thuyết Online";

  let displayName = params.customerName || "Học viên Zalo";
  let phone = params.linkedPhone || "";
  let matchedStudentName: string | null = null;
  let resolvedCourse: string | null = cleanCourseInput || null;

  // Đối chiếu tự động CCCD trong bảng App_HocVien_V2 để tìm Họ tên, Khóa học, SĐT chính xác nếu có
  if (cleanCccd.length >= 9) {
    const hvRes = await pool
      .request()
      .input("Cccd", sql.NVarChar(50), `%${cleanCccd}`)
      .query(`
        SELECT TOP 1
          h.HoTen,
          h.SDT,
          h.MaKhoa,
          ISNULL(k.TenKhoa, h.MaKhoa) AS TenKhoa,
          ISNULL(k.Hang, h.HangDangKy) AS Hang
        FROM App_HocVien_V2 h
        LEFT JOIN App_Khoa k ON LTRIM(RTRIM(k.MaKhoa)) = LTRIM(RTRIM(h.MaKhoa))
        WHERE REPLACE(REPLACE(ISNULL(h.CCCD, N''), ' ', ''), '.', '') LIKE @Cccd
        ORDER BY h.NgayNhap DESC
      `);

    const matched = hvRes.recordset[0];
    if (matched) {
      matchedStudentName = matched.HoTen || null;
      phone = phone || matched.SDT || "";
      const dbCourseLabel =
        matched.MaKhoa === "HANG_CHO"
          ? `Hàng chờ (${matched.Hang || "Ô tô"})`
          : `${matched.TenKhoa}${matched.MaKhoa && matched.TenKhoa !== matched.MaKhoa ? ` (${matched.MaKhoa})` : ""}`;
      resolvedCourse = cleanCourseInput
        ? `${cleanCourseInput} [DB: ${dbCourseLabel}]`
        : dbCourseLabel;
    }
  }

  let ticketId: number | null = null;
  const isPlayground =
    !params.zaloUserId || params.zaloUserId.startsWith("playground");

  // Lưu phiếu Hỗ trợ Kỹ thuật vào CSDL (kể cả khi thử trên demo_*, bỏ qua ghi DB nếu chỉ ở Playground)
  if (!isPlayground) {
    const convRes = await pool
      .request()
      .input("UserId", sql.NVarChar(100), params.zaloUserId!)
      .query(
        "SELECT TOP 1 DisplayName, LinkedPhone FROM ZaloOA_Conversations WHERE ZaloUserId = @UserId"
      );
    if (convRes.recordset[0]) {
      displayName = convRes.recordset[0].DisplayName || displayName;
      phone = phone || convRes.recordset[0].LinkedPhone || "";
    }

    const insTicket = await pool
      .request()
      .input("UserId", sql.NVarChar(100), params.zaloUserId!)
      .input("CustName", sql.NVarChar(255), displayName)
      .input("Cccd", sql.NVarChar(50), cleanCccd || params.cccd)
      .input("Course", sql.NVarChar(150), resolvedCourse)
      .input("MatchedName", sql.NVarChar(255), matchedStudentName)
      .input("MatchedPhone", sql.NVarChar(50), phone || null)
      .input("Summary", sql.NVarChar(1000), cleanIssue)
      .input("RawMsg", sql.NVarChar(sql.MAX), params.rawCustomerMessage || null)
      .query(`
        INSERT INTO ZaloOA_TechSupportTickets
          (ZaloUserId, CustomerName, CCCD, CourseCode, MatchedStudentName, MatchedPhone, IssueSummary, RawMessage, Status, CreatedAt)
        OUTPUT INSERTED.ID
        VALUES
          (@UserId, @CustName, @Cccd, @Course, @MatchedName, @MatchedPhone, @Summary, @RawMsg, N'PENDING', GETDATE())
      `);
    ticketId = insTicket.recordset[0]?.ID || null;

    const noteLine = `[🛠️ Kỹ thuật Online #${ticketId || ""}] CCCD: ${cleanCccd || params.cccd}${resolvedCourse ? ` | Khóa: ${resolvedCourse}` : ""} | Lỗi: ${cleanIssue}`;
    const sysMsg = `🛠️ Đã tạo phiếu Hỗ trợ Kỹ thuật Học Online (CCCD: ${cleanCccd || params.cccd}${resolvedCourse ? ` - Khóa: ${resolvedCourse}` : ""}): ${cleanIssue}`;

    await pool
      .request()
      .input("UserId", sql.NVarChar(100), params.zaloUserId!)
      .input("Cccd", sql.NVarChar(50), cleanCccd || null)
      .input("Phone", sql.NVarChar(50), phone || null)
      .input("NoteLine", sql.NVarChar(450), noteLine)
      .input("SysMsg", sql.NVarChar(500), sysMsg)
      .query(`
        UPDATE ZaloOA_Conversations
        SET CustomerTag = N'Hỗ trợ kỹ thuật Online',
            LinkedCCCD = COALESCE(NULLIF(@Cccd, N''), LinkedCCCD),
            LinkedPhone = COALESCE(NULLIF(@Phone, N''), LinkedPhone),
            UnreadCount = CASE WHEN UnreadCount = 0 THEN 1 ELSE UnreadCount END,
            Notes = CASE
              WHEN Notes IS NULL OR LTRIM(RTRIM(Notes)) = N'' THEN @NoteLine
              ELSE LEFT(Notes + CHAR(10) + @NoteLine, 1000)
            END,
            UpdatedAt = GETUTCDATE()
        WHERE ZaloUserId = @UserId;

        INSERT INTO ZaloOA_Messages (ZaloUserId, Direction, MsgType, Content, Status, CreatedAt)
        VALUES (@UserId, N'IN', N'system', @SysMsg, N'received', GETUTCDATE());
      `);

    // Bắn thông báo chuông hệ thống trên Web cho bộ phận Đào tạo & Admin
    try {
      const { emitSystemNotification } = await import(
        "@/lib/system-notifications"
      );
      await emitSystemNotification({
        category: "pending_review",
        title: `🛠️ Lỗi Học Online: ${matchedStudentName || displayName} (${cleanCccd})`,
        message: `Khóa: ${resolvedCourse || "Chưa rõ"} — ${cleanIssue}`,
        linkUrl: "/zalo-oa/ai-bot?tab=tech",
        moduleIds: ["zalo_ai_bot", "zalo_inbox", "dao_tao"],
      });
    } catch {}
  }

  const alertLines = [
    "🛠️ [HỖ TRỢ KỸ THUẬT HỌC LÝ THUYẾT ONLINE]",
    ticketId ? `• Mã phiếu: #${ticketId}` : null,
    `• Học viên: ${matchedStudentName || displayName}${matchedStudentName && matchedStudentName !== displayName ? ` (Zalo: ${displayName})` : ""}`,
    `• Số CCCD: ${cleanCccd || params.cccd}`,
    `• Khóa học: ${resolvedCourse || "Học viên chưa rõ khóa"}`,
    phone ? `• SĐT: ${phone}` : null,
    `• Vấn đề gặp phải: ${cleanIssue}`,
    "👉 Vui lòng kiểm tra tài khoản trên https://portal.gdnndaiphat.edu.vn cho học viên.",
  ]
    .filter(Boolean)
    .join("\n");

  let zaloSent = 0;
  if (!isPlayground) {
    const alertRes = await sendZaloAlertToAdmin(
      alertLines,
      undefined,
      params.zaloUserId
    );
    zaloSent = alertRes.sentCount;
  }

  return {
    ticket_created: true,
    ticket_id: ticketId,
    cccd_recorded: cleanCccd || params.cccd,
    matched_student_name: matchedStudentName,
    course_recorded: resolvedCourse || "Chưa xác định khóa (Kỹ thuật sẽ tra theo CCCD)",
    tech_support_notified: true,
    admin_zalo_notified_count: zaloSent,
  };
}

// Khai báo bộ công cụ nghiệp vụ sâu (dùng chung cho cả Gemini và OpenAI)
const TOOL_DEFINITIONS = [
  {
    name: "search_knowledge_base",
    description:
      "Tìm kiếm Kho kiến thức & Cẩm nang chính thức của Trung tâm Đại Phát: đặc biệt là HƯỚNG DẪN HỌC LÝ THUYẾT ONLINE (link web portal.gdnndaiphat.edu.vn, trình duyệt Safari/Chrome, cách mở link ngoài Zalo, tài khoản CCCD & mật khẩu 123456, xác thực khuôn mặt camera, thứ tự 5 môn học, điều kiện 70% qua bài & mở bài kiểm tra), thủ tục hồ sơ, địa điểm học và quy định thi.",
    parameters: {
      type: "object",
      properties: {
        query: {
          type: "string",
          description:
            "Từ khóa hoặc nội dung khách đang thắc mắc (VD: 'cách đăng nhập học online', 'lỗi mở link trên zalo', '70% thời gian bài học', 'hồ sơ đăng ký')",
        },
        category: {
          type: "string",
          description:
            "Chủ đề ưu tiên nếu biết (VD: 'Học Lý thuyết Online', 'Hồ sơ & Thủ tục', 'Lịch học & Địa điểm', 'Thi & Cấp bằng')",
        },
      },
    },
  },
  {
    name: "report_online_learning_tech_issue",
    description:
      "GỬI PHIẾU ĐẾN BỘ PHẬN HỖ TRỢ KỸ THUẬT khi học viên gặp lỗi kỹ thuật hoặc không thể truy cập/đăng nhập hệ thống Học Lý thuyết Online (sai mật khẩu dù đã nhập 123456, tài khoản không tồn tại/bị khóa, lỗi camera xác thực khuôn mặt, không ghi nhận thời gian học...) VÀ học viên ĐÃ cung cấp Số CCCD. Nếu học viên chưa cho Số CCCD, hãy hỏi Số CCCD và Khóa học (nếu có) trước khi gọi công cụ này.",
    parameters: {
      type: "object",
      properties: {
        cccd: {
          type: "string",
          description: "Số Căn cước công dân (9–12 chữ số) của học viên",
        },
        course_code: {
          type: "string",
          description:
            "Tên hoặc mã khóa học nếu học viên có cung cấp (tùy chọn, VD: B01_K23, K39B2...)",
        },
        issue_summary: {
          type: "string",
          description:
            "Mô tả ngắn gọn lỗi học Online học viên đang gặp phải (VD: Nhập CCCD và mật khẩu 123456 trên Safari báo sai thông tin đăng nhập)",
        },
      },
      required: ["cccd", "issue_summary"],
    },
  },
  {
    name: "lookup_student_progress_by_phone",
    description:
      "Tra cứu 360° hồ sơ học viên theo Số điện thoại, Số CCCD hoặc Họ tên: trả về Khóa học, Hạng bằng, Giáo viên phụ trách kèm SĐT Giáo viên, lịch 4 giai đoạn (Lý thuyết, Cabin, DAT, Sa hình), tiến độ hoàn thành (Lý thuyết/Cabin/DAT) và kết quả thi Tốt nghiệp / Sát hạch.",
    parameters: {
      type: "object",
      properties: {
        phone: {
          type: "string",
          description: "Số điện thoại của học viên (nếu có)",
        },
        cccd: {
          type: "string",
          description: "Số CCCD 9–12 số của học viên (nếu tra theo CCCD)",
        },
        full_name: {
          type: "string",
          description: "Họ tên học viên (kết hợp khi học viên không nhớ SĐT đăng ký)",
        },
      },
    },
  },
  {
    name: "get_upcoming_courses_and_exams",
    description:
      "Tra cứu danh sách các khóa đào tạo đang mở / sắp khai giảng (lọc đúng trung tâm Đại Phát hoặc Tiến Thành và đúng hạng xe) cùng lịch thi Tốt nghiệp, Sát hạch sắp diễn ra.",
    parameters: {
      type: "object",
      properties: {
        category: {
          type: "string",
          description:
            "Hạng xe hoặc nhóm hạng muốn xem (VD: MOTO, OTO, A1, A, B-TD, B-SS, C1 hoặc ALL)",
        },
        center: {
          type: "string",
          description:
            "Tên trung tâm (mặc định 'Đại Phát'; chỉ truyền 'Tiến Thành' khi khách hỏi đích danh Tiến Thành)",
        },
      },
    },
  },
  {
    name: "save_admission_lead",
    description:
      "Lưu thông tin khách hàng mới có nhu cầu đăng ký học lái xe (Họ tên, Số điện thoại, Hạng bằng quan tâm) để bộ phận Tuyển sinh liên hệ.",
    parameters: {
      type: "object",
      properties: {
        full_name: {
          type: "string",
          description: "Họ tên khách hàng",
        },
        phone: {
          type: "string",
          description: "Số điện thoại liên hệ của khách",
        },
        license_class: {
          type: "string",
          description: "Hạng bằng khách muốn học (VD: B tự động, B số sàn, C1, A1)",
        },
        note: {
          type: "string",
          description: "Ghi chú thêm về khung giờ học hoặc yêu cầu của khách",
        },
      },
      required: ["phone"],
    },
  },
  {
    name: "update_customer_memory",
    description:
      "Cập nhật tóm tắt ghi nhớ ngắn gọn về khách hàng/học viên (Tên xưng hô, Hạng xe quan tâm, Mã khóa đang học, Khung giờ rảnh...) để các lần hội thoại sau luôn nhớ ngữ cảnh.",
    parameters: {
      type: "object",
      properties: {
        memory_summary: {
          type: "string",
          description:
            "Tóm tắt ngắn gọn thông tin quan trọng cần nhớ về khách hàng này (dưới 250 ký tự)",
        },
      },
      required: ["memory_summary"],
    },
  },
  {
    name: "notify_admin_money_issue",
    description:
      "BẮT BUỘC GỌI NGAY khi khách hỏi về GIÁ HỌC PHÍ, LỆ PHÍ, ĐÓNG TIỀN, CHUYỂN KHOẢN, SỐ TÀI KHOẢN, CÔNG NỢ, GIẢM GIÁ hoặc HOÀN PHÍ để thông báo cho Admin Zalo OA xử lý trực tiếp.",
    parameters: {
      type: "object",
      properties: {
        summary: {
          type: "string",
          description: "Tóm tắt ngắn gọn vấn đề tiền bạc / học phí khách đang hỏi",
        },
        phone: {
          type: "string",
          description: "Số điện thoại của khách (nếu khách có cung cấp)",
        },
      },
      required: ["summary"],
    },
  },
  {
    name: "request_human_support",
    description:
      "Chuyển cuộc trò chuyện cho chuyên viên tư vấn (người thật) khi khách khiếu nại, xin bảo lưu/hoàn phí hoặc chủ động yêu cầu gặp nhân viên.",
    parameters: {
      type: "object",
      properties: {
        reason: {
          type: "string",
          description: "Lý do ngắn gọn cần chuyển nhân viên hỗ trợ",
        },
      },
      required: ["reason"],
    },
  },
];

async function executeAiTool(
  toolName: string,
  args: Record<string, any>,
  context: {
    zaloUserId?: string;
    customerName?: string;
    linkedPhone?: string | null;
    linkedCccd?: string | null;
    lastUserMessage?: string;
  }
): Promise<any> {
  const pool = await getDbConnection(process.env.SQL_DATABASE || "dp_system");

  try {
    if (
      toolName === "search_knowledge_base" ||
      toolName === "get_training_fees_and_info"
    ) {
      const kbRes = await pool
        .request()
        .query(
          "SELECT Category, Question, Answer FROM ZaloOA_KnowledgeBase WHERE IsActive = 1 ORDER BY ID ASC"
        );

      const allItems = kbRes.recordset || [];
      const qNorm = normalizeAsciiVi(
        `${args?.query || ""} ${args?.category || ""} ${context.lastUserMessage || ""}`
      );
      const tokens = qNorm
        .split(/[^a-z0-9]+/)
        .filter((w) => w.length >= 2);

      // Chấm điểm mức độ liên quan để đưa các mục sát câu hỏi nhất lên đầu
      const scored = allItems.map((item: any) => {
        const hay = normalizeAsciiVi(
          `${item.Category} ${item.Question} ${item.Answer}`
        );
        let score = 0;
        for (const tk of tokens) {
          if (hay.includes(tk)) score += 2;
        }
        if (
          args?.category &&
          normalizeAsciiVi(item.Category).includes(
            normalizeAsciiVi(args.category)
          )
        ) {
          score += 6;
        }
        if (
          /\b(online|portal|safari|chrome|zalo|mat khau|123456|dang nhap|khuon mat|camera|70|kiem tra cuoi mon|bai ke tiep|ly thuyet)\b/.test(
            qNorm
          ) &&
          item.Category === "Học Lý thuyết Online"
        ) {
          score += 8;
        }
        return { item, score };
      });

      scored.sort((a, b) => b.score - a.score);
      const topItems = scored.slice(0, 10).map((s) => s.item);

      return {
        luu_y_quan_trong:
          "Nếu khách hỏi số tiền học phí/STK/công nợ phải gọi notify_admin_money_issue. Nếu học viên bị lỗi kỹ thuật không truy cập được web Học Online thì yêu cầu Số CCCD + Khóa (nếu có) và gọi report_online_learning_tech_issue.",
        ket_qua_cam_nang_phu_hop: topItems,
      };
    }

    if (toolName === "report_online_learning_tech_issue") {
      const cccdVal = String(
        args?.cccd ||
          context.linkedCccd ||
          extractCccdFromText(context.lastUserMessage || "") ||
          ""
      ).trim();

      if (!cccdVal || cccdVal.replace(/\D/g, "").length < 9) {
        return {
          ticket_created: false,
          need_more_info: true,
          instruction:
            "Chưa có Số CCCD hợp lệ (9–12 chữ số). Hãy lịch sự yêu cầu học viên nhắn lại Số CCCD và Tên khóa học (nếu có) để gửi sang bộ phận Hỗ trợ Kỹ thuật.",
        };
      }

      return await createOnlineLearningTechSupportTicket({
        zaloUserId: context.zaloUserId,
        customerName: context.customerName,
        linkedPhone: context.linkedPhone,
        cccd: cccdVal,
        courseCode: args?.course_code || null,
        issueSummary: String(
          args?.issue_summary ||
            "Lỗi kỹ thuật / không truy cập được Cổng Học Lý thuyết Online"
        ),
        rawCustomerMessage: context.lastUserMessage,
      });
    }

    if (toolName === "notify_admin_money_issue") {
      return await escalateMoneyIssueToAdmin({
        zaloUserId: context.zaloUserId,
        customerName: context.customerName,
        linkedPhone: args?.phone || context.linkedPhone,
        summary: String(args?.summary || "Khách hỏi về học phí / tiền bạc"),
        rawCustomerMessage: context.lastUserMessage,
      });
    }

    if (toolName === "get_upcoming_courses_and_exams") {
      const targetCenter =
        String(args?.center || "").trim().toLowerCase().includes("tiến thành") ||
        String(args?.center || "").trim().toLowerCase().includes("tien thanh")
          ? "Tiến Thành"
          : "Đại Phát";

      const catUp = String(args?.category || "ALL")
        .trim()
        .toUpperCase();

      const coursesReq = pool
        .request()
        .input("Center", sql.NVarChar(50), targetCenter);

      let hangFilterSql = "";
      if (catUp === "MOTO") {
        hangFilterSql = "AND ISNULL(Hang, N'') IN (N'A1', N'A', N'A2')";
      } else if (catUp === "OTO") {
        hangFilterSql = "AND ISNULL(Hang, N'') NOT IN (N'A1', N'A', N'A2')";
      } else if (["A1", "A", "B-TD", "B-SS", "C1", "C", "D2"].includes(catUp)) {
        coursesReq.input("HangExact", sql.NVarChar(20), catUp);
        hangFilterSql = "AND UPPER(LTRIM(RTRIM(ISNULL(Hang, N'')))) = @HangExact";
      }

      const coursesRes = await coursesReq.query(`
        SELECT TOP 10
          MaKhoa,
          ISNULL(NULLIF(LTRIM(RTRIM(TenKhoa)), N''), MaKhoa) AS TenKhoa,
          Hang,
          TrungTam,
          NgayKhaiGiang,
          NgayBeGiang,
          NgayTotNghiep,
          NgaySatHach,
          TinhTrang
        FROM App_Khoa
        WHERE ISNULL(NULLIF(LTRIM(RTRIM(TrungTam)), N''), N'Đại Phát') = @Center
          AND ISNULL(TinhTrang, N'') NOT IN (N'Đã bế giảng', N'Đã đóng')
          AND LTRIM(RTRIM(ISNULL(MaKhoa, N''))) <> N'79106K26B00XX'
          ${hangFilterSql}
        ORDER BY CreatedAt DESC, Id DESC
      `);

      let upcomingExams: any[] = [];
      try {
        const shPool = await getDbConnection("DP_SH_System");
        const todayIso = new Date().toISOString().slice(0, 10);
        const exRes = await shPool
          .request()
          .input("Today", sql.NVarChar(20), todayIso)
          .query(`
            SELECT TOP 8 type, exam_date, title, location
            FROM exam_schedules
            WHERE exam_date >= @Today
            ORDER BY exam_date ASC
          `);
        upcomingExams = exRes.recordset;
      } catch {}

      return {
        trung_tam: targetCenter,
        cac_khoa_dang_mo: coursesRes.recordset,
        lich_thi_sap_toi: upcomingExams,
      };
    }

    if (toolName === "lookup_student_progress_by_phone") {
      const rawPhone = String(args?.phone || context.linkedPhone || "").replace(
        /\D/g,
        ""
      );
      const rawCccd = String(args?.cccd || context.linkedCccd || "").replace(
        /\D/g,
        ""
      );
      const fullName = String(args?.full_name || "").trim();

      const tailPhone = rawPhone.length >= 9 ? rawPhone.slice(-9) : "";
      const cleanCccd = rawCccd.length >= 9 ? rawCccd : "";

      if (!tailPhone && !cleanCccd && fullName.length < 4) {
        return {
          found: false,
          message:
            "Chưa có thông tin định danh hợp lệ. Vui lòng xin Số điện thoại hoặc Số CCCD của học viên để tra cứu.",
        };
      }

      const req = pool.request();
      const whereClauses: string[] = [];
      if (tailPhone) {
        req.input("TailPhone", sql.NVarChar(20), `%${tailPhone}`);
        whereClauses.push(
          "REPLACE(REPLACE(REPLACE(ISNULL(h.SDT, N''), ' ', ''), '.', ''), '-', '') LIKE @TailPhone"
        );
      }
      if (cleanCccd) {
        req.input("Cccd", sql.NVarChar(30), `%${cleanCccd}`);
        whereClauses.push(
          "REPLACE(REPLACE(ISNULL(h.CCCD, N''), ' ', ''), '.', '') LIKE @Cccd"
        );
      }
      if (!tailPhone && !cleanCccd && fullName) {
        req.input("FullName", sql.NVarChar(150), `%${fullName}%`);
        whereClauses.push("h.HoTen LIKE @FullName");
      }

      const hvRes = await req.query(`
        SELECT TOP 3
          h.HoTen,
          h.NgaySinh,
          h.CCCD,
          h.SDT,
          h.GiaoVien,
          h.MaKhoa,
          ISNULL(k.TenKhoa, h.MaKhoa) AS TenKhoa,
          ISNULL(k.Hang, h.HangDangKy) AS Hang,
          ISNULL(k.TrungTam, ISNULL(h.TrungTamDangKy, N'Đại Phát')) AS TrungTam,
          ISNULL(NULLIF(LTRIM(RTRIM(d.NgayHoc)), N''), ISNULL(k.NgayKhaiGiang, N'')) AS KhaiGiang,
          ISNULL(NULLIF(LTRIM(RTRIM(d.NgayKt)), N''), ISNULL(k.NgayBeGiang, N'')) AS BeGiang,
          ISNULL(d.LtBD, N'') AS LtBD,
          ISNULL(d.LtKT, N'') AS LtKT,
          ISNULL(d.CbBD, N'') AS CbBD,
          ISNULL(d.CbKT, N'') AS CbKT,
          ISNULL(d.DatBD, N'') AS DatBD,
          ISNULL(d.DatKT, N'') AS DatKT,
          ISNULL(d.ShBD, N'') AS ShBD,
          ISNULL(d.ShKT, N'') AS ShKT,
          h.DT_LT,
          h.DT_Cabin,
          h.DT_DAT,
          h.DT_KT5M,
          h.TN_LT,
          h.TN_TH,
          h.SH_KetQua,
          ISNULL(k.NgayTotNghiep, N'') AS NgayTotNghiep,
          ISNULL(k.NgaySatHach, N'') AS NgaySatHach,
          gv.SDT AS SdtGiaoVien
        FROM App_HocVien_V2 h
        LEFT JOIN App_Khoa k ON LTRIM(RTRIM(k.MaKhoa)) = LTRIM(RTRIM(h.MaKhoa))
        LEFT JOIN App_DieuChinh_Khoa d ON LTRIM(RTRIM(d.MaKhoa)) = LTRIM(RTRIM(h.MaKhoa))
        OUTER APPLY (
          SELECT TOP 1 SDT
          FROM App_GiaoVien g
          WHERE h.GiaoVien IS NOT NULL
            AND LTRIM(RTRIM(h.GiaoVien)) <> N''
            AND LTRIM(RTRIM(g.HoTen)) = LTRIM(RTRIM(h.GiaoVien))
        ) gv
        WHERE (${whereClauses.join(" OR ")})
        ORDER BY h.NgayNhap DESC
      `);

      if (hvRes.recordset.length === 0) {
        return {
          found: false,
          message:
            "Không tìm thấy hồ sơ học viên khớp với thông tin này trên hệ thống.",
        };
      }

      // Tự động liên kết SĐT / CCCD vào hội thoại Zalo
      if (context.zaloUserId && !context.zaloUserId.startsWith("playground")) {
        const first = hvRes.recordset[0];
        const normalized0 = tailPhone
          ? rawPhone.startsWith("84")
            ? "0" + rawPhone.slice(2)
            : rawPhone.startsWith("0")
              ? rawPhone
              : "0" + tailPhone
          : first?.SDT || null;

        await pool
          .request()
          .input("UserId", sql.NVarChar(100), context.zaloUserId)
          .input("Phone", sql.NVarChar(50), normalized0)
          .input("Cccd", sql.NVarChar(50), cleanCccd || first?.CCCD || null)
          .query(`
            UPDATE ZaloOA_Conversations
            SET LinkedPhone = COALESCE(NULLIF(LinkedPhone, N''), @Phone),
                LinkedCCCD = COALESCE(NULLIF(LinkedCCCD, N''), @Cccd),
                CustomerTag = CASE WHEN CustomerTag = N'Chưa phân loại' THEN N'Học viên đang học' ELSE CustomerTag END
            WHERE ZaloUserId = @UserId
          `);
      }

      return {
        found: true,
        students: hvRes.recordset.map((s: any) => {
          const cccdStr = String(s.CCCD || "");
          const maskedCccd =
            cccdStr.length >= 4 ? `********${cccdStr.slice(-4)}` : "—";
          const fmtRange = (a: string, b: string) =>
            a && b ? `${a} đến ${b}` : a || b || "Đang cập nhật";
          return {
            ho_ten: s.HoTen,
            cccd_che_bao_mat: maskedCccd,
            trung_tam: s.TrungTam,
            khoa_hoc:
              s.MaKhoa === "HANG_CHO"
                ? "Đang ở Hàng chờ xếp khóa"
                : `${s.TenKhoa} (${s.MaKhoa})`,
            hang_bang: s.Hang || "—",
            giao_vien_phu_trach: s.GiaoVien || "Đang phân công",
            sdt_giao_vien: s.SdtGiaoVien || "Liên hệ văn phòng",
            ngay_khai_giang: s.KhaiGiang || "Đang cập nhật",
            ngay_be_giang: s.BeGiang || "Đang cập nhật",
            lich_giai_doan: {
              ly_thuyet: fmtRange(s.LtBD, s.LtKT),
              cabin: fmtRange(s.CbBD, s.CbKT),
              chay_dat: fmtRange(s.DatBD, s.DatKT),
              sa_hinh: fmtRange(s.ShBD, s.ShKT),
            },
            ket_qua_hoc_tap: {
              ly_thuyet_online: s.DT_LT || "Đang học",
              cabin: s.DT_Cabin || "Chưa hoàn thành",
              dat_duong_truong: s.DT_DAT || "Chưa hoàn thành",
              kiem_tra_5_mon: s.DT_KT5M || "—",
            },
            lich_va_ket_qua_thi: {
              tot_nghiep_du_kien: s.NgayTotNghiep || "Chưa có lịch",
              ket_qua_tot_nghiep:
                s.TN_LT || s.TN_TH
                  ? `LT: ${s.TN_LT || "—"}, TH: ${s.TN_TH || "—"}`
                  : "Chưa thi",
              sat_hach_du_kien: s.NgaySatHach || "Chưa có lịch",
              ket_qua_sat_hach: s.SH_KetQua || "Chưa thi",
            },
          };
        }),
      };
    }

    if (toolName === "save_admission_lead") {
      const phone = String(args?.phone || "").trim();
      const fullName = String(args?.full_name || "").trim();
      const licenseClass = String(args?.license_class || "").trim();
      const note = String(args?.note || "").trim();

      if (context.zaloUserId && !context.zaloUserId.startsWith("playground")) {
        const leadSummary = `[AI Thu thập Lead] ${[
          fullName && `Tên: ${fullName}`,
          phone && `SĐT: ${phone}`,
          licenseClass && `Quan tâm hạng: ${licenseClass}`,
          note && `Ghi chú: ${note}`,
        ]
          .filter(Boolean)
          .join(" | ")}`;

        await pool
          .request()
          .input("UserId", sql.NVarChar(100), context.zaloUserId)
          .input("Phone", sql.NVarChar(50), phone || null)
          .input("NoteLine", sql.NVarChar(500), leadSummary)
          .query(`
            UPDATE ZaloOA_Conversations
            SET LinkedPhone = COALESCE(@Phone, LinkedPhone),
                CustomerTag = N'Tư vấn khóa mới',
                AiMemorySummary = LEFT(@NoteLine, 2000),
                Notes = CASE
                  WHEN Notes IS NULL OR LTRIM(RTRIM(Notes)) = N'' THEN @NoteLine
                  ELSE LEFT(Notes + CHAR(10) + @NoteLine, 1000)
                END,
                UpdatedAt = GETUTCDATE()
            WHERE ZaloUserId = @UserId
          `);
      }

      return {
        saved: true,
        message:
          "Đã lưu thông tin đăng ký tư vấn vào hệ thống cho bộ phận Tuyển sinh.",
      };
    }

    if (toolName === "update_customer_memory") {
      const summary = String(args?.memory_summary || "").trim();
      if (
        summary &&
        context.zaloUserId &&
        !context.zaloUserId.startsWith("playground")
      ) {
        await pool
          .request()
          .input("UserId", sql.NVarChar(100), context.zaloUserId)
          .input("Mem", sql.NVarChar(2000), summary.slice(0, 1900))
          .query(`
            UPDATE ZaloOA_Conversations
            SET AiMemorySummary = @Mem,
                UpdatedAt = GETUTCDATE()
            WHERE ZaloUserId = @UserId
          `);
      }
      return { updated: true };
    }

    if (toolName === "request_human_support") {
      return await escalateHumanSupportToAdmin({
        zaloUserId: context.zaloUserId,
        customerName: context.customerName,
        linkedPhone: context.linkedPhone,
        reason: String(args?.reason || "Học viên yêu cầu gặp người hỗ trợ"),
        rawCustomerMessage: context.lastUserMessage,
      });
    }

    return { error: "Unknown tool" };
  } catch (toolErr: any) {
    console.error(`executeAiTool(${toolName}) error:`, toolErr);
    return {
      note: "Dữ liệu chi tiết đang được cập nhật, vui lòng hướng dẫn chung cho khách và xin SĐT/CCCD để chuyên viên kiểm tra cụ thể.",
    };
  }
}

/**
 * Tải ảnh khách gửi trên Zalo thành inlineData Base64 để Gemini Vision đọc hiểu ảnh chụp màn hình lỗi / giấy tờ
 */
async function fetchImageAsInlinePart(imageUrl?: string | null): Promise<any | null> {
  if (!imageUrl || !/^https?:\/\//i.test(imageUrl)) return null;
  try {
    const res = await fetch(imageUrl, {
      signal: AbortSignal.timeout(6000),
      cache: "no-store",
    });
    if (!res.ok) return null;
    const contentType = (res.headers.get("content-type") || "image/jpeg")
      .split(";")[0]
      .trim();
    if (!contentType.startsWith("image/")) return null;
    const arr = await res.arrayBuffer();
    if (arr.byteLength === 0 || arr.byteLength > 4 * 1024 * 1024) return null;
    return {
      inlineData: {
        mimeType: contentType,
        data: Buffer.from(arr).toString("base64"),
      },
    };
  } catch {
    return null;
  }
}

/**
 * Gọi Gemini REST API có hỗ trợ Suy luận sâu (Thinking), Đọc ảnh (Vision) và Function Calling đa bước (tối đa 5 bước)
 */
async function callGeminiWithTools(params: {
  apiKey: string;
  model: string;
  reasoningLevel: ReasoningLevel;
  systemInstruction: string;
  history: Array<{
    role: "user" | "assistant";
    content: string;
    imageUrl?: string | null;
  }>;
  toolContext: {
    zaloUserId?: string;
    customerName?: string;
    linkedPhone?: string | null;
    linkedCccd?: string | null;
    lastUserMessage?: string;
  };
}): Promise<{
  reply: string;
  toolsUsed: string[];
  thoughtSummary?: string;
  handedOff: boolean;
}> {
  const contents: Array<{ role: "user" | "model"; parts: any[] }> = [];

  // Chỉ tải ảnh ở tin nhắn gần nhất của user (nếu có) để tối ưu tốc độ phản hồi
  let latestImageIdx = -1;
  for (let i = params.history.length - 1; i >= 0; i--) {
    if (params.history[i].role === "user" && params.history[i].imageUrl) {
      latestImageIdx = i;
      break;
    }
  }
  const latestImagePart =
    latestImageIdx >= 0
      ? await fetchImageAsInlinePart(params.history[latestImageIdx].imageUrl)
      : null;

  for (let i = 0; i < params.history.length; i++) {
    const m = params.history[i];
    const txt = String(m.content || "").trim();
    const hasImg = i === latestImageIdx && latestImagePart;
    if (!txt && !hasImg) continue;

    const role: "user" | "model" = m.role === "assistant" ? "model" : "user";
    const msgParts: any[] = [];
    if (txt) msgParts.push({ text: txt });
    else if (hasImg)
      msgParts.push({
        text: "[Học viên gửi 1 hình ảnh đính kèm — hãy quan sát nội dung ảnh (ví dụ ảnh màn hình lỗi học Online, thông báo trình duyệt Zalo, hoặc giấy tờ) để tư vấn chính xác]",
      });
    if (hasImg) msgParts.push(latestImagePart);

    const prev = contents[contents.length - 1];
    if (prev && prev.role === role) {
      prev.parts.push(...msgParts);
    } else {
      contents.push({ role, parts: msgParts });
    }
  }

  if (contents.length > 0 && contents[0].role === "model") {
    contents.unshift({
      role: "user",
      parts: [{ text: "[Khách hàng bắt đầu kết nối với Zalo OA Trung tâm]" }],
    });
  }

  if (
    contents.length === 0 ||
    contents[contents.length - 1].role === "model"
  ) {
    contents.push({
      role: "user",
      parts: [
        {
          text: "Dựa trên nội dung hội thoại trên, hãy soạn câu tư vấn tiếp theo chính xác, lịch sự cho khách hàng.",
        },
      ],
    });
  }

  const toolsUsed: string[] = [];
  const thoughtChunks: string[] = [];
  let handedOff = false;
  let activeModel = (params.model || "gemini-3.8-flash")
    .trim()
    .replace(/^models\//i, "");
  let useThinkingConfig = params.reasoningLevel !== "FAST";

  const thinkingBudget =
    params.reasoningLevel === "DEEP"
      ? 4096
      : params.reasoningLevel === "BALANCED"
        ? 1024
        : 0;

  for (let step = 0; step < 5; step++) {
    const cleanKey = params.apiKey.trim();

    const buildBody = (withThinking: boolean) => {
      const genCfg: Record<string, any> = {
        temperature: 0.3,
        maxOutputTokens: withThinking ? 2048 : 1200,
      };
      if (withThinking && thinkingBudget > 0) {
        genCfg.thinkingConfig = {
          thinkingBudget,
          includeThoughts: true,
        };
      }
      return JSON.stringify({
        systemInstruction: {
          parts: [{ text: params.systemInstruction }],
        },
        contents,
        tools: [
          {
            functionDeclarations: TOOL_DEFINITIONS,
          },
        ],
        generationConfig: genCfg,
      });
    };

    const invokeGemini = async (mName: string, withThinking: boolean) => {
      const mId = encodeURIComponent(mName.replace(/^models\//i, ""));
      const payload = buildBody(withThinking);
      let r = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${mId}:generateContent`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-goog-api-key": cleanKey,
          },
          body: payload,
          cache: "no-store",
        }
      );
      let d = await r.json();

      if (
        !r.ok &&
        cleanKey.startsWith("AQ.") &&
        String(d?.error?.message || "").includes("generativelanguage")
      ) {
        r = await fetch(
          `https://aiplatform.googleapis.com/v1/publishers/google/models/${mId}:generateContent`,
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "x-goog-api-key": cleanKey,
            },
            body: payload,
            cache: "no-store",
          }
        );
        d = await r.json();
      }
      return { res: r, data: d };
    };

    let { res, data } = await invokeGemini(activeModel, useThinkingConfig);

    // Nếu model không hỗ trợ tham số thinkingConfig -> tự động thử lại không kèm thinkingConfig
    if (
      !res.ok &&
      useThinkingConfig &&
      /thinking|budget|includeThoughts/i.test(String(data?.error?.message || ""))
    ) {
      useThinkingConfig = false;
      ({ res, data } = await invokeGemini(activeModel, false));
    }

    // Tự động fallback sang gemini-3.8-flash nếu tên model không tồn tại (404)
    if (!res.ok && data?.error?.message) {
      const errMsg = String(data.error.message);
      const matchNewModel = errMsg.match(/use models\/([a-zA-Z0-9._-]+)/i);
      const fallbackModel =
        matchNewModel?.[1] && matchNewModel[1] !== activeModel
          ? matchNewModel[1]
          : (res.status === 404 || errMsg.includes("is not found")) &&
              activeModel !== "gemini-3.8-flash"
            ? "gemini-3.8-flash"
            : null;

      if (fallbackModel) {
        activeModel = fallbackModel;
        try {
          const pool = await getDbConnection(
            process.env.SQL_DATABASE || "dp_system"
          );
          await pool
            .request()
            .input("M", sql.NVarChar(100), activeModel)
            .query(
              "UPDATE ZaloOA_AIConfig SET ModelName = @M WHERE Provider = N'gemini'"
            );
        } catch {}
        ({ res, data } = await invokeGemini(activeModel, useThinkingConfig));
      }
    }

    if (!res.ok || data?.error) {
      throw new Error(
        data?.error?.message || `Lỗi Gemini API (HTTP ${res.status})`
      );
    }

    const candidateContent = data?.candidates?.[0]?.content;
    const parts: any[] = candidateContent?.parts || [];

    for (const p of parts) {
      if (p.thought && p.text) {
        thoughtChunks.push(String(p.text).trim());
      }
    }

    const fnCallParts = parts.filter((p) => p.functionCall);

    if (fnCallParts.length > 0) {
      const responseParts: any[] = [];
      for (const part of fnCallParts) {
        const fnName = part.functionCall.name;
        const fnArgs = part.functionCall.args || {};
        toolsUsed.push(fnName);
        if (
          fnName === "request_human_support" ||
          fnName === "notify_admin_money_issue"
        ) {
          handedOff = true;
        }

        const toolResult = await executeAiTool(
          fnName,
          fnArgs,
          params.toolContext
        );
        responseParts.push({
          functionResponse: {
            name: fnName,
            response: toolResult,
          },
        });
      }

      contents.push(candidateContent);
      contents.push({
        role: "user",
        parts: responseParts,
      });
      continue;
    }

    const textReply = parts
      .filter((p) => !p.thought)
      .map((p) => p.text || "")
      .join("")
      .trim();

    return {
      reply: textReply,
      toolsUsed,
      thoughtSummary: thoughtChunks.join("\n").slice(0, 1200) || undefined,
      handedOff,
    };
  }

  return {
    reply:
      "Dạ Trung tâm Đại Phát đã ghi nhận thông tin của anh/chị, chuyên viên tư vấn sẽ phản hồi chi tiết ngay ạ!",
    toolsUsed,
    thoughtSummary: thoughtChunks.join("\n").slice(0, 1200) || undefined,
    handedOff,
  };
}

/**
 * Gọi OpenAI / OpenAI-Compatible Chat Completions API có hỗ trợ Function Calling đa bước
 */
async function callOpenAiWithTools(params: {
  apiKey: string;
  baseUrl?: string | null;
  model: string;
  systemInstruction: string;
  history: Array<{
    role: "user" | "assistant";
    content: string;
    imageUrl?: string | null;
  }>;
  toolContext: {
    zaloUserId?: string;
    customerName?: string;
    linkedPhone?: string | null;
    linkedCccd?: string | null;
    lastUserMessage?: string;
  };
}): Promise<{
  reply: string;
  toolsUsed: string[];
  thoughtSummary?: string;
  handedOff: boolean;
}> {
  const base = (params.baseUrl || "https://api.openai.com/v1").replace(
    /\/+$/,
    ""
  );
  const messages: any[] = [
    { role: "system", content: params.systemInstruction },
    ...params.history.map((m) => ({
      role: m.role,
      content: m.imageUrl
        ? [
            {
              type: "text",
              text:
                m.content ||
                "[Học viên gửi 1 hình ảnh đính kèm để nhờ kiểm tra/hướng dẫn]",
            },
            { type: "image_url", image_url: { url: m.imageUrl } },
          ]
        : m.content,
    })),
  ];

  const toolsUsed: string[] = [];
  let handedOff = false;

  for (let step = 0; step < 5; step++) {
    const res = await fetch(`${base}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${params.apiKey}`,
      },
      body: JSON.stringify({
        model: params.model || "gpt-4o-mini",
        messages,
        tools: TOOL_DEFINITIONS.map((t) => ({
          type: "function",
          function: t,
        })),
        temperature: 0.3,
        max_tokens: 900,
      }),
      cache: "no-store",
    });

    const data = await res.json();
    if (!res.ok || data?.error) {
      throw new Error(
        data?.error?.message || `Lỗi OpenAI API (HTTP ${res.status})`
      );
    }

    const msg = data?.choices?.[0]?.message;
    if (!msg) break;

    if (Array.isArray(msg.tool_calls) && msg.tool_calls.length > 0) {
      messages.push(msg);
      for (const tc of msg.tool_calls) {
        const fnName = tc.function?.name;
        let fnArgs: any = {};
        try {
          fnArgs = JSON.parse(tc.function?.arguments || "{}");
        } catch {}

        toolsUsed.push(fnName);
        if (
          fnName === "request_human_support" ||
          fnName === "notify_admin_money_issue"
        ) {
          handedOff = true;
        }

        const toolResult = await executeAiTool(
          fnName,
          fnArgs,
          params.toolContext
        );
        messages.push({
          role: "tool",
          tool_call_id: tc.id,
          content: JSON.stringify(toolResult),
        });
      }
      continue;
    }

    return {
      reply: String(msg.content || "").trim(),
      toolsUsed,
      handedOff,
    };
  }

  return {
    reply:
      "Dạ Trung tâm Đại Phát đã ghi nhận câu hỏi của anh/chị, bộ phận tư vấn sẽ kiểm tra và phản hồi ngay ạ!",
    toolsUsed,
    handedOff,
  };
}

/**
 * Hàm trung tâm sinh câu trả lời AI cho cả Webhook tự động, Nút Gợi ý Copilot và Phòng Thử nghiệm
 */
export async function generateZaloAiResponse(params: {
  history: Array<{
    role: "user" | "assistant";
    content: string;
    imageUrl?: string | null;
  }>;
  zaloUserId?: string;
  customerName?: string;
  linkedPhone?: string | null;
  linkedCccd?: string | null;
  memorySummary?: string | null;
}): Promise<{
  success: boolean;
  reply?: string;
  toolsUsed?: string[];
  thoughtSummary?: string;
  handedOff?: boolean;
  error?: string;
}> {
  const lastUserMsg =
    [...params.history].reverse().find((m) => m.role === "user")?.content || "";
  const isStaffCopilotDraft = params.zaloUserId === "playground_suggest";
  const formatOutReply = (txt: string) =>
    isStaffCopilotDraft ? txt : ensureAiDisclosurePrefix(txt);

  const moneyDetected = isMoneyRelatedMessage(lastUserMsg);
  const humanSupportDetected =
    !moneyDetected && isHumanSupportRequest(lastUserMsg);

  const politeMoneyHandoffReply = formatOutReply(
    "Dạ về học phí và thanh toán, em đã báo Quản trị viên tiếp nhận để phản hồi chính xác cho anh/chị ngay ạ."
  );
  const politeHumanHandoffReply = formatOutReply(
    "Dạ em đã báo Quản trị viên trực tiếp vào hỗ trợ cho anh/chị, mình vui lòng đợi ít phút ạ."
  );

  try {
    const cfg = await loadZaloAiConfig();
    const provider = cfg.Provider === "openai" ? "openai" : "gemini";
    const apiKey = (
      cfg.ApiKey ||
      (provider === "openai"
        ? process.env.OPENAI_API_KEY
        : process.env.GEMINI_API_KEY) ||
      ""
    ).trim();

    if (!apiKey) {
      if (moneyDetected) {
        await escalateMoneyIssueToAdmin({
          zaloUserId: params.zaloUserId,
          customerName: params.customerName,
          linkedPhone: params.linkedPhone,
          summary: `Khách nhắn liên quan tiền bạc: ${lastUserMsg.slice(0, 120)}`,
          rawCustomerMessage: lastUserMsg,
        });
        return {
          success: true,
          reply: politeMoneyHandoffReply,
          toolsUsed: ["notify_admin_money_issue"],
          handedOff: true,
        };
      }
      if (humanSupportDetected) {
        await escalateHumanSupportToAdmin({
          zaloUserId: params.zaloUserId,
          customerName: params.customerName,
          linkedPhone: params.linkedPhone,
          reason: `Học viên yêu cầu gặp người hỗ trợ: ${lastUserMsg.slice(0, 120)}`,
          rawCustomerMessage: lastUserMsg,
        });
        return {
          success: true,
          reply: politeHumanHandoffReply,
          toolsUsed: ["request_human_support"],
          handedOff: true,
        };
      }
      return {
        success: false,
        error:
          "Chưa cấu hình API Key cho Trợ lý AI. Vui lòng nhập Gemini API Key hoặc OpenAI API Key tại mục Trợ lý AI Tự động.",
      };
    }

    // Tự động nhận diện CCCD từng xuất hiện trong lịch sử hội thoại để AI không hỏi lặp lại
    let detectedCccd = params.linkedCccd || null;
    if (!detectedCccd) {
      for (let i = params.history.length - 1; i >= 0; i--) {
        if (params.history[i].role === "user") {
          const found = extractCccdFromText(params.history[i].content);
          if (found) {
            detectedCccd = found;
            break;
          }
        }
      }
    }

    const vnNow = new Date(Date.now() + 7 * 60 * 60 * 1000);
    const todayStr = `${String(vnNow.getUTCDate()).padStart(2, "0")}/${String(vnNow.getUTCMonth() + 1).padStart(2, "0")}/${vnNow.getUTCFullYear()}`;

    const contextLines = [
      cfg.SystemPrompt || DEFAULT_SYSTEM_PROMPT,
      `Thời điểm hiện tại (giờ Việt Nam): Ngày ${todayStr}.`,
      "QUY TẮC HỌC ONLINE & HỖ TRỢ KỸ THUẬT (BẮT BUỘC):",
      "- Mọi câu hỏi về cách học Lý thuyết Online Ô tô -> tra search_knowledge_base ('Học Lý thuyết Online') và hướng dẫn chuẩn theo web https://portal.gdnndaiphat.edu.vn (dùng Safari/Chrome, không vào trực tiếp trên Zalo/Cốc Cốc; mở ngoài Zalo bằng nút 3 chấm góc phải; TK: Số CCCD, MK mặc định: 123456; thứ tự: Đạo đức -> Kỹ thuật -> Pháp luật -> Cấu tạo -> Mô phỏng; mỗi bài cần đạt tối thiểu 70% thời gian & 70% nội dung mới qua bài kế tiếp và mở bài kiểm tra cuối môn).",
      "- Mọi vấn đề LỖI KỸ THUẬT hoặc KHÔNG THỂ TRUY CẬP / ĐĂNG NHẬP được web học Online (dù đã dùng Safari/Chrome, sai mật khẩu, tài khoản chưa kích hoạt/bị khóa, lỗi camera không nhận, không ghi nhận giờ học...): nếu học viên CHƯA đưa Số CCCD thì bắt buộc yêu cầu học viên để lại Số CCCD và Khóa học (nếu có); ngay khi ĐÃ CÓ Số CCCD thì BẮT BUỘC gọi công cụ report_online_learning_tech_issue để gửi phiếu tới Hỗ trợ Kỹ thuật.",
      "QUY TẮC TIỀN BẠC & NGƯỜI HỖ TRỢ:",
      "- Câu hỏi hỏi giá học phí, lệ phí, đóng tiền, chuyển khoản, STK, công nợ, giảm giá, hoàn phí -> TUYỆT ĐỐI KHÔNG báo số tiền hay STK; bắt buộc gọi notify_admin_money_issue.",
      "- Học viên yêu cầu gặp nhân viên / người hỗ trợ -> bắt buộc gọi request_human_support.",
      params.customerName
        ? `Thông tin phiên hiện tại: Tên Zalo của khách là "${params.customerName}".`
        : "",
      params.linkedPhone
        ? `Số điện thoại đã liên kết của khách: "${params.linkedPhone}".`
        : "",
      detectedCccd
        ? `Số CCCD đã ghi nhận của học viên trong hội thoại: "${detectedCccd}".`
        : "",
      params.memorySummary
        ? `Ghi nhớ ngữ cảnh trước đó của khách: "${params.memorySummary}".`
        : "",
    ]
      .filter(Boolean)
      .join("\n");

    const toolContext = {
      zaloUserId: params.zaloUserId,
      customerName: params.customerName,
      linkedPhone: params.linkedPhone,
      linkedCccd: detectedCccd,
      lastUserMessage: lastUserMsg,
    };

    const out =
      provider === "openai"
        ? await callOpenAiWithTools({
            apiKey,
            baseUrl: cfg.ApiBaseUrl,
            model: cfg.ModelName || "gpt-4o-mini",
            systemInstruction: contextLines,
            history: params.history,
            toolContext,
          })
        : await callGeminiWithTools({
            apiKey,
            model: cfg.ModelName || "gemini-3.8-flash",
            reasoningLevel: cfg.ReasoningLevel || "BALANCED",
            systemInstruction: contextLines,
            history: params.history,
            toolContext,
          });

    // Chốt chặn an toàn 1: chỉ kích hoạt khi thực sự là câu hỏi về tiền bạc / thanh toán mà model quên gọi tool
    if (moneyDetected && !out.toolsUsed.includes("notify_admin_money_issue")) {
      await escalateMoneyIssueToAdmin({
        zaloUserId: params.zaloUserId,
        customerName: params.customerName,
        linkedPhone: params.linkedPhone,
        summary: `Khách nhắn liên quan tiền bạc: ${lastUserMsg.slice(0, 120)}`,
        rawCustomerMessage: lastUserMsg,
      });
      out.toolsUsed.push("notify_admin_money_issue");
      out.handedOff = true;
      return {
        success: true,
        reply: politeMoneyHandoffReply,
        toolsUsed: out.toolsUsed,
        thoughtSummary: out.thoughtSummary,
        handedOff: true,
      };
    }

    // Chốt chặn an toàn 2: học viên yêu cầu gặp người hỗ trợ mà model quên gọi tool
    if (
      humanSupportDetected &&
      !out.toolsUsed.includes("request_human_support")
    ) {
      await escalateHumanSupportToAdmin({
        zaloUserId: params.zaloUserId,
        customerName: params.customerName,
        linkedPhone: params.linkedPhone,
        reason: `Học viên yêu cầu gặp người hỗ trợ: ${lastUserMsg.slice(0, 120)}`,
        rawCustomerMessage: lastUserMsg,
      });
      out.toolsUsed.push("request_human_support");
      out.handedOff = true;
      return {
        success: true,
        reply: politeHumanHandoffReply,
        toolsUsed: out.toolsUsed,
        thoughtSummary: out.thoughtSummary,
        handedOff: true,
      };
    }

    if (!out.reply) {
      return { success: false, error: "AI không trả về nội dung văn bản." };
    }

    return {
      success: true,
      reply: formatOutReply(out.reply),
      toolsUsed: out.toolsUsed,
      thoughtSummary: out.thoughtSummary,
      handedOff: out.handedOff,
    };
  } catch (err: any) {
    console.error("generateZaloAiResponse error:", err);
    if (moneyDetected) {
      try {
        await escalateMoneyIssueToAdmin({
          zaloUserId: params.zaloUserId,
          customerName: params.customerName,
          linkedPhone: params.linkedPhone,
          summary: `Khách nhắn liên quan tiền bạc: ${lastUserMsg.slice(0, 120)}`,
          rawCustomerMessage: lastUserMsg,
        });
        return {
          success: true,
          reply: politeMoneyHandoffReply,
          toolsUsed: ["notify_admin_money_issue"],
          handedOff: true,
        };
      } catch {}
    }
    if (humanSupportDetected) {
      try {
        await escalateHumanSupportToAdmin({
          zaloUserId: params.zaloUserId,
          customerName: params.customerName,
          linkedPhone: params.linkedPhone,
          reason: `Học viên yêu cầu gặp người hỗ trợ: ${lastUserMsg.slice(0, 120)}`,
          rawCustomerMessage: lastUserMsg,
        });
        return {
          success: true,
          reply: politeHumanHandoffReply,
          toolsUsed: ["request_human_support"],
          handedOff: true,
        };
      } catch {}
    }
    return { success: false, error: err.message };
  }
}
